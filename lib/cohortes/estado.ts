import { getTableColumns, sql, type SQL } from "drizzle-orm";
import { cohorts } from "@/lib/db/schema";
import { inicioClasesDelCicloSql, metaCuposDelCicloSql, metaLeadsDiaDelProgramaSql } from "@/lib/cohortes/del-sku";

export type EstadoCohorte = "futuro" | "activo" | "cerrado";

export interface VentanaDeCohorte {
  fechaInicioVentas: string | null;
  fechaCierreVentas: string | null;
}

/**
 * Estado de negocio de una cohorte en un dia de Bogota (ADR 0137, punto 5). Sin ventana completa
 * (falta inicio o cierre) es futura "por definir" y nunca vende (ticket 227).
 */
export function estadoDeCohorte(c: VentanaDeCohorte, hoy: string): EstadoCohorte {
  if (c.fechaInicioVentas === null || c.fechaCierreVentas === null || hoy < c.fechaInicioVentas) return "futuro";
  if (hoy > c.fechaCierreVentas) return "cerrado";
  return "activo";
}

/** Gemela SQL de `estadoDeCohorte`; `hoy` siempre es un dia ISO de Bogota. */
export function estadoDeCohorteSql(hoy: string): SQL<EstadoCohorte> {
  return sql<EstadoCohorte>`case
    when ${cohorts.fechaInicioVentas} is null or ${cohorts.fechaCierreVentas} is null
      or ${hoy} < ${cohorts.fechaInicioVentas} then 'futuro'
    when ${hoy} > ${cohorts.fechaCierreVentas} then 'cerrado'
    else 'activo'
  end`;
}

/**
 * Seleccion completa para lectores que conservan la forma historica con `estado`. La meta de cupos, el inicio de
 * clases y la meta de leads por dia ya no se leen de la fila del ciclo (ADR 0151, 525 fase 2b): con el mismo nombre,
 * salen de sus SKUs y del programa (`lib/cohortes/del-sku.ts`), asi que todo lector de esta seleccion ve el valor nuevo.
 */
export function columnasCohorteConEstado(hoy: string) {
  return {
    ...getTableColumns(cohorts),
    metaCupos: metaCuposDelCicloSql(),
    fechaInicioClases: inicioClasesDelCicloSql(),
    metaLeadsDia: metaLeadsDiaDelProgramaSql(),
    estado: estadoDeCohorteSql(hoy),
  };
}

/** Las columnas de `columnasCohorteConEstado` que no son de la fila del ciclo: salen de sus SKUs, del programa o del dia. */
type Derivadas = Omit<ReturnType<typeof columnasCohorteConEstado>, keyof typeof cohorts.$inferSelect>;

/**
 * Una fila leida con `columnasCohorteConEstado`: la del ciclo mas la meta de cupos, el inicio de clases, la meta de
 * leads y el estado, con el tipo que declara cada expresion (sale de la seleccion, no se copia a mano).
 */
export type CohorteConEstado = typeof cohorts.$inferSelect & {
  [K in keyof Derivadas]: Derivadas[K] extends SQL<infer Valor> ? Valor : never;
};
