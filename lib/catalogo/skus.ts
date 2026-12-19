import { and, asc, desc, eq, min } from "drizzle-orm";
import { z } from "zod";
import { changeLog, cohorts, programs, skus, users } from "@/lib/db/schema";
import { esViolacionUnica } from "@/lib/db/errores";
import { TOPE_VALOR_DE_LINEA_USD } from "@/lib/db/limites-de-dinero";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp, ErrorDeCampo } from "@/lib/errors";
import { normalizando as normalizandoZod } from "@/lib/errors-zod";
import type { OrigenOperativo } from "@/lib/crm/rastro";
import { normalizarProducto } from "./normalizar-producto";
import { codigoDeSku } from "./codigo-de-sku";
import { heredarUmbrales, type HerenciaDeUmbrales } from "./objetivos";
import { bloquearCiclo, sincronizarCiclo, traducirCruceDePeriodos } from "./ciclo";
export { codigoDeSku } from "./codigo-de-sku";

const esquemaId = z.string().uuid("El identificador no es válido.");

const monto = (etiqueta: string) =>
  z.string().trim().regex(/^\d+(\.\d{1,2})?$/, `${etiqueta} debe ser un monto (por ejemplo 797 o 797.00).`)
    .refine((texto) => Number(texto) <= TOPE_VALOR_DE_LINEA_USD, `${etiqueta} no puede pasar de USD ${TOPE_VALOR_DE_LINEA_USD.toFixed(2)}.`);

/** El porcentaje de comisión en puntos (15 = 15 %): lo valida igual el SKU que lo fija y la corrección de una línea ya congelada. */
export const porcentajeDeComision = z.coerce.number()
  .min(0, "La comisión debe estar entre 0 y 100.")
  .max(100, "La comisión debe estar entre 0 y 100.")
  .refine((valor) => /^\d+(\.\d{1,2})?$/.test(String(valor)), "La comisión debe tener máximo dos decimales.");

/** Un día que existe en el calendario (AAAA-MM-DD). Lo comparten la pantalla, el esquema del SKU y el MCP. */
const esDiaReal = (valor: string) => z.iso.date().safeParse(valor).success;
const mensajeDeFecha = (etiqueta: string) => `${etiqueta} debe ser un día que exista, con formato AAAA-MM-DD.`;
export const fechaDeCalendario = (etiqueta: string) => z.string().trim().refine(esDiaReal, mensajeDeFecha(etiqueta));

/** Día de calendario que también acepta "" (vaciar la fecha); lo usan la pantalla y el MCP al editar. */
export const fechaDeCalendarioOVacia = (etiqueta: string) =>
  z.string().trim().refine((valor) => valor === "" || esDiaReal(valor), mensajeDeFecha(etiqueta));

/** Fecha opcional; vacía ("") o ausente es nula. El esquema es completo: quien edita manda lo que conserva. */
const fechaOpcional = (etiqueta: string) =>
  fechaDeCalendarioOVacia(etiqueta)
    .nullable()
    .optional()
    .transform((valor) => (valor === undefined || valor === "" ? null : valor));

/** Meta de cupos opcional; vacía o ausente es nula (sin `z.coerce`, que volvería un nulo en 0). */
const metaDeCupos = z.union([z.number(), z.string()]).nullable().optional()
  .transform((valor, ctx) => {
    if (valor === undefined || valor === null || valor.toString().trim() === "") return null;
    const numero = Number(valor);
    if (!Number.isInteger(numero)) {
      ctx.addIssue({ code: "custom", message: "La meta de cupos debe ser un número entero." });
      return z.NEVER;
    }
    if (numero < 0) {
      ctx.addIssue({ code: "custom", message: "La meta de cupos no puede ser negativa." });
      return z.NEVER;
    }
    return numero;
  });

/**
 * Única validación compartida por el alta, la edición, la pantalla y el MCP. Cada SKU declara su ventana de ventas,
 * su inicio de clases y, si cuenta como cupo, su meta (ADR 0151 punto 1): con cupo, ventana y meta son
 * obligatorias; sin cupo, la meta no existe y la ventana es opcional (sin ella se vende mientras esté activo).
 */
export const esquemaSku = z.object({
  programId: z.string().uuid("Programa inválido."),
  nombre: z.string().trim().min(1, "El nombre es obligatorio.").max(80, "Máximo 80 caracteres."),
  cohorteN: z.coerce.number().int("La cohorte debe ser un entero.").min(1, "La cohorte debe ser al menos 1."),
  precioListaUsd: monto("El precio de lista"),
  comisionPorcentaje: porcentajeDeComision,
  cuentaComoCupo: z.boolean().default(false),
  predeterminado: z.boolean().default(false),
  fechaInicioVentas: fechaOpcional("La fecha de inicio de ventas"),
  fechaCierreVentas: fechaOpcional("La fecha de cierre de ventas"),
  fechaInicioClases: fechaOpcional("La fecha de inicio de clases"),
  metaCupos: metaDeCupos,
}).superRefine((sku, ctx) => {
  const problema = (campo: string, message: string) => ctx.addIssue({ code: "custom", path: [campo], message });
  if (sku.cuentaComoCupo) {
    if (sku.fechaInicioVentas === null) problema("fechaInicioVentas", "Un SKU que cuenta como cupo necesita su inicio de ventas.");
    if (sku.fechaCierreVentas === null) problema("fechaCierreVentas", "Un SKU que cuenta como cupo necesita su cierre de ventas.");
    if (sku.metaCupos === null) problema("metaCupos", "Un SKU que cuenta como cupo necesita su meta de cupos.");
  } else {
    if (sku.metaCupos !== null) problema("metaCupos", "Un SKU que no cuenta como cupo no lleva meta de cupos: sus ventas no ocupan un cupo.");
    if ((sku.fechaInicioVentas === null) !== (sku.fechaCierreVentas === null)) {
      problema("fechaCierreVentas", "La ventana de ventas lleva inicio y cierre, o ninguno de los dos.");
    }
  }
  if (sku.fechaInicioVentas !== null && sku.fechaCierreVentas !== null && sku.fechaCierreVentas < sku.fechaInicioVentas) {
    problema("fechaCierreVentas", "El cierre de ventas no puede ser anterior al inicio de ventas.");
  }
});

export type EntradaSku = z.input<typeof esquemaSku>;
type SkuValidado = z.output<typeof esquemaSku>;

function idValido(id: string): string {
  const parsed = esquemaId.safeParse(id);
  if (!parsed.success) throw new ErrorDeApp(parsed.error.issues[0]?.message ?? "Identificador inválido.", 400);
  return parsed.data;
}

function aTexto(valor: unknown): string | null {
  return valor === null || valor === undefined ? null : String(valor);
}

function decimal(valor: string | number): string {
  return Number(valor).toFixed(2);
}

async function normalizando<T>(fn: () => Promise<T>): Promise<T> {
  return normalizandoZod(async () => {
    try {
      return await fn();
    } catch (error) {
      if (error instanceof ErrorDeApp) throw error;
      throw traducirCruceDePeriodos(error);
    }
  });
}

function rastroDeAlta(tabla: "skus" | "cohorts", registroId: string, etiqueta: string, actorId: string, valores: Record<string, unknown>, origen: OrigenOperativo = "app") {
  return Object.entries(valores).map(([campo, valor]) => ({
    tabla,
    registroId,
    etiqueta,
    campo,
    valorAnterior: null,
    valorNuevo: aTexto(valor),
    origen,
    userId: actorId,
  }));
}

async function insertarSku(tx: Db, actorId: string, datos: SkuValidado, programaSlug: string, cohortId: string, origen: OrigenOperativo) {
  const id = crypto.randomUUID();
  const slug = normalizarProducto(datos.nombre);
  const codigo = codigoDeSku(programaSlug, datos.nombre, datos.cohorteN);
  const valores = {
    programId: datos.programId,
    nombre: datos.nombre,
    slug,
    cohortId,
    codigo,
    precioListaUsd: decimal(datos.precioListaUsd),
    comisionPorcentaje: decimal(datos.comisionPorcentaje),
    cuentaComoCupo: datos.cuentaComoCupo,
    predeterminado: datos.predeterminado,
    fechaInicioVentas: datos.fechaInicioVentas,
    fechaCierreVentas: datos.fechaCierreVentas,
    fechaInicioClases: datos.fechaInicioClases,
    metaCupos: datos.metaCupos,
  };
  try {
    const [creado] = await tx.insert(skus).values({ id, ...valores }).returning();
    await tx.insert(changeLog).values(rastroDeAlta("skus", id, codigo, actorId, valores, origen));
    return creado;
  } catch (error) {
    if (esViolacionUnica(error)) {
      throw new ErrorDeCampo(`Ya existe ese SKU en la cohorte C${datos.cohorteN}.`, 400, "nombre");
    }
    throw error;
  }
}

export async function crearSku(db: Db, actorId: string, input: EntradaSku, origen: OrigenOperativo = "app") {
  return normalizando(async () => {
    const datos = esquemaSku.parse(input);
    return db.transaction(async (txBase) => {
      const tx = txBase as Db;
      const [programa] = await tx.select({ slug: programs.slug })
        .from(programs).where(eq(programs.id, datos.programId));
      if (!programa) throw new ErrorDeApp("No existe el programa.", 404);
      const codigoCohorte = `C${datos.cohorteN}`;
      let herencia: HerenciaDeUmbrales | null = null;
      // FOR UPDATE: un SKU nuevo en un ciclo existente cambia su periodo; ver `bloquearCiclo`. Un ciclo nuevo lo crea
      // esta transaccion y nadie mas lo ve hasta que confirme (dos altas del mismo ciclo chocan en su indice unico).
      let [cohorte] = await tx.select().from(cohorts).where(and(
        eq(cohorts.programId, datos.programId), eq(cohorts.codigo, codigoCohorte),
      )).for("update");
      if (!cohorte) {
        if (!datos.cuentaComoCupo) {
          throw new ErrorDeCampo(`La cohorte ${codigoCohorte} es nueva: nace con un SKU que cuenta como cupo.`, 400, "cuentaComoCupo");
        }
        // El esquema ya exigió ventana y meta a un SKU con cupo. El ciclo nace con el periodo de ese SKU; la meta y el
        // inicio de clases se quedan en el SKU y la meta de leads en el programa (ADR 0151 puntos 1 y 5).
        const cohortId = crypto.randomUUID();
        const valoresCohorte = {
          programId: datos.programId,
          codigo: codigoCohorte,
          fechaInicioVentas: datos.fechaInicioVentas,
          fechaCierreVentas: datos.fechaCierreVentas,
        };
        [cohorte] = await tx.insert(cohorts).values({ id: cohortId, ...valoresCohorte }).returning();
        await tx.insert(changeLog).values(rastroDeAlta("cohorts", cohortId, codigoCohorte, actorId, valoresCohorte, origen));
        const [actor] = await tx.select({ rol: users.rol }).from(users).where(eq(users.id, actorId));
        if (!actor) throw new ErrorDeApp("No existe el usuario que crea el SKU.", 404);
        herencia = await heredarUmbrales(tx, { id: actorId, rol: actor.rol }, {
          programId: datos.programId,
          cohortIdNuevo: cohortId,
          inicioVentasNuevo: datos.fechaInicioVentas as string,
        });
      }
      const creado = await insertarSku(tx, actorId, datos, programa.slug, cohorte.id, origen);
      await sincronizarCiclo(tx, cohorte.id, actorId, origen);
      return { ...creado, herencia };
    });
  });
}

async function leerSkuConContexto(db: Db, id: string) {
  const [fila] = await db.select({ sku: skus, codigoCohorte: cohorts.codigo, programSlug: programs.slug })
    .from(skus)
    .innerJoin(cohorts, eq(cohorts.id, skus.cohortId))
    .innerJoin(programs, eq(programs.id, skus.programId))
    .where(eq(skus.id, id));
  return fila;
}

type CamposDeSku = Partial<Omit<typeof skus.$inferInsert, "id" | "programId" | "cohortId" | "activo" | "createdAt" | "updatedAt">>;

/**
 * Escribe en un SKU solo los campos que cambian, con su rastro en `change_log`. No toca el espejo del ciclo: quien
 * la llama corre `sincronizarCiclo` al terminar (una vez por ciclo, no por SKU).
 */
async function actualizarSkuConRastro(
  tx: Db,
  actual: typeof skus.$inferSelect,
  valores: CamposDeSku,
  actorId: string,
  origen: OrigenOperativo,
) {
  const cambiados = Object.entries(valores).filter(([campo, valor]) =>
    valor !== undefined && aTexto((actual as Record<string, unknown>)[campo]) !== aTexto(valor));
  if (cambiados.length === 0) return;
  const etiqueta = valores.codigo ?? actual.codigo;
  await tx.update(skus).set(Object.fromEntries(cambiados)).where(eq(skus.id, actual.id));
  await tx.insert(changeLog).values(cambiados.map(([campo, valor]) => ({
    tabla: "skus",
    registroId: actual.id,
    etiqueta,
    campo,
    valorAnterior: aTexto((actual as Record<string, unknown>)[campo]),
    valorNuevo: aTexto(valor),
    origen,
    userId: actorId,
  })));
}

export async function editarSku(db: Db, actorId: string, id: string, input: EntradaSku, origen: OrigenOperativo = "app") {
  return normalizando(async () => {
    const objetivoId = idValido(id);
    const datos = esquemaSku.parse(input);
    return db.transaction(async (txBase) => {
      const tx = txBase as Db;
      // El ciclo de un SKU no cambia nunca: se lee sin bloqueo, se bloquea el ciclo (ver `bloquearCiclo`) y solo
      // entonces se lee el SKU que alimenta el espejo, para que dos ediciones del mismo ciclo queden en fila.
      const [delSku] = await tx.select({ cohortId: skus.cohortId }).from(skus).where(eq(skus.id, objetivoId));
      if (!delSku) throw new ErrorDeApp("No existe un SKU con ese id.", 404);
      await bloquearCiclo(tx, delSku.cohortId);
      const actual = await leerSkuConContexto(tx, objetivoId);
      if (!actual) throw new ErrorDeApp("No existe un SKU con ese id.", 404);
      const coincidencia = /^C(\d+)$/.exec(actual.codigoCohorte);
      if (!coincidencia) throw new Error(`La cohorte ${actual.codigoCohorte} no tiene un número válido.`);
      const n = Number(coincidencia[1]);
      try {
        await actualizarSkuConRastro(tx, actual.sku, {
          nombre: datos.nombre,
          slug: normalizarProducto(datos.nombre),
          codigo: codigoDeSku(actual.programSlug, datos.nombre, n),
          precioListaUsd: decimal(datos.precioListaUsd),
          comisionPorcentaje: decimal(datos.comisionPorcentaje),
          cuentaComoCupo: datos.cuentaComoCupo,
          predeterminado: datos.predeterminado,
          fechaInicioVentas: datos.fechaInicioVentas,
          fechaCierreVentas: datos.fechaCierreVentas,
          fechaInicioClases: datos.fechaInicioClases,
          metaCupos: datos.metaCupos,
        }, actorId, origen);
      } catch (error) {
        if (esViolacionUnica(error)) {
          throw new ErrorDeCampo(`Ya existe ese SKU en la cohorte ${actual.codigoCohorte}.`, 400, "nombre");
        }
        throw error;
      }
      await sincronizarCiclo(tx, actual.sku.cohortId, actorId, origen);
      return (await leerSkuConContexto(tx, objetivoId))!.sku;
    });
  });
}

/**
 * Activar o desactivar no mueve el periodo del ciclo: el periodo y la meta cuentan los SKUs en cualquier estado
 * (ADR 0151 punto 2), así que no llama `sincronizarCiclo`.
 */
async function cambiarActivo(db: Db, actorId: string, id: string, activo: boolean, origen: OrigenOperativo) {
  return normalizando(async () => {
    const objetivoId = idValido(id);
    return db.transaction(async (txBase) => {
      const tx = txBase as Db;
      const actual = await leerSkuConContexto(tx, objetivoId);
      if (!actual) throw new ErrorDeApp("No existe un SKU con ese id.", 404);
      if (actual.sku.activo !== activo) {
        await tx.update(skus).set({ activo }).where(eq(skus.id, objetivoId));
        await tx.insert(changeLog).values({
          tabla: "skus",
          registroId: objetivoId,
          etiqueta: actual.sku.codigo,
          campo: "activo",
          valorAnterior: String(actual.sku.activo),
          valorNuevo: String(activo),
          origen,
          userId: actorId,
        });
      }
      return (await leerSkuConContexto(tx, objetivoId))!.sku;
    });
  });
}

export function desactivarSku(db: Db, actorId: string, id: string, origen: OrigenOperativo = "app") {
  return cambiarActivo(db, actorId, id, false, origen);
}

export function reactivarSku(db: Db, actorId: string, id: string, origen: OrigenOperativo = "app") {
  return cambiarActivo(db, actorId, id, true, origen);
}

export async function listarSkus(db: Db, programId: string) {
  const id = idValido(programId);
  return db.select({ sku: skus, codigoCohorte: cohorts.codigo })
    .from(skus)
    .innerJoin(cohorts, eq(cohorts.id, skus.cohortId))
    .where(eq(skus.programId, id))
    .orderBy(desc(cohorts.codigo), asc(skus.nombre));
}

export async function slugsDelPrograma(db: Db, programId: string) {
  const id = idValido(programId);
  return db.select({ slug: skus.slug, nombre: min(skus.nombre) })
    .from(skus)
    .where(eq(skus.programId, id))
    .groupBy(skus.slug)
    .orderBy(asc(skus.slug));
}

/** ¿Este SKU es de este programa? Lo que una acción por slug comprueba antes de editar o activar un SKU. */
export async function skuEsDelPrograma(db: Db, skuId: string, programId: string): Promise<boolean> {
  const [sku] = await db.select({ id: skus.id }).from(skus).where(and(eq(skus.id, skuId), eq(skus.programId, programId)));
  return sku != null;
}
