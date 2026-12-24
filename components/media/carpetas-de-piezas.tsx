import { ChevronRight, Folder } from "lucide-react";
import { Enlace } from "@/components/enlace";
import { Badge } from "@/components/ui/badge";
import { fecha, num } from "@/lib/format";
import type { CarpetaVista } from "@/lib/media/tipos-de-vista";

/** Las carpetas de la pestaña Piezas y las migas para volver (ticket 333). Todo es enlace: navegar es cambiar la URL. */

export function nombreDeGrabacion(dia: string | null): string {
  return dia ? `Grabación del ${fecha(dia)}` : "Sin grabación";
}

export function CarpetasDePiezas({ carpetas, hrefDe }: { carpetas: CarpetaVista[]; hrefDe: (carpeta: CarpetaVista) => string }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {carpetas.map((c) => (
        <li key={c.id}>
          <Enlace
            precarga="al-pasar"
            href={hrefDe(c)}
            className="flex h-full items-start gap-3 rounded-xl bg-card p-4 shadow-tarjeta transition-colors duration-150 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <Folder aria-hidden className="mt-0.5 size-5 shrink-0 text-marca-texto" />
            <span className="min-w-0 space-y-1">
              <span className="block font-medium break-words">{c.creador ?? nombreDeGrabacion(c.fecha)}</span>
              <span className="block text-sm text-muted-foreground">
                <span className="cifra">{num(c.total)}</span> {c.total === 1 ? "pieza" : "piezas"}, <span className="cifra">{num(c.publicadas)}</span>{" "}
                {c.publicadas === 1 ? "publicada" : "publicadas"}
              </span>
              {c.atrasadas > 0 ? <Badge variant="peligro">{num(c.atrasadas)} {c.atrasadas === 1 ? "atrasada" : "atrasadas"}</Badge> : null}
            </span>
          </Enlace>
        </li>
      ))}
    </ul>
  );
}

/** La última miga es donde estás y no lleva enlace. */
export function MigasDePiezas({ migas }: { migas: { texto: string; href: string }[] }) {
  return (
    <nav aria-label="Ruta de carpetas">
      <ol className="flex flex-wrap items-center gap-1 text-sm">
        {migas.map((m, i) => (
          <li key={m.href} className="flex min-w-0 items-center gap-1">
            {i > 0 ? <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" /> : null}
            {i === migas.length - 1 ? (
              <span aria-current="page" className="font-medium break-words">{m.texto}</span>
            ) : (
              <Enlace
                precarga="al-pasar"
                href={m.href}
                className="rounded-lg text-muted-foreground underline-offset-4 transition-colors duration-150 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {m.texto}
              </Enlace>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
