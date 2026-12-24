import { and, eq, gte, isNotNull, isNull, lt, or, type SQL } from "drizzle-orm";
import { piezas } from "@/lib/db/schema";

/**
 * UNA respuesta a "¿en que estado esta esta pieza?" (ticket 321). El estado se DERIVA, no se
 * guarda: publicada si tiene `publicada_en`; si no, siempre visible si es permanente; si no,
 * atrasada o programada segun su fecha contra hoy (Bogota, `hoyEnBogota()`).
 *
 * Dos lugares la necesitan y no pueden discrepar: la insignia de cada fila (`estadoDePieza`, en
 * memoria) y el filtro de la lista (`condicionDeEstado`, en SQL). `tests/lista-de-piezas.test.ts`
 * compara las dos contra las mismas filas.
 *
 * `estadoDePieza` y `condicionDeEstado` sirven a la pantalla actual; la del ticket 333 las reemplaza por `estadoPorHechos` (ADR 0164).
 */
export const ESTADOS_DE_PIEZA = ["programada", "atrasada", "publicada", "fija"] as const;
export type EstadoDePieza = (typeof ESTADOS_DE_PIEZA)[number];

export function esEstadoDePieza(valor: unknown): valor is EstadoDePieza {
  return typeof valor === "string" && (ESTADOS_DE_PIEZA as readonly string[]).includes(valor);
}

export const ESTADOS_POR_HECHOS = ["grabado", "enviado", "editado", "aprobado", "publicado"] as const;
export type EstadoPorHechos = (typeof ESTADOS_POR_HECHOS)[number];

export interface HechosDePieza {
  crudoUrl: string | null;
  enviadaEn: Date | null;
  editadaEn: Date | null;
  aprobadaEn: Date | null;
  publicadaEn: Date | null;
}

/** Gana el hecho más avanzado, sin exigir los anteriores (no toda pieza pasa por todos). `null`: aún sin hechos. */
export function estadoPorHechos(hechos: HechosDePieza): EstadoPorHechos | null {
  if (hechos.publicadaEn !== null) return "publicado";
  if (hechos.aprobadaEn !== null) return "aprobado";
  if (hechos.editadaEn !== null) return "editado";
  if (hechos.enviadaEn !== null) return "enviado";
  return hechos.crudoUrl !== null ? "grabado" : null;
}

/** Alerta, no estado: su fecha ya pasó, no está publicada y no es permanente. */
export function estaAtrasada(
  p: { publicadaEn: Date | null; permanente: boolean; fechaPublicacion: string | null },
  hoy: string,
): boolean {
  return p.publicadaEn === null && !p.permanente && p.fechaPublicacion !== null && p.fechaPublicacion < hoy;
}

export function estadoDePieza(
  p: { publicadaEn: Date | null; permanente: boolean; fechaPublicacion: string | null },
  hoy: string,
): EstadoDePieza {
  if (p.publicadaEn !== null) return "publicada";
  if (p.permanente) return "fija";
  return estaAtrasada(p, hoy) ? "atrasada" : "programada";
}

export function condicionDeEstado(estado: EstadoDePieza, hoy: string): SQL | undefined {
  switch (estado) {
    case "publicada":
      return isNotNull(piezas.publicadaEn);
    case "fija":
      return and(isNull(piezas.publicadaEn), eq(piezas.permanente, true));
    case "atrasada":
      return and(isNull(piezas.publicadaEn), eq(piezas.permanente, false), lt(piezas.fechaPublicacion, hoy));
    case "programada":
      return and(isNull(piezas.publicadaEn), eq(piezas.permanente, false), or(isNull(piezas.fechaPublicacion), gte(piezas.fechaPublicacion, hoy)));
  }
}
