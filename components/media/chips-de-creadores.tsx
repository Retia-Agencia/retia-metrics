import { Enlace } from "@/components/enlace";
import { cn } from "@/lib/utils";
import { Persona } from "./persona";

/** Todos o uno; con `mios`, también los que lleva quien entra. Con un solo creador no hay nada que escoger. */
export function ChipsDeCreadores({ creadores, creadorId, hrefDe, mios }: { creadores: { id: string; nombre: string }[]; creadorId: string | null; hrefDe: (creadorId: string | undefined) => string; mios?: { href: string; activo: boolean } }) {
  if (creadores.length < 2) return null;
  const chip = (activo: boolean) => cn(
    "inline-flex min-h-11 shrink-0 items-center rounded-full border px-3 text-sm transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-9",
    activo ? "border-marca bg-marca-suave font-medium text-marca-texto" : "border-border text-muted-foreground hover:text-foreground",
  );
  return (
    <nav aria-label="Creador" className="flex min-w-0 gap-1.5 overflow-x-auto p-1">
      {mios ? <Enlace precarga="nunca" scroll={false} href={mios.href} aria-current={mios.activo ? "true" : undefined} className={chip(mios.activo)}>Los míos</Enlace> : null}
      <Enlace precarga="nunca" scroll={false} href={hrefDe(undefined)} aria-current={creadorId === null ? "true" : undefined} className={chip(creadorId === null)}>Todos</Enlace>
      {creadores.map(({ id, nombre }) => (
        <Enlace key={id} precarga="nunca" scroll={false} href={hrefDe(id)} aria-current={creadorId === id ? "true" : undefined} className={chip(creadorId === id)}><Persona nombre={nombre} className="whitespace-nowrap" /></Enlace>
      ))}
    </nav>
  );
}
