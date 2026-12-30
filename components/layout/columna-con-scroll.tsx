"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, type HTMLAttributes, type ReactNode } from "react";
import { defaultRangeExtractor, useVirtualizer, type Range } from "@tanstack/react-virtual";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { EstadoDeCarga } from "./use-columnas-paginadas";

/** Cuántas tarjetas antes del final de lo cargado se pide la página siguiente. */
const ANTICIPO_DE_CARGA = 5;
/** El espacio entre tarjetas (`gap-2`) y el margen de arriba y abajo de la lista (`p-1`), en px. */
const SEPARACION_ENTRE_TARJETAS = 8;
const MARGEN_DE_LA_LISTA = 4;
/** Donde el tablero muestra una columna a la vez: el revés de `sm`. */
const UNA_COLUMNA = "(max-width: 639px)";

/**
 * El marco de un tablero: las columnas se desplazan de lado aquí dentro y la página no. Va en una pantalla `fija`, que le da el
 * alto; en el celular lo pone quien lo usa.
 */
export const CLASES_DE_TABLERO = "flex min-h-0 flex-1 snap-x snap-mandatory gap-3 overflow-x-auto pb-4 sm:snap-none";

/**
 * El `ref` de un tablero que abre con la columna `indice` a la vista en el celular, donde cabe una sola y la primera puede venir
 * vacía. Se mueve al abrir y cuando cambia `alCambiar` (el filtro), no cada vez que cambian las tarjetas. Con -1 se queda donde está.
 */
export function useAbrirEnColumna(indice: number, alCambiar: string | null) {
  const tablero = useRef<HTMLDivElement>(null);
  const abierto = useRef<string | null | undefined>(undefined);
  useLayoutEffect(() => {
    if (abierto.current === alCambiar) return;
    abierto.current = alCambiar;
    const columna = tablero.current?.children[indice];
    if (!tablero.current || !columna || !window.matchMedia(UNA_COLUMNA).matches) return;
    tablero.current.scrollLeft += columna.getBoundingClientRect().left - tablero.current.getBoundingClientRect().left;
  }, [indice, alCambiar]);
  return tablero;
}

/**
 * Una columna de un tablero con su lista virtualizada: el encabezado y el pie quedan quietos, la lista tiene su propio scroll y
 * solo las tarjetas visibles más tres de margen arriba y abajo están en el DOM. Cerca del final pide más con `alCargarMas`
 * (`useColumnasPaginadas`); una columna que llega completa no pasa `hayMas`, `estado` ni `alCargarMas`.
 */
export function ColumnaConScroll<T>({
  nombre,
  encabezado,
  aviso,
  pie,
  vacio,
  tarjetas,
  idDe,
  renderTarjeta,
  altoEstimado,
  hayMas = false,
  estado = "listo",
  alCargarMas,
  textoDeCarga = "Cargando más…",
  indiceFijo = -1,
  className,
  ...seccion
}: {
  nombre: string;
  encabezado: ReactNode;
  /** Entre el encabezado y la lista. */
  aviso?: ReactNode;
  pie?: ReactNode;
  /** Lo que se lee cuando no hay ninguna. Sin él, la cuenta del encabezado lo dice. */
  vacio?: string;
  /** Todo lo cargado de la columna, en orden. */
  tarjetas: T[];
  idDe: (tarjeta: T) => string;
  renderTarjeta: (tarjeta: T) => ReactNode;
  /** En px, antes de medir la tarjeta de verdad. */
  altoEstimado: number;
  hayMas?: boolean;
  estado?: EstadoDeCarga;
  alCargarMas?: () => void;
  textoDeCarga?: string;
  /** Una tarjeta que sigue montada aunque salga de la vista: la que se arrastra. -1, ninguna. */
  indiceFijo?: number;
} & Omit<HTMLAttributes<HTMLElement>, "children" | "aria-label">) {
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
    estimateSize: () => altoEstimado,
    overscan: 3,
    gap: SEPARACION_ENTRE_TARJETAS,
    paddingStart: MARGEN_DE_LA_LISTA,
    paddingEnd: MARGEN_DE_LA_LISTA,
    getItemKey: (indice) => (indice < tarjetas.length ? idDe(tarjetas[indice]!) : "mas"),
    rangeExtractor,
  });
  const visibles = virtualizador.getVirtualItems();
  const ultimoVisible = visibles.length > 0 ? visibles[visibles.length - 1]!.index : -1;

  // Se pide una sola vez: la guarda de «en vuelo» vive en `useColumnasPaginadas`.
  useEffect(() => {
    if (hayMas && estado === "listo" && ultimoVisible >= tarjetas.length - ANTICIPO_DE_CARGA) alCargarMas?.();
  }, [hayMas, estado, ultimoVisible, tarjetas.length, alCargarMas]);

  return (
    <section {...seccion} aria-label={nombre} className={cn("flex min-h-0 w-[85vw] shrink-0 snap-start flex-col rounded-xl p-2 sm:w-72", className)}>
      <div className="flex shrink-0 items-center justify-between px-1 py-1.5">{encabezado}</div>
      {aviso}
      <div ref={listaRef} className="min-h-0 flex-1 overflow-y-auto px-1">
        {filas === 0 ? (
          vacio ? <p className="px-1 py-5 text-center text-xs text-muted-foreground">{vacio}</p> : null
        ) : (
          <div className="relative w-full" style={{ height: virtualizador.getTotalSize() }}>
            {visibles.map((fila) => (
              <div
                key={fila.key}
                data-index={fila.index}
                ref={virtualizador.measureElement}
                className="absolute top-0 left-0 w-full"
                style={{ transform: `translateY(${fila.start}px)` }}
              >
                {fila.index < tarjetas.length ? renderTarjeta(tarjetas[fila.index]!) : estado === "error" ? (
                  <div className="flex items-center justify-between gap-2 px-1 py-2 text-xs text-muted-foreground">
                    <span>No se pudieron traer más.</span>
                    <Button variant="outline" size="sm" onClick={alCargarMas}>Reintentar</Button>
                  </div>
                ) : (
                  <p role="status" className="px-1 py-2 text-center text-xs text-muted-foreground">{textoDeCarga}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      {pie}
    </section>
  );
}
