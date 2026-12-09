import { CircleHelpIcon } from "lucide-react";
import { Enlace } from "@/components/enlace";

/** El "?" junto a un dato: lleva a la sección que explica cómo se calcula. No se imprime. */
export function EnlaceAInfo({ etiqueta, href }: { etiqueta: string; href: string }) {
  return (
    <Enlace
      precarga="nunca"
      href={href}
      aria-label={`Cómo se calcula: ${etiqueta}`}
      title={`Cómo se calcula: ${etiqueta}`}
      className="inline-grid size-5 place-items-center rounded-full text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring print:hidden"
    >
      <CircleHelpIcon className="size-4" aria-hidden="true" />
    </Enlace>
  );
}
