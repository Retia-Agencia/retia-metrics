import { Suspense, type ReactNode } from "react";
import { ErrorDeGrafica } from "@/components/graficas/error-de-grafica";

/** Un bloque de la pestaña Gráficas: la pregunta que responde y sus gráficas, dos por fila en escritorio. */
export function BloqueDeGraficas({ pregunta, children }: { pregunta: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{pregunta}</h2>
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2">{children}</div>
    </section>
  );
}

/** Cada gráfica llega por su cuenta: con su esqueleto mientras carga y, si falla, sin tumbar a las demás. */
export function GraficaPendiente({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <ErrorDeGrafica titulo={titulo}>
      <Suspense fallback={
        <div role="status" aria-busy="true" className="h-112 animate-pulse rounded-xl border border-border bg-muted/40 motion-reduce:animate-none">
          <span className="sr-only">Cargando {titulo}…</span>
        </div>
      }>{children}</Suspense>
    </ErrorDeGrafica>
  );
}
