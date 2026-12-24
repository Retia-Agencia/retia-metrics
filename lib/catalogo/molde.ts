import { and, eq, sql } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { ZodType } from "zod";
import { db as dbDeLaApp } from "@/lib/db";
import { changeLog } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { OrigenOperativo } from "@/lib/crm/rastro";
import { ejecutarJuntas } from "@/lib/db/ejecutar-juntas";
import { ErrorDeApp } from "@/lib/errors";
import { esViolacionForanea, esViolacionUnica } from "@/lib/db/errores";
import { incluyendoAnulados } from "@/lib/queries/vigente";
import { textoDeBitacora } from "@/lib/db/texto-de-bitacora";

/**
 * El molde de toda entidad configurable (ADR 0012).
 *
 * Dada una tabla de Drizzle (que DEBE tener columnas `id` y `activo`) y un unico
 * esquema zod, devuelve las operaciones del contrato: `listar`, `crear`, `editar`,
 * `desactivar` y `reactivar`. El molde no conoce ninguna entidad concreta: no hay
 * literales de programa, plataforma ni nada del negocio aca dentro.
 *
 * Toda escritura deja rastro en `change_log` (una fila por campo que cambia) con
 * `origen` (`"app"` salvo que el llamador diga otro, como el MCP) y el `userId` de quien la hizo. Nunca se borra una fila: se
 * desactiva (`activo = false`).
 */

/** Forma minima de una fila de catalogo: el molde solo asume estas dos columnas. */
export interface FilaCatalogo {
  id: string;
  activo: boolean;
  [columna: string]: unknown;
}

/**
 * Una tabla que apunta a este catalogo por una FK `restrict`, declarada JUNTO AL
 * catalogo y no dentro del molde (ADR 0026 punto 6).
 *
 * El molde NO puede saber quien apunta a quien sin volverse un registro de llaves
 * foraneas escrito a mano que se desactualiza solo: cuando alguien agregue una tabla
 * que referencie un catalogo, el sitio donde lo recordaria es el archivo del catalogo,
 * no este. Por eso cada catalogo pasa sus dependientes y el molde solo los cuenta.
 *
 * Se cuentan TODAS las referencias, incluidas las anuladas (`incluyendoAnulados`): la
 * FK `restrict` de la base no distingue una venta viva de una anulada —las dos
 * bloquean el `DELETE`—, y ademas una fila referenciada por una venta anulada SI se
 * uso, asi que no debe poder borrarse. Contar solo lo vigente daria cero y ofreceria
 * borrar algo que la base no deja.
 */
interface Dependiente {
  /** La tabla que referencia este catalogo. */
  tabla: PgTable;
  /** La columna FK de esa tabla que apunta al `id` de este catalogo. */
  columna: PgColumn;
}

/**
 * Resultado de `borrarSiNoSeUso`: o se borro de verdad, o no se borro porque hay
 * referencias y se dice cuantas para que la pantalla lo explique. Nunca se dice
 * "borrado" habiendo desactivado (ADR 0026).
 */
export type ResultadoBorrado =
  | { borrado: true }
  | { borrado: false; referencias: number };

export interface OpcionesMolde<Entrada extends Record<string, unknown>> {
  /** La tabla de Drizzle. Debe tener columnas `id` (uuid) y `activo` (boolean). */
  tabla: PgTable;
  /** Nombre real de la tabla en la base; se guarda en `change_log.tabla`. */
  nombreTabla: string;
  /** El unico esquema zod de la entidad. Valida la entrada de crear y editar. */
  esquema: ZodType<Entrada>;
  /** Etiqueta legible de una fila, para no tener que hacer join al mostrar el log. */
  etiqueta: (fila: FilaCatalogo) => string;
  /** Nombre de la entidad en singular, para los mensajes de error ("plataforma de pago"). */
  nombreEntidad: string;
  /** Mensaje para el indice unico cuando la identidad no es solo el nombre. */
  mensajeDuplicado?: string;
  /**
   * Las tablas que referencian este catalogo por FK `restrict`. Solo hace falta para
   * `borrarSiNoSeUso` (ADR 0026 punto 6): un catalogo sin dependientes declarados no
   * cuenta nada y siempre borra. Se declara aca, junto al catalogo, no en el molde.
   */
  dependientes?: readonly Dependiente[];
  /** Proyección segura cuando la tabla contiene columnas que el catálogo no debe leer. */
  columnas?: Record<string, unknown>;
}

export interface Catalogo<Entrada extends Record<string, unknown>> {
  /** Una fila por id (activa o no), o `undefined`. Con `bloquear` la deja tomada hasta el final de la transacción (huella del MCP). */
  leer: (id: string, opciones?: { bloquear?: true }) => Promise<FilaCatalogo | undefined>;
  listar: (opciones?: { soloActivos?: boolean }) => Promise<FilaCatalogo[]>;
  // La entrada se tipa con `Entrada` para el llamador, pero SIEMPRE se revalida en
  // runtime con el esquema zod dentro del molde (defensa de borde, ADR 0012).
  // `origen` es el último parámetro de toda escritura: quién la pidió queda en el rastro (por defecto, la app).
  // En `crear` lo sigue `id`, que solo pasa quien necesita que repetir el alta caiga en la misma fila; llega validado.
  crear: (userId: string, input: Entrada, origen?: OrigenOperativo, id?: string) => Promise<FilaCatalogo>;
  editar: (userId: string, id: string, input: Entrada, origen?: OrigenOperativo) => Promise<FilaCatalogo>;
  desactivar: (userId: string, id: string, origen?: OrigenOperativo) => Promise<FilaCatalogo>;
  reactivar: (userId: string, id: string, origen?: OrigenOperativo) => Promise<FilaCatalogo>;
  /**
   * Borra la fila SOLO si nadie la ha usado (ADR 0026 punto 6). Cuenta las referencias
   * primero: cero → `DELETE` de verdad + `change_log`; una o mas → no borra y devuelve
   * el conteo para que la pantalla lo explique. La pantalla debe desactivar en ese
   * caso; borrar y desactivar son dos operaciones que se nombran distinto.
   */
  borrarSiNoSeUso: (userId: string, id: string, origen?: OrigenOperativo) => Promise<ResultadoBorrado>;
  /** Cuántas filas usan el valor, sin tocarlo: lo que las vistas previas de desactivar y borrar dicen (ADR 0026 punto 6). */
  contarReferencias: (id: string) => Promise<number>;
}

// Como se escribe un valor en `change_log` vive en un solo modulo, `textoDeBitacora`
// (mismo criterio que el rastro operativo): un objeto o arreglo se serializa como JSON
// con llaves ordenadas, no como `String(valor)` = "[object Object]", que ademas rompia
// el diff de la edicion de un campo jsonb.
const aTexto = textoDeBitacora;

export function moldeDeCatalogo<Entrada extends Record<string, unknown>>(
  opciones: OpcionesMolde<Entrada>,
  db: Db = dbDeLaApp,
): Catalogo<Entrada> {
  const { tabla, nombreTabla, esquema, etiqueta, nombreEntidad, dependientes } = opciones;
  const seleccion = opciones.columnas;

  // La tabla es generica; internamente sacamos de ella las columnas id y activo
  // para construir where/update sin conocer la entidad.
  const columnas = tabla as unknown as Record<string, unknown>;
  const idCol = columnas.id as never;
  const activoCol = columnas.activo as never;

  async function leerFila(id: string, bloquear = false): Promise<FilaCatalogo | undefined> {
    const consulta = db
      .select(seleccion as never)
      .from(tabla as never)
      .where(eq(idCol, id));
    const filas = bloquear ? await (consulta as unknown as { for: (modo: "update") => Promise<unknown[]> }).for("update") : await consulta;
    return filas[0] as FilaCatalogo | undefined;
  }

  const mensajeDuplicado = opciones.mensajeDuplicado ?? `Ya existe ${nombreEntidad} con ese nombre.`;

  async function contarReferencias(id: string): Promise<number> {
    // Se suman todas las dependientes declaradas, incluidas las anuladas: la FK `restrict` no distingue una fila viva de una anulada.
    let referencias = 0;
    for (const dep of dependientes ?? []) {
      const filas = (await db
        .select({ n: sql<number>`count(*)::int` })
        .from(dep.tabla as never)
        .where(and(eq(dep.columna, id as never), incluyendoAnulados(dep.tabla)))) as { n: number }[];
      referencias += Number(filas[0]?.n ?? 0);
    }
    return referencias;
  }

  return {
    leer: (id, opcionesLeer) => leerFila(id, opcionesLeer?.bloquear === true),

    async listar(opcionesListar) {
      const query = db.select(seleccion as never).from(tabla as never);
      const filas = opcionesListar?.soloActivos
        ? await query.where(eq(activoCol, true as never))
        : await query;
      return filas as FilaCatalogo[];
    },

    async crear(userId, input, origen = "app", id = crypto.randomUUID()) {
      // El ZodError sale tal cual: respuestaDeError ya lo convierte en 400.
      const datos = esquema.parse(input) as Record<string, unknown>;
      // El id se genera en codigo para poder meter el alta y su change_log en el
      // mismo lote (batch no deja encadenar el id recien insertado).
      const etiquetaFila = etiqueta({ id, activo: true, ...datos } as FilaCatalogo);

      try {
        await ejecutarJuntas(db, (tx) => [
          (tx as Db).insert(tabla as never).values({ id, ...datos } as never),
          ...Object.entries(datos).map(([campo, valor]) =>
            (tx as Db).insert(changeLog).values({
              tabla: nombreTabla,
              registroId: id,
              etiqueta: etiquetaFila,
              campo,
              valorAnterior: null,
              valorNuevo: aTexto(valor),
              origen,
              userId,
            }),
          ),
        ]);
      } catch (error) {
        if (esViolacionUnica(error)) throw new ErrorDeApp(mensajeDuplicado, 409);
        throw error;
      }

      return (await leerFila(id))!;
    },

    async editar(userId, id, input, origen = "app") {
      // Esquema completo (no parcial): la entrada de una edicion tiene la misma
      // forma que la de un alta. Que se registre solo lo que cambio lo decide el
      // diff de abajo, no un esquema laxo. Asi hay un solo esquema por entidad
      // (ADR 0012) y una sola validacion.
      const datos = esquema.parse(input) as Record<string, unknown>;
      const actual = await leerFila(id);
      if (!actual) throw new ErrorDeApp(`No existe ${nombreEntidad} con ese id.`, 404);

      const cambiados = Object.entries(datos).filter(
        ([campo, valor]) => aTexto(actual[campo]) !== aTexto(valor),
      );
      // Nada cambio: no se toca la fila ni se escribe en change_log.
      if (cambiados.length === 0) return actual;

      const etiquetaFila = etiqueta({ ...actual, ...datos } as FilaCatalogo);
      try {
        await ejecutarJuntas(db, (tx) => [
          (tx as Db)
            .update(tabla as never)
            .set(datos as never)
            .where(eq(idCol, id)),
          ...cambiados.map(([campo, valor]) =>
            (tx as Db).insert(changeLog).values({
              tabla: nombreTabla,
              registroId: id,
              etiqueta: etiquetaFila,
              campo,
              valorAnterior: aTexto(actual[campo]),
              valorNuevo: aTexto(valor),
              origen,
              userId,
            }),
          ),
        ]);
      } catch (error) {
        if (esViolacionUnica(error)) throw new ErrorDeApp(mensajeDuplicado, 409);
        throw error;
      }

      return (await leerFila(id))!;
    },

    async desactivar(userId, id, origen = "app") {
      const actual = await leerFila(id);
      if (!actual) throw new ErrorDeApp(`No existe ${nombreEntidad} con ese id.`, 404);
      // Ya estaba inactiva: no se escribe nada (ni fila ni change_log).
      if (!actual.activo) return actual;

      const etiquetaFila = etiqueta(actual);
      await ejecutarJuntas(db, (tx) => [
        (tx as Db)
          .update(tabla as never)
          .set({ activo: false } as never)
          .where(eq(idCol, id)),
        (tx as Db).insert(changeLog).values({
          tabla: nombreTabla,
          registroId: id,
          etiqueta: etiquetaFila,
          campo: "activo",
          valorAnterior: "true",
          valorNuevo: "false",
          origen,
          userId,
        }),
      ]);

      return (await leerFila(id))!;
    },

    async reactivar(userId, id, origen = "app") {
      const actual = await leerFila(id);
      if (!actual) throw new ErrorDeApp(`No existe ${nombreEntidad} con ese id.`, 404);
      // Ya estaba activa: no se escribe nada (ni fila ni change_log). Simetrico a
      // `desactivar`: reactivar es la misma operacion en el otro sentido.
      if (actual.activo) return actual;

      const etiquetaFila = etiqueta(actual);
      await ejecutarJuntas(db, (tx) => [
        (tx as Db)
          .update(tabla as never)
          .set({ activo: true } as never)
          .where(eq(idCol, id)),
        (tx as Db).insert(changeLog).values({
          tabla: nombreTabla,
          registroId: id,
          etiqueta: etiquetaFila,
          campo: "activo",
          valorAnterior: "false",
          valorNuevo: "true",
          origen,
          userId,
        }),
      ]);

      return (await leerFila(id))!;
    },

    /** Cuántas filas referencian este valor (activas o anuladas): la misma cuenta que decide si se borra. */
    contarReferencias,

    async borrarSiNoSeUso(userId, id, origen = "app") {
      const actual = await leerFila(id);
      if (!actual) throw new ErrorDeApp(`No existe ${nombreEntidad} con ese id.`, 404);

      // 1) Contar referencias PRIMERO (ADR 0026 punto 6): ver `contarReferencias`.
      const referencias = await contarReferencias(id);

      // 2) Una o mas → NO se borra. La pantalla desactiva y explica el conteo.
      if (referencias > 0) return { borrado: false, referencias };

      // 3) Cero → DELETE de verdad + change_log con la etiqueta (unica huella que
      // queda). La carrera (alguien la uso entre el conteo y el borrado) la ataja la
      // FK `restrict`: sale como 23503 y se traduce a un 400 legible, nunca un 500.
      const etiquetaFila = etiqueta(actual);
      try {
        await ejecutarJuntas(db, (tx) => [
          (tx as Db).delete(tabla as never).where(eq(idCol, id)),
          (tx as Db).insert(changeLog).values({
            tabla: nombreTabla,
            registroId: id,
            etiqueta: etiquetaFila,
            campo: "borrado",
            valorAnterior: etiquetaFila,
            valorNuevo: null,
            origen,
            userId,
          }),
        ]);
      } catch (error) {
        if (esViolacionForanea(error)) {
          throw new ErrorDeApp(
            `No se puede borrar ${nombreEntidad}: se usó mientras se intentaba borrar. Desactívalo.`,
            400,
          );
        }
        throw error;
      }

      return { borrado: true };
    },
  };
}
