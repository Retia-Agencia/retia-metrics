"use client";

import { useCallback, useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { defaultRangeExtractor, useVirtualizer, type Range } from "@tanstack/react-virtual";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { usd } from "@/lib/format";
import type { ColumnaDelTablero, EtapaDeal, PendienteDeal, VistaDelTablero } from "@/lib/deals/etapas";
import type { ColumnaPaginada, OpcionCatalogo, TarjetaDeal } from "@/lib/queries/kanban";
import { masTarjetasDeColumnaAccion } from "@/app/(app)/p/[programa]/deals/acciones";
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
 * - **Cada columna llega por páginas y se virtualiza** (9-dic): el servidor manda la primera página de cada
 *   columna con su cantidad y sus cifras completas; al bajar cerca del final de lo cargado se pide la siguiente
 *   (`masTarjetasDeColumnaAccion`). Lo cargado queda en memoria, pero solo se montan las tarjetas visibles y
 *   tres de margen arriba y abajo: el tablero entero eran ~2.200 tarjetas montadas a la vez.
 */

type Destinos = Record<string, { etapa: EtapaDeal; nombre: string }[]>;

export interface TableroKanbanProps {
  columnas: ColumnaPaginada[];
  total: number;
  mapa: MapaTransiciones;
  destinosDeCorreccion: Destinos;
  nombreDeEtapa: Record<EtapaDeal, string>;
  /** Las etapas del deal, en el orden del tablero. */
  nombreDeColumna: Record<ColumnaDelTablero, string>;
  nombreDePendiente: Record<PendienteDeal, string>;
  tonoDeColumna: Record<ColumnaDelTablero, TonoEtapa>;
  programaSlug: string;
  /** La query string de la pantalla: la acción que trae más tarjetas la vuelve a leer y validar en el servidor. */
  busqueda: string;
  /** La vista que la página resolvió: la acción baja por esta, aunque otra pestaña cambie la recordada. */
  vista: VistaDelTablero;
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

/** Lo que una columna trajo al bajar, después de su primera página. */
interface MasDeColumna {
  tarjetas: TarjetaDeal[];
  siguienteOffset: number;
  hayMas: boolean;
  estado: "listo" | "cargando" | "error";
}

/** Lo traído al bajar, atado a las columnas del servidor que lo originaron. */
interface Cargado {
  /** Si el servidor manda otras columnas (`router.refresh()` tras mover, otro filtro), lo traído se descarta. */
  de: ColumnaPaginada[];
  porColumna: Partial<Record<ColumnaDelTablero, MasDeColumna>>;
  registranAbono: string[];
  destinos: Destinos;
}

/** Cuántas tarjetas antes del final de lo cargado se pide la página siguiente. */
const ANTICIPO_DE_CARGA = 5;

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
  busqueda,
  vista,
  cohortesDestino,
  motivos,
  plataformas,
  inicioDeLaCohorteActiva,
  userId,
  administra,
  dealsQueRegistranAbono,
  origen,
}: TableroKanbanProps) {
  const [cargadoGuardado, setCargado] = useState<Cargado | null>(null);
  // Lo traído vale solo para las columnas que lo pidieron: tras un refresh se vuelve a la primera página.
  const cargado = cargadoGuardado?.de === columnas ? cargadoGuardado : null;
  const columnasVigentes = useRef(columnas);
  const enVuelo = useRef(new Map<ColumnaDelTablero, symbol>());
  useEffect(() => {
    columnasVigentes.current = columnas;
    enVuelo.current.clear();
  }, [columnas]);

  const registraAbono = new Set([...dealsQueRegistranAbono, ...(cargado?.registranAbono ?? [])]);
  const destinos: Destinos = cargado ? { ...destinosDeCorreccion, ...cargado.destinos } : destinosDeCorreccion;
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

  /** Las tarjetas de la columna: la primera página del servidor y lo traído al bajar. */
  function tarjetasDe(columna: ColumnaPaginada): TarjetaDeal[] {
    const mas = cargado?.porColumna[columna.clave];
    return mas ? [...columna.tarjetas, ...mas.tarjetas] : columna.tarjetas;
  }

  /** Cambia lo traído de una columna, solo si el servidor no mandó otras columnas mientras tanto. */
  function cambiarColumna(base: ColumnaPaginada[], columna: ColumnaPaginada, cambio: (actual: MasDeColumna) => MasDeColumna, permisos?: { registranAbono: string[]; destinos: Destinos }) {
    if (columnasVigentes.current !== base) return;
    setCargado((previo) => {
      const vigente: Cargado = previo?.de === base ? previo : { de: base, porColumna: {}, registranAbono: [], destinos: {} };
      const actual = vigente.porColumna[columna.clave]
        ?? { tarjetas: [], siguienteOffset: columna.tarjetas.length, hayMas: columna.tarjetas.length < columna.cantidad, estado: "listo" };
      return {
        ...vigente,
        porColumna: { ...vigente.porColumna, [columna.clave]: cambio(actual) },
        registranAbono: permisos ? [...vigente.registranAbono, ...permisos.registranAbono] : vigente.registranAbono,
        destinos: permisos ? { ...vigente.destinos, ...permisos.destinos } : vigente.destinos,
      };
    });
  }

  async function cargarMas(columna: ColumnaPaginada) {
    if (enVuelo.current.has(columna.clave)) return;
    const pedido = Symbol(columna.clave);
    enVuelo.current.set(columna.clave, pedido);
    const base = columnas;
    const offset = cargado?.porColumna[columna.clave]?.siguienteOffset ?? columna.tarjetas.length;
    cambiarColumna(base, columna, (actual) => ({ ...actual, estado: "cargando" }));
    try {
      const r = await masTarjetasDeColumnaAccion({ programaSlug, busqueda, vista, columna: columna.clave, offset });
      if (!r.ok) {
        toast.error(r.error);
        cambiarColumna(base, columna, (actual) => ({ ...actual, estado: "error" }));
        return;
      }
      cambiarColumna(base, columna, (actual) => {
        // Si el tablero cambió entre páginas, una tarjeta puede repetirse: se muestra una vez.
        const yaEstan = new Set([...columna.tarjetas, ...actual.tarjetas].map((t) => t.dealId));
        return {
          tarjetas: [...actual.tarjetas, ...r.tarjetas.filter((t) => !yaEstan.has(t.dealId))],
          siguienteOffset: r.siguienteOffset,
          hayMas: r.hayMas,
          estado: "listo",
        };
      }, { registranAbono: r.dealsQueRegistranAbono, destinos: r.destinosDeCorreccion });
    } catch {
      toast.error("No se pudieron traer más deals.");
      cambiarColumna(base, columna, (actual) => ({ ...actual, estado: "error" }));
    } finally {
      if (enVuelo.current.get(columna.clave) === pedido) enVuelo.current.delete(columna.clave);
    }
  }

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
          const tarjetas = tarjetasDe(columna);
          const mas = cargado?.porColumna[columna.clave];

          return (
            <ColumnaDelKanban
              key={columna.clave}
              columna={columna}
              tarjetas={tarjetas}
              hayMas={mas ? mas.hayMas : columna.tarjetas.length < columna.cantidad}
              estado={mas?.estado ?? "listo"}
              onCargarMas={() => void cargarMas(columna)}
              nombre={nombreDeColumna[columna.clave]}
              tono={tonoDeColumna[columna.clave]}
              destinoPermitido={destinoPermitido}
              destinoProhibido={destinoProhibido}
              enHover={columnaHover === columna.clave}
              indiceFijo={levantada?.desde === columna.clave
                ? tarjetas.findIndex((t) => t.dealId === levantada.tarjeta.dealId)
                : -1}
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
              renderTarjeta={(tarjeta) => (
                <TarjetaDealCard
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
                  onCorregir={destinos[tarjeta.dealId]?.length ? () => setCorrigiendo(tarjeta) : undefined}
                />
              )}
            />
          );
        })}
      </div>

      {dialogo}
      {corrigiendo && destinos[corrigiendo.dealId]?.length ? (
        <DialogoDeshacer
          abierto
          onAbrir={(abierto) => !abierto && setCorrigiendo(null)}
          dealId={corrigiendo.dealId}
          evento={{ tipo: "etapa", id: null, a: destinos[corrigiendo.dealId][0].etapa }}
          cambios={[{
            etiqueta: "Etapa",
            ahora: nombreDeEtapa[corrigiendo.etapa],
            quedaria: destinos[corrigiendo.dealId][0].nombre,
          }]}
          destinos={destinos[corrigiendo.dealId]}
          titulo="Corregir etapa"
        />
      ) : null}
    </div>
  );
}

interface ColumnaDelKanbanProps {
  columna: ColumnaPaginada;
  /** Todo lo cargado de la columna (primera página y lo traído al bajar), en orden. */
  tarjetas: TarjetaDeal[];
  hayMas: boolean;
  estado: MasDeColumna["estado"];
  onCargarMas: () => void;
  nombre: string;
  tono: TonoEtapa;
  destinoPermitido: boolean;
  destinoProhibido: boolean;
  enHover: boolean;
  /** La tarjeta que se arrastra desde esta columna (-1 si ninguna): sigue montada aunque salga de la vista. */
  indiceFijo: number;
  onDragOver: (e: DragEvent<HTMLElement>) => void;
  onDragLeave: () => void;
  onDrop: (e: DragEvent<HTMLElement>) => void;
  renderTarjeta: (tarjeta: TarjetaDeal) => ReactNode;
}

/** Alto estimado de una tarjeta antes de medirla; `measureElement` lo corrige con el real. */
const ALTO_ESTIMADO_DE_TARJETA = 112;
/** El espacio entre tarjetas (`gap-2`) y el margen de arriba y abajo de la lista (`p-1`), en px. */
const SEPARACION_ENTRE_TARJETAS = 8;
const MARGEN_DE_LA_LISTA = 4;

/**
 * Una columna del Kanban con su lista virtualizada: solo las tarjetas visibles más tres de margen arriba y
 * abajo están en el DOM. La sección sigue siendo la zona de soltar (también vacía o con pocas tarjetas) y
 * conserva su nombre accesible; cada tarjeta montada conserva su menú de teclado.
 */
function ColumnaDelKanban({
  columna,
  tarjetas,
  hayMas,
  estado,
  onCargarMas,
  nombre,
  tono,
  destinoPermitido,
  destinoProhibido,
  enHover,
  indiceFijo,
  onDragOver,
  onDragLeave,
  onDrop,
  renderTarjeta,
}: ColumnaDelKanbanProps) {
  const listaRef = useRef<HTMLDivElement>(null);
  // Arrastrar es HTML5 nativo: si la tarjeta de origen se desmonta a medio arrastre, el navegador no avisa el fin.
  const rangeExtractor = useCallback((rango: Range) => {
    const indices = defaultRangeExtractor(rango);
    if (indiceFijo < 0 || indices.includes(indiceFijo)) return indices;
    return [...indices, indiceFijo].sort((a, b) => a - b);
  }, [indiceFijo]);
  const filas = tarjetas.length + (hayMas ? 1 : 0);
  // El repo no usa React Compiler (next.config.ts): nada memoiza este componente, así que el aviso no aplica.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizador = useVirtualizer({
    count: filas,
    getScrollElement: () => listaRef.current,
    estimateSize: () => ALTO_ESTIMADO_DE_TARJETA,
    overscan: 3,
    gap: SEPARACION_ENTRE_TARJETAS,
    paddingStart: MARGEN_DE_LA_LISTA,
    paddingEnd: MARGEN_DE_LA_LISTA,
    getItemKey: (indice) => tarjetas[indice]?.dealId ?? "mas",
    rangeExtractor,
  });
  const visibles = virtualizador.getVirtualItems();
  const ultimoVisible = visibles.length > 0 ? visibles[visibles.length - 1]!.index : -1;

  // Cerca del final de lo cargado se pide la página siguiente, una sola vez (la guarda de "en vuelo" vive arriba).
  useEffect(() => {
    if (hayMas && estado === "listo" && ultimoVisible >= tarjetas.length - ANTICIPO_DE_CARGA) onCargarMas();
  }, [hayMas, estado, ultimoVisible, tarjetas.length, onCargarMas]);

  return (
    <section
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={cn(
        "flex min-h-0 w-[85vw] shrink-0 snap-start flex-col rounded-xl sm:w-72 bg-background/60 p-2 transition-colors duration-150 motion-reduce:transition-none",
        // Como en HubSpot: al levantar una tarjeta reacciona TODO el tablero, no solo
        // la columna bajo el cursor. Las validas se marcan, las prohibidas se apagan,
        // y la que tiene el cursor encima se destaca.
        claseDeDestino({ permitido: destinoPermitido, prohibido: destinoProhibido, enHover }),
      )}
      aria-label={nombre}
    >
      <div className="flex shrink-0 items-center justify-between px-1 py-1.5">
        <Badge variant={tono}>{nombre}</Badge>
        {/* La cantidad de la columna entera con los filtros, no la de las tarjetas cargadas. */}
        <span className="cifra text-xs text-muted-foreground">{columna.cantidad}</span>
      </div>

      {destinoProhibido && enHover ? (
        <p className="px-1 pb-1 text-xs text-muted-foreground">Aquí no se puede soltar</p>
      ) : null}

      <div ref={listaRef} className="min-h-0 flex-1 overflow-y-auto px-1">
        {filas === 0 ? (
          <p className="px-1 py-5 text-center text-xs text-muted-foreground">Sin deals en esta etapa.</p>
        ) : (
          <div className="relative w-full" style={{ height: virtualizador.getTotalSize() }}>
            {visibles.map((fila) => {
              const tarjeta = tarjetas[fila.index];
              return (
                <div
                  key={fila.key}
                  data-index={fila.index}
                  ref={virtualizador.measureElement}
                  className="absolute top-0 left-0 w-full"
                  style={{ transform: `translateY(${fila.start}px)` }}
                >
                  {tarjeta ? renderTarjeta(tarjeta) : estado === "error" ? (
                    <div className="flex items-center justify-between gap-2 px-1 py-2 text-xs text-muted-foreground">
                      <span>No se pudieron traer más.</span>
                      <Button variant="outline" size="sm" onClick={onCargarMas}>Reintentar</Button>
                    </div>
                  ) : (
                    <p role="status" className="px-1 py-2 text-center text-xs text-muted-foreground">Cargando más deals…</p>
                  )}
                </div>
              );
            })}
          </div>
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
}
