import { Enlace } from "@/components/enlace";
import { Button } from "@/components/ui/button";
import { VISTAS_DE_PARRILLA, hrefDeParrilla, type PedidoDeParrilla, type VistaDeParrilla } from "@/lib/media/pestanas";
import { cn } from "@/lib/utils";

/** Semana, Mes o Espacios y normas. El filtro de creadores se conserva al cambiar. */
export function VistasDeParrilla({ vista, filtro }: { vista: VistaDeParrilla; filtro: PedidoDeParrilla }) {
  return (
    <nav aria-label="Vistas de la parrilla" className="flex flex-wrap gap-2">
      {VISTAS_DE_PARRILLA.map(({ id, etiqueta }) => (
        <Enlace
          key={id}
          precarga="al-pasar"
          href={hrefDeParrilla(id, filtro)}
          aria-current={id === vista ? "page" : undefined}
          className={cn(
            "inline-flex h-11 items-center rounded-full border px-4 text-sm transition-colors sm:h-9",
            id === vista ? "border-primary bg-primary/10 text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {etiqueta}
        </Enlace>
      ))}
    </nav>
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
