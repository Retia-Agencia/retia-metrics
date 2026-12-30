"use client";

import { Badge } from "@/components/ui/badge";
import { CLASES_DE_GUION, type ClaseDeGuion } from "@/lib/media/clases-de-guion";
import { cn } from "@/lib/utils";
import { campoSelect } from "./dialogo-de-media";

const NOMBRE_DE_CLASE: Record<ClaseDeGuion, string> = { guion: "Guion", pregunta: "Pregunta", anuncio: "Anuncio" };

/** Empieza en «Guion» y a la vista: si es otra cosa, lo dice la persona. */
export function EscogerClase({ valor, onCambiar, className, etiqueta }: { valor: ClaseDeGuion; onCambiar: (clase: ClaseDeGuion) => void; className?: string; /** Si no va dentro de una `Etiqueta`. */ etiqueta?: string }) {
  return (
    <select className={cn(campoSelect, "h-11 sm:h-9", className)} aria-label={etiqueta} value={valor} onChange={(e) => onCambiar(e.target.value as ClaseDeGuion)}>
      {CLASES_DE_GUION.map((clase) => <option key={clase} value={clase}>{NOMBRE_DE_CLASE[clase]}</option>)}
    </select>
  );
}

/** Solo lo que no es un guion común lleva marca. */
export const DistintivoDeClase = ({ clase }: { clase: ClaseDeGuion }) => (clase === "guion" ? null : <Badge variant="info">{NOMBRE_DE_CLASE[clase]}</Badge>);
