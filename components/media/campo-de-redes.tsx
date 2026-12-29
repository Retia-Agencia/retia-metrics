"use client";

import { REDES_DE_CONTENIDO, nombreDeRed } from "@/lib/media/redes";
import { cn } from "@/lib/utils";

/**
 * En qué redes sale. Recibe y devuelve la lista completa, en el orden de `REDES_DE_CONTENIDO`, y nunca la deja vacía. Con
 * `varias={false}` escoger una reemplaza la anterior: es lo que se usa mientras una pieza guarda una sola red (ADR 0166).
 */
export function CampoDeRedes({ valor, onCambiar, varias = true, deshabilitado = false }: { valor: readonly string[]; onCambiar: (redes: string[]) => void; varias?: boolean; deshabilitado?: boolean }) {
  const alternar = (red: string) => {
    const quedan = !varias ? [red] : REDES_DE_CONTENIDO.filter((otra) => (otra === red ? !valor.includes(red) : valor.includes(otra)));
    if (quedan.length > 0 && quedan.join() !== valor.join()) onCambiar(quedan);
  };
  return (
    <fieldset disabled={deshabilitado} className="space-y-1.5 disabled:opacity-60">
      <legend className="text-xs font-medium text-muted-foreground">{varias ? "Redes" : "Red"}</legend>
      <div className="flex flex-wrap gap-1.5">
        {REDES_DE_CONTENIDO.map((red) => (
          <button
            key={red}
            type="button"
            aria-pressed={valor.includes(red)}
            onClick={() => alternar(red)}
            className={cn(
              "min-h-11 rounded-full border px-3 text-sm outline-none transition-colors duration-150 focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-8",
              valor.includes(red) ? "border-marca bg-marca-suave font-medium text-marca-texto" : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {nombreDeRed(red)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
