import type { ReactNode } from "react";
import { EnlaceAInfo } from "@/components/hub/info-de-pagina";

export function Bloque({ id, titulo, pregunta, fuente, children, conInfo = true }: {
  id: string;
  titulo: string;
  pregunta?: string;
  fuente: string;
  conInfo?: boolean;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-4 space-y-3">
      <div>
        <h3 className="flex items-center gap-1.5 text-lg font-semibold">{titulo}{conInfo ? <EnlaceAInfo seccion={id} etiqueta={titulo} /> : null}</h3>
        {pregunta ? <p className="text-sm text-muted-foreground">{pregunta}</p> : null}
      </div>
      {children}
      <p className="hidden text-[11px] leading-snug text-muted-foreground"><strong>Fuente:</strong> {fuente}</p>
    </section>
  );
}
