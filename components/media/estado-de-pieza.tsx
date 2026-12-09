import { Badge } from "@/components/ui/badge";
import type { EstadoDePieza } from "@/lib/media/estado-de-pieza";

export const ESTADOS: Record<EstadoDePieza, { texto: string; variante: "info" | "alerta" | "exito" | "neutro" }> = {
  programada: { texto: "Programada", variante: "info" },
  atrasada: { texto: "Atrasada", variante: "alerta" },
  publicada: { texto: "Publicada", variante: "exito" },
  fija: { texto: "Siempre visible", variante: "neutro" },
};

export function BadgeDeEstado({ estado }: { estado: EstadoDePieza }) {
  const e = ESTADOS[estado];
  return <Badge variant={e.variante}>{e.texto}</Badge>;
}

