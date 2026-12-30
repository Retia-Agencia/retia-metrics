"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";

/** Una columna como la manda el servidor: su primera página y cuántas tarjetas tiene en total. */
export interface PrimeraPagina<T, K extends string> {
  clave: K;
  tarjetas: T[];
  cantidad: number;
}

/** La página siguiente de una columna. `extra` es lo que quien la use necesite junto a las tarjetas (en Deals, sus permisos). */
export type PaginaSiguiente<T, E> =
  | { ok: true; tarjetas: T[]; siguienteOffset: number; hayMas: boolean; extra: E }
  | { ok: false; error: string };

export type EstadoDeCarga = "listo" | "cargando" | "error";

/** Lo que una columna trajo al bajar, después de su primera página. */
interface MasDeColumna<T, E> {
  tarjetas: T[];
  extras: E[];
  siguienteOffset: number;
  hayMas: boolean;
  estado: EstadoDeCarga;
}

interface Cargado<T, K extends string, E> {
  de: unknown;
  porColumna: Partial<Record<K, MasDeColumna<T, E>>>;
}

/**
 * Las columnas de un tablero que llegan por páginas: guarda lo traído al bajar y pide la siguiente, una a la vez por columna.
 *
 * `lote` ata lo traído a lo que lo originó: cuando cambia, se descarta y se vuelve a la primera página. Por defecto son las
 * `columnas`, así que cualquier refresco lo descarta (`router.refresh()` tras mover, otro filtro).
 */
export function useColumnasPaginadas<T, K extends string, E = undefined>({ columnas, lote = columnas, idDe, traer, alFallar }: {
  columnas: readonly PrimeraPagina<T, K>[];
  lote?: unknown;
  idDe: (tarjeta: T) => string;
  traer: (clave: K, offset: number) => Promise<PaginaSiguiente<T, E>>;
  /** El aviso cuando ni siquiera hubo respuesta. */
  alFallar: string;
}) {
  const [guardado, setCargado] = useState<Cargado<T, K, E> | null>(null);
  const cargado = guardado?.de === lote ? guardado : null;
  // Se borra y no solo se ignora: si vuelve un lote igual (otro filtro y de regreso), lo de antes pudo quedar a medio cargar.
  if (guardado && !cargado) setCargado(null);
  const loteVigente = useRef(lote);
  const enVuelo = useRef(new Map<K, symbol>());
  // De layout: corre antes del efecto con que la columna pide más. Al revés, ese pedido choca con el del lote viejo y no se repite.
  useLayoutEffect(() => {
    loteVigente.current = lote;
    enVuelo.current.clear();
  }, [lote]);

  /** Cambia lo traído de una columna, solo si el lote sigue siendo el que la pidió. */
  function cambiar(columna: PrimeraPagina<T, K>, cambio: (actual: MasDeColumna<T, E>) => MasDeColumna<T, E>) {
    if (loteVigente.current !== lote) return;
    setCargado((previo) => {
      const vigente: Cargado<T, K, E> = previo && previo.de === lote ? previo : { de: lote, porColumna: {} };
      const actual = vigente.porColumna[columna.clave]
        ?? { tarjetas: [], extras: [], siguienteOffset: columna.tarjetas.length, hayMas: columna.tarjetas.length < columna.cantidad, estado: "listo" };
      return { ...vigente, porColumna: { ...vigente.porColumna, [columna.clave]: cambio(actual) } };
    });
  }

  async function cargarMas(columna: PrimeraPagina<T, K>) {
    const { clave } = columna;
    if (enVuelo.current.has(clave)) return;
    const pedido = Symbol(clave);
    enVuelo.current.set(clave, pedido);
    cambiar(columna, (actual) => ({ ...actual, estado: "cargando" }));
    try {
      const r = await traer(clave, cargado?.porColumna[clave]?.siguienteOffset ?? columna.tarjetas.length);
      if (!r.ok) {
        toast.error(r.error);
        cambiar(columna, (actual) => ({ ...actual, estado: "error" }));
        return;
      }
      cambiar(columna, (actual) => ({
        tarjetas: [...actual.tarjetas, ...r.tarjetas],
        extras: [...actual.extras, r.extra],
        siguienteOffset: r.siguienteOffset,
        hayMas: r.hayMas,
        estado: "listo",
      }));
    } catch {
      toast.error(alFallar);
      cambiar(columna, (actual) => ({ ...actual, estado: "error" }));
    } finally {
      if (enVuelo.current.get(clave) === pedido) enVuelo.current.delete(clave);
    }
  }

  return {
    /** Lo que `ColumnaConScroll` necesita de cada columna. */
    de(columna: PrimeraPagina<T, K>) {
      const mas = cargado?.porColumna[columna.clave];
      return {
        // Si el tablero cambió entre páginas, una tarjeta puede repetirse: se muestra una vez.
        tarjetas: mas ? sinRepetir([...columna.tarjetas, ...mas.tarjetas], idDe) : columna.tarjetas,
        hayMas: mas ? mas.hayMas : columna.tarjetas.length < columna.cantidad,
        estado: mas?.estado ?? ("listo" as const),
        alCargarMas: () => void cargarMas(columna),
      };
    },
    /** El `extra` de cada página traída. */
    extras: cargado ? Object.values<MasDeColumna<T, E> | undefined>(cargado.porColumna).flatMap((mas) => mas?.extras ?? []) : [],
  };
}

function sinRepetir<T>(tarjetas: T[], idDe: (tarjeta: T) => string): T[] {
  const vistas = new Set<string>();
  return tarjetas.filter((tarjeta) => {
    const id = idDe(tarjeta);
    return !vistas.has(id) && vistas.add(id);
  });
}
