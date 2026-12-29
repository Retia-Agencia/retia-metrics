import { Enlace } from "@/components/enlace";
import { VISTAS_DE_GUIONES, type VistaDeGuiones } from "@/lib/media/pestanas";
import { cn } from "@/lib/utils";

/** Por grabar, Colecciones o Transcribir. */
export function VistasDeGuiones({ vista }: { vista: VistaDeGuiones }) {
  return (
    <nav aria-label="Vistas de guiones" className="flex flex-wrap gap-2">
      {VISTAS_DE_GUIONES.map(({ id, etiqueta }) => (
        <Enlace
          key={id}
          precarga="al-pasar"
          href={`/media/guiones/${id}`}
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
