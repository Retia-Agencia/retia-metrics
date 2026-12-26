import { Badge } from "@/components/ui/badge";
import type { EstadoDelVideo } from "@/lib/media/guion-de-video";

const ESTADOS: Record<EstadoDelVideo, { texto: string; variante: "alerta" | "info" | "exito" | "neutro" }> = {
  limpio: { texto: "Guion limpio", variante: "exito" },
  listo: { texto: "Transcrito", variante: "exito" },
  sin_traducir: { texto: "Sin traducir", variante: "alerta" },
  en_cola: { texto: "En cola", variante: "info" },
  sin_guion: { texto: "No se pudo transcribir", variante: "alerta" },
  sin_transcribir: { texto: "Sin transcribir", variante: "neutro" },
};

export function BadgesDeVideo({ estado, enGuiones, grabado }: { estado: EstadoDelVideo; enGuiones: boolean; grabado: boolean }) {
  return (
    <span className="flex flex-wrap gap-1">
      {grabado ? <Badge variant="neutro">Ya se grabó</Badge> : null}
      {enGuiones ? <Badge variant="info">Ya es guion</Badge> : <Badge variant={ESTADOS[estado].variante}>{ESTADOS[estado].texto}</Badge>}
    </span>
  );
}
