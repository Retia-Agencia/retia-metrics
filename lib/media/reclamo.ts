import { isNull, lt, or, type Column } from "drizzle-orm";

/** Más de lo que vive una función: un reclamo vencido es de alguien que ya no va a escribir. */
export const VENCE_EL_RECLAMO_MS = 6 * 60_000;

/** Nadie lo tiene, o quien lo tenía ya no va a volver. Qué se toma primero, qué se reintenta y cómo se suelta es de cada cola. */
export const sinReclamo = (reclamadoEn: Column, ahora: Date) => or(isNull(reclamadoEn), lt(reclamadoEn, new Date(ahora.getTime() - VENCE_EL_RECLAMO_MS)));
