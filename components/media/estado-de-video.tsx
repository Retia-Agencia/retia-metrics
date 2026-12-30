import { Badge } from "@/components/ui/badge";
import type { VideoDeColeccion } from "@/lib/media/cargar-colecciones";
import { sirveComoGuion, type EstadoDelVideo } from "@/lib/media/guion-de-video";

const SIN_TEXTO: Partial<Record<EstadoDelVideo, { texto: string; variante: "alerta" | "info" | "neutro" }>> = {
  sin_traducir: { texto: "Sin traducir", variante: "alerta" },
  en_cola: { texto: "En cola", variante: "info" },
  sin_guion: { texto: "No se pudo transcribir", variante: "alerta" },
  sin_transcribir: { texto: "Sin transcribir", variante: "neutro" },
};

/** Lo que distingue a un video de los que se pueden pasar a guion. Si se puede, nada. */
export function BadgeDeVideo({ estado, enGuiones, grabado }: Pick<VideoDeColeccion, "estado" | "enGuiones" | "grabado">) {
  if (grabado) return <Badge variant="neutro">Ya se grabó</Badge>;
  if (enGuiones) return <Badge variant="exito">Ya es guion</Badge>;
  const falta = sirveComoGuion(estado) ? undefined : SIN_TEXTO[estado];
  return falta ? <Badge variant={falta.variante}>{falta.texto}</Badge> : null;
}
