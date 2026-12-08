import { Badge } from "@/components/ui/badge";
import { TEXTO_SIN_CALIDAD } from "@/lib/leads-calidad";

/**
 * La unica insignia de la calidad del lead (ticket 358, DA-7). Muestra el valor crudo del
 * formulario (High, Mid, Low), sin traducir. Sin dato: «Sin calidad» en `alerta`.
 * Variante `neutro` para el valor presente: es un dato descriptivo, no un estado bueno ni malo,
 * asi que no compite con las etapas (`info`) ni con los filtros (`secondary`).
 * Como el valor va solo, el `title` nombra el concepto: «Calidad del lead».
 * Sin "use client": la importan tanto pantallas de servidor como componentes de cliente.
 */
export function InsigniaDeCalidad({
  calidad,
  className,
  tituloSinCalidad,
}: {
  calidad: string | null | undefined;
  className?: string;
  /** Texto de ayuda solo para el caso sin calidad. */
  tituloSinCalidad?: string;
}) {
  if (calidad?.trim()) {
    return (
      <Badge variant="neutro" className={className} title="Calidad del lead">
        {calidad}
      </Badge>
    );
  }
  return (
    <Badge variant="alerta" className={className} title={tituloSinCalidad ?? "Calidad del lead"}>
      {TEXTO_SIN_CALIDAD}
    </Badge>
  );
}
