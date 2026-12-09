import type { ReactNode } from "react";

export function Bloque({ id, titulo, pregunta, fuente, children }: {
  id: string;
  titulo: string;
  pregunta?: string;
  fuente: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-4 space-y-3">
      <div>
        <h3 className="text-lg font-semibold">{titulo}</h3>
        {pregunta ? <p className="text-sm text-muted-foreground">{pregunta}</p> : null}
      </div>
      {children}
      <p className="hidden text-[11px] leading-snug text-muted-foreground"><strong>Fuente:</strong> {fuente}</p>
    </section>
  );
}
