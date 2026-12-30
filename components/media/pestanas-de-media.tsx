import { SlidersHorizontal } from "lucide-react";
import { Enlace } from "@/components/enlace";
import { num } from "@/lib/format";
import { PESTANAS_DE_MEDIA, RUTA_DE_AJUSTES, type PestanaDeMedia } from "@/lib/media/pestanas";
import { cn } from "@/lib/utils";

/**
 * Las seis pestañas de Media, con número donde hay algo por hacer, y el botón de Ajustes. En una pantalla angosta las pestañas
 * se desplazan de lado y el botón se queda.
 */
export function PestanasDeMedia({ tab, porHacer = {} }: { tab: PestanaDeMedia | "ajustes"; porHacer?: Partial<Record<PestanaDeMedia, number>> }) {
  return (
    <div className="flex items-center gap-2 border-b pb-2">
      <nav aria-label="Secciones de media" className="-ml-1 flex min-w-0 flex-1 gap-1 overflow-x-auto p-1">
        {PESTANAS_DE_MEDIA.map(({ id, etiqueta, href }) => {
          const cuantos = porHacer[id] ?? 0;
          return (
            <Enlace
              key={id}
              precarga="navegacion"
              href={href}
              aria-current={id === tab ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-9",
                id === tab ? "bg-marca-suave text-marca-texto" : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              {etiqueta}
              {cuantos > 0 ? (
                <span className="cifra relative grid min-w-5 place-items-center rounded-full bg-primary px-1.5 text-xs leading-5 font-semibold text-primary-foreground">
                  {num(cuantos)}
                  <span className="sr-only"> por hacer</span>
                </span>
              ) : null}
            </Enlace>
          );
        })}
      </nav>
      <Enlace
        precarga="al-pasar"
        href={RUTA_DE_AJUSTES}
        aria-label="Ajustes de Media"
        title="Ajustes de Media"
        aria-current={tab === "ajustes" ? "page" : undefined}
        className={cn(
          "grid size-11 shrink-0 place-items-center rounded-lg transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:size-9",
          tab === "ajustes" ? "bg-marca-suave text-marca-texto" : "text-muted-foreground hover:bg-accent hover:text-foreground",
        )}
      >
        <SlidersHorizontal aria-hidden className="size-4" />
      </Enlace>
    </div>
  );
}
