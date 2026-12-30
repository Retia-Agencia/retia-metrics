"use client";

import { masDelTableroAccion } from "@/app/(app)/media/acciones";
import { CLASES_DE_TABLERO, ColumnaConScroll, useAbrirEnColumna } from "@/components/layout/columna-con-scroll";
import { useColumnasPaginadas } from "@/components/layout/use-columnas-paginadas";
import { Badge } from "@/components/ui/badge";
import { num } from "@/lib/format";
import type { ColumnaDelTablero, TableroVista, TarjetaDelTablero } from "@/lib/media/cargar-tablero";
import { hrefDePorGrabar, hrefDeTablero, type PedidoDeTablero } from "@/lib/media/pestanas";
import { cn } from "@/lib/utils";
import { ETAPAS } from "./estado-de-pieza";
import { InicialDe } from "./persona";
import { TarjetaDeVideo } from "./tarjeta-de-video";

const idDeTarjeta = (tarjeta: TarjetaDelTablero) => tarjeta.id;

/**
 * Media › Hoy › Tablero (ticket 588): seis columnas, cada una con su propio scroll y sus páginas, como en Deals. En una pantalla
 * angosta se desplazan de lado, una a la vez.
 */
export function Tablero({ columnas, diasDePublicado, pedido }: Pick<TableroVista, "columnas" | "diasDePublicado"> & { pedido: PedidoDeTablero }) {
  const paginas = useColumnasPaginadas<TarjetaDelTablero, ColumnaDelTablero>({
    columnas,
    // Abrir o cerrar una pieza vuelve a pedir la pantalla con las mismas tarjetas: lo ya traído y el scroll se quedan.
    lote: JSON.stringify([pedido, columnas.map(({ cantidad, huella }) => [cantidad, huella])]),
    idDe: idDeTarjeta,
    alFallar: "No se pudieron traer más videos.",
    traer: (columna, offset) => masDelTableroAccion({ pedido, columna, offset }),
  });
  const sola = columnas.length === 1;
  // Sin la pieza: abrirla o cerrarla no mueve el tablero.
  const tablero = useAbrirEnColumna(columnas.findIndex(({ cantidad }) => cantidad > 0), hrefDeTablero({ ...pedido, pieza: undefined }));
  return (
    // En el celular la pantalla no tiene alto fijo: lo que queda debajo del encabezado y los filtros.
    <div ref={tablero} role="group" aria-label="Tablero" className={cn(CLASES_DE_TABLERO, "max-md:h-[calc(100dvh-26rem)] max-md:min-h-72 max-md:flex-none")}>
      {columnas.map((columna) => (
        <ColumnaConScroll
          key={columna.clave}
          {...paginas.de(columna)}
          idDe={idDeTarjeta}
          nombre={ETAPAS[columna.clave]}
          altoEstimado={76}
          textoDeCarga="Cargando más videos…"
          className={cn("bg-muted/60", sola ? "w-full sm:w-full sm:max-w-xl" : "sm:w-56 xl:w-auto xl:min-w-0 xl:flex-1")}
          encabezado={(
            <>
              <h2 className="flex items-baseline gap-1.5 text-sm font-medium">
                {ETAPAS[columna.clave]} <span className="cifra text-muted-foreground">{num(columna.cantidad)}</span>
              </h2>
              {columna.clave === "publicado" && diasDePublicado ? <span className="text-xs text-muted-foreground">{diasDePublicado} días</span> : null}
            </>
          )}
          renderTarjeta={(tarjeta) => <Tarjeta tarjeta={tarjeta} pedido={pedido} />}
        />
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
