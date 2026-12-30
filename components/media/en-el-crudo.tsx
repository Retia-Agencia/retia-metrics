import { dondeEstaEnElCrudo, linkDelCrudo, type CrudoDePieza } from "@/lib/media/crudo-de-pieza";
import { EnlaceExterno } from "./dialogo-de-media";

/** El link del crudo de una pieza y en qué parte está. */
export function EnElCrudo({ crudo }: { crudo: CrudoDePieza }) {
  const { href, texto } = linkDelCrudo(crudo);
  return (
    <p className="flex flex-wrap gap-x-3 text-sm">
      <EnlaceExterno href={href}>{texto}</EnlaceExterno>
      <span className="min-w-0 break-words text-muted-foreground">{dondeEstaEnElCrudo(crudo)}</span>
    </p>
  );
}
