import { cn } from "@/lib/utils";
import type { ColumnaDelTablero } from "@/lib/media/cargar-tablero";
import type { EstadoDePieza } from "@/lib/media/estado-de-pieza";

/** Las seis etapas en el orden del ciclo. Guionado es tener guion y no haberse grabado: no es un estado de la pieza (ADR 0164). */
export const ETAPAS: Record<ColumnaDelTablero, string> = {
  guionado: "Guionado",
  grabado: "Grabado",
  enviado: "Enviado",
  editado: "Editado",
  aprobado: "Aprobado",
  publicado: "Publicado",
};
const PASOS = Object.keys(ETAPAS) as ColumnaDelTablero[];

/** En cuál de los seis pasos va. Sin nombres: el estado ya está escrito al lado. */
export function BarraDePasos({ estado }: { estado: EstadoDePieza | null }) {
  const paso = PASOS.indexOf(estado ?? "guionado") + 1;
  return (
    <div role="img" aria-label={`Paso ${paso} de ${PASOS.length}`} className="grid grid-cols-6 gap-1">
      {PASOS.map((nombre, i) => <span key={nombre} className={cn("h-1.5 rounded-full", i < paso ? "bg-marca" : "bg-muted")} />)}
    </div>
  );
}
