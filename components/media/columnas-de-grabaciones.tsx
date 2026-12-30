"use client";

import { Enlace } from "@/components/enlace";
import { CLASES_DE_TABLERO, ColumnaConScroll } from "@/components/layout/columna-con-scroll";
import { fecha, num } from "@/lib/format";
import { ESTADOS_DE_GRABACION, type EstadoDeGrabacion } from "@/lib/media/estado-de-grabacion";
import { hrefDeGrabacion } from "@/lib/media/pestanas";
import type { GrabacionEnLista } from "@/lib/media/tipos-de-grabacion";
import { cn } from "@/lib/utils";
import { Persona } from "./persona";

const COLUMNAS: Record<EstadoDeGrabacion, string> = {
  agendada: "Por grabar",
  falta_carpeta: "Falta el crudo",
  por_confirmar: "Revisar cruce",
  confirmada: "En edición",
};
const ALTO_ESTIMADO_DE_TARJETA = 92;

/** Las grabaciones en sus cuatro columnas. En el celular se pasan de lado, una a la vez. */
export function ColumnasDeGrabaciones({ grabaciones, hayMas }: { grabaciones: GrabacionEnLista[]; hayMas: boolean }) {
  return (
    <div role="group" aria-label="Grabaciones" className={cn(CLASES_DE_TABLERO, "h-[70dvh] flex-none md:h-auto md:flex-1")}>
      {ESTADOS_DE_GRABACION.map((estado) => {
        const suyas = grabaciones.filter((grabacion) => grabacion.estado === estado);
        return (
          <ColumnaConScroll
            key={estado}
            nombre={COLUMNAS[estado]}
            encabezado={(
              <h2 className="flex items-baseline gap-1.5 text-sm font-medium">
                {COLUMNAS[estado]} <span className="cifra text-muted-foreground">{num(suyas.length)}</span>
              </h2>
            )}
            tarjetas={suyas}
            idDe={(grabacion) => grabacion.id}
            altoEstimado={ALTO_ESTIMADO_DE_TARJETA}
            renderTarjeta={(grabacion) => <Tarjeta grabacion={grabacion} />}
            pie={estado === "confirmada" && hayMas ? <p className="px-1 pt-2 text-xs text-muted-foreground">El tablero lleva las {num(grabaciones.length)} grabaciones más recientes.</p> : null}
            className="bg-muted/60 xl:w-auto xl:min-w-0 xl:flex-1"
          />
        );
      })}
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
