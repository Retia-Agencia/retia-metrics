import { and, eq, isNotNull, isNull, lt, sql, type SQL } from "drizzle-orm";
import { piezas } from "@/lib/db/schema";
import type { ClaseDeContenido } from "./semana";

/**
 * UNA respuesta a "¿en qué estado está esta pieza?" (ADR 0164): no se guarda ni se escoge, sale de sus hechos. La insignia
 * (`estadoDePieza`, en memoria), el filtro de la lista (`condicionDeEstado`) y las columnas del Tablero (`estadoDePiezaSql`) leen la misma tabla de hechos, y
 * `tests/lista-de-piezas.test.ts` las compara contra las mismas filas. «Atrasada» no es un estado: es una alerta aparte.
 */
export const ESTADOS_DE_PIEZA = ["grabado", "enviado", "editado", "aprobado", "publicado"] as const;
export type EstadoDePieza = (typeof ESTADOS_DE_PIEZA)[number];

export function esEstadoDePieza(valor: unknown): valor is EstadoDePieza {
  return typeof valor === "string" && (ESTADOS_DE_PIEZA as readonly string[]).includes(valor);
}

export interface HechosDePieza {
  crudoUrl: string | null;
  enviadaEn: Date | null;
  editadaEn: Date | null;
  aprobadaEn: Date | null;
  publicadaEn: Date | null;
}

/** El hecho que prueba cada estado, del más avanzado al menos: gana el primero que exista, sin exigir los anteriores. */
const HECHOS = [
  ["publicado", "publicadaEn"],
  ["aprobado", "aprobadaEn"],
  ["editado", "editadaEn"],
  ["enviado", "enviadaEn"],
  ["grabado", "crudoUrl"],
] as const satisfies readonly (readonly [EstadoDePieza, keyof HechosDePieza])[];

/** `null`: aún sin hechos. */
export function estadoDePieza(hechos: HechosDePieza): EstadoDePieza | null {
  return HECHOS.find(([, hecho]) => hechos[hecho] !== null)?.[0] ?? null;
}

export type LoQueSigue = "grabar" | "enviar" | "entregar" | "aprobar" | "publicar";

/** La acción que sigue para una pieza. Lo que no pasa por un editor no se graba, ni se envía, ni se entrega: solo se publica. */
export function loQueSigue(estado: EstadoDePieza | null, clase: ClaseDeContenido): LoQueSigue | null {
  switch (estado) {
    case "publicado": return null;
    case "aprobado": return "publicar";
    case "editado": return "aprobar";
    case "enviado": return "entregar";
    case "grabado": return clase === "se_edita" ? "enviar" : "publicar";
    case null: return clase === "se_edita" ? "grabar" : "publicar";
  }
}

/** Los pasos que sí pasaron: una pieza puede publicarse sin haber pasado por edición. */
export function pasosCumplidos(hechos: HechosDePieza): EstadoDePieza[] {
  return HECHOS.filter(([, hecho]) => hechos[hecho] !== null).map(([estado]) => estado);
}

export function condicionDeEstado(estado: EstadoDePieza): SQL | undefined {
  const posicion = HECHOS.findIndex(([candidato]) => candidato === estado);
  return and(isNotNull(piezas[HECHOS[posicion][1]]), ...HECHOS.slice(0, posicion).map(([, hecho]) => isNull(piezas[hecho])));
}

/** `estadoDePieza` en SQL, para agrupar y paginar en la base. Con más de una tabla en la consulta: sola, drizzle no nombra la tabla. */
export function estadoDePiezaSql(): SQL<EstadoDePieza | null> {
  return sql`case ${sql.join(HECHOS.map(([estado, hecho]) => sql`when ${isNotNull(piezas[hecho])} then ${sql.raw(`'${estado}'`)}`), sql` `)} end`;
}

/** Alerta: su fecha ya pasó, no está publicada y no es permanente. `hoy` es el de Bogotá (`hoyEnBogota()`). */
export function estaAtrasada(
  p: { publicadaEn: Date | null; permanente: boolean; fechaPublicacion: string | null },
  hoy: string,
): boolean {
  return p.publicadaEn === null && !p.permanente && p.fechaPublicacion !== null && p.fechaPublicacion < hoy;
}

export function condicionDeAtrasada(hoy: string): SQL | undefined {
  return and(isNull(piezas.publicadaEn), eq(piezas.permanente, false), lt(piezas.fechaPublicacion, hoy));
}
