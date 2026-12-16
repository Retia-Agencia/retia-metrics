/**
 * Lo que todavía NO tiene ficha en `./registro.ts` (ADR 0120): el trinquete del vocabulario del Hub (ticket 403).
 * `tests/registro-de-metricas.test.ts` exige que cada clave esté cubierta, que ninguna esté en el registro Y aquí,
 * y que el tope sea igual a la longitud de la lista. Migrar un concepto = escribir su ficha y BORRAR su línea (N7).
 * La tabla semanal de Pauta y los objetivos del semáforo ya no tienen pendientes: cada clave apunta a una ficha (abajo).
 */
import type { MetricaObjetivo } from "@/lib/objetivos/metricas";
import type { ClavePautaSemanal } from "@/lib/queries/hechos/pauta-semanal";
import type { ClaveDeConcepto, ClaveDeMetrica } from "@/lib/vocabulario-metricas";

export const PENDIENTES_DE_REGISTRO = [] as const satisfies readonly ClaveDeMetrica[];

/** Baja cuando se migra un concepto; subirlo es una decisión que se ve en el diff. */
export const TOPE_DE_PENDIENTES = 0;

/**
 * Hacia qué concepto va cada clave de la tabla semanal de Pauta y de los objetivos del semáforo. Exhaustivas: agregar una
 * `ClavePautaSemanal` o una `MetricaObjetivo` obliga a decidir su concepto, y el test exige que esté registrado. Desde el
 * 403 F2 todas apuntan a una ficha (ya no hay pendientes propios de estos universos: el trinquete es solo el del Hub).
 */
export const CONCEPTO_DE_PAUTA_SEMANAL: Record<ClavePautaSemanal, ClaveDeConcepto> = {
  agendas: "agendadas",
  ventas: "ventas",
  facturacion: "vendido",
  show_por_cita: "show_por_cita",
  ventas_sobre_llamadas: "ventas_sobre_llamadas",
  ventas_sobre_citas: "ventas_sobre_citas",
  inversion: "inversion",
  inversion_planeada: "inversion_planeada",
  diferencia_plan: "diferencia_plan",
  costo_agenda_crm: "costo_agenda_crm",
  cac: "cac",
  agendas_meta: "agendas_meta",
  costo_agenda_meta: "costo_agenda_meta",
  roas: "roas",
  profit: "profit",
  vendido_cohorte: "vendido_cohorte",
  ventas_cohorte: "ventas_cohorte",
  cpm: "cpm",
  ctr: "ctr",
  llegada_landing: "llegada_landing",
  conversion_landing: "conversion_landing",
  frecuencia: "frecuencia",
};

export const CONCEPTO_DE_OBJETIVO: Record<MetricaObjetivo, ClaveDeConcepto> = {
  cupos: "llevamos",
  agendas: "agendadas",
  conversion_agenda_venta: "cita_a_venta",
  costo_por_agenda: "costo_agenda_meta",
  roas: "roas",
  inversion: "inversion",
  costo_por_venta: "cac",
};
