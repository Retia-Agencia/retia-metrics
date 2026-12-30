"use client";

import { REDES_DE_CONTENIDO, nombreDeRed, type RedDeContenido } from "@/lib/media/redes";
import { cn } from "@/lib/utils";

/**
 * En qué redes sale: una o varias (ADR 0166). Recibe y devuelve la lista completa, siempre en el orden de `REDES_DE_CONTENIDO`.
 * Puede quedar vacía: quien la use no deja enviar el formulario.
 */
export function CampoDeRedes({ valor, onCambiar }: {
  valor: readonly RedDeContenido[];
  onCambiar: (redes: RedDeContenido[]) => void;
}) {
  const alternar = (red: RedDeContenido) => onCambiar(REDES_DE_CONTENIDO.filter((otra) => (otra === red ? !valor.includes(red) : valor.includes(otra))));
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-xs font-medium text-muted-foreground">Redes</legend>
      <div className="flex flex-wrap gap-1.5">
        {REDES_DE_CONTENIDO.map((red) => (
          <button
            key={red}
            type="button"
            aria-pressed={valor.includes(red)}
            onClick={() => alternar(red)}
            className={cn(
              "min-h-11 rounded-full border px-3 text-sm outline-none transition-colors duration-150 focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-8",
              valor.includes(red) ? "border-marca bg-marca-suave text-marca-texto" : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {nombreDeRed(red)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
