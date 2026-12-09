import { and, asc, eq, gte, lte } from "drizzle-orm";
import { cuentasPublicitarias, planInversion } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { monto } from "@/lib/format";
import { huellaDeEstado } from "@/lib/mcp/acciones/huella";

/**
 * Lecturas de los tramos del plan de inversión diario para las acciones del MCP (ticket 532): el estado que se muestra antes de confirmar y la huella que detecta un
 * cambio entre la vista previa y el sí. Vive aquí y no en `lib/mcp/` porque el guardián del MCP prohíbe el SQL fuera de
 * token, sesión, bitácora y vistas previas.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * La cuenta de Meta del programa que la persona nombra: por su nombre (sin importar mayúsculas) o por su id. Ninguna
 * lectura del MCP lista ids de cuentas, así que se pide por lo que la pantalla de Pauta muestra. El programa es frontera:
 * una cuenta de otro programa responde igual que una que no existe, y el error ofrece las del programa.
 */
export async function resolverCuentaDelProgramaParaAccion(db: Db, programId: string, valor: string) {
  const cuentas = await db.select({ id: cuentasPublicitarias.id, nombre: cuentasPublicitarias.nombre, moneda: cuentasPublicitarias.moneda })
    .from(cuentasPublicitarias).where(eq(cuentasPublicitarias.programId, programId));
  const texto = valor.trim();
  const porId = UUID.test(texto) ? cuentas.filter((cuenta) => cuenta.id === texto.toLowerCase()) : [];
  const coinciden = porId.length ? porId : cuentas.filter((cuenta) => cuenta.nombre.trim().toLowerCase() === texto.toLowerCase());
  if (coinciden.length === 1) return coinciden[0];
  const nombres = cuentas.map((cuenta) => cuenta.nombre).sort().join(", ");
  if (coinciden.length > 1) throw new ErrorDeApp(`Hay más de una cuenta de Meta con ese nombre en el programa; usa su id. Cuentas: ${nombres}.`, 409);
  throw new ErrorDeApp(`No existe esa cuenta de Meta en el programa.${nombres ? ` Cuentas del programa: ${nombres}.` : " El programa no tiene cuentas de Meta."}`, 404);
}

/** El tramo ACTIVO de la cuenta que cubre ese día. Los activos de una cuenta no se cruzan (EXCLUDE de la base): hay uno o ninguno. */
export async function leerTramoDelDiaParaAccion(db: Db, cuentaId: string, dia: string, bloquear = false) {
  const consulta = db.select({
    id: planInversion.id,
    programId: planInversion.programId,
    cuentaId: planInversion.cuentaId,
    cuenta: cuentasPublicitarias.nombre,
    desde: planInversion.desde,
    hasta: planInversion.hasta,
    montoDiario: planInversion.montoDiario,
    moneda: planInversion.moneda,
    activo: planInversion.activo,
  }).from(planInversion)
    .innerJoin(cuentasPublicitarias, eq(cuentasPublicitarias.id, planInversion.cuentaId))
    .where(and(
      eq(planInversion.cuentaId, cuentaId),
      eq(planInversion.activo, true),
      lte(planInversion.desde, dia),
      gte(planInversion.hasta, dia),
    ));
  const [fila] = bloquear ? await consulta.for("update", { of: planInversion }) : await consulta;
  return fila ?? null;
}

/** Como lo lee la tabla de Pauta: el rango, el monto diario con su moneda (nunca convertida) y la cuenta. */
export function resumenDeTramo(fila: { cuenta: string; desde: string; hasta: string; montoDiario: string | number; moneda: string }) {
  return {
    cuenta: fila.cuenta,
    desde: fila.desde,
    hasta: fila.hasta,
    monto_diario: monto(Number(fila.montoDiario), fila.moneda),
  };
}

/**
 * La huella del plan es la de TODOS los tramos de la cuenta: un tramo nuevo o editado se rechaza si se cruza con otro de la
 * misma cuenta, así que cualquier cambio en ellos invalida la vista previa. Null si la cuenta no existe en el programa.
 */
export async function huellaDePlanParaAccion(db: Db, programId: string, cuenta: string, bloquear?: true): Promise<string | null> {
  let cuentaDelPrograma;
  try {
    cuentaDelPrograma = await resolverCuentaDelProgramaParaAccion(db, programId, cuenta);
  } catch (error) {
    if (error instanceof ErrorDeApp) return null;
    throw error;
  }
  const consulta = db.select().from(planInversion).where(eq(planInversion.cuentaId, cuentaDelPrograma.id)).orderBy(asc(planInversion.id));
  const tramos = bloquear ? await consulta.for("update") : await consulta;
  return huellaDeEstado({ cuenta: cuentaDelPrograma, tramos });
}
