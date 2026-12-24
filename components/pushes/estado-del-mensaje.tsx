import { Badge } from "@/components/ui/badge";
import type { EstadoDelMensaje as Estado } from "@/lib/queries/pushes-del-programa";

export function EstadoDelMensaje({ avisos }: Pick<Estado, "avisos">) {
  if (avisos.length === 0) return <Badge variant="neutro">Sin mensaje</Badge>;
  return (
    <ul className="space-y-1.5">
      {avisos.map(({ texto, tono, detalle }, indice) => (
        <li key={indice} className="space-y-0.5">
          <Badge variant={tono}>{texto}</Badge>
          {detalle ? <p className="text-xs break-words text-muted-foreground">{detalle}</p> : null}
        </li>
      ))}
    </ul>
  );
}
