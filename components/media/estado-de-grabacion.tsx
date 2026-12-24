import { Badge } from "@/components/ui/badge";
import type { EstadoDeGrabacion } from "@/lib/media/estado-de-grabacion";

export const ESTADOS: Record<EstadoDeGrabacion, { texto: string; titulo: string; variante: "alerta" | "peligro" | "info" | "exito" }> = {
  por_confirmar: { texto: "Por confirmar", titulo: "Por confirmar", variante: "alerta" },
  falta_carpeta: { texto: "Falta la carpeta", titulo: "Falta la carpeta", variante: "peligro" },
  agendada: { texto: "Agendada", titulo: "Agendadas", variante: "info" },
  confirmada: { texto: "Confirmada", titulo: "Confirmadas", variante: "exito" },
};

export function BadgeDeGrabacion({ estado }: { estado: EstadoDeGrabacion }) {
  return <Badge variant={ESTADOS[estado].variante}>{ESTADOS[estado].texto}</Badge>;
}
