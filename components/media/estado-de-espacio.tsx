import type { EstadoDeEspacio, LoQueFalta } from "@/lib/media/agenda-de-creador";
import { cn } from "@/lib/utils";

/** Cómo se dice y se pinta cada estado de un espacio. Lo vacío va hueco; lo que no salió, lleno. */
export const ESTADOS_DE_ESPACIO: Record<EstadoDeEspacio, { texto: string; barra: string }> = {
  publicada: { texto: "Publicada", barra: "bg-tono-exito" },
  aprobada: { texto: "Aprobada", barra: "bg-primary" },
  en_camino: { texto: "En camino", barra: "bg-primary/40" },
  vacio: { texto: "Vacío", barra: "border border-tono-peligro" },
  por_disenar: { texto: "Por diseñar", barra: "bg-tono-alerta" },
  lo_sube_el_creador: { texto: "Lo sube el creador", barra: "bg-tono-neutro/40" },
  no_salio: { texto: "No salió", barra: "bg-tono-peligro" },
};

export const FALTA: Record<LoQueFalta, string> = {
  grabacion: "Falta grabar",
  edicion: "Falta editar",
  aprobacion: "Falta aprobar",
};

/** Lo que dice un espacio, igual en Hoy y en la Parrilla: qué le falta o, si nada, cómo va. */
export const textoDeEspacio = (estado: EstadoDeEspacio, falta: LoQueFalta | null) => (falta ? FALTA[falta] : ESTADOS_DE_ESPACIO[estado].texto);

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
