"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { usd } from "@/lib/format";
import type { ColumnaDelTablero, EtapaDeal, PendienteDeal } from "@/lib/deals/etapas";
import type { ColumnaKanban, OpcionCatalogo, TarjetaDeal } from "@/lib/queries/kanban";
import type { MapaTransiciones } from "./transiciones";
import type { TonoEtapa } from "./etapa-tono";
import { TarjetaDealCard } from "./tarjeta-deal";
import { respuestasHaciaColumna, sinRespuestasDeAbono } from "./pregunta-de-etapa";
import { useResponder, type DealQueResponde } from "./responder-pregunta";
import { DialogoDeshacer } from "./ficha/dialogo-deshacer";

/**
 * El tablero Kanban (ticket 069): columnas por etapa y tarjetas de deal, con arrastre
 * HTML5 nativo (sin dependencia nueva) y, en cada tarjeta, la pregunta de su etapa para
 * celular y teclado.
 *
 * - **Soltar abre la pregunta de la etapa** (ADR 0072 punto 2): con la respuesta que lleva
 *   a esa columna ya elegida (o a escoger, si hay varias), su dialogo pide los datos y
 *   muestra lo que el deal tiene y le falta. Si ninguna respuesta lleva ahí, la tarjeta no
 *   se mueve y se dice por qué. Soltar en una columna de ganado abre el pop-up del abono
 *   (el mismo formulario de la ficha, con el tipo a elegir): a ganado solo se entra con plata (ADR 0037).
 * - **Todo movimiento pasa por la server action `moverDeal`**, que llama `moverEtapa()`:
 *   la reja de verdad está en el servidor. El cliente solo decide el resaltado del
 *   arrastre con la tabla de preguntas (`pregunta-de-etapa.ts`, datos planos).
 * - **Las columnas hacen scroll horizontal**; la página no se desplaza de lado en
 *   celular. `prefers-reduced-motion` se respeta en las tarjetas.
 */

export interface TableroKanbanProps {
  columnas: ColumnaKanban[];
  total: number;
  mapa: MapaTransiciones;
  destinosDeCorreccion: Record<string, { etapa: EtapaDeal; nombre: string }[]>;
  nombreDeEtapa: Record<EtapaDeal, string>;
  /** Las etapas del deal, en el orden del tablero. */
  nombreDeColumna: Record<ColumnaDelTablero, string>;
  nombreDePendiente: Record<PendienteDeal, string>;
  tonoDeColumna: Record<ColumnaDelTablero, TonoEtapa>;
  programaSlug: string;
  cohortesDestino: OpcionCatalogo[];
  motivos: { id: string; nombre: string; tipo: string; pideTexto?: boolean }[];
  plataformas: OpcionCatalogo[];
  /** Inicio de clases de la activa: prellena la fecha limite de Compromiso Verbal de un deal sin ciclo. */
  inicioDeLaCohorteActiva: string | null;
  /** Quien mira, para saber que deals son suyos. Sale de la sesion en el servidor. */
  userId: string;
  /** Administra (gerente o developer, `esAdministrador`): mueve cualquier deal. */
  administra: boolean;
  /** Los deals donde quien mira puede registrar un abono (`puedeRegistrarAbono`, decidido en el servidor). */
  dealsQueRegistranAbono: readonly string[];
  /** El origen de la lista para los enlaces a la ficha (ticket 174). */
  origen: string;
}

function claseDeDestino({ permitido, prohibido, enHover }: { permitido: boolean; prohibido: boolean; enHover: boolean }) {
  return cn(
    permitido && "ring-1 ring-primary/40",
    permitido && enHover && "bg-primary/10 ring-2 ring-primary",
    prohibido && "opacity-40",
    prohibido && enHover && "cursor-not-allowed",
  );
}

export function TableroKanban({
  columnas,
  mapa,
  destinosDeCorreccion,
  nombreDeEtapa,
  nombreDeColumna,
  nombreDePendiente,
  tonoDeColumna,
  programaSlug,
  cohortesDestino,
  motivos,
  plataformas,
  inicioDeLaCohorteActiva,
  userId,
  administra,
  dealsQueRegistranAbono,
  origen,
}: TableroKanbanProps) {
  const registraAbono = new Set(dealsQueRegistranAbono);
  /** Las respuestas de la tarjeta hacia una columna, sin las que llevan a registrar un abono que no puede. */
  function respuestasOfrecibles(tarjeta: TarjetaDeal, desde: ColumnaDelTablero, hacia: ColumnaDelTablero) {
    const todas = respuestasHaciaColumna(tarjeta.etapa, tarjeta.pendiente, tarjeta.tieneCitaVigente, desde, hacia);
    return registraAbono.has(tarjeta.dealId) ? todas : sinRespuestasDeAbono(todas);
  }
  const router = useRouter();
  // La tarjeta que se está arrastrando (para el efecto "levantar") y la columna sobre la
  // que se está soltando (para el resaltado).
  const [levantada, setLevantada] = useState<{ tarjeta: TarjetaDeal; desde: ColumnaDelTablero } | null>(null);
  const arrastrando = levantada?.tarjeta ?? null;
  const [columnaHover, setColumnaHover] = useState<ColumnaDelTablero | null>(null);
  const [corrigiendo, setCorrigiendo] = useState<TarjetaDeal | null>(null);
  const tableroRef = useRef<HTMLDivElement>(null);
  const velocidadRef = useRef(0);
  const animacionRef = useRef<number | null>(null);
  // El servidor ya escribió: se refresca la pantalla actual (router.refresh), NO
  // revalidatePath, que no refresca la ruta que acaba de escribir (AGENTS.md).
  const { elegir, abrirDestino, dialogo } = useResponder(mapa, { cohortesDestino, motivos, plataformas }, nombreDeEtapa, () => router.refresh());

  const detenerAutoScroll = useCallback(() => {
    velocidadRef.current = 0;
    if (animacionRef.current != null) cancelAnimationFrame(animacionRef.current);
    animacionRef.current = null;
  }, []);

  function avanzarAutoScroll() {
    const tablero = tableroRef.current;
    if (!tablero || velocidadRef.current === 0) {
      animacionRef.current = null;
      return;
    }
    tablero.scrollLeft += velocidadRef.current;
    animacionRef.current = requestAnimationFrame(avanzarAutoScroll);
  }

  function actualizarAutoScroll(clientX: number) {
    const tablero = tableroRef.current;
    if (!tablero) return;
    const borde = 80;
    const rect = tablero.getBoundingClientRect();
    const distanciaIzquierda = clientX - rect.left;
    const distanciaDerecha = rect.right - clientX;
    const proximidad = distanciaIzquierda < borde
      ? -(borde - Math.max(0, distanciaIzquierda)) / borde
      : distanciaDerecha < borde
        ? (borde - Math.max(0, distanciaDerecha)) / borde
        : 0;
    velocidadRef.current = proximidad === 0 ? 0 : Math.sign(proximidad) * Math.ceil(Math.abs(proximidad) * 18);
    if (velocidadRef.current === 0) {
      detenerAutoScroll();
    } else if (animacionRef.current == null) {
      animacionRef.current = requestAnimationFrame(avanzarAutoScroll);
    }
  }

  useEffect(() => {
    if (arrastrando == null) detenerAutoScroll();
    return detenerAutoScroll;
  }, [arrastrando, detenerAutoScroll]);

  function dealDe(t: TarjetaDeal): DealQueResponde {
    return {
      dealId: t.dealId,
      etapa: t.etapa,
      pendiente: t.pendiente,
      nombreLead: t.nombreLead ?? t.emailLead,
      rutaDeLaFicha: `/p/${programaSlug}/deals/${t.dealId}`,
      // El inicio del deal (sus SKUs); sin ciclo, el de la activa del programa (la que se le asignara al pagar).
      fechaLimiteSugerida: t.inicioDeClases ?? (t.cohortId ? null : inicioDeLaCohorteActiva),
      saldo: t.saldo,
      moneda: t.moneda,
      tieneCitaVigente: t.tieneCitaVigente,
      llamada: t.llamada,
    };
  }

  function soltarEn(columna: ColumnaDelTablero) {
    detenerAutoScroll();
    const origen = levantada;
    setLevantada(null);
    setColumnaHover(null);
    if (!origen || origen.desde === columna) return;
    const { tarjeta, desde } = origen;
    const respuestas = respuestasOfrecibles(tarjeta, desde, columna);
    if (respuestas.length === 0) {
      if (respuestasHaciaColumna(tarjeta.etapa, tarjeta.pendiente, tarjeta.tieneCitaVigente, desde, columna).length > 0) {
        toast.error("Solo un closer registra el pago de un deal. Pídele que lo registre.");
        return;
      }
      toast.error(`Desde ${nombreDeColumna[desde]} no se pasa a ${nombreDeColumna[columna]}.`);
      return;
    }
    abrirDestino(dealDe(tarjeta), columna, respuestas);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* El conteo "N deals" lo da ahora la línea de estado de la barra de lista (ticket 202). */}

      {/* Scroll horizontal en el tablero; la página nunca se desplaza de lado. */}
      <div
        ref={tableroRef}
        onDragOver={(e) => {
          if (arrastrando) actualizarAutoScroll(e.clientX);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) detenerAutoScroll();
        }}
        onDrop={detenerAutoScroll}
        className="flex min-h-0 flex-1 snap-x snap-mandatory gap-3 overflow-x-auto pb-4 sm:snap-none"
      >
        {columnas.map((columna) => {
          const destinoPermitido =
            levantada != null
            && respuestasOfrecibles(levantada.tarjeta, levantada.desde, columna.clave).length > 0;
          const destinoProhibido = levantada != null && levantada.desde !== columna.clave && !destinoPermitido;
          const tarjetas = columna.tarjetas;

          return (
            <section
              key={columna.clave}
              onDragOver={(e) => {
                if (arrastrando) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = destinoPermitido ? "move" : "none";
                  setColumnaHover(columna.clave);
                }
              }}
              onDragLeave={() => setColumnaHover((c) => (c === columna.clave ? null : c))}
              onDrop={(e) => {
                e.preventDefault();
                soltarEn(columna.clave);
              }}
              className={cn(
                "flex min-h-0 w-[85vw] shrink-0 snap-start flex-col rounded-xl sm:w-72 bg-background/60 p-2 transition-colors duration-150 motion-reduce:transition-none",
                // Como en HubSpot: al levantar una tarjeta reacciona TODO el tablero, no solo
                // la columna bajo el cursor. Las validas se marcan, las prohibidas se apagan,
                // y la que tiene el cursor encima se destaca.
                claseDeDestino({
                  permitido: destinoPermitido,
                  prohibido: destinoProhibido,
                  enHover: columnaHover === columna.clave,
                }),
              )}
              aria-label={nombreDeColumna[columna.clave]}
            >
              <div className="flex shrink-0 items-center justify-between px-1 py-1.5">
                <Badge variant={tonoDeColumna[columna.clave]}>{nombreDeColumna[columna.clave]}</Badge>
                <span className="cifra text-xs text-muted-foreground">{tarjetas.length}</span>
              </div>

              {destinoProhibido && columnaHover === columna.clave ? (
                <p className="px-1 pb-1 text-xs text-muted-foreground">Aquí no se puede soltar</p>
              ) : null}

              <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-1">
                {tarjetas.length === 0 ? (
                  <p className="px-1 py-4 text-center text-xs text-muted-foreground">Sin deals en esta etapa.</p>
                ) : (
                  tarjetas.map((tarjeta) => (
                    <TarjetaDealCard
                      key={tarjeta.dealId}
                      tarjeta={tarjeta}
                      nombreDePendiente={nombreDePendiente}
                      programaSlug={programaSlug}
                      origen={origen}
                      arrastrando={arrastrando?.dealId === tarjeta.dealId}
                      puedeMover={administra || tarjeta.ownerUserId === userId}
                      puedeRegistrarAbono={registraAbono.has(tarjeta.dealId)}
                      onArrastrarInicio={() => setLevantada({ tarjeta, desde: columna.clave })}
                      onArrastrarFin={() => {
                        detenerAutoScroll();
                        setLevantada(null);
                        setColumnaHover(null);
                      }}
                      onElegirRespuesta={(r) => elegir(dealDe(tarjeta), r)}
                      onCorregir={destinosDeCorreccion[tarjeta.dealId]?.length ? () => setCorrigiendo(tarjeta) : undefined}
                    />
                  ))
                )}
              </div>
              <footer className="shrink-0 space-y-1 border-t px-1 pt-2 text-xs text-muted-foreground">
                <div className="flex items-center justify-between gap-2">
                  <span>Potencial</span>
                  <span className="cifra">{usd(columna.potencialUsd)}</span>
                </div>
                {columna.confirmadoUsd != null ? (
                  <div className="flex items-center justify-between gap-2">
                    <span>Recaudado</span>
                    <span className="cifra">{usd(columna.confirmadoUsd)}</span>
                  </div>
                ) : null}
              </footer>
            </section>
          );
        })}
      </div>

      {dialogo}
      {corrigiendo && destinosDeCorreccion[corrigiendo.dealId]?.length ? (
        <DialogoDeshacer
          abierto
          onAbrir={(abierto) => !abierto && setCorrigiendo(null)}
          dealId={corrigiendo.dealId}
          evento={{ tipo: "etapa", id: null, a: destinosDeCorreccion[corrigiendo.dealId][0].etapa }}
          cambios={[{
            etiqueta: "Etapa",
            ahora: nombreDeEtapa[corrigiendo.etapa],
            quedaria: destinosDeCorreccion[corrigiendo.dealId][0].nombre,
          }]}
          destinos={destinosDeCorreccion[corrigiendo.dealId]}
          titulo="Corregir etapa"
        />
      ) : null}
    </div>
  );
}
