import { and, eq, getTableColumns, inArray, isNotNull, ne } from "drizzle-orm";
import { z } from "zod";
import { META_LEADS_DIA_POR_DEFECTO } from "@/lib/cohortes-por-defecto";
import { changeLog, cohorts, programs, skus } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando as normalizandoZod } from "@/lib/errors-zod";
import { esViolacionUnica } from "@/lib/db/errores";
import { columnasCohorteConEstado, estadoDeCohorteSql } from "@/lib/cohortes/estado";
import { hoyEnBogota } from "@/lib/format";
import type { OrigenOperativo } from "@/lib/crm/rastro";
import { bloquearCiclo, sincronizarCiclo, traducirCruceDePeriodos } from "./ciclo";
import { actualizarSkuConRastro } from "./skus";

/**
 * Cohortes (ticket 014, ADR 0012 + ADR 0005), sobre las mismas piezas del molde.
 *
 * Una cohorte es una instancia editable por programa. No se apoya en
 * `moldeDeCatalogo` porque el molde traduce TODA violacion de indice unico (23505)
 * al mismo mensaje "ya existe ... con ese nombre", y aca conviven dos indices con
 * mensajes distintos: el de `(program_id, codigo)` y el PARCIAL de "una sola
 * cohorte activa por programa" (ADR 0005). Por eso las escrituras se arman aca en
 * una transaccion (fila + `change_log`) y cada 23505 se traduce a su mensaje propio.
 * Desde el ADR 0151 la ventana, la meta de cupos y el inicio de clases del ciclo son
 * un espejo de sus SKUs que solo escribe `sincronizarCiclo` (lib/catalogo/ciclo.ts).
 *
 * La regla dura vive en la base (indice unico parcial), no solo en codigo: un
 * pre-chequeo da un mensaje mas amable, pero la garantia es el indice. Aunque dos
 * peticiones pasen el pre-chequeo a la vez, la base rechaza la segunda.
 *
 * "Desactivar" una cohorte no usa una columna `activo` (no la tiene): la pasa a
 * estado `cerrado`, que ademas libera el cupo de "activa" para otra cohorte. Es la
 * lectura correcta del dominio (una cohorte cierra, no se "desactiva"), y encaja
 * con el molde: nunca se borra la fila.
 */

/** id de una cohorte: uuid o error de validacion (400). */
const esquemaId = z.string().uuid("El identificador no es válido.");

/** Una fecha ISO `YYYY-MM-DD`. */
const fechaIso = (etiqueta: string) =>
  z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, `${etiqueta} debe tener formato AAAA-MM-DD.`);

/**
 * El unico esquema zod de una cohorte. Lo usan la pantalla, las server actions y
 * cualquier codigo: una sola validacion de la misma entidad.
 */
export const esquemaCohorte = z.object({
  programId: z.string().uuid("Programa inválido."),
  codigo: z.string().trim().min(1, "El código es obligatorio.").max(20, "Máximo 20 caracteres."),
  metaCupos: z.coerce.number().int("Debe ser un entero.").nonnegative("No puede ser negativo."),
  metaLeadsDia: z.coerce
    .number()
    .int("Debe ser un entero.")
    .nonnegative("No puede ser negativo.")
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? META_LEADS_DIA_POR_DEFECTO : v)),
  /**
   * Inicio de clases. Nullable solo mientras la cohorte es FUTURA y queda "por definir"
   * (ticket 227): Gerencia la crea antes de saber la fecha. OBLIGATORIO para una cohorte
   * que no es futura (activa o cerrada), que es lo que exige el CHECK
   * `cohorts_definida_si_no_es_futura` en la base; el `superRefine` de abajo da el 400
   * amable antes de tocarla. Vacio ("") o ausente se normaliza a null.
   */
  fechaInicioClases: fechaIso("La fecha de inicio de clases")
    .or(z.literal(""))
    .nullable()
    .optional()
    .transform((v) => (v === undefined || v === "" ? null : v)),
  /**
   * Primer dia de la ventana de venta (ADR 0022). Opcional en base y aca, pero
   * OBLIGATORIO cuando la cohorte esta activa (regla dura en la base como CHECK; el
   * `superRefine` de abajo da el 400 amable antes de tocarla). Vacio ("") o
   * ausente se normaliza a null.
   */
  fechaInicioVentas: fechaIso("La fecha de inicio de ventas")
    .or(z.literal(""))
    .nullable()
    .optional()
    .transform((v) => (v === undefined || v === "" ? null : v)),
  /**
   * Ultimo dia de la ventana de venta. Nullable igual que el inicio de clases: solo una
   * cohorte futura puede quedar "por definir" sin ella (ticket 227). Obligatoria para una
   * cohorte que no es futura, por el mismo CHECK.
   */
  fechaCierreVentas: fechaIso("La fecha de cierre de ventas")
    .or(z.literal(""))
    .nullable()
    .optional()
    .transform((v) => (v === undefined || v === "" ? null : v)),
  /** Ausente = no se toca (el panel de Hoy edita la cohorte sin notas); vacío = se borra. */
  notas: z.string().trim().max(500, "Máximo 500 caracteres.").nullable().optional()
    .transform((v) => (v === "" ? null : v)),
}).superRefine((datos, ctx) => {
  // El cierre no puede ser anterior al inicio de ventas (solo cuando ambas existen).
  if (
    datos.fechaInicioVentas !== null &&
    datos.fechaCierreVentas !== null &&
    datos.fechaCierreVentas < datos.fechaInicioVentas
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["fechaCierreVentas"],
      message: "El cierre de ventas no puede ser anterior al inicio de ventas.",
    });
  }
});

/** Entrada validada de una cohorte (lo que el llamador escribe). */
export type EntradaCohorte = z.input<typeof esquemaCohorte>;
/** Cohorte ya validada y normalizada. */
export type CohorteValidada = z.output<typeof esquemaCohorte>;

const esquemaVentanaDeCohorte = z.object({
  fechaInicioVentas: fechaIso("La fecha de inicio de ventas"),
  fechaCierreVentas: fechaIso("La fecha de cierre de ventas"),
  metaCupos: z.coerce.number().int("Debe ser un entero.").nonnegative("No puede ser negativo."),
  metaLeadsDia: z.coerce.number().int("Debe ser un entero.").nonnegative("No puede ser negativo.").nullable(),
  fechaInicioClases: fechaIso("La fecha de inicio de clases").or(z.literal("")).nullable()
    .transform((v) => (v === "" ? null : v)),
  notas: z.string().trim().max(500, "Máximo 500 caracteres.").nullable().optional()
    .transform((v) => (v === undefined || v === "" ? null : v)),
}).superRefine((datos, ctx) => {
  if (datos.fechaCierreVentas < datos.fechaInicioVentas) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["fechaCierreVentas"],
      message: "El cierre de ventas no puede ser anterior al inicio de ventas.",
    });
  }
});

export type EntradaVentanaDeCohorte = z.input<typeof esquemaVentanaDeCohorte>;

/** Valida el id como uuid; un id invalido sale como ErrorDeApp 400, nunca como 500. */
function idValido(id: string): string {
  const parsed = esquemaId.safeParse(id);
  if (!parsed.success) {
    throw new ErrorDeApp(parsed.error.issues[0]?.message ?? "Identificador inválido.", 400);
  }
  return parsed.data;
}

/**
 * Detecta la violacion de indice unico (23505) y la de un CHECK (23514). Las dos
 * viven en `lib/db/errores.ts` y se importan aca. Los CHECK de esta tabla son
 * `cohorts_activa_con_inicio_ventas` (ADR 0022) y `cohorts_definida_si_no_es_futura`
 * (ticket 227): una cohorte activa no queda sin inicio de ventas, y solo una futura
 * puede quedar sin fechas de clases o cierre.
 */

/** Convierte un valor de columna a texto para `change_log`. */
function aTexto(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  return String(valor);
}

/** Etiqueta legible de una cohorte para `change_log`. */
function etiquetaDe(fila: { codigo: string }): string {
  return fila.codigo;
}

/**
 * Traduce un `ZodError` (delegando en `normalizandoZod`, que es la misma respuesta
 * que dan los otros ocho modulos) o una violacion de indice/CHECK propia de las
 * cohortes a un `ErrorDeApp` con mensaje claro.
 *
 * Es el UNICO catalogo que traduce errores del driver, asi que su envoltorio no se
 * pudo unificar con los demas: lo compartido se importa y lo suyo se queda aca.
 *
 * La capa de adentro deja pasar un `ErrorDeApp` ANTES de mirar el codigo SQLSTATE,
 * igual que hacia la version de una sola capa. No es redundante con la guarda de
 * `normalizandoZod`: sin ella, un `ErrorDeApp` que algun dia llevara un `cause` del
 * driver perderia su mensaje y saldria con el de "ya hay una cohorte activa". Hoy
 * no puede pasar (el constructor solo recibe mensaje y status), y por eso mismo el
 * dia que cambie nadie se va a acordar de esta rama.
 */
async function normalizando<T>(fn: () => Promise<T>): Promise<T> {
  return normalizandoZod(async () => {
    try {
      return await fn();
    } catch (error) {
      if (error instanceof ErrorDeApp) throw error;
      if (esViolacionUnica(error)) {
        // La unica escritura que puede chocar aca (tras el pre-chequeo) es la del
        // indice parcial de cohorte activa o el de (program_id, codigo).
        throw new ErrorDeApp(
          "Ya hay una cohorte activa en este programa, o el código ya existe. Cierra la activa antes de activar otra.",
          400,
        );
      }
      // `cohorts_sin_solape_de_ventas` (ADR 0123, enmendado por el 0151): el periodo de dos ciclos del programa no se cruza.
      throw traducirCruceDePeriodos(error);
    }
  });
}

/**
 * Lee una cohorte por id, con las columnas CRUDAS de la fila: la edicion compara contra el espejo que guarda el ciclo
 * (`traducirEspejoASkus`) y su meta de leads propia, no contra lo derivado de los SKUs y el programa que ven los
 * lectores (`columnasCohorteConEstado`, ADR 0151). Con SKUs, el espejo y lo derivado coinciden (`sincronizarCiclo`).
 */
async function leerCohorte(db: Db, id: string) {
  const [fila] = await db.select({
    ...getTableColumns(cohorts),
    estado: estadoDeCohorteSql(hoyEnBogota()),
  }).from(cohorts).where(eq(cohorts.id, id));
  return fila;
}

/** Lista las cohortes de un programa. */
export async function listarCohortes(db: Db, programId: string) {
  const id = idValido(programId);
  const filas = await unaVezPorSolicitud(db, claveDe("listarCohortes", id), () =>
    db.select(columnasCohorteConEstado(hoyEnBogota()))
      .from(cohorts).where(eq(cohorts.programId, id)));
  return [...filas];
}

/** Crea una cohorte; su estado se deduce de la ventana de ventas.
 * No es puerta de la app: el ciclo nace en crearSku (ADR 0139).
 */
export async function crearCohorte(db: Db, actorId: string, input: EntradaCohorte) {
  return normalizando(async () => {
    const datos = esquemaCohorte.parse(input);
    const id = crypto.randomUUID();
    const etiqueta = etiquetaDe(datos);
    await (db as { transaction: (fn: (tx: Db) => Promise<void>) => Promise<void> }).transaction(async (tx) => {
      await tx.insert(cohorts).values({ id, ...datos } as never);
      await tx.insert(changeLog).values(Object.entries(datos).map(([campo, valor]) => ({
          tabla: "cohorts",
          registroId: id,
          etiqueta,
          campo,
          valorAnterior: null,
          valorNuevo: aTexto(valor),
          origen: "app" as const,
          userId: actorId,
      })));
    });
    return (await leerCohorte(db, id))!;
  });
}

/**
 * Edita la ventana y las metas de un ciclo existente (pestaña Objetivos y panel de Hoy). Hasta la fase 4 del ticket
 * 525 esta pantalla sigue editando "la ventana del ciclo": `editarCohorte` la traduce a los SKUs (ADR 0151).
 */
export async function editarVentanaDeCohorte(
  db: Db,
  actorId: string,
  id: string,
  input: EntradaVentanaDeCohorte,
  origen: OrigenOperativo = "app",
) {
  return normalizando(async () => {
    const objetivoId = idValido(id);
    const datos = esquemaVentanaDeCohorte.parse(input);
    const actual = await leerCohorte(db, objetivoId);
    if (!actual) throw new ErrorDeApp("No existe una cohorte con ese id.", 404);
    return editarCohorte(db, actorId, objetivoId, {
      programId: actual.programId,
      codigo: actual.codigo,
      ...datos,
    }, origen);
  });
}

type FilaSku = typeof skus.$inferSelect;

/**
 * Traduce la ventana, la meta de cupos y el inicio de clases editados en el ciclo a sus SKUs (ADR 0151), solo lo que
 * cambió respecto del espejo actual. Reescribir una ventana que no cambió aplastaría las ventanas distintas de sus
 * SKUs (Virtual del 1 al 10 y Presencial del 20 al 30 quedarían iguales).
 * - Ventana: a todos los SKUs que ya tenían ventana; si ninguno la tenía, a todos.
 * - Meta de cupos: al único SKU con cupo. Con varios, la meta se edita en cada SKU; sin ninguno, no hay dónde guardarla.
 * - Inicio de clases: a todos los SKUs del ciclo.
 */
async function traducirEspejoASkus(
  tx: Db,
  delCiclo: FilaSku[],
  actual: { fechaInicioVentas: string | null; fechaCierreVentas: string | null; fechaInicioClases: string | null; metaCupos: number },
  datos: CohorteValidada,
  actorId: string,
  origen: OrigenOperativo,
) {
  if (datos.fechaInicioVentas !== actual.fechaInicioVentas || datos.fechaCierreVentas !== actual.fechaCierreVentas) {
    if (datos.fechaInicioVentas === null || datos.fechaCierreVentas === null) {
      throw new ErrorDeApp("Este ciclo tiene SKUs: su periodo sale de las ventanas de sus SKUs y no puede quedar sin inicio ni cierre de ventas.", 400);
    }
    const conVentana = delCiclo.filter((sku) => sku.fechaInicioVentas !== null && sku.fechaCierreVentas !== null);
    for (const sku of conVentana.length > 0 ? conVentana : delCiclo) {
      await actualizarSkuConRastro(tx, sku, {
        fechaInicioVentas: datos.fechaInicioVentas,
        fechaCierreVentas: datos.fechaCierreVentas,
      }, actorId, origen);
    }
  }
  if (datos.metaCupos !== actual.metaCupos) {
    const conCupo = delCiclo.filter((sku) => sku.cuentaComoCupo);
    if (conCupo.length > 1) throw new ErrorDeApp("Este ciclo tiene varios SKUs con cupo: edita la meta en cada SKU.", 400);
    if (conCupo.length === 0) {
      throw new ErrorDeApp("Este ciclo no tiene un SKU que cuente como cupo: la meta de cupos se guarda en ese SKU.", 400);
    }
    await actualizarSkuConRastro(tx, conCupo[0], { metaCupos: datos.metaCupos }, actorId, origen);
  }
  if (datos.fechaInicioClases !== actual.fechaInicioClases) {
    for (const sku of delCiclo) {
      await actualizarSkuConRastro(tx, sku, { fechaInicioClases: datos.fechaInicioClases }, actorId, origen);
    }
  }
}

/**
 * Edita una cohorte. Registra solo los campos que cambian.
 *
 * Lo que sigue siendo del ciclo (código, notas, meta de leads por día) se escribe aquí. La ventana, la meta de cupos y
 * el inicio de clases son de los SKUs (ADR 0151): se traducen a ellos y el espejo lo reescribe `sincronizarCiclo`, el
 * único que escribe esas columnas. La meta de leads por día es del programa (punto 5): se escribe en el programa y
 * también en el espejo del ciclo; vaciarla la deja nula en los dos.
 */
export async function editarCohorte(
  db: Db,
  actorId: string,
  id: string,
  input: EntradaCohorte,
  origen: OrigenOperativo = "app",
) {
  return normalizando(async () => {
    const objetivoId = idValido(id);
    const datos = esquemaCohorte.parse(input);
    return db.transaction(async (txBase) => {
      const tx = txBase as Db;
      // Antes de leer el espejo y los SKUs que se van a traducir: ver `bloquearCiclo` (lib/catalogo/ciclo.ts).
      if (!(await bloquearCiclo(tx, objetivoId))) throw new ErrorDeApp("No existe una cohorte con ese id.", 404);
      const actual = await leerCohorte(tx, objetivoId);
      if (!actual) throw new ErrorDeApp("No existe una cohorte con ese id.", 404);

      const propios = {
        programId: datos.programId,
        codigo: datos.codigo,
        metaLeadsDia: datos.metaLeadsDia,
        notas: datos.notas,
      };
      const cambiados = Object.entries(propios).filter(
        ([campo, valor]) => valor !== undefined && aTexto((actual as Record<string, unknown>)[campo]) !== aTexto(valor),
      );
      if (cambiados.length > 0) {
        await tx.update(cohorts)
          .set({ programId: propios.programId, codigo: propios.codigo, metaLeadsDia: propios.metaLeadsDia, notas: propios.notas })
          .where(eq(cohorts.id, objetivoId));
        await tx.insert(changeLog).values(cambiados.map(([campo, valor]) => ({
          tabla: "cohorts",
          registroId: objetivoId,
          etiqueta: etiquetaDe(datos),
          campo,
          valorAnterior: aTexto((actual as Record<string, unknown>)[campo]),
          valorNuevo: aTexto(valor),
          origen,
          userId: actorId,
        })));
      }

      // La meta de leads es una sola, la del programa (ADR 0151 punto 5), y la leen del programa (fase 2b). Editarla
      // desde un ciclo la escribe en el programa Y en los ciclos del programa que ya tenían meta, para que el espejo no
      // guarde dos valores. Los ciclos con meta nula (cerrados) se quedan así. Vaciarla (un programa pausado no tiene
      // meta, migración 0175) la deja nula en el programa y en todos sus ciclos: la pantalla dice «—», nunca 0.
      // Cada escritura compara con su propio valor, nunca con el del ciclo editado: desde un ciclo cerrado (meta nula)
      // vaciarla o fijarla igual tiene que llegar al programa, que es el dueño. Omitida, no se toca.
      const metaLeadsDia = datos.metaLeadsDia;
      if (metaLeadsDia !== undefined) {
        const otrosCiclos = await tx.select({ id: cohorts.id, codigo: cohorts.codigo, metaLeadsDia: cohorts.metaLeadsDia })
          .from(cohorts)
          .where(and(
            eq(cohorts.programId, actual.programId),
            ne(cohorts.id, objetivoId),
            isNotNull(cohorts.metaLeadsDia),
            metaLeadsDia === null ? undefined : ne(cohorts.metaLeadsDia, metaLeadsDia),
          ));
        if (otrosCiclos.length > 0) {
          await tx.update(cohorts)
            .set({ metaLeadsDia })
            .where(inArray(cohorts.id, otrosCiclos.map((ciclo) => ciclo.id)));
          await tx.insert(changeLog).values(otrosCiclos.map((ciclo) => ({
            tabla: "cohorts",
            registroId: ciclo.id,
            etiqueta: ciclo.codigo,
            campo: "metaLeadsDia",
            valorAnterior: aTexto(ciclo.metaLeadsDia),
            valorNuevo: aTexto(metaLeadsDia),
            origen,
            userId: actorId,
          })));
        }
        const [programa] = await tx.select({ nombre: programs.nombre, metaLeadsDia: programs.metaLeadsDia })
          .from(programs).where(eq(programs.id, actual.programId));
        if (programa && programa.metaLeadsDia !== metaLeadsDia) {
          await tx.update(programs).set({ metaLeadsDia }).where(eq(programs.id, actual.programId));
          await tx.insert(changeLog).values({
            tabla: "programs",
            registroId: actual.programId,
            etiqueta: programa.nombre,
            campo: "metaLeadsDia",
            valorAnterior: aTexto(programa.metaLeadsDia),
            valorNuevo: aTexto(metaLeadsDia),
            origen,
            userId: actorId,
          });
        }
      }

      const delCiclo = await tx.select().from(skus).where(eq(skus.cohortId, objetivoId));
      if (delCiclo.length === 0) {
        // Ciclo sin SKUs (lo creó crearCohorte, que no es puerta de la app): no hay de qué derivar, se guarda lo declarado.
        await sincronizarCiclo(tx, objetivoId, actorId, origen, {
          fechaInicioVentas: datos.fechaInicioVentas,
          fechaCierreVentas: datos.fechaCierreVentas,
          fechaInicioClases: datos.fechaInicioClases,
          metaCupos: datos.metaCupos,
        });
      } else {
        await traducirEspejoASkus(tx, delCiclo, actual, datos, actorId, origen);
        await sincronizarCiclo(tx, objetivoId, actorId, origen);
      }
      return (await leerCohorte(tx, objetivoId))!;
    });
  });
}
