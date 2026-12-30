"use client";

import { Enlace } from "@/components/enlace";
import { CLASES_DE_TABLERO, ColumnaConScroll, useAbrirEnColumna } from "@/components/layout/columna-con-scroll";
import { useColumnasPaginadas } from "@/components/layout/use-columnas-paginadas";
import { masGrabacionesConfirmadasAccion } from "@/app/(app)/media/grabaciones/acciones";
import { fecha, num } from "@/lib/format";
import type { EstadoDeGrabacion } from "@/lib/media/estado-de-grabacion";
import { hrefDeGrabacion } from "@/lib/media/pestanas";
import type { GrabacionEnLista, GrabacionesVista } from "@/lib/media/tipos-de-grabacion";
import { cn } from "@/lib/utils";
import { Persona } from "./persona";

const COLUMNAS: Record<EstadoDeGrabacion, string> = {
  agendada: "Por grabar",
  falta_carpeta: "Falta el crudo",
  por_confirmar: "Revisar qué se grabó",
  confirmada: "En edición",
};
const idDe = (grabacion: GrabacionEnLista) => grabacion.id;
const ALTO_ESTIMADO_DE_TARJETA = 92;

/** Las grabaciones en sus cuatro columnas. En el celular se pasan de lado, una a la vez. */
export function ColumnasDeGrabaciones({ columnas, creadorId }: Pick<GrabacionesVista, "columnas" | "creadorId">) {
  // Solo «En edición» llega por páginas: las demás traen todas las suyas y no piden más.
  const paginas = useColumnasPaginadas({
    columnas,
    idDe,
    traer: (_clave, offset) => masGrabacionesConfirmadasAccion(creadorId ?? undefined, offset),
    alFallar: "No se pudieron traer más grabaciones.",
  });
  // Lo que falta por hacer va primero; si no hay, la primera que tenga algo.
  const conGrabaciones = columnas.filter(({ cantidad }) => cantidad > 0);
  const primera = conGrabaciones.find(({ clave }) => clave === "falta_carpeta" || clave === "por_confirmar") ?? conGrabaciones[0];
  const tablero = useAbrirEnColumna(primera ? columnas.indexOf(primera) : -1, creadorId);
  return (
    <div ref={tablero} role="group" aria-label="Grabaciones" className={cn(CLASES_DE_TABLERO, "h-[70dvh] flex-none md:h-auto md:flex-1")}>
      {columnas.map((columna) => (
        <ColumnaConScroll
          key={columna.clave}
          {...paginas.de(columna)}
          nombre={COLUMNAS[columna.clave]}
          encabezado={(
            <h2 className="flex items-baseline gap-1.5 text-sm font-medium">
              {COLUMNAS[columna.clave]} <span className="cifra text-muted-foreground">{num(columna.cantidad)}</span>
            </h2>
          )}
          idDe={idDe}
          altoEstimado={ALTO_ESTIMADO_DE_TARJETA}
          renderTarjeta={(grabacion) => <Tarjeta grabacion={grabacion} />}
          textoDeCarga="Cargando más grabaciones…"
          className="bg-muted/60 xl:w-auto xl:min-w-0 xl:flex-1"
        />
      ))}
    </div>
  );
}

function Tarjeta({ grabacion: g }: { grabacion: GrabacionEnLista }) {
  return (
    <Enlace
      precarga="al-pasar"
      href={hrefDeGrabacion(g.id)}
      className="block space-y-1.5 rounded-xl bg-card p-3 text-sm shadow-tarjeta transition-shadow duration-150 outline-none hover:ring-2 hover:ring-marca/40 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <Persona nombre={g.creador} className="font-medium" />
      <span className="block text-muted-foreground">{fecha(g.fecha)} · {cuantos(g)}</span>
      {/* A quién pedírselo. */}
      {g.estado === "falta_carpeta" ? <span className="block text-muted-foreground">{g.audiovisual ? `Graba ${g.audiovisual}` : "Sin nadie asignado"}</span> : null}
    </Enlace>
  );
}

function cuantos({ estado, guiones, grabados }: GrabacionEnLista): string {
  if (guiones === 0) return "sin guiones";
  if (estado === "confirmada") return `${num(grabados)} de ${num(guiones)} ${guiones === 1 ? "grabado" : "grabados"}`;
  return `${num(guiones)} ${guiones === 1 ? "guion" : "guiones"}`;
}
