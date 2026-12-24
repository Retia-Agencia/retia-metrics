import { Enlace } from "@/components/enlace";
import { Card, CardContent } from "@/components/ui/card";
import { diaCercano, num } from "@/lib/format";
import type { SaludDeCreador } from "@/lib/media/cargar-inicio";
import type { SaludDeEdicion } from "@/lib/media/salud-de-edicion";
import { Bloque, Vacio } from "./piezas-para-editar";
import { ReglaDeCapacidad } from "./regla-de-capacidad";

/** Media › Inicio: con quién hay que grabar y a más tardar cuándo. */
export function ConQuienGrabar({ creadores, hoy }: { creadores: SaludDeCreador[]; hoy: string }) {
  const [primero, ...siguen] = creadores;
  if (!primero) return <Vacio>Todavía no hay creadores activos. Agrégalos en la pestaña Creadores.</Vacio>;
  return (
    <>
      <Card className="gap-0 py-0">
        <h2 className="bg-foreground p-5 text-2xl leading-tight font-semibold tracking-tight text-balance text-background md:p-8 md:text-3xl">
          {queHacer(primero, hoy)}
        </h2>
        <CardContent className="py-4 md:px-8">
          <Detalle fila={primero} hoy={hoy} />
        </CardContent>
      </Card>
      {siguen.length > 0 ? (
        <Bloque titulo="Los demás creadores">
          <ul className="divide-y">
            {siguen.map((fila) => (
              <li key={fila.creadorId} className="space-y-1 py-3 first:pt-0 last:pb-0">
                <h3 className="text-base font-medium">{queHacer(fila, hoy)}</h3>
                <Detalle fila={fila} hoy={hoy} />
              </li>
            ))}
          </ul>
        </Bloque>
      ) : null}
    </>
  );
}

function queHacer({ creador, salud }: SaludDeCreador, hoy: string): string {
  if (!salud) return `Anota quién edita para ${creador}`;
  if (salud.grabarAMasTardar === hoy) return `Graba con ${creador} hoy`;
  return `Graba con ${creador} a más tardar ${diaCercano(salud.grabarAMasTardar, hoy)}`;
}

function hastaCuando({ trabajoHasta, primerDiaSinMaterial }: SaludDeEdicion, hoy: string): string {
  if (trabajoHasta === primerDiaSinMaterial) return `Hay trabajo hasta ${diaCercano(trabajoHasta, hoy)}, pero ese día ya no se completa.`;
  const queda = trabajoHasta ? `Hay trabajo hasta ${diaCercano(trabajoHasta, hoy)}.` : "Ya no queda nada por editar.";
  return `${queda} El primer día en que falta material es ${diaCercano(primerDiaSinMaterial, hoy)}.`;
}

const enlace = "rounded-lg text-sm text-marca-texto underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

function Detalle({ fila, hoy }: { fila: SaludDeCreador; hoy: string }) {
  const { creador, salud, capacidades } = fila;
  const enEdicion = `/media/edicion?creador=${fila.creadorId}`;
  if (!salud) {
    return (
      <p className="text-sm text-muted-foreground">
        {capacidades.length === 0
          ? "Falta anotar cuántos videos le editan al día: sin eso no se sabe para cuándo hay que grabar. "
          : "Con lo anotado, de aquí a un año no sale una fecha para grabar. Revisa quién le edita y cuánto al día. "}
        <Enlace precarga="al-pasar" href={enEdicion} className={enlace}>Anotarlo en Edición</Enlace>
      </p>
    );
  }
  return (
    <details>
      <summary className="w-fit cursor-pointer rounded-lg py-1 text-sm text-muted-foreground outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
        Ver la cuenta<span className="sr-only"> de {creador}</span>
      </summary>
      <dl className="grid gap-x-6 gap-y-3 pt-3 text-sm sm:grid-cols-[auto_minmax(0,1fr)]">
        <dt className="text-muted-foreground">Por editar</dt>
        <dd>
          {num(fila.porEditar)} {fila.porEditar === 1 ? "video" : "videos"}.{" "}
          <Enlace precarga="al-pasar" href={enEdicion} className={enlace}>Verlos en Edición</Enlace>
        </dd>
        <dt className="text-muted-foreground">Quién edita</dt>
        <dd className="space-y-2">
          {capacidades.map((capacidad) => (
            <div key={capacidad.editorId}>
              <p className="font-medium break-words">{capacidad.editor}</p>
              <ReglaDeCapacidad capacidad={capacidad} />
            </div>
          ))}
          {fila.entregadasHoy > 0 ? (
            <p>Hoy ya {fila.entregadasHoy === 1 ? "se entregó 1 video: se descuenta" : `se entregaron ${num(fila.entregadasHoy)} videos: se descuentan`} de lo que falta editar hoy.</p>
          ) : null}
        </dd>
        <dt className="text-muted-foreground">Alcanza</dt>
        <dd>
          {hastaCuando(salud, hoy)}
        </dd>
      </dl>
      <p className="pt-3 text-xs text-muted-foreground">Se cuenta con que el crudo llega el mismo día en que se graba.</p>
    </details>
  );
}
