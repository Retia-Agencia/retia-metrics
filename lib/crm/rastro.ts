import { and, eq, is, SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { changeLog } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { incluyendoAnulados } from "@/lib/queries/vigente";
import { textoDeBitacora } from "@/lib/db/texto-de-bitacora";

/**
 * TODA escritura del CRM deja rastro, y el rastro se escribe desde el dia uno
 * (ADR 0042, decision D6 del plan v2).
 *
 * Cubre las tablas OPERATIVAS —`deals`, `calls`, `abonos`,
 * `deal_actividades` y, desde el ticket 316, `piezas`—, no solo el catalogo, que es lo que `lib/catalogo/molde.ts`
 * ya cubria. Es el mismo molde con otra forma: aqui no hay columna `activo`, asi
 * que no hay desactivar ni borrar; una fila operativa se ANULA (ADR 0026).
 *
 * ## Por que existe AHORA y no "de lo ultimo"
 *
 * Mani dijo *"eso puede ser de lo ultimo que configuramos"*. Lo ultimo es la
 * PANTALLA (ticket 076); el rastro va primero, y la razon no es una preferencia:
 * **si se retrofitea al final, todo lo escrito antes no tiene historia y no hay
 * manera honesta de fabricarla.**
 *
 * 🩸 Ya paso exacto en esta misma base: los 5 enlaces de PayPal entraron a
 * `production` el 18-sep con `change_log` en 0, y siguen sin rastro a proposito,
 * porque un historial de auditoria fabricado se ve identico al de verdad. Dentro
 * de tres meses, "¿quien puso estos links?" no tiene respuesta.
 *
 * ## Las tres garantias
 *
 * 1. **La escritura y su fila de `change_log` van en la MISMA operacion**
 *    (`ejecutarJuntas`). No hay forma de escribir sin que quede registrado; no hay
 *    que acordarse de registrar.
 * 2. **El quien sale de la sesion, nunca del input.** Este modulo recibe el
 *    `actorId` como parametro aparte y jamas lo lee de los valores: un `id` metido
 *    en el cuerpo de la peticion se ignora porque ni siquiera se mira. Desde un
 *    script el actor lo da `actorDelScript()` (ADR 0029), que se niega a arrancar
 *    sin `SCRIPT_ACTOR_EMAIL`.
 * 3. **Un guardian** (`tests/rastro-operativo.test.ts`) recorre `lib/`, `app/`,
 *    `components/` y `scripts/` y falla si aparece un `insert`/`update` sobre esas
 *    cinco tablas fuera de aqui.
 *
 * ## Lo que NO pasa por aca
 *
 * El movimiento de etapa. Tiene su propia tabla, `deal_etapa_historial` (ADR 0037),
 * porque no es "un campo cambio de X a Y" sino el hecho central del que salen la
 * conversion y el tiempo en etapa. Duplicarlo en los dos rastros crearia la
 * divergencia que el invariante 1 del plan prohibe.
 */

/** Las tablas operativas, por su nombre en la base. */
type TablaConRastro = "deals" | "deal_lineas" | "calls" | "abonos" | "devoluciones" | "deal_actividades" | "piezas" | "pieza_redes" | "guiones" | "colecciones" | "grabaciones" | "crudos" | "capacidades_de_edicion" | "creadores" | "parrilla_normas" | "parrilla_cambios_de_un_dia" | "parrilla_reglas" | "leads" | "lead_anexos" | "lead_contactos" | "push_plantillas" | "reglas_comision";
export type OrigenOperativo = "app" | "mcp" | "hotmart";

/**
 * Como se escribe un valor en `change_log`: vive en un solo modulo, `textoDeBitacora`,
 * que tambien usa el molde de catalogo. Texto plano, `null` para lo ausente, y un objeto
 * o arreglo como JSON con llaves ordenadas (no `String(valor)` = "[object Object]"). La
 * bitacora se LEE, no se re-parsea.
 */
const aTexto = textoDeBitacora;

export interface Contexto {
  db: Db;
  /** La tabla de drizzle sobre la que se escribe. */
  tabla: PgTable;
  /** Su nombre en la base, el que queda en `change_log.tabla`. */
  nombreTabla: TablaConRastro;
  /** Quien escribe. Sale SIEMPRE de la sesion; `null` = lo hizo el sync. */
  actorId: string | null;
  /**
   * Etiqueta legible del registro, para no tener que hacer join al mostrar la
   * bitacora. La arma el llamador, que es quien sabe como se nombra su entidad.
   */
  etiqueta: string;
  /**
   * Solo lo pasa `abrirDeal()` de `lib/deals/mover-etapa.ts`: es el unico que puede
   * crear un deal diciendo en que etapa nace, porque escribe tambien su primera fila de
   * historial. Que no aparezca en otro archivo lo vigila `tests/motor-etapas-guardian.test.ts`.
   */
  desdeElMotor?: true;
  /** Excepción puntual del ticket 368: deshacer una llamada fallida restaura solo el pendiente. */
  desdeDeshacerReagenda?: true;
  /** La operación de deshacer que causó esta escritura. */
  reversionId?: string;
  /** El gesto que causó la escritura (una anulación y su cascada, una corrección de la persona): un id, para deshacer justo lo que tocó. */
  operacionId?: string;
  /** Campos que se guardan sin bitácora porque no son un hecho, como la hora de la última consulta a un proveedor. */
  sinBitacora?: readonly string[];
  /** Borde que originó la escritura; la app conserva el valor histórico por defecto. */
  origen?: OrigenOperativo;
}

/** La etapa y el pendiente de un deal solo los escribe el motor. */
function exigirQueElMotorEscribaSuEstado(ctx: Contexto, valores: Record<string, unknown>): void {
  // Es un error de programacion, no del usuario: sale como 500. La única excepción
  // fuera del motor restaura exclusivamente el pendiente al deshacer una re-agenda.
  const soloPendienteDeReagenda = ctx.desdeDeshacerReagenda
    && Object.keys(valores).length === 1
    && "pendiente" in valores;
  if (ctx.nombreTabla === "deals" && ("etapa" in valores || "pendiente" in valores)
    && !ctx.desdeElMotor && !soloPendienteDeReagenda) {
    throw new Error("La etapa o el pendiente de un deal no se escribe aqui: usa moverEtapa() o abrirDeal() de lib/deals/mover-etapa.ts.");
  }
}

/**
 * Crea una fila operativa y su rastro, en una sola operacion.
 *
 * Una fila de `change_log` por CAMPO escrito, igual que `molde.crear`. Lo que llego
 * vacio no se registra: "este campo nacio nulo" no es un cambio, y llenar la
 * bitacora de nulos la vuelve ilegible justo el dia que hay que leerla.
 */
export async function crearConRastro(
  ctx: Contexto,
  valores: Record<string, unknown>,
): Promise<string> {
  const { db, tabla, nombreTabla, actorId, etiqueta, origen = "app" } = ctx;
  exigirQueElMotorEscribaSuEstado(ctx, valores);
  // El id se genera en codigo para meter el alta y su bitacora en el mismo lote:
  // `ejecutarJuntas` no deja encadenar el id recien insertado.
  const id = crypto.randomUUID();

  const aRegistrar = Object.entries(valores).filter(
    ([campo, valor]) => campo !== "id" && valor !== null && valor !== undefined,
  );

  await (db as { transaction: (fn: (tx: Db) => Promise<void>) => Promise<void> }).transaction(async (tx) => {
    const insertadas = await tx.insert(tabla as never).values({ id, ...valores } as never).returning() as unknown as Record<string, unknown>[];
    const fila = insertadas[0];
    // Una expresión SQL describe cómo escribir, no qué quedó escrito. La bitácora guarda
    // siempre el valor materializado que devolvió la misma escritura.
    const bitacora = aRegistrar.map(([campo, valor]) =>
      ({ ...filaDeBitacora(nombreTabla, actorId, id, etiqueta, campo, is(valor, SQL) ? fila[campo] : valor, ctx.reversionId, origen), operacionId: ctx.operacionId ?? null }),
    );
    if (bitacora.length > 0) await tx.insert(changeLog).values(bitacora);
  });

  return id;
}

function filaDeBitacora(
  nombreTabla: TablaConRastro,
  actorId: string | null,
  id: string,
  etiqueta: string,
  campo: string,
  valor: unknown,
  reversionId?: string,
  origen: OrigenOperativo = "app",
) {
  return {
    tabla: nombreTabla,
    registroId: id,
    etiqueta,
    campo,
    valorAnterior: null,
    valorNuevo: aTexto(valor),
    origen,
    userId: actorId,
    reversionId: reversionId ?? null,
  };
}

/** Filas por consulta: lejos del limite de 65.535 parametros de Postgres. */
const FILAS_POR_LOTE = 500;

export interface AltaEnLote {
  valores: Record<string, unknown>;
  /** La etiqueta de ESTA fila (ver `Contexto.etiqueta`). */
  etiqueta: string;
}

/**
 * `crearConRastro` para muchas filas de la misma tabla: las altas y su bitacora en UNA
 * transaccion, con un insert de varias filas por lote en vez de una consulta por fila. Lo
 * usa la migracion (ADR 0059, ticket 078): con ~90 ms por viaje a la base, fila por fila
 * la corrida de un programa tardo 40 minutos con una transaccion abierta en produccion.
 *
 * Con `omitirChoques`, una fila que choca con un indice unico NO se escribe, y tampoco su
 * bitacora (`ON CONFLICT DO NOTHING`): quien decide que ya entro sigue siendo el indice
 * (ADR 0005), y el llamador pregunta despues por las que faltan. Devuelve, por posicion,
 * el id de cada fila escrita o `null` si choco.
 */
export async function crearVariosConRastro(
  ctx: Omit<Contexto, "etiqueta"> & { omitirChoques?: true },
  altas: readonly AltaEnLote[],
): Promise<(string | null)[]> {
  for (const a of altas) exigirQueElMotorEscribaSuEstado({ ...ctx, etiqueta: a.etiqueta }, a.valores);
  if (altas.length === 0) return [];
  const ids = altas.map(() => crypto.randomUUID());
  const escritos = new Set<string>();
  const idCol = (ctx.tabla as unknown as Record<string, unknown>).id as never;

  await (ctx.db as { transaction: (fn: (tx: Db) => Promise<void>) => Promise<void> }).transaction(async (tx) => {
    for (let i = 0; i < altas.length; i += FILAS_POR_LOTE) {
      const filas = altas.slice(i, i + FILAS_POR_LOTE).map((a, j) => ({ id: ids[i + j], ...a.valores }));
      type ConReturning = { returning: (campos: Record<string, never>) => Promise<{ id: string }[]> };
      const insert = tx.insert(ctx.tabla as never).values(filas as never);
      const conChoques = (ctx.omitirChoques ? insert.onConflictDoNothing() : insert) as unknown as ConReturning;
      const devueltas = await conChoques.returning({ id: idCol });
      for (const d of devueltas) escritos.add(d.id);
    }

    const bitacora = altas.flatMap((a, i) =>
      escritos.has(ids[i])
        ? Object.entries(a.valores)
            .filter(([campo, valor]) => campo !== "id" && valor !== null && valor !== undefined)
            .map(([campo, valor]) => filaDeBitacora(ctx.nombreTabla, ctx.actorId, ids[i], a.etiqueta, campo, valor, ctx.reversionId, ctx.origen))
        : [],
    );
    for (let i = 0; i < bitacora.length; i += FILAS_POR_LOTE) {
      await tx.insert(changeLog).values(bitacora.slice(i, i + FILAS_POR_LOTE));
    }
  });

  return ids.map((id) => (escritos.has(id) ? id : null));
}

/**
 * Edita una fila operativa y deja rastro SOLO de lo que cambio.
 *
 * 🎯 Esta es la decision que el ticket 041 dejaba abierta: **cuanto del "antes" se
 * guarda**. Se guardan los CAMPOS TOCADOS, una fila por campo, con su valor
 * anterior y el nuevo.
 *
 * Guardar la fila entera en cada edicion es caro y, peor, ilegible: la pregunta
 * que alguien hace tres meses despues es "¿quien cambio el descuento de este deal?",
 * y una copia completa de la fila obliga a diffear a mano para contestarla. Guardar
 * solo un "se edito" pierde el dato. El campo tocado con sus dos valores es lo
 * unico que contesta la pregunta directamente, y es ademas la forma que
 * `change_log` ya tiene desde el ADR 0012: una cuarta forma de decir lo mismo seria
 * la divergencia que el invariante 1 del plan prohibe.
 *
 * **Si nada cambio no se toca la fila ni se escribe bitacora**, igual que
 * `molde.editar`: un `update` que no cambia nada no es un hecho, y registrarlo
 * llenaria la bitacora de ruido que esconde los cambios de verdad.
 */
export async function editarConRastro(
  ctx: Contexto,
  id: string,
  valores: Record<string, unknown>,
): Promise<boolean> {
  const { db, tabla, nombreTabla, actorId, etiqueta, origen = "app" } = ctx;
  // Editar la etapa no tiene excepción. El pendiente solo admite la restauración
  // puntual declarada arriba; ambas puertas también se validan en ejecución.
  exigirQueElMotorEscribaSuEstado({ ...ctx, desdeElMotor: undefined }, valores);
  const columnas = tabla as unknown as Record<string, unknown>;
  const idCol = columnas.id as never;

  type ConTransaccion = { transaction: <T>(fn: (tx: Db) => Promise<T>) => Promise<T> };
  return (db as unknown as ConTransaccion).transaction(async (tx) => {
    // Dentro de la transaccion y con bloqueo: el "antes" de la bitacora tiene que ser
    // el que este update reemplaza, sin que otra escritura se cuele en medio. NO KEY
    // UPDATE es el mismo bloqueo que el update ya toma: no choca con las altas de hijos.
    //
    // `incluyendoAnulados` y no `vigente`: esto NO es una metrica, es "dame la fila
    // que estoy a punto de escribir", y se busca por clave primaria. Tiene que verla
    // este como este — si un registro anulado se puede editar o no es una regla del
    // llamador (hoy: no se edita, se corrige el vivo), no de la lectura que arma el
    // diff. Escribirlo con su nombre deja la decision en el grep y no en la memoria.
    const [actual] = (await tx
      .select()
      .from(tabla)
      .where(and(eq(idCol, id), incluyendoAnulados(tabla)))
      .for("no key update")) as Record<string, unknown>[];
    if (!actual) throw new ErrorDeApp("No existe el registro que se quiere editar.", 404);

    const cambiados = Object.entries(valores).filter(
      ([campo, valor]) => is(valor, SQL) || aTexto(actual[campo]) !== aTexto(valor),
    );
    if (cambiados.length === 0) return false;

    const actualizadas = await tx
      .update(tabla as never)
      .set(valores as never)
      .where(eq(idCol, id))
      .returning() as unknown as Record<string, unknown>[];
    const fila = actualizadas[0];
    const hechos = cambiados.filter(([campo]) => !ctx.sinBitacora?.includes(campo));
    if (hechos.length > 0) await tx.insert(changeLog).values(
      hechos.map(([campo, valor]) => ({
        tabla: nombreTabla,
        registroId: id,
        etiqueta,
        campo,
        valorAnterior: aTexto(actual[campo]),
        valorNuevo: aTexto(is(valor, SQL) ? fila[campo] : valor),
        origen,
        userId: actorId,
        reversionId: ctx.reversionId ?? null,
        operacionId: ctx.operacionId ?? null,
      })),
    );
    return true;
  });
}
