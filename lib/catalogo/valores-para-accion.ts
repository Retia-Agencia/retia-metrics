import { createHash } from "node:crypto";
import { and, asc, eq, gte, lte, sql } from "drizzle-orm";
import { cohorts, cuentasPublicitarias, planInversion, programs, recursos } from "@/lib/db/schema";
import { textoDeBitacora } from "@/lib/db/texto-de-bitacora";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import type { FilaCatalogo } from "./molde";
import { definicionDeCatalogo } from "./valores-de-catalogo";

/**
 * Lecturas de valores de catálogo, recursos, notas de cohorte y tramos del plan de inversión para las acciones del MCP
 * (ticket 532): el estado que se muestra antes de confirmar y la huella que detecta un cambio entre la vista previa y
 * el sí. Vive aquí y no en `lib/mcp/` porque el guardián del MCP prohíbe el SQL fuera de token, sesión, bitácora y
 * vistas previas.
 */

const huella = (estado: unknown) => createHash("sha256").update(textoDeBitacora(estado) ?? "null").digest("hex");

// ───────────────────────────────────────────── valores de catálogo

/** Una fila de un catálogo por id (activa o no), o null. Con `bloquear` queda tomada hasta el final de la transacción. */
export async function leerValorDeCatalogoParaAccion(db: Db, slug: string, id: string, bloquear = false) {
  const fila = await definicionDeCatalogo(slug).fabrica(db).leer(id, bloquear ? { bloquear: true } : undefined);
  return fila ?? null;
}

/** Como lo lee la pantalla de catálogos: el nombre, si está activo y cada propiedad con su etiqueta en español. */
export function resumenDeValorDeCatalogo(slug: string, fila: FilaCatalogo): Record<string, unknown> {
  const def = definicionDeCatalogo(slug);
  const resumen: Record<string, unknown> = { nombre: fila.nombre, activo: fila.activo };
  for (const { campo, etiqueta } of def.camposBooleanos) resumen[etiqueta] = fila[campo] === true;
  for (const { campo, etiqueta, opciones } of def.camposOpciones) {
    resumen[etiqueta] = opciones.find((opcion) => opcion.valor === fila[campo])?.etiqueta ?? fila[campo] ?? null;
  }
  return resumen;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * El valor del catálogo que la persona nombra: por su id o por su nombre (sin importar mayúsculas). Ninguna lectura del MCP
 * lista ids de catálogos, así que se pide por lo que la pantalla muestra. Un mismo nombre puede vivir en dos listas (motivos),
 * y entonces el error dice cuáles son con su id para elegir.
 */
export async function resolverValorDeCatalogoParaAccion(db: Db, slug: string, valor: string, bloquear = false) {
  const filas = await definicionDeCatalogo(slug).fabrica(db).listar();
  const texto = valor.trim();
  const porId = UUID.test(texto) ? filas.filter((fila) => fila.id === texto.toLowerCase()) : [];
  const coinciden = porId.length ? porId : filas.filter((fila) => String(fila.nombre).trim().toLowerCase() === texto.toLowerCase());
  if (coinciden.length === 0) throw new ErrorDeApp("No existe ese valor en el catálogo.", 404);
  if (coinciden.length > 1) {
    const opciones = coinciden.map((fila) => `«${String(fila.nombre)}» ${JSON.stringify(resumenDeValorDeCatalogo(slug, fila))} id ${fila.id}`).join("; ");
    throw new ErrorDeApp(`Hay más de un valor con ese nombre; repite la petición con el id del que quieres. Opciones: ${opciones}.`, 409);
  }
  return bloquear ? (await leerValorDeCatalogoParaAccion(db, slug, coinciden[0].id, true)) ?? coinciden[0] : coinciden[0];
}

/** La huella de un valor es su fila; sin valor (no existe o es ambiguo) no hay huella. */
export async function huellaDeValorDeCatalogo(db: Db, slug: string, valor: string, bloquear?: true): Promise<string | null> {
  try {
    return huella(await resolverValorDeCatalogoParaAccion(db, slug, valor, bloquear === true));
  } catch (error) {
    if (error instanceof ErrorDeApp) return null;
    throw error;
  }
}

/** Agregar no tiene valor previo: la huella es el catálogo entero (ids, nombres y estado), para ver un alta concurrente. */
export async function huellaDelCatalogo(db: Db, slug: string): Promise<string> {
  const filas = await definicionDeCatalogo(slug).fabrica(db).listar();
  return huella(filas.map((fila) => ({ id: fila.id, nombre: fila.nombre, activo: fila.activo })).sort((a, b) => a.id.localeCompare(b.id)));
}

// ───────────────────────────────────────────── recursos del programa

/**
 * El recurso ACTIVO y vigente del programa con ese título (sin importar mayúsculas): el índice único `recursos_vigente_idx`
 * garantiza que es uno solo. Ninguna lectura del MCP lista ids de recursos, así que se pide por el título que la pantalla muestra.
 */
export async function leerRecursoPorTituloParaAccion(db: Db, programId: string, titulo: string, bloquear = false) {
  const consulta = db.select().from(recursos).where(and(
    eq(recursos.programId, programId),
    eq(recursos.vigente, true),
    eq(recursos.activo, true),
    sql`lower(${recursos.titulo}) = lower(${titulo.trim()})`,
  ));
  const [fila] = bloquear ? await consulta.for("update") : await consulta;
  return fila ?? null;
}

/** Como lo lee la pantalla de recursos: el título, el enlace y si es la versión vigente. */
export function resumenDeRecurso(fila: { titulo: string; url: string; vigente: boolean; activo: boolean }) {
  return { titulo: fila.titulo, url: fila.url, vigente: fila.vigente, activo: fila.activo };
}

export async function huellaDeRecurso(db: Db, programId: string, titulo: string, bloquear?: true): Promise<string | null> {
  const fila = await leerRecursoPorTituloParaAccion(db, programId, titulo, bloquear === true);
  if (!fila) return null;
  // Con la fila también las versiones que la encadenan: reemplazar o borrar dependen de ellas.
  const consulta = db.select({ id: recursos.id, reemplazaA: recursos.reemplazaA }).from(recursos).where(eq(recursos.reemplazaA, fila.id));
  const encadenadas = bloquear ? await consulta.for("update") : await consulta;
  return huella({ fila, encadenadas: encadenadas.sort((a, b) => a.id.localeCompare(b.id)) });
}

/** Crear no tiene recurso previo: la huella es el programa y los títulos vigentes que ya tiene, para ver un alta concurrente. */
export async function huellaDeProgramaParaCrearRecurso(db: Db, programId: string, bloquear?: true): Promise<string | null> {
  const consulta = db.select({ id: programs.id }).from(programs).where(eq(programs.id, programId));
  const [programa] = bloquear ? await consulta.for("update") : await consulta;
  if (!programa) return null;
  const existentes = await db.select({ titulo: recursos.titulo }).from(recursos)
    .where(and(eq(recursos.programId, programId), eq(recursos.vigente, true), eq(recursos.activo, true)));
  return huella(existentes.map((fila) => fila.titulo).sort());
}

// ───────────────────────────────────────────── notas de cohorte

export async function leerNotasDeCohorteParaAccion(db: Db, id: string, bloquear = false) {
  const consulta = db.select({ id: cohorts.id, programId: cohorts.programId, codigo: cohorts.codigo, notas: cohorts.notas })
    .from(cohorts).where(eq(cohorts.id, id));
  const [fila] = bloquear ? await consulta.for("update") : await consulta;
  return fila ?? null;
}

export async function huellaDeNotasDeCohorte(db: Db, id: string, bloquear?: true): Promise<string | null> {
  const fila = await leerNotasDeCohorteParaAccion(db, id, bloquear === true);
  return fila ? huella(fila) : null;
}

// ───────────────────────────────────────────── tramos del plan de inversión diario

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
    monto_diario: `${Number(fila.montoDiario)} ${fila.moneda}`,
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
  return huella({ cuenta: cuentaDelPrograma, tramos });
}
