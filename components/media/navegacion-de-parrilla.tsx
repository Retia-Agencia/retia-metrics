import { ChevronLeft, ChevronRight } from "lucide-react";
import { Enlace } from "@/components/enlace";
import { Button } from "@/components/ui/button";
import { VISTAS_DE_PARRILLA, hrefDeParrilla, type PedidoDeParrilla, type VistaDeParrilla } from "@/lib/media/pestanas";
import { cn } from "@/lib/utils";

/** Semana o Mes. El filtro de creadores se conserva al cambiar. */
export function VistasDeParrilla({ vista, filtro }: { vista: VistaDeParrilla; filtro: PedidoDeParrilla }) {
  return (
    <nav aria-label="Periodo" className="flex gap-1 rounded-lg bg-muted p-1">
      {VISTAS_DE_PARRILLA.map(({ id, etiqueta }) => (
        <Enlace
          key={id}
          precarga="al-pasar"
          href={hrefDeParrilla(id, filtro)}
          aria-current={id === vista ? "page" : undefined}
          className={cn(
            "inline-flex min-h-9 items-center rounded-md px-3 text-sm outline-none transition-colors duration-150 focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-7",
            id === vista ? "bg-card font-medium shadow-tarjeta" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {etiqueta}
        </Enlace>
      ))}
    </nav>
  );
}

/** Las flechas con el periodo que se ve en medio. `volver` solo si no es el de hoy. */
export function FlechasDePeriodo({ que, titulo, anterior, siguiente, volver }: { que: "Semana" | "Mes"; titulo: string; anterior: string; siguiente: string; volver?: { texto: string; href: string } }) {
  const flecha = (texto: string, href: string, Icono: typeof ChevronLeft) => (
    <Button variant="ghost" size="icon" className="size-11 sm:size-9" nativeButton={false} render={<Enlace precarga="al-pasar" scroll={false} href={href} aria-label={`${que} ${texto}`} />}><Icono aria-hidden /></Button>
  );
  return (
    <div className="flex items-center">
      {flecha("anterior", anterior, ChevronLeft)}
      <h2 className="text-center text-sm font-medium whitespace-nowrap first-letter:uppercase">{titulo}</h2>
      {flecha("siguiente", siguiente, ChevronRight)}
      {volver ? <Button variant="ghost" className="min-h-11 sm:min-h-9" nativeButton={false} render={<Enlace precarga="al-pasar" scroll={false} href={volver.href} />}>{volver.texto}</Button> : null}
    </div>
  );
}

/** Anterior, el periodo de hoy y Siguiente. */
export function PasarPeriodo({ actual, anterior, siguiente, deHoy }: { actual: string; anterior: string; siguiente: string; deHoy: string }) {
  return (
    <nav aria-label="Cambiar de periodo" className="flex gap-2">
      {[["Anterior", anterior], [actual, deHoy], ["Siguiente", siguiente]].map(([texto, href]) => (
        <Button key={texto} variant="outline" className="min-h-11 sm:min-h-8" nativeButton={false} render={<Enlace precarga="al-pasar" href={href} />}>{texto}</Button>
      ))}
    </nav>
  );
}
