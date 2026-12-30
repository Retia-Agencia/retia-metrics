import { ChevronLeft, ChevronRight } from "lucide-react";
import { Enlace } from "@/components/enlace";
import { Button } from "@/components/ui/button";
import { num } from "@/lib/format";
import type { PiezaConResultado } from "@/lib/media/cargar-resultados";
import { TarjetaDeVideo } from "./tarjeta-de-video";

/** El mes que se mira, con una flecha a cada lado. */
export function MesDeResultados({ nombre, anterior, siguiente }: { nombre: string; anterior: string; siguiente: string }) {
  const flecha = (texto: string, href: string, Icono: typeof ChevronLeft) => (
    <Button variant="outline" size="icon" className="size-11 sm:size-9" nativeButton={false} render={<Enlace precarga="al-pasar" href={href} aria-label={texto} />}>
      <Icono aria-hidden />
    </Button>
  );
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-lg font-semibold first-letter:uppercase">{nombre}</h2>
      <nav aria-label="Cambiar de mes" className="flex gap-2">
        {flecha("Mes anterior", anterior, ChevronLeft)}
        {flecha("Mes siguiente", siguiente, ChevronRight)}
      </nav>
    </div>
  );
}

/** Una carta por pieza publicada en el mes; abre su panel, donde están los links de lo publicado. */
export function ResultadosDeMedia({ piezas, ultimoMes }: { piezas: (PiezaConResultado & { href: string })[]; ultimoMes: { nombre: string; href: string } | null }) {
  if (piezas.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {ultimoMes ? <>Nada publicado. <Enlace precarga="al-pasar" href={ultimoMes.href} className="text-marca-texto underline underline-offset-4">Ver {ultimoMes.nombre}</Enlace></> : "Todavía no hay videos publicados."}
      </p>
    );
  }
  return (
    <div className="space-y-3">
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(12.5rem,1fr))] sm:gap-4">
        {piezas.map(({ id, nombre, inicio, trajo, href }) => (
          <li key={id} className="grid">
            {/* Las cifras van siempre en la última fila: así quedan a la misma altura aunque una carta no repita su título. */}
            <TarjetaDeVideo titulo={nombre} texto={inicio ?? nombre} href={href} className="grid-rows-[auto_1fr_auto] *:last:row-start-3" pie={<LoQueTrajo trajo={trajo} />} />
          </li>
        ))}
      </ul>
      {/* Sin esto se lee como la cifra del mes, que es la del Hub. */}
      <p className="text-xs text-muted-foreground">Cuenta lo que trajo cada video hasta hoy, no solo en el mes.</p>
    </div>
  );
}

/** «—» es una pieza sin link propio: no se puede medir, y eso no es cero. */
function LoQueTrajo({ trajo }: Pick<PiezaConResultado, "trajo">) {
  return (
    <span className="grid grid-cols-[repeat(3,auto)] justify-start gap-x-3 sm:gap-x-6">
      {([["leads", trajo?.leads], ["citas", trajo?.citas], ["ventas", trajo?.ventas]] as const).map(([que, cuantos]) => (
        <span key={que} className="min-w-0">
          <span className="cifra block text-base font-semibold text-foreground">{cuantos === undefined ? "—" : num(cuantos)}</span>{" "}
          {que}
        </span>
      ))}
    </span>
  );
}
