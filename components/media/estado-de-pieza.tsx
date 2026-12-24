import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { EstadoDePieza } from "@/lib/media/estado-de-pieza";

/** En el orden del ciclo: de aquí salen también los cinco pasos de la ficha. */
export const ESTADOS: Record<EstadoDePieza, { texto: string; variante: "info" | "alerta" | "default" | "secondary" | "exito" }> = {
  grabado: { texto: "Grabado", variante: "info" },
  enviado: { texto: "Enviado", variante: "alerta" },
  editado: { texto: "Editado", variante: "default" },
  aprobado: { texto: "Aprobado", variante: "secondary" },
  publicado: { texto: "Publicado", variante: "exito" },
};
const PASOS = Object.keys(ESTADOS) as EstadoDePieza[];

/** El estado y, al lado, la alerta: «Atrasada» no es un estado (ADR 0164). */
export function BadgeDeEstado({ estado, atrasada, className }: { estado: EstadoDePieza | null; atrasada: boolean; className?: string }) {
  return (
    <span className={cn("flex flex-wrap gap-1", className)}>
      {estado ? <Badge variant={ESTADOS[estado].variante}>{ESTADOS[estado].texto}</Badge> : <Badge variant="neutro">Sin empezar</Badge>}
      {atrasada ? <Badge variant="peligro">Atrasada</Badge> : null}
    </span>
  );
}

/** Los cinco pasos, marcados solo los que sí pasaron. */
export function PasosDePieza({ estado, cumplidos }: { estado: EstadoDePieza | null; cumplidos: EstadoDePieza[] }) {
  return (
    <ol aria-label="Pasos de la pieza" className="grid grid-cols-5 gap-1 text-xs">
      {PASOS.map((paso) => (
        <li
          key={paso}
          aria-current={paso === estado ? "step" : undefined}
          className={cn("border-t-4 pt-1", cumplidos.includes(paso) ? "border-marca font-medium text-foreground" : "border-border text-muted-foreground")}
        >
          {ESTADOS[paso].texto}
          {cumplidos.includes(paso) ? <span className="sr-only"> (cumplido)</span> : null}
        </li>
      ))}
    </ol>
  );
}
