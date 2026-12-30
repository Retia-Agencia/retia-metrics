import { Badge } from "@/components/ui/badge";
import { Enlace } from "@/components/enlace";
import { num } from "@/lib/format";
import { DIAS_DE_PUBLICADO, type TableroVista, type TarjetaDelTablero } from "@/lib/media/cargar-tablero";
import { hrefDePorGrabar, hrefDeTablero, type PedidoDeTablero } from "@/lib/media/pestanas";
import { cn } from "@/lib/utils";
import { ETAPAS } from "./estado-de-pieza";
import { InicialDe, Persona } from "./persona";
import { TarjetaDeVideo } from "./tarjeta-de-video";

/** Media › Hoy › Tablero (ticket 588): seis columnas. En una pantalla angosta se desplazan de lado, una a la vez. */
export function Tablero({ columnas, soloRecientes, pedido }: Pick<TableroVista, "columnas" | "soloRecientes"> & { pedido: PedidoDeTablero }) {
  const sola = columnas.length === 1;
  return (
    <div role="group" aria-label="Tablero" className={cn("-mx-1 px-1 pb-2", !sola && "relative flex snap-x gap-3 overflow-x-auto xl:grid xl:grid-cols-6")}>
      {columnas.map(({ id, total, tarjetas }) => (
        <section key={id} aria-label={ETAPAS[id]} className={cn("space-y-2 rounded-xl bg-muted/60 p-2", !sola && "w-[76vw] shrink-0 snap-start self-start sm:w-56 xl:w-auto xl:min-w-0")}>
          <h2 className="flex items-baseline gap-1.5 px-1 text-sm font-medium">
            {ETAPAS[id]} <span className="cifra text-muted-foreground">{num(total)}</span>
            {id === "publicado" && soloRecientes ? <span className="ml-auto text-xs font-normal text-muted-foreground">{DIAS_DE_PUBLICADO} días</span> : null}
          </h2>
          {tarjetas.length > 0 ? (
            <ul className={cn("grid grid-cols-[minmax(0,1fr)] gap-2", sola && "sm:grid-cols-2 lg:grid-cols-3")}>
              {tarjetas.map((tarjeta) => <li key={tarjeta.id}><Tarjeta tarjeta={tarjeta} pedido={pedido} /></li>)}
            </ul>
          ) : null}
          {total > tarjetas.length ? (
            <p className="px-1 text-xs text-muted-foreground">
              Van {num(tarjetas.length)}.{" "}
              <Enlace precarga="nunca" href={id === "guionado" ? hrefDePorGrabar({ creador: pedido.creador }) : hrefDeTablero({ ...pedido, estado: id })} className="text-marca-texto underline underline-offset-4">
                {id === "guionado" ? "Ver los guiones" : "Ver todas"}
              </Enlace>
            </p>
          ) : null}
        </section>
      ))}
    </div>
  );
}

function Tarjeta({ tarjeta: { id, clase, titulo, creadorId, creador, tipo, atrasada, porCorregir }, pedido }: { tarjeta: TarjetaDelTablero; pedido: PedidoDeTablero }) {
  return (
    <TarjetaDeVideo
      tamano="mini"
      titulo={titulo}
      href={clase === "guion" ? hrefDePorGrabar({ creador: creadorId, guion: id }) : hrefDeTablero({ ...pedido, pieza: id })}
      pie={<span className="flex items-center gap-1.5"><InicialDe nombre={creador} /><span className="min-w-0 truncate">{tipo ? <><span className="sr-only">{creador}, </span>{tipo}</> : creador}</span></span>}
      distintivo={porCorregir ? <Badge variant="alerta">Corregir</Badge> : atrasada ? <Badge variant="peligro">Atrasada</Badge> : undefined}
    />
  );
}

/** Todos o uno. Con un solo creador no hay nada que escoger. */
export function ChipsDeCreadores({ creadores, creadorId, hrefDe }: { creadores: { id: string; nombre: string }[]; creadorId: string | null; hrefDe: (creadorId: string | undefined) => string }) {
  if (creadores.length < 2) return null;
  const chip = (activo: boolean) => cn(
    "inline-flex min-h-11 shrink-0 items-center rounded-full border px-3 text-sm transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-9",
    activo ? "border-marca bg-marca-suave font-medium text-marca-texto" : "border-border text-muted-foreground hover:text-foreground",
  );
  return (
    <nav aria-label="Creador" className="flex min-w-0 gap-1.5 overflow-x-auto p-1">
      <Enlace precarga="nunca" scroll={false} href={hrefDe(undefined)} aria-current={creadorId === null ? "true" : undefined} className={chip(creadorId === null)}>Todos</Enlace>
      {creadores.map(({ id, nombre }) => (
        <Enlace key={id} precarga="nunca" scroll={false} href={hrefDe(id)} aria-current={creadorId === id ? "true" : undefined} className={chip(creadorId === id)}><Persona nombre={nombre} className="whitespace-nowrap" /></Enlace>
      ))}
    </nav>
  );
}
