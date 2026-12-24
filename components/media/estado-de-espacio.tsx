import type { EstadoDeEspacio, LoQueFalta } from "@/lib/media/agenda-de-creador";
import { cn } from "@/lib/utils";

/** Cómo se dice y se pinta cada estado de un espacio: la semana usa la celda; el mes, la barra. Lo vacío va hueco; lo que no salió, lleno. */
export const ESTADOS_DE_ESPACIO: Record<EstadoDeEspacio, { texto: string; celda: string; barra: string }> = {
  publicada: { texto: "Publicada", celda: "bg-tono-exito-suave text-tono-exito", barra: "bg-tono-exito" },
  aprobada: { texto: "Aprobada", celda: "bg-primary text-primary-foreground", barra: "bg-primary" },
  en_camino: { texto: "En camino", celda: "bg-marca-suave text-marca-texto", barra: "bg-primary/40" },
  vacio: { texto: "Vacío", celda: "border-dashed border-tono-peligro bg-tono-peligro-suave text-tono-peligro", barra: "border border-tono-peligro" },
  por_disenar: { texto: "Por diseñar", celda: "border-dashed border-tono-alerta text-tono-alerta", barra: "bg-tono-alerta" },
  lo_sube_el_creador: { texto: "Lo sube el creador", celda: "bg-tono-neutro-suave text-tono-neutro", barra: "bg-tono-neutro/40" },
  no_salio: { texto: "No salió", celda: "bg-tono-peligro-suave text-tono-peligro", barra: "bg-tono-peligro" },
};

export const FALTA: Record<LoQueFalta, string> = {
  grabacion: "Falta grabar",
  edicion: "Falta editar",
  aprobacion: "Falta aprobar",
};

export function LeyendaDeEspacios() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {Object.values(ESTADOS_DE_ESPACIO).map(({ texto, barra }) => (
        <li key={texto} className="inline-flex items-center gap-1.5">
          <span aria-hidden className={cn("size-3 rounded-sm", barra)} />
          {texto}
        </li>
      ))}
    </ul>
  );
}
