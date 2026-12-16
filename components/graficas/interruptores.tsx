import { Enlace } from "@/components/enlace";
import { Button } from "@/components/ui/button";
import {
  FORMAS,
  PASOS,
  ROTULOS,
  UNIDADES_COMUNES,
  hrefConConfigDeGrafica,
  type ConfigDeGrafica,
  type Paso,
  type Unidad,
} from "@/lib/series-pasos";

type Grupo = "unidad" | "paso" | "forma";

const OPCIONES: Record<Grupo, readonly string[]> = { unidad: UNIDADES_COMUNES, paso: PASOS, forma: FORMAS };
const NOMBRE_DEL_GRUPO: Record<Grupo, string> = { unidad: "Unidad", paso: "Paso", forma: "Forma" };

/** Un grupo de interruptores: el elegido a la vista y cada opción, un enlace. */
export function GrupoDeInterruptores({ nombre, opciones }: {
  nombre: string;
  opciones: readonly { etiqueta: string; activa: boolean; href: string }[];
}) {
  return (
    <div role="group" aria-label={nombre} className="flex items-center gap-1">
      <span className="mr-1 text-xs text-muted-foreground">{nombre}</span>
      {opciones.map(({ etiqueta, activa, href }) => (
        <Button key={etiqueta} size="sm" variant={activa ? "default" : "outline"} nativeButton={false} aria-current={activa ? "true" : undefined}
          render={<Enlace precarga="nunca" scroll={false} href={href} />}>
          {etiqueta}
        </Button>
      ))}
    </div>
  );
}

/**
 * Los interruptores de una gráfica (ticket 370), encima de ella y con el valor elegido a la vista.
 * Son enlaces: el estado vive en la URL (`?g_<clave>=plata,semana,acum`), así que un enlace guardado y el
 * PDF del reporte muestran lo mismo. `sinUnidad` esconde la unidad en gráficas que no tienen plata (DH-3).
 */
export function InterruptoresDeGrafica({
  origen,
  clave,
  config,
  sinUnidad = false,
  unidades,
  pasos,
}: {
  origen: string;
  clave: string;
  config: ConfigDeGrafica;
  sinUnidad?: boolean;
  /** Las unidades de ESTA gráfica, en orden (por defecto Cupos y Plata). */
  unidades?: readonly Unidad[];
  /** Los pasos de ESTA gráfica (por defecto Día, Semana y Mes). */
  pasos?: readonly Paso[];
}) {
  const opciones: Record<Grupo, readonly string[]> = { ...OPCIONES, ...(unidades ? { unidad: unidades } : {}), ...(pasos ? { paso: pasos } : {}) };
  const grupos = (["unidad", "paso", "forma"] as const).filter((grupo) => !(sinUnidad && grupo === "unidad"));
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-2" data-testid={`interruptores-${clave}`}>
      {grupos.map((grupo) => (
        <GrupoDeInterruptores key={grupo} nombre={NOMBRE_DEL_GRUPO[grupo]} opciones={opciones[grupo].map((valor) => ({
          etiqueta: (ROTULOS[grupo] as Record<string, string>)[valor],
          activa: config[grupo] === valor,
          href: hrefConConfigDeGrafica(origen, clave, { ...config, [grupo]: valor }, { sinUnidad }),
        }))} />
      ))}
    </div>
  );
}
