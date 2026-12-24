import { Enlace } from "@/components/enlace";
import { PESTANAS_DE_MEDIA, SIN_PROGRAMA, hrefDeMedia, type PestanaDeMedia } from "@/lib/media/pestanas";
import { cn } from "@/lib/utils";

/**
 * Pestañas y selector de programa de /media (ticket 321). Todo es enlace: la pestaña y el
 * programa viven en la URL (`?tab=` y `?programa=`), asi que la pagina sigue siendo del servidor,
 * se puede compartir y el boton "atras" funciona. Mobile-first: las filas se desplazan en
 * horizontal en vez de partirse.
 */
const pildora = "inline-flex h-9 shrink-0 items-center rounded-full border px-3 text-sm transition-colors";

export function PestanasDeMedia({
  tab,
  programa,
  programas = [],
  conSinPrograma = false,
}: {
  tab: PestanaDeMedia;
  programa?: string;
  programas?: { id: string; nombre: string }[];
  conSinPrograma?: boolean;
}) {
  const opciones = [
    { valor: undefined, etiqueta: "Todos" },
    ...programas.map((p) => ({ valor: p.id as string | undefined, etiqueta: p.nombre })),
    ...(conSinPrograma ? [{ valor: SIN_PROGRAMA as string | undefined, etiqueta: "Sin programa" }] : []),
  ];
  return (
    <div className="space-y-3">
      <nav aria-label="Secciones de media" className="-mx-4 flex gap-1 overflow-x-auto border-b px-4 md:mx-0 md:px-0">
        {PESTANAS_DE_MEDIA.map((p) => (
          <Enlace precarga="navegacion"
            key={p.id}
            href={hrefDeMedia(p.id, programa)}
            aria-current={p.id === tab ? "page" : undefined}
            className={cn(
              "shrink-0 border-b-2 px-3 py-2 text-sm font-medium",
              p.id === tab ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {p.etiqueta}
          </Enlace>
        ))}
      </nav>
      {/* Edición se filtra por creador, no por programa. */}
      {tab === "edicion" ? null : <nav aria-label="Programa" className="-mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
        {opciones.map((o) => (
          <Enlace precarga="navegacion"
            key={o.valor ?? "todos"}
            href={hrefDeMedia(tab, o.valor)}
            aria-current={o.valor === programa ? "true" : undefined}
            className={cn(
              pildora,
              o.valor === programa ? "border-primary bg-primary/10 text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {o.etiqueta}
          </Enlace>
        ))}
      </nav>}
    </div>
  );
}
