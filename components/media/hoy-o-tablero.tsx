import type { ReactNode } from "react";
import { Enlace } from "@/components/enlace";
import { fechaCorta } from "@/lib/format";
import { hrefDeHoy, hrefDeTablero } from "@/lib/media/pestanas";
import { diaDe } from "@/lib/media/semana";
import { cn } from "@/lib/utils";

const VISTAS = [
  { id: "hoy", etiqueta: "Hoy", href: hrefDeHoy() },
  { id: "tablero", etiqueta: "Tablero", href: hrefDeTablero() },
] as const;

/** El encabezado de Media › Hoy: el día, sus dos vistas y, a la derecha, lo que se puede hacer. */
export function HoyOTablero({ vista, hoy, children }: { vista: (typeof VISTAS)[number]["id"]; hoy: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <h2 className="text-xl font-semibold tracking-tight first-letter:uppercase">{diaDe(hoy).largo} {fechaCorta(hoy)}</h2>
      <nav aria-label="Vista" className="flex gap-1 rounded-lg bg-muted p-1">
        {VISTAS.map(({ id, etiqueta, href }) => (
          <Enlace
            key={id}
            precarga="navegacion"
            href={href}
            aria-current={id === vista ? "page" : undefined}
            className={cn(
              "inline-flex min-h-9 items-center rounded-md px-3 text-sm outline-none transition-colors duration-150 focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-7",
              id === vista ? "bg-card font-medium shadow-tarjeta" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {etiqueta}
          </Enlace>
        ))}
      </nav>
      {children ? <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-1 sm:justify-end">{children}</div> : null}
    </div>
  );
}
