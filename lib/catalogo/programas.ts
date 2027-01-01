import { and, eq, getTableColumns, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db as dbDeLaApp } from "@/lib/db";
import { changeLog, programs } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ejecutarJuntas } from "@/lib/db/ejecutar-juntas";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import type { MapeoColumnas } from "@/lib/ingesta/mapeo-de-columnas";
import type { OrigenOperativo } from "@/lib/crm/rastro";
import { moldeDeCatalogo, type FilaCatalogo } from "./molde";
import { claveFirmaCalendly, tokenCalendly } from "@/lib/integraciones";
import { hechosDeConfiguracion } from "@/lib/programas/hechos";
import { mensajeDeActivacionBloqueada, pasosPendientes } from "@/lib/programas/configuracion";
import { esViolacionUnica } from "@/lib/db/errores";

/**
 * Programas (ticket 014, ADR 0012), sobre el molde de catalogo.
 *
 * Un programa es una instancia editable: el gerente lo crea desde /ajustes sin
 * tocar codigo. La tabla `programs` ya tiene `id` y `activo`, asi que el molde
 * maneja crear/editar/desactivar/reactivar + `change_log` por campo que cambia. Lo
 * que el molde NO expresa vive aca:
 *
 *  - **El slug no se puede cambiar despues de creado.** Las URLs guardadas (y las
 *    rutas `/p/[slug]`) dependen de el; editarlo con otro slug es un 400.
 *  - **Un solo esquema zod** valida el alta y la edicion: nombre, slug con formato
 *    `^[a-z0-9-]+$` y las dos URLs opcionales.
 *
 * La base se recibe por inyeccion (por defecto la de la app) para correr los tests
 * sobre PGlite sin Neon. Este archivo NO lleva `"use server"`: es logica pura que
 * las server actions envuelven, igual que `lib/catalogo/usuarios.ts`.
 */

/** id de un programa: uuid o error de validacion (400). */
const esquemaId = z.string().uuid("El identificador no es válido.");

/** Una URL opcional: vacia o nula se guarda como null; si viene, debe ser una URL valida. */
const urlOpcional = z
  .string()
  .trim()
  .url("La URL no es válida.")
  .nullable()
  .optional()
  .or(z.literal(""))
  .transform((v) => (v && v.length > 0 ? v : null));

/**
 * El unico esquema zod de un programa. Lo usan la pantalla, las server actions y
 * cualquier codigo: una sola validacion de la misma entidad.
 *
 * El slug se restringe a `^[a-z0-9-]+$` (minusculas, digitos y guion): es lo que
 * cabe en una URL sin escapar y lo que la ruta `/p/[slug]` espera.
 */
export const esquemaPrograma = z.object({
  nombre: z.string().trim().min(1, "El nombre es obligatorio.").max(120, "Máximo 120 caracteres."),
  slug: z
    .string()
    .trim()
    .min(1, "El slug es obligatorio.")
    .max(60, "Máximo 60 caracteres.")
    .regex(/^[a-z0-9-]+$/, "El slug solo admite minúsculas, números y guiones."),
  webUrl: urlOpcional,
  calendlyUrl: urlOpcional,
  // Sin URL del formulario: el destino de un link sale de la fuente principal (ADR 0068).
  // Los secretos de Calendly no forman parte del programa: viven en Integraciones.
  diasSinActividad: z.coerce
    .number()
    .int("Los días sin actividad deben ser un entero.")
    .min(1, "Los días sin actividad deben ser al menos 1.")
    .optional(),
  muestraMinimaConversion: z.coerce
    .number()
    .int("La muestra mínima debe ser un entero.")
    .min(1, "La muestra mínima debe ser al menos 1.")
    .optional(),
  // Ausente = no se toca.
  exigeCedula: z.boolean().optional(),
  // Corte de la escalera de conversion (ticket 319, ADR 0109): dias habiles de la cita al primer
  // abono que cuentan como "pago rapido". Vacio o nulo = el programa no lo definio.
  cortePagoRapidoDias: z
    .union([
      z.literal("").transform(() => null),
      z.null(),
      z.coerce.number().int("El corte debe ser un entero.").min(1, "El corte debe ser al menos 1 día hábil."),
    ])
    .optional(),
  // Meta de leads por día hábil (ADR 0151 punto 5): una sola, del programa. Vacío o nulo = sin meta (los lectores
  // muestran «—»); ausente = no se toca. La misma validación la usan la pestaña Programa y `editar_programa` del MCP.
  // Sin `z.union`: un decimal saldría con el «Invalid input» genérico de zod en vez del mensaje en español.
  metaLeadsDia: z
    .preprocess(
      (valor) => (typeof valor === "string" && valor.trim() === "" ? null : valor),
      z.coerce.number({ error: "La meta de leads por día debe ser un número entero." })
        .int("La meta de leads por día debe ser un número entero.")
        .min(0, "La meta de leads por día no puede ser negativa.")
        .nullable(),
    )
    .optional(),
  // Identificador de Fluxi (`data.rule_key`). Se guarda como llega, sin tocar mayúsculas: es un id del proveedor.
  // Vacío o nulo = sin conectar; ausente = no se toca.
  fluxiRuleKey: z
    .preprocess(
      (valor) => (typeof valor === "string" ? valor.trim() || null : valor),
      z.string().max(200, "El identificador de Fluxi admite máximo 200 caracteres.").nullable(),
    )
    .optional(),
});

/** Entrada validada de un programa (lo que el llamador escribe). */
export type EntradaPrograma = z.input<typeof esquemaPrograma>;
/** Programa ya validado y normalizado. */
type ProgramaValidado = z.output<typeof esquemaPrograma>;

/**
 * Un programa tal como lo ve el llamador: la fila del molde SIN el token de Calendly,
 * mas el booleano `tieneTokenCalendly`. El token es un secreto (ADR 0057 punto 2) y
 * `moldeDeCatalogo(...).listar()` hace `select()` de TODAS las columnas, asi que la
 * fuga se tapa aqui, en UN solo lugar, antes de que salga (mismo patron que
 * `sinSecreto` en `lib/catalogo/fuentes.ts` con el secreto del webhook).
 */
export interface ProgramaVistaCatalogo extends FilaCatalogo {
  /** Si el programa ya tiene token de Calendly. El valor nunca sale de aqui. */
  tieneTokenCalendly: boolean;
  /** Si el webhook de Calendly esta conectado (hay clave de firma). La clave nunca sale de aqui. */
  webhookCalendlyConectado: boolean;
}

/**
 * Quita el token de Calendly y la clave de firma de su webhook de una fila, y expone en
 * su lugar los booleanos `tieneTokenCalendly` y `webhookCalendlyConectado`. Es el unico sitio por donde una fila de programa sale hacia
 * el llamador, para que ninguna lectura del catalogo devuelva el token (ADR 0057).
 */
async function sinToken(db: Db, fila: FilaCatalogo): Promise<ProgramaVistaCatalogo> {
  const resto = { ...fila } as Record<string, unknown>;
  delete resto[["calendly", "Token"].join("")];
  delete resto[["calendly", "SigningKey"].join("")];
  const [token, clave] = await Promise.all([
    tokenCalendly(db, String(fila.id)),
    claveFirmaCalendly(db, String(fila.id)),
  ]);
  return { ...resto, tieneTokenCalendly: Boolean(token), webhookCalendlyConectado: Boolean(clave) } as ProgramaVistaCatalogo;
}

/** Valida el id como uuid; un id invalido sale como ErrorDeApp 400, nunca como 500. */
function idValido(id: string): string {
  const parsed = esquemaId.safeParse(id);
  if (!parsed.success) {
    throw new ErrorDeApp(parsed.error.issues[0]?.message ?? "Identificador inválido.", 400);
  }
  return parsed.data;
}

/** Molde sobre `programs`. Recibe la base por inyeccion. */
const columnasPrograma = { ...getTableColumns(programs) };
delete (columnasPrograma as Record<string, unknown>)[["calendly", "Token"].join("")];
delete (columnasPrograma as Record<string, unknown>)[["calendly", "SigningKey"].join("")];

function moldePrograma(db: Db) {
  return moldeDeCatalogo<ProgramaValidado>(
    {
      tabla: programs,
      nombreTabla: "programs",
      esquema: esquemaPrograma as unknown as z.ZodType<ProgramaValidado>,
      etiqueta: (fila) => String(fila.nombre),
      nombreEntidad: "un programa",
      // Solo se llega aquí por una carrera: las comprobaciones previas dicen cuál de los dos es.
      mensajeDuplicado: "Ya existe otro programa con ese nombre o identificador de Fluxi.",
      columnas: columnasPrograma,
    },
    db,
  );
}

/** Lista todos los programas (activos e inactivos), sin el token de Calendly. */
export async function listarProgramas(db: Db = dbDeLaApp): Promise<ProgramaVistaCatalogo[]> {
  const filas = await moldePrograma(db).listar();
  return Promise.all(filas.map((fila) => sinToken(db, fila)));
}

/**
 * Un programa por su id (activo o no), sin el token de Calendly ni la clave de firma, o
 * `null` si no existe. Pasa por `sinToken` como `listarProgramas`: es la lectura de la
 * ficha del programa (ticket 100), que la ve un closer, y el secreto no puede salir por
 * ahi tampoco. No decide alcance: quien llama ya resolvio que la sesion ve este programa.
 */
export async function programaPorId(db: Db, id: string): Promise<ProgramaVistaCatalogo | null> {
  return normalizando(async () => {
    const [fila] = await db.select(columnasPrograma).from(programs).where(eq(programs.id, idValido(id)));
    return fila ? sinToken(db, fila as FilaCatalogo) : null;
  });
}

/** Las herramientas aceptan el programa por nombre: dos con el mismo nombre lo vuelven ambiguo. */
async function exigirNombreLibre(db: Db, nombre: string, exceptoId?: string) {
  const [repetido] = await db.select({ id: programs.id }).from(programs)
    .where(and(
      sql`lower(${programs.nombre}) = lower(${nombre})`,
      exceptoId ? ne(programs.id, exceptoId) : undefined,
    )).limit(1);
  if (repetido) throw new ErrorDeApp("Ya existe otro programa con ese nombre.", 409);
}

/** Un aviso de Fluxi encuentra su programa por este identificador: de dos programas no se sabría cuál (ADR 0005: índice único). */
async function exigirIdentificadorDeFluxiLibre(db: Db, identificador: string, exceptoId: string) {
  const [repetido] = await db.select({ id: programs.id }).from(programs)
    .where(and(eq(programs.fluxiRuleKey, identificador), ne(programs.id, exceptoId))).limit(1);
  if (repetido) throw new ErrorDeApp("Ese identificador de Fluxi ya es de otro programa.", 409);
}

/**
 * Crea un programa. La entrada se valida con el esquema compartido.
 *
 * Nace INACTIVO: es el default de `programs.activo`. El token no entra por el alta:
 * se conecta desde Integraciones. El programa se activa después con `reactivarPrograma`,
 * que aplica el registro de configuración (ADR 0132), asi que un programa recien creado
 * no se puede activar hasta completar sus pasos exigidos.
 */
export async function crearPrograma(
  db: Db,
  actorId: string,
  input: EntradaPrograma,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<ProgramaVistaCatalogo> {
  return normalizando(async () => {
    const datos = esquemaPrograma.parse(input);
    await exigirNombreLibre(db, datos.nombre);
    const id = crypto.randomUUID();
    try {
      await ejecutarJuntas(db, (tx) => [
        (tx as Db).insert(programs).values({
          id,
          ...datos,
        }),
        ...Object.entries(datos).map(([campo, valor]) => (tx as Db).insert(changeLog).values({
          tabla: "programs",
          registroId: id,
          etiqueta: datos.nombre,
          campo,
          valorAnterior: null,
          valorNuevo: valor == null ? null : String(valor),
          origen: opciones.origen ?? "app",
          userId: actorId,
        })),
      ]);
    } catch (error) {
      if (esViolacionUnica(error)) throw new ErrorDeApp("Ya existe un programa con ese nombre o slug.", 409);
      throw error;
    }
    const fila = await programaPorId(db, id);
    if (!fila) throw new Error("El programa creado no se pudo leer.");
    return fila;
  });
}

/**
 * Edita un programa. Valida id (uuid) y entrada. El slug es inmutable: editarlo con
 * uno distinto al guardado es un 400 con mensaje claro. El molde solo ve el slug
 * actual, asi que nunca lo reescribe.
 */
export async function editarPrograma(
  db: Db,
  actorId: string,
  id: string,
  input: EntradaPrograma,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<ProgramaVistaCatalogo> {
  return normalizando(async () => {
    const objetivoId = idValido(id);
    const datos = esquemaPrograma.parse(input);
    const [actual] = await db.select(columnasPrograma).from(programs).where(eq(programs.id, objetivoId));
    if (!actual) throw new ErrorDeApp("No existe un programa con ese id.", 404);
    if (datos.slug !== actual.slug) {
      throw new ErrorDeApp(
        "El slug de un programa no se puede cambiar: las URLs guardadas dependen de él.",
        400,
      );
    }
    await exigirNombreLibre(db, datos.nombre, objetivoId);
    if (datos.fluxiRuleKey) await exigirIdentificadorDeFluxiLibre(db, datos.fluxiRuleKey, objetivoId);
    // Editar un programa ACTIVO que hoy no tiene fuente principal (dos de produccion
    // estaban asi el 6-oct) no se rompe: la reja solo aplica al ACTIVAR, no a editar los
    // datos de una fila que ya estaba activa.
    const fila = await moldePrograma(db).editar(actorId, objetivoId, datos, opciones.origen);
    return sinToken(db, fila);
  });
}

/** Desactiva un programa (no lo borra). Lo saca de la navegacion, conserva sus datos. */
export async function desactivarPrograma(
  db: Db,
  actorId: string,
  id: string,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<ProgramaVistaCatalogo> {
  return normalizando(async () => {
    const fila = await moldePrograma(db).desactivar(actorId, idValido(id), opciones.origen);
    return sinToken(db, fila);
  });
}

/**
 * Reactiva un programa desactivado. Aplica los pasos exigidos del registro de
 * configuración (ADR 0132): si falta alguno no se activa (422), y la fila no se mueve
 * (ni `change_log`), porque la comprobacion corre ANTES de que el molde escriba nada.
 */
export async function reactivarPrograma(
  db: Db,
  actorId: string,
  id: string,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<ProgramaVistaCatalogo> {
  return normalizando(async () => {
    const objetivoId = idValido(id);
    const [actual] = await db.select(columnasPrograma).from(programs).where(eq(programs.id, objetivoId));
    if (!actual) throw new ErrorDeApp("No existe un programa con ese id.", 404);
    const pendientes = pasosPendientes(await hechosDeConfiguracion(db, objetivoId), {
      soloExigidos: true,
    });
    if (pendientes.length) {
      throw new ErrorDeApp(mensajeDeActivacionBloqueada(pendientes), 422);
    }
    const fila = await moldePrograma(db).reactivar(actorId, objetivoId, opciones.origen);
    return sinToken(db, fila);
  });
}

// ─────────────────────────────────────────────── plantilla de lead (ADR 0019, 016)

/**
 * El esquema de la plantilla de lead: un record de campo → patron (texto o lista),
 * igual que el mapeo de una fuente. Vacio = el programa no ajusta nada y sus fuentes
 * heredan el defecto del codigo. Que los patrones cuadren con encabezados reales lo
 * decide la prueba de la fuente, no zod.
 */
const esquemaPlantillaLead: z.ZodType<MapeoColumnas> = z.record(
  z.string(),
  z.union([z.string(), z.array(z.string())]),
);

export type EntradaPlantillaLead = z.input<typeof esquemaPlantillaLead>;

/** Convierte un valor a texto para `change_log` (que guarda todo como texto). */
function aTextoLog(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  const s = JSON.stringify(valor);
  return s === "{}" ? null : s;
}

/**
 * Edita la plantilla de lead de un programa (ADR 0019, ticket 016). Vive aparte del
 * esquema del programa a proposito: `esquemaPrograma` no la incluye para que
 * `editarPrograma` nunca la pise por accidente, y esta operacion nunca toca los
 * demas campos.
 *
 * NO usa el molde generico porque la plantilla no es una fila propia sino una
 * columna del programa; pero respeta el contrato del ADR 0012 igual: valida con un
 * solo esquema y escribe `change_log` (una fila para el campo `plantilla_lead`) en
 * el mismo lote atomico. Si nada cambia, no escribe. Una plantilla vacia se guarda
 * como `null` (el programa no ajusta nada).
 */
export async function editarPlantillaLead(
  db: Db,
  actorId: string,
  id: string,
  input: EntradaPlantillaLead,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<ProgramaVistaCatalogo> {
  return normalizando(async () => {
    const objetivoId = idValido(id);
    const plantilla = esquemaPlantillaLead.parse(input);
    const valor: MapeoColumnas | null = Object.keys(plantilla).length ? plantilla : null;

    const [actual] = await db.select(columnasPrograma).from(programs).where(eq(programs.id, objetivoId));
    if (!actual) throw new ErrorDeApp("No existe un programa con ese id.", 404);

    const antes = aTextoLog(actual.plantillaLead);
    const ahora = aTextoLog(valor);
    // Nada cambio: no se toca la fila ni se escribe en change_log.
    if (antes === ahora) return sinToken(db, actual as FilaCatalogo);

    await ejecutarJuntas(db, (tx) => [
      (tx as Db)
        .update(programs)
        .set({ plantillaLead: valor })
        .where(eq(programs.id, objetivoId)),
      (tx as Db).insert(changeLog).values({
        tabla: "programs",
        registroId: objetivoId,
        etiqueta: String(actual.nombre),
        campo: "plantilla_lead",
        valorAnterior: antes,
        valorNuevo: ahora,
        origen: opciones.origen ?? "app",
        userId: actorId,
      }),
    ]);

    const [fila] = await db.select(columnasPrograma).from(programs).where(eq(programs.id, objetivoId));
    return sinToken(db, fila as FilaCatalogo);
  });
}
