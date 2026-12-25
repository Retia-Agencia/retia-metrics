import { Badge } from "@/components/ui/badge";
import type { EstadoDeTranscripcion } from "@/lib/media/tandas-de-links";

const ESTADOS: Record<EstadoDeTranscripcion, { texto: string; variante: "alerta" | "peligro" | "info" | "exito" | "neutro" }> = {
  pendiente: { texto: "En cola", variante: "info" },
  listo: { texto: "Listo", variante: "exito" },
  sin_transcript: { texto: "Sin guion", variante: "alerta" },
  fallo: { texto: "Falló", variante: "peligro" },
  abandonado: { texto: "Abandonado", variante: "neutro" },
};

export function BadgeDeTranscripcion({ estado, sinTraducir }: { estado: EstadoDeTranscripcion; sinTraducir: boolean }) {
  if (estado === "listo" && sinTraducir) return <Badge variant="alerta">Sin traducir</Badge>;
  return <Badge variant={ESTADOS[estado].variante}>{ESTADOS[estado].texto}</Badge>;
}

/** El link sin lo que se repite en todos. */
export const linkCorto = (url: string) => url.replace(/^https:\/\/www\./, "").replace(/\/$/, "");
