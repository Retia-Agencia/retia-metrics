import { eq } from "drizzle-orm";
import { changeLog, cohorts, skus } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { OrigenOperativo } from "@/lib/crm/rastro";
import { esViolacionExclusion } from "@/lib/db/errores";
import { ErrorDeApp, ErrorDeCampo } from "@/lib/errors";

/**
 * El espejo del ciclo (ADR 0151 punto 2). La ventana de ventas, el inicio de clases y la meta de cupos son de cada
 * SKU; la fila del ciclo (`cohorts`) guarda una copia DERIVADA de ellos para que los lectores de hoy (Hub,
 * proyeccion, semaforo, alertas) sigan dando las mismas cifras hasta la fase 2b del ticket 525.
 *
 * `sincronizarCiclo` es el UNICO escritor de esas cuatro columnas de `cohorts` despues del alta del ciclo (lo vigila
 * `no-restricted-syntax` en eslint.config.mjs). Corre en la misma transaccion que el cambio de SKU que la provoca,
 * asi que el `EXCLUDE` `cohorts_sin_solape_de_ventas` (ADR 0123) protege el PERIODO derivado: si choca, se deshace
 * tambien el SKU.
 */

/** Las cuatro columnas del ciclo que salen de sus SKUs. */
export interface EspejoDelCiclo {
  fechaInicioVentas: string | null;
  fechaCierreVentas: string | null;
  fechaInicioClases: string | null;
  metaCupos: number;
}

/** Lo que el espejo necesita de cada SKU del ciclo (en cualquier estado: activo o inactivo). */
export interface SkuDelCiclo {
  fechaInicioVentas: string | null;
  fechaCierreVentas: string | null;
  fechaInicioClases: string | null;
  metaCupos: number | null;
  cuentaComoCupo: boolean;
}

/** El 400 del choque de periodos: lo comparten el alta del ciclo, la edicion del SKU y la del ciclo. */
export const MENSAJE_CRUCE_DE_PERIODOS =
  "Las fechas de venta se solapan con el periodo de otro ciclo de este programa: el periodo de un ciclo (del primer inicio al último cierre de ventas de sus SKUs) no puede cruzarse con el de otro ciclo. Ajusta las fechas para que no compartan ningún día.";

/**
 * Traduce el 23P01 del `EXCLUDE` al 400 de negocio; cualquier otro error sigue igual. Lo provocan las fechas de venta,
 * así que viaja con el campo `ventana` para que el popup del SKU lo muestre junto a ellas.
 */
export function traducirCruceDePeriodos(error: unknown): unknown {
  return esViolacionExclusion(error) ? new ErrorDeCampo(MENSAJE_CRUCE_DE_PERIODOS, 400, "ventana") : error;
}

function minimo(valores: (string | null)[]): string | null {
  const presentes = valores.filter((valor): valor is string => valor !== null);
  return presentes.length === 0 ? null : presentes.reduce((a, b) => (b < a ? b : a));
}

function maximo(valores: (string | null)[]): string | null {
  const presentes = valores.filter((valor): valor is string => valor !== null);
  return presentes.length === 0 ? null : presentes.reduce((a, b) => (b > a ? b : a));
}

/**
 * El espejo que corresponde a los SKUs de un ciclo. Puro: la regla se lee sin base.
 * - Periodo: del primer inicio al ultimo cierre de los SKUs con ventana completa. Si ninguno la tiene, el periodo
 *   se queda como estaba: un ciclo cerrado sin inicio de ventas (C1) no pierde su cierre (no se borra historia).
 * - Meta de cupos: suma de las metas de los SKUs con cupo (ADR 0151 punto 4), y 0 si ninguno cuenta como cupo: sin
 *   SKUs con cupo el ciclo no persigue cupos. Conservar la meta vieja haria que el Hub midiera contra una meta que
 *   ningun SKU declara. Tras el backfill de 0174 y con el esquema del SKU, todo SKU con cupo tiene meta.
 * - Inicio de clases: el mas temprano de los SKUs, o nulo si ninguno lo declara.
 */
export function espejoDeSkus(actual: EspejoDelCiclo, delCiclo: SkuDelCiclo[]): EspejoDelCiclo {
  const conVentana = delCiclo.filter((sku) => sku.fechaInicioVentas !== null && sku.fechaCierreVentas !== null);
  return {
    fechaInicioVentas: conVentana.length === 0 ? actual.fechaInicioVentas : minimo(conVentana.map((sku) => sku.fechaInicioVentas)),
    fechaCierreVentas: conVentana.length === 0 ? actual.fechaCierreVentas : maximo(conVentana.map((sku) => sku.fechaCierreVentas)),
    fechaInicioClases: minimo(delCiclo.map((sku) => sku.fechaInicioClases)),
    metaCupos: delCiclo.filter((sku) => sku.cuentaComoCupo).reduce((suma, sku) => suma + (sku.metaCupos ?? 0), 0),
  };
}

/**
 * Bloquea la fila del ciclo (`SELECT ... FOR UPDATE`) hasta que termine la transaccion. Devuelve false si no existe.
 *
 * Por que existe: el espejo se calcula leyendo TODOS los SKUs del ciclo. Sin bloqueo, si dos transacciones editan
 * SKUs distintos del mismo ciclo a la vez, cada una ve la foto de antes de la otra y la que confirma de ultima
 * escribe un espejo que ignora el cambio de la primera (por ejemplo, la meta de un SKU que no se suma). Con el
 * bloqueo, la segunda espera a que la primera confirme y, en READ COMMITTED, su siguiente lectura ya ve sus SKUs.
 * Quien cambie lo que alimenta el espejo (crearSku, editarSku) lo toma ANTES de leer o escribir esos
 * SKUs, asi que las ediciones de un mismo ciclo quedan en fila; `sincronizarCiclo` lo toma tambien por si un
 * llamador nuevo lo olvida. Desactivar o reactivar un SKU no lo necesita: el espejo cuenta SKUs en cualquier estado.
 *
 * Sin test de concurrencia: PGlite, la base de los tests, tiene una sola conexion y no puede correr dos
 * transacciones a la vez.
 */
export async function bloquearCiclo(tx: Db, cohortId: string): Promise<boolean> {
  const [fila] = await tx.select({ id: cohorts.id }).from(cohorts).where(eq(cohorts.id, cohortId)).for("update");
  return fila !== undefined;
}

/**
 * Recalcula el espejo del ciclo desde sus SKUs y escribe solo lo que cambio, con su rastro en `change_log`.
 *
 * `sinSkus` es para un ciclo que todavia no tiene ningun SKU (lo creo `crearCohorte` o la siembra de `seed:datos`, que
 * no son puertas de la app): no hay de que derivar, y se guarda lo declarado en el ciclo. Con al menos un SKU se ignora.
 * Desde la fase 4a del ticket 525 solo lo usa `scripts/seed-datos.ts`; la fase 5 decide si se queda.
 */
export async function sincronizarCiclo(
  tx: Db,
  cohortId: string,
  actorId: string | null,
  origen: OrigenOperativo,
  sinSkus?: EspejoDelCiclo,
): Promise<EspejoDelCiclo> {
  // FOR UPDATE antes de leer los SKUs: ver `bloquearCiclo`. Si quien llama ya tomo el bloqueo, aqui no espera.
  const [ciclo] = await tx.select({
    codigo: cohorts.codigo,
    fechaInicioVentas: cohorts.fechaInicioVentas,
    fechaCierreVentas: cohorts.fechaCierreVentas,
    fechaInicioClases: cohorts.fechaInicioClases,
    metaCupos: cohorts.metaCupos,
  }).from(cohorts).where(eq(cohorts.id, cohortId)).for("update");
  if (!ciclo) throw new ErrorDeApp("No existe el ciclo.", 404);
  const actual: EspejoDelCiclo = {
    fechaInicioVentas: ciclo.fechaInicioVentas,
    fechaCierreVentas: ciclo.fechaCierreVentas,
    fechaInicioClases: ciclo.fechaInicioClases,
    metaCupos: ciclo.metaCupos,
  };
  const delCiclo = await tx.select({
    fechaInicioVentas: skus.fechaInicioVentas,
    fechaCierreVentas: skus.fechaCierreVentas,
    fechaInicioClases: skus.fechaInicioClases,
    metaCupos: skus.metaCupos,
    cuentaComoCupo: skus.cuentaComoCupo,
  }).from(skus).where(eq(skus.cohortId, cohortId));
  const nuevo = delCiclo.length === 0 ? (sinSkus ?? actual) : espejoDeSkus(actual, delCiclo);

  const cambiados = (Object.keys(nuevo) as (keyof EspejoDelCiclo)[])
    .filter((campo) => nuevo[campo] !== actual[campo]);
  if (cambiados.length === 0) return actual;

  try {
    await tx.update(cohorts)
      .set(Object.fromEntries(cambiados.map((campo) => [campo, nuevo[campo]])))
      .where(eq(cohorts.id, cohortId));
  } catch (error) {
    throw traducirCruceDePeriodos(error);
  }
  await tx.insert(changeLog).values(cambiados.map((campo) => ({
    tabla: "cohorts",
    registroId: cohortId,
    etiqueta: ciclo.codigo,
    campo,
    valorAnterior: actual[campo] === null ? null : String(actual[campo]),
    valorNuevo: nuevo[campo] === null ? null : String(nuevo[campo]),
    origen,
    userId: actorId,
  })));
  return nuevo;
}
