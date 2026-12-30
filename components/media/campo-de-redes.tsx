"use client";

import { REDES_DE_CONTENIDO, nombreDeRed, type RedDeContenido } from "@/lib/media/redes";
import { cn } from "@/lib/utils";

/**
 * En qué redes sale: una o varias (ADR 0166). Recibe y devuelve la lista completa, siempre en el orden de `REDES_DE_CONTENIDO`.
 * Puede quedar vacía: quien la use dice qué significa en `ayuda`, o no deja enviar el formulario.
 */
export function CampoDeRedes({ valor, onCambiar, etiqueta = "Redes", ayuda, deshabilitado = false }: {
  valor: readonly RedDeContenido[];
  onCambiar: (redes: RedDeContenido[]) => void;
  etiqueta?: string;
  ayuda?: string;
  deshabilitado?: boolean;
}) {
  const alternar = (red: RedDeContenido) => onCambiar(REDES_DE_CONTENIDO.filter((otra) => (otra === red ? !valor.includes(red) : valor.includes(otra))));
  return (
    <fieldset disabled={deshabilitado} className="space-y-1.5 disabled:opacity-60">
      <legend className="text-xs font-medium text-muted-foreground">{etiqueta}</legend>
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
      {ayuda ? <p className="text-xs text-muted-foreground">{ayuda}</p> : null}
    </fieldset>
  );
}
