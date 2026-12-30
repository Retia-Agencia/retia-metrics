import { PASOS_DE_GRABACION, type PasoDeGrabacion } from "@/lib/media/estado-de-grabacion";
import { cn } from "@/lib/utils";

const NOMBRES: Record<PasoDeGrabacion, string> = { guiones: "Guiones", crudo: "Crudo", cruce: "Qué se grabó", edicion: "Edición" };

/** Los cuatro pasos de una grabación y en cuál va. */
export function PasosDeGrabacion({ paso }: { paso: PasoDeGrabacion }) {
  const actual = PASOS_DE_GRABACION.indexOf(paso);
  return (
    <ol aria-label="Pasos de la grabación" className="grid grid-cols-4 gap-1.5">
      {PASOS_DE_GRABACION.map((id, i) => (
        <li
          key={id}
          aria-current={i === actual ? "step" : undefined}
          className={cn("border-t-4 pt-2 text-sm font-medium", i > actual ? "border-muted text-muted-foreground" : "border-marca", i === actual && "text-marca-texto")}
        >
          {NOMBRES[id]}
          {i < actual ? <span className="sr-only">, hecho</span> : null}
        </li>
      ))}
    </ol>
  );
}
