import { Eye } from "lucide-react";

/** El aviso fijo de una cuenta de solo lectura (ADR 0167), con el aspecto de la barra de «Ver como». */
export function AvisoSoloLectura() {
  return (
    <p className="flex items-center gap-2 bg-marca-suave px-4 py-2 text-sm text-marca">
      <Eye className="size-4 shrink-0" aria-hidden />
      Tu cuenta es de solo lectura: puedes consultar, pero no hacer cambios.
    </p>
  );
}
