import type { AvisoDeParecido } from "@/lib/leads/parecidos";

/** A quién se parece la persona que se está creando, de quién es y por qué (ADR 0158). Sin enlaces: el deal puede ser de otro dueño. */
export function AvisoDeParecidos({ parecidos }: { parecidos: readonly AvisoDeParecido[] }) {
  if (parecidos.length === 0) return null;
  return (
    <div className="min-w-0 space-y-2 rounded-xl bg-tono-alerta-suave p-3 text-sm text-tono-alerta" role="alert">
      <p className="font-medium">Revisa antes de crear: se parece a alguien del programa o ya tuvo un deal aquí.</p>
      <ul className="space-y-1.5">
        {parecidos.map((parecido) => (
          <li key={parecido.leadId} className="break-words">
            <span className="font-medium">{parecido.nombre}</span>, {parecido.deal}
            <span className="block text-xs">{parecido.motivo}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
