import { and, asc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db as dbDeLaApp } from "@/lib/db";
import { changeLog, miembrosPrograma, miembrosProgramaCalendlyExtra, programs, users, usuariosProgramasAlcance, usuariosWhatsapp } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ejecutarJuntas } from "@/lib/db/ejecutar-juntas";
import { esViolacionUnica } from "@/lib/db/errores";
import { cuentasDeCalendly, type CuentaDeCalendly } from "@/lib/calendly/cuentas";
import type { FetchLike } from "@/lib/calendly/cita";
import { asignarLlamadasDelHost, type LoQuePasaAlHost } from "@/lib/calendly/rellenar-closer";
import { eventosDeCuenta, traduciendoErrorDeCalendly, type TipoDeEventoCalendly } from "@/lib/calendly/escritura";
import type { OrigenOperativo } from "@/lib/crm/rastro";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import { administraGlobal, administraUsuarios, admiteSoloLectura, AuthorizationError, esAccesoTotal, esAdministrador, puedeSerMiembro, puedeTocarMembresia, ROLES, tieneAlcanceConfigurable, trabajaLeads, type Rol } from "@/lib/auth/roles";
import { idsDeProgramasVisibles, programasDelAlcance } from "@/lib/auth/alcance";
import { moldeDeCatalogo, type FilaCatalogo } from "./molde";
import { tokenCalendly } from "@/lib/integraciones";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";

/**
 * Usuarios y closers (ticket 015, ADR 0012), sobre el molde de catalogo.
 *
 * Un usuario es una instancia editable: el gerente da de alta closers y otros
 * gerentes desde la app, sin CLI (Mani, 16-sep). La tabla `users` ya tiene `id` y
 * `activo`, asi que el molde maneja la fila del usuario (crear/editar/desactivar/
 * reactivar + `change_log` por campo que cambia). Lo que el molde NO expresa vive
 * aca:
 *
 *  - **Membresias de programa.** `programas` es un arreglo, no una columna: al
 *    guardar se sincroniza `miembros_programa` (activa/inserta las elegidas,
 *    desactiva las quitadas — nunca DELETE, ADR 0012), y cada cambio va a
 *    `change_log` con el `userId` de quien lo hizo.
 *  - **Regla de negocio del rol.** La identidad es `users.id`; `closerId` es opcional
 *    y solo reconoce el texto historico de las hojas (ticket 167).
 *  - **Proteccion del ultimo administrador.** Un gerente no puede quitarse su
 *    propio rol ni desactivarse (evita quedar sin administradores). Es un 400.
 *
 * La base se recibe por inyeccion (por defecto la de la app) para correr los tests
 * sobre PGlite sin Neon. Este archivo NO lleva `"use server"`: es logica pura que
 * las server actions envuelven, igual que `lib/catalogo/operaciones.ts`.
 */

/** id de un usuario: uuid o error de validacion (400). */
const esquemaId = z.string().uuid("El identificador no es válido.");

/**
 * El unico esquema zod de un usuario. Lo usan la pantalla, las server actions y el
 * CLI de emergencia (`npm run usuarios`): una sola validacion de la misma entidad.
 *
 * `email` se normaliza a minusculas y sin espacios (es la llave del allowlist). La
 * `closerId` es opcional para todos los roles: ya no identifica al usuario.
 */
export const esquemaUsuario = z.object({
    email: z
      .string()
      .trim()
      .toLowerCase()
      .min(1, "El correo es obligatorio.")
      .email("El correo no es válido."),
    nombre: z
      .string()
      .trim()
      .max(120, "Máximo 120 caracteres.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    rol: z.enum(ROLES),
    operaComoCloser: z.boolean().default(false),
    soloLectura: z.boolean().default(false),
    /** closer_id de la BBDD (ADR 0011). Vacio se guarda como null. */
    closerId: z
      .string()
      .trim()
      .max(80, "Máximo 80 caracteres.")
      .optional()
      .default("")
      .transform((v) => (v && v.length > 0 ? v : null)),
    /** Programas donde el usuario vende. Cada uno es un uuid de `programs`. */
    programas: z.array(z.string().uuid("Programa inválido.")).optional(),
    /**
     * Cuenta de Calendly por programa, solo al crear (382): una persona puede usar un correo
     * distinto en cada organizacion. Se vincula en la misma transaccion del alta.
     */
    calendlyPorPrograma: z
      .record(z.string().uuid("Programa inválido."), z.string().trim().toLowerCase().email("El correo de Calendly no es válido.").or(z.literal("")))
      .optional(),
  });

/** Unico esquema de los numeros de WhatsApp; acepta separadores humanos y guarda solo digitos. */
export const esquemaWhatsappDeUsuario = z.object({
  telefono: z.string()
    .transform((valor) => valor.replace(/[\s+-]/g, ""))
    .pipe(z.string().regex(/^[0-9]{8,15}$/, "Escribe un número de 8 a 15 dígitos, con indicativo.")),
}).strict();

/** Entrada validada de un usuario (lo que el llamador escribe). */
export type EntradaUsuario = z.input<typeof esquemaUsuario>;
/** Usuario ya validado y normalizado. */
export type UsuarioValidado = z.output<typeof esquemaUsuario>;

/**
 * Valida y normaliza la entrada de un usuario con el esquema compartido. Lo usa el
 * CLI de emergencia (`scripts/usuarios.ts`), que necesita la misma validacion que
 * la pantalla sin tocar la base. Acepta `unknown` a proposito: el CLI arma la
 * entrada con argumentos de linea de comandos (todos `string`), y es el esquema
 * quien decide si el rol es valido, no el tipo. Lanza `ZodError` si no valida.
 */
export function parsearEntradaUsuario(input: unknown): UsuarioValidado {
  return esquemaUsuario.parse(input);
}

/** Valida el id como uuid; un id invalido sale como ErrorDeApp 400, nunca como 500. */
function idValido(id: string): string {
  const parsed = esquemaId.safeParse(id);
  if (!parsed.success) {
    throw new ErrorDeApp(parsed.error.issues[0]?.message ?? "Identificador inválido.", 400);
  }
  return parsed.data;
}

/** Columnas de `users` que el molde administra (todo menos `programas`). */
type CamposUsuario = {
  email: string;
  nombre: string | null;
  rol: (typeof ROLES)[number];
  operaComoCloser: boolean;
  soloLectura: boolean;
  closerId: string | null;
};

export interface ActorDeUsuarios {
  id: string;
  rol: Rol | null;
}

interface ContextoDeActor {
  global: boolean;
  programas: Set<string>;
}

async function contextoDeActor(db: Db, actor: ActorDeUsuarios): Promise<ContextoDeActor> {
  if (!administraUsuarios(actor.rol)) throw new AuthorizationError("No autorizado.");
  // La lectura central del alcance (una vez por solicitud): los programas visibles la piden también (8-dic: la misma
  // consulta dos veces en /ajustes/usuarios).
  const alcanceExplicito = await programasDelAlcance(actor.id, db);
  return {
    global: administraGlobal({ rol: actor.rol, alcanceLimitado: alcanceExplicito.size > 0 }),
    programas: await idsDeProgramasVisibles(actor.id, actor.rol, db),
  };
}

function exigirProgramasDentroDelAlcance(
  contexto: ContextoDeActor,
  programasElegidos: readonly string[],
  requiereAlguno = false,
): void {
  if (contexto.global) return;
  if ((requiereAlguno && programasElegidos.length === 0)
    || programasElegidos.some((programId) => !contexto.programas.has(programId))) {
    throw new AuthorizationError("No puedes administrar usuarios fuera de tu alcance.");
  }
}

async function programasDelObjetivo(db: Db, userId: string): Promise<Set<string>> {
  const [membresias, alcances] = await Promise.all([
    db.select({ programId: miembrosPrograma.programId }).from(miembrosPrograma)
      .where(and(eq(miembrosPrograma.userId, userId), eq(miembrosPrograma.activo, true))),
    db.select({ programId: usuariosProgramasAlcance.programId }).from(usuariosProgramasAlcance)
      .where(eq(usuariosProgramasAlcance.userId, userId)),
  ]);
  return new Set([...membresias, ...alcances].map((fila) => fila.programId));
}

async function exigirObjetivoDentroDelAlcance(
  db: Db,
  contexto: ContextoDeActor,
  objetivoId: string,
) {
  const [objetivo] = await db.select().from(users).where(eq(users.id, objetivoId)).limit(1);
  if (!objetivo) throw new ErrorDeApp("No existe el usuario.", 404);
  if (contexto.global) return objetivo;
  const programas = await programasDelObjetivo(db, objetivoId);
  if (esAccesoTotal(objetivo.rol) || programas.size === 0
    || [...programas].some((programId) => !contexto.programas.has(programId))) {
    throw new AuthorizationError("No puedes administrar este usuario.");
  }
  return objetivo;
}

/** Molde sobre `users` para la fila del usuario. Recibe la base por inyeccion. */
function moldeUsuarios(db: Db) {
  return moldeDeCatalogo<CamposUsuario>(
    {
      tabla: users,
      nombreTabla: "users",
      // El molde revalida en runtime, pero aca la entrada ya viene validada por
      // `esquemaUsuario`; este esquema solo describe la forma de las columnas que
      // el molde escribe (sin `programas`, que se sincroniza aparte).
      esquema: z.object({
        email: z.string(),
        nombre: z.string().nullable(),
        rol: z.enum(ROLES),
        operaComoCloser: z.boolean(),
        soloLectura: z.boolean(),
        closerId: z.string().nullable(),
      }) as unknown as z.ZodType<CamposUsuario>,
      etiqueta: (fila) => String(fila.email),
      nombreEntidad: "un usuario",
    },
    db,
  );
}

/** Separa los campos de la fila `users` del arreglo de programas. */
function separar(datos: UsuarioValidado): { campos: CamposUsuario; programas?: string[] } {
  const { programas, calendlyPorPrograma: _porPrograma, ...campos } = datos;
  void _porPrograma;
  // Donde la marca no cambia nada se guarda apagada: así cambiar de rol después no la enciende por sorpresa.
  return { campos: { ...campos, soloLectura: campos.soloLectura && admiteSoloLectura(campos.rol) }, programas };
}

/**
 * Sincroniza `miembros_programa` de un usuario contra la lista de programas
 * elegida. Activa/inserta los elegidos, desactiva los quitados — nunca DELETE. Cada
 * cambio (alta, reactivacion, desactivacion) deja una fila en `change_log`. El id
 * de cada membresia nueva se genera en codigo para que quepa en el mismo lote
 * (`ejecutarJuntas`, ADR 0020).
 */
async function sincronizarMembresias(
  db: Db,
  actorId: string,
  userId: string,
  etiqueta: string,
  programasElegidos: readonly string[],
): Promise<void> {
  const existentes = await db
    .select()
    .from(miembrosPrograma)
    .where(eq(miembrosPrograma.userId, userId));
  const porPrograma = new Map(existentes.map((m) => [m.programId, m]));
  const elegidos = new Set(programasElegidos);

  const escrituras: ((tx: Db) => Promise<unknown>)[] = [];

  // Alta o reactivacion de los elegidos.
  for (const programId of elegidos) {
    const actual = porPrograma.get(programId);
    if (!actual) {
      const id = crypto.randomUUID();
      escrituras.push((tx) =>
        tx.insert(miembrosPrograma).values({ id, userId, programId, activo: true }),
      );
      escrituras.push((tx) =>
        tx.insert(changeLog).values({
          tabla: "miembros_programa",
          registroId: id,
          etiqueta,
          campo: "activo",
          valorAnterior: null,
          valorNuevo: "true",
          origen: "app" as const,
          userId: actorId,
        }),
      );
    } else if (!actual.activo) {
      escrituras.push((tx) =>
        tx
          .update(miembrosPrograma)
          .set({ activo: true })
          .where(eq(miembrosPrograma.id, actual.id)),
      );
      escrituras.push((tx) =>
        tx.insert(changeLog).values({
          tabla: "miembros_programa",
          registroId: actual.id,
          etiqueta,
          campo: "activo",
          valorAnterior: "false",
          valorNuevo: "true",
          origen: "app" as const,
          userId: actorId,
        }),
      );
    }
  }

  const salientes = existentes.filter((m) => m.activo && !elegidos.has(m.programId)).map((m) => m.id);
  const adicionales = salientes.length === 0
    ? []
    : await db.select().from(miembrosProgramaCalendlyExtra).where(inArray(miembrosProgramaCalendlyExtra.membresiaId, salientes));

  // Desactivacion de las que ya no estan elegidas (nunca se borran).
  for (const actual of existentes) {
    if (!elegidos.has(actual.programId) && actual.activo) {
      escrituras.push((tx) =>
        tx
          .update(miembrosPrograma)
          .set({ activo: false, setterPorDefecto: false, calendlyEmail: null, calendlyEventType: null })
          .where(eq(miembrosPrograma.id, actual.id)),
      );
      // Una membresía inactiva no se puede editar: lo que no suelte aquí queda ocupado para siempre.
      const deEsta = adicionales.filter((a) => a.membresiaId === actual.id);
      if (deEsta.length > 0) {
        escrituras.push((tx) =>
          tx.delete(miembrosProgramaCalendlyExtra).where(eq(miembrosProgramaCalendlyExtra.membresiaId, actual.id)),
        );
      }
      const soltado = [
        { campo: "calendlyEmail", valorAnterior: actual.calendlyEmail },
        { campo: "calendlyEventType", valorAnterior: actual.calendlyEventType },
        ...deEsta.map((a) => ({ campo: "calendlyEmailAdicional", valorAnterior: a.email })),
      ];
      for (const { campo, valorAnterior } of soltado) {
        if (valorAnterior === null) continue;
        escrituras.push((tx) =>
          tx.insert(changeLog).values({
            tabla: "miembros_programa",
            registroId: actual.id,
            etiqueta,
            campo,
            valorAnterior,
            valorNuevo: null,
            origen: "app" as const,
            userId: actorId,
          }),
        );
      }
      escrituras.push((tx) =>
        tx.insert(changeLog).values({
          tabla: "miembros_programa",
          registroId: actual.id,
          etiqueta,
          campo: "activo",
          valorAnterior: "true",
          valorNuevo: "false",
          origen: "app" as const,
          userId: actorId,
        }),
      );
      if (actual.setterPorDefecto) {
        escrituras.push((tx) =>
          tx.insert(changeLog).values({
            tabla: "miembros_programa",
            registroId: actual.id,
            etiqueta,
            campo: "setterPorDefecto",
            valorAnterior: "true",
            valorNuevo: "false",
            origen: "app" as const,
            userId: actorId,
          }),
        );
      }
    }
  }

  if (escrituras.length === 0) return;
  await ejecutarJuntas(db, (tx) => escrituras.map((f) => f(tx)));
}

/** Programas activos (uuids) donde vende un usuario. */
async function programasDe(db: Db, userId: string): Promise<string[]> {
  const filas = await db
    .select()
    .from(miembrosPrograma)
    .where(and(eq(miembrosPrograma.userId, userId), eq(miembrosPrograma.activo, true)));
  return filas.map((m) => m.programId);
}

/**
 * Impide que un administrador logueado se degrade o se desactive a si mismo: es la
 * salvaguarda contra quedarse sin administradores. Solo aplica cuando el objetivo
 * es el propio actor.
 *
 * Administrador son hoy dos roles, `gerente` y `developer` (ADR 0025), asi que la
 * pregunta se le hace a `esAdministrador` y no a un literal: pasar de uno al otro es
 * legitimo (no se pierde administracion) y se permite; lo que se bloquea es caer a
 * `closer` o desactivarse, que son las dos formas de cerrarse la puerta desde
 * adentro.
 */
async function protegerAdministrador(
  db: Db,
  actorId: string,
  objetivoId: string,
  opciones: { rolNuevo?: (typeof ROLES)[number]; soloLecturaNueva?: boolean; desactivando?: boolean },
): Promise<void> {
  if (actorId !== objetivoId) return;
  const [actor] = await db.select().from(users).where(eq(users.id, actorId));
  if (!actor || !esAdministrador(actor.rol)) return;

  if (opciones.desactivando) {
    throw new ErrorDeApp("No puedes desactivarte a ti mismo.", 400);
  }
  if (opciones.rolNuevo && !esAdministrador(opciones.rolNuevo)) {
    throw new ErrorDeApp("No puedes quitarte a ti mismo el rol de administrador.", 400);
  }
  // Con la marca puesta ya no podría quitársela (ADR 0167).
  if (opciones.soloLecturaNueva) {
    throw new ErrorDeApp("No puedes dejar tu propia cuenta en solo lectura.", 400);
  }
}

/** Un usuario con sus programas activos, para la pantalla. */
export interface UsuarioConProgramas extends FilaCatalogo {
  email: string;
  nombre: string | null;
  rol: (typeof ROLES)[number];
  operaComoCloser: boolean;
  soloLectura: boolean;
  closerId: string | null;
  programas: string[];
  programasQueVe: string[];
  whatsapps: string[];
  /** Cuando entro el usuario (fecha de creacion de la fila). */
  creadoEn: Date;
}

/** Lista todos los usuarios (activos e inactivos) con sus programas activos. */
export async function listarUsuarios(
  db: Db = dbDeLaApp,
  actor?: ActorDeUsuarios,
): Promise<UsuarioConProgramas[]> {
  const filas = await db.select().from(users);
  const membresias = await db.select().from(miembrosPrograma);
  const alcances = await db.select().from(usuariosProgramasAlcance);
  const whatsapps = await db.select().from(usuariosWhatsapp);
  const activasPorUsuario = new Map<string, string[]>();
  for (const m of membresias) {
    if (!m.activo) continue;
    const lista = activasPorUsuario.get(m.userId) ?? [];
    lista.push(m.programId);
    activasPorUsuario.set(m.userId, lista);
  }
  const alcancePorUsuario = new Map<string, string[]>();
  for (const alcance of alcances) {
    const lista = alcancePorUsuario.get(alcance.userId) ?? [];
    lista.push(alcance.programId);
    alcancePorUsuario.set(alcance.userId, lista);
  }
  const whatsappsPorUsuario = new Map<string, string[]>();
  for (const whatsapp of whatsapps) {
    const lista = whatsappsPorUsuario.get(whatsapp.userId) ?? [];
    lista.push(whatsapp.telefono);
    whatsappsPorUsuario.set(whatsapp.userId, lista);
  }
  for (const lista of whatsappsPorUsuario.values()) lista.sort();
  const resultado = filas.map((u) => ({
    id: u.id,
    activo: u.activo,
    email: u.email,
    nombre: u.nombre,
    rol: u.rol,
    operaComoCloser: u.operaComoCloser,
    soloLectura: u.soloLectura,
    closerId: u.closerId,
    programas: activasPorUsuario.get(u.id) ?? [],
    programasQueVe: alcancePorUsuario.get(u.id) ?? [],
    whatsapps: whatsappsPorUsuario.get(u.id) ?? [],
    creadoEn: u.createdAt,
  }));
  if (!actor) return resultado;
  const contexto = await contextoDeActor(db, actor);
  if (contexto.global) return resultado;
  return resultado.filter((usuario) => {
    if (esAccesoTotal(usuario.rol)) return false;
    const programas = new Set([...usuario.programas, ...usuario.programasQueVe]);
    return programas.size > 0 && [...programas].every((programId) => contexto.programas.has(programId));
  });
}

/** Agrega un numero y su fila de auditoria, limitado por el alcance del administrador. */
export async function agregarWhatsappDeUsuario(
  db: Db,
  actor: ActorDeUsuarios,
  userId: string,
  input: z.input<typeof esquemaWhatsappDeUsuario>,
): Promise<void> {
  return normalizando(async () => {
    const objetivoId = idValido(userId);
    const { telefono } = esquemaWhatsappDeUsuario.parse(input);
    const contexto = await contextoDeActor(db, actor);
    const objetivo = await exigirObjetivoDentroDelAlcance(db, contexto, objetivoId);
    const [ocupado] = await db.select({ userId: usuariosWhatsapp.userId })
      .from(usuariosWhatsapp).where(eq(usuariosWhatsapp.telefono, telefono)).limit(1);
    if (ocupado) {
      throw new ErrorDeApp(
        ocupado.userId === objetivoId
          ? "Ese número ya está guardado para esta persona."
          : "Ese número de WhatsApp ya está asignado a otra persona.",
        409,
      );
    }
    const id = crypto.randomUUID();
    try {
      await (db as { transaction: (fn: (tx: Db) => Promise<void>) => Promise<void> }).transaction(async (tx) => {
        await tx.insert(usuariosWhatsapp).values({ id, userId: objetivoId, telefono });
        await tx.insert(changeLog).values({
          tabla: "usuarios_whatsapp",
          registroId: id,
          etiqueta: objetivo.email,
          campo: "telefono",
          valorAnterior: null,
          valorNuevo: telefono,
          origen: "app",
          userId: actor.id,
        });
      });
    } catch (error) {
      if (esViolacionUnica(error)) {
        throw new ErrorDeApp("Ese número de WhatsApp ya está asignado a otra persona.", 409);
      }
      throw error;
    }
  });
}

/** Quita un numero de la persona y conserva el cambio en la bitacora. */
export async function quitarWhatsappDeUsuario(
  db: Db,
  actor: ActorDeUsuarios,
  userId: string,
  input: z.input<typeof esquemaWhatsappDeUsuario>,
): Promise<void> {
  return normalizando(async () => {
    const objetivoId = idValido(userId);
    const { telefono } = esquemaWhatsappDeUsuario.parse(input);
    const contexto = await contextoDeActor(db, actor);
    const objetivo = await exigirObjetivoDentroDelAlcance(db, contexto, objetivoId);
    const [actual] = await db.select({ id: usuariosWhatsapp.id })
      .from(usuariosWhatsapp)
      .where(and(eq(usuariosWhatsapp.userId, objetivoId), eq(usuariosWhatsapp.telefono, telefono)))
      .limit(1);
    if (!actual) throw new ErrorDeApp("Ese número no está guardado para esta persona.", 404);
    await (db as { transaction: (fn: (tx: Db) => Promise<void>) => Promise<void> }).transaction(async (tx) => {
      await tx.delete(usuariosWhatsapp).where(eq(usuariosWhatsapp.id, actual.id));
      await tx.insert(changeLog).values({
        tabla: "usuarios_whatsapp",
        registroId: actual.id,
        etiqueta: objetivo.email,
        campo: "telefono",
        valorAnterior: telefono,
        valorNuevo: null,
        origen: "app",
        userId: actor.id,
      });
    });
  });
}

/** Una persona de la lista "ver como" del developer. */
export interface UsuarioSuplantable {
  id: string;
  nombre: string;
  email: string;
  rol: Rol;
}

/**
 * Las personas ACTIVAS que el developer puede suplantar ("Ver como persona", ticket 172,
 * ampliado a todos los roles el 31-oct): toda cuenta activa que no sea de acceso total,
 * ordenada por rol y nombre. Es la misma regla que valida `sesionEfectiva`, y como se lee
 * de `users` en cada carga del layout, una persona nueva o un rol nuevo aparece solo.
 * Entra al menú por props; el componente cliente nunca importa `lib/db`.
 */
export async function usuariosSuplantables(db: Db = dbDeLaApp): Promise<UsuarioSuplantable[]> {
  const filas = await db
    .select({ id: users.id, nombre: users.nombre, email: users.email, rol: users.rol })
    .from(users)
    .where(eq(users.activo, true))
    .orderBy(asc(users.nombre), asc(users.email));
  return filas
    .filter((f) => !esAccesoTotal(f.rol))
    .map((f) => ({ id: f.id, nombre: f.nombre ?? f.email, email: f.email, rol: f.rol }));
}

/** Crea un usuario y sus membresias. La entrada se valida con el esquema compartido. */
export async function crearUsuario(
  db: Db,
  actor: ActorDeUsuarios,
  input: EntradaUsuario,
  opciones: { fetch?: FetchLike } = {},
): Promise<UsuarioConProgramas> {
  return normalizando(async () => {
    const datos = esquemaUsuario.parse(input);
    const [duplicado] = await db.select({ id: users.id, activo: users.activo }).from(users).where(eq(users.email, datos.email)).limit(1);
    if (duplicado) {
      throw new ErrorDeApp(
        duplicado.activo
          ? "Ya existe un usuario con ese correo."
          : "Ya existe un usuario con ese correo y está desactivado. Búscalo en la lista y reactívalo: conserva sus programas y su Calendly.",
        409,
      );
    }
    const contexto = await contextoDeActor(db, actor);
    if (esAccesoTotal(datos.rol) && !esAccesoTotal(actor.rol)) {
      throw new AuthorizationError("No puedes crear un usuario developer.");
    }
    const { campos, programas } = separar(datos);
    const elegidos = programas ?? [];
    exigirProgramasDentroDelAlcance(contexto, elegidos, tieneAlcanceConfigurable(campos.rol));
    return (db as { transaction: (fn: (tx: Db) => Promise<UsuarioConProgramas>) => Promise<UsuarioConProgramas> })
      .transaction(async (tx) => {
        const fila = await moldeUsuarios(tx).crear(actor.id, campos);
        if (tieneAlcanceConfigurable(campos.rol)) {
          await guardarAlcanceDeUsuario(tx, actor, fila.id, elegidos.length === 0 ? null : elegidos);
        } else if (programas) {
          await sincronizarMembresias(tx, actor.id, fila.id, campos.email, elegidos);
          const porPrograma = datos.calendlyPorPrograma ?? {};
          if (trabajaLeads({ rol: campos.rol, operaComoCloser: campos.operaComoCloser })) {
            const membresias = await tx.select({ id: miembrosPrograma.id, programId: miembrosPrograma.programId })
              .from(miembrosPrograma)
              .where(and(eq(miembrosPrograma.userId, fila.id), eq(miembrosPrograma.activo, true)));
            for (const membresia of membresias) {
              const calendlyEmail = porPrograma[membresia.programId];
              if (!calendlyEmail) continue;
              await asignarCalendlyDeMembresia(tx, actor.id, { membresiaId: membresia.id, calendlyEmail }, opciones);
            }
          }
        }
        const usuario = (await listarUsuarios(tx)).find((item) => item.id === fila.id);
        if (!usuario) throw new ErrorDeApp("No existe el usuario.", 404);
        return usuario;
      });
  });
}

/** Edita un usuario y sincroniza sus membresias. Valida id (uuid) y entrada. */
export async function editarUsuario(
  db: Db,
  actor: ActorDeUsuarios,
  id: string,
  input: EntradaUsuario,
): Promise<UsuarioConProgramas> {
  return normalizando(async () => {
    const objetivoId = idValido(id);
    const datos = esquemaUsuario.parse(input);
    const contexto = await contextoDeActor(db, actor);
    const objetivo = await exigirObjetivoDentroDelAlcance(db, contexto, objetivoId);
    if (objetivo.rol !== datos.rol
      && (tieneAlcanceConfigurable(datos.rol) || esAccesoTotal(datos.rol))
      && !contexto.global) {
      throw new AuthorizationError("No puedes asignar ese rol.");
    }
    // El correo es la llave de entrada (la autenticacion busca la cuenta por el): cambiarselo a
    // alguien es quedarse con su cuenta. Solo un administrador global lo cambia.
    if (!contexto.global && datos.email !== objetivo.email.trim().toLowerCase()) {
      throw new AuthorizationError("No puedes cambiar el correo de este usuario.");
    }
    const { campos, programas } = separar(datos);
    await protegerAdministrador(db, actor.id, objetivoId, { rolNuevo: datos.rol, soloLecturaNueva: campos.soloLectura });
    if (programas && !tieneAlcanceConfigurable(campos.rol)) {
      exigirProgramasDentroDelAlcance(contexto, programas);
    }
    const fila = await moldeUsuarios(db).editar(actor.id, objetivoId, campos);
    if (programas && !tieneAlcanceConfigurable(campos.rol)) {
      await sincronizarMembresias(db, actor.id, objetivoId, campos.email, programas);
    }
    return {
      ...(fila as UsuarioConProgramas),
      programas: await programasDe(db, objetivoId),
      programasQueVe: (await listarUsuarios(db)).find((u) => u.id === objetivoId)?.programasQueVe ?? [],
    };
  });
}

/**
 * Sincroniza el alcance explícito de un gerente o paid trafficker. `null` significa
 * Todos (cero filas); una lista no vacía significa Solo estos. La tabla es puente y
 * se borra de verdad, pero el cambio completo queda auditado como una sola decisión.
 */
export async function guardarAlcanceDeUsuario(
  db: Db,
  actor: { id: string; rol: Rol | null },
  id: string,
  programasElegidos: readonly string[] | null,
): Promise<void> {
  const contexto = await contextoDeActor(db, actor);
  const objetivoId = idValido(id);
  const [objetivo] = await db.select().from(users).where(eq(users.id, objetivoId)).limit(1);
  if (!objetivo) throw new ErrorDeApp("No existe el usuario.", 404);
  if (!tieneAlcanceConfigurable(objetivo.rol)) {
    throw new ErrorDeApp("Este rol no admite un alcance de programas.", 400);
  }

  const elegidos = programasElegidos === null
    ? []
    : [...new Set(programasElegidos.map((programId) => esquemaId.parse(programId)))];
  if (!contexto.global && (programasElegidos === null || elegidos.length === 0)) {
    throw new AuthorizationError("No puedes dejar este usuario sin límite de programas.");
  }
  exigirProgramasDentroDelAlcance(contexto, elegidos, !contexto.global);
  if (programasElegidos !== null && elegidos.length === 0) {
    throw new ErrorDeApp("Elige al menos un programa o selecciona Todos.", 400);
  }
  if (elegidos.length > 0) {
    const existentes = await db.select({ id: programs.id }).from(programs);
    const ids = new Set(existentes.map((programa) => programa.id));
    if (elegidos.some((programId) => !ids.has(programId))) {
      throw new ErrorDeApp("Uno de los programas no existe.", 404);
    }
  }

  const actuales = await db
    .select({ programId: usuariosProgramasAlcance.programId })
    .from(usuariosProgramasAlcance)
    .where(eq(usuariosProgramasAlcance.userId, objetivoId));
  const antes = actuales.map((fila) => fila.programId).sort();
  const despues = [...elegidos].sort();
  if (JSON.stringify(antes) === JSON.stringify(despues)) return;

  await ejecutarJuntas(db, (tx) => [
    tx.delete(usuariosProgramasAlcance).where(eq(usuariosProgramasAlcance.userId, objetivoId)),
    ...(despues.length > 0
      ? [tx.insert(usuariosProgramasAlcance).values(despues.map((programId) => ({ userId: objetivoId, programId })))]
      : []),
    tx.insert(changeLog).values({
      tabla: "usuarios_programas_alcance",
      registroId: objetivoId,
      etiqueta: objetivo.email,
      campo: "programas_que_ve",
      valorAnterior: antes.length === 0 ? "Todos" : JSON.stringify(antes),
      valorNuevo: despues.length === 0 ? "Todos" : JSON.stringify(despues),
      origen: "app" as const,
      userId: actor.id,
    }),
  ]);
}

/**
 * Un actor limitado solo toca a quien ya esta del todo dentro de su alcance (ADR 0118). La usa
 * "Agregar existente" del Equipo: sin esto, agregar a un closer de otro programa a MI programa
 * lo expone en mi equipo aunque sea de alguien ajeno.
 */
export async function exigirUsuarioDentroDelAlcance(
  db: Db,
  actor: ActorDeUsuarios,
  userId: string,
): Promise<void> {
  const contexto = await contextoDeActor(db, actor);
  await exigirObjetivoDentroDelAlcance(db, contexto, idValido(userId));
}

/** Agrega o reactiva una membresia usando el mismo camino auditado del editor. */
export async function agregarMembresia(
  db: Db,
  actorId: string,
  userId: string,
  programId: string,
): Promise<void> {
  return normalizando(async () => {
    const objetivoId = idValido(userId);
    const programaId = idValido(programId);
    const [usuario] = await db.select().from(users).where(eq(users.id, objetivoId));
    if (!usuario) throw new ErrorDeApp("No existe el usuario.", 404);
    if (!usuario.activo) throw new ErrorDeApp("No se puede agregar un usuario inactivo.", 400);
    if (!puedeSerMiembro(usuario)) {
      throw new ErrorDeApp("Este usuario no puede pertenecer a un programa.", 400);
    }
    const [programa] = await db.select({ id: programs.id }).from(programs).where(eq(programs.id, programaId));
    if (!programa) throw new ErrorDeApp("No existe el programa.", 404);
    const actuales = await programasDe(db, objetivoId);
    await sincronizarMembresias(db, actorId, objetivoId, usuario.email, [...new Set([...actuales, programaId])]);
  });
}

/** Desactiva una membresia; la fila y su historia se conservan. */
export async function quitarMembresia(
  db: Db,
  actorId: string,
  userId: string,
  programId: string,
): Promise<void> {
  return normalizando(async () => {
    const objetivoId = idValido(userId);
    const programaId = idValido(programId);
    const [usuario] = await db.select().from(users).where(eq(users.id, objetivoId));
    if (!usuario) throw new ErrorDeApp("No existe el usuario.", 404);
    const actuales = await programasDe(db, objetivoId);
    await sincronizarMembresias(
      db,
      actorId,
      objetivoId,
      usuario.email,
      actuales.filter((id) => id !== programaId),
    );
  });
}

/** Desactiva un usuario (no lo borra). Valida id (uuid). No puede desactivarse a si mismo. */
export async function desactivarUsuario(
  db: Db,
  actor: ActorDeUsuarios,
  id: string,
): Promise<UsuarioConProgramas> {
  return normalizando(async () => {
    const objetivoId = idValido(id);
    const contexto = await contextoDeActor(db, actor);
    await exigirObjetivoDentroDelAlcance(db, contexto, objetivoId);
    await protegerAdministrador(db, actor.id, objetivoId, { desactivando: true });
    const fila = await moldeUsuarios(db).desactivar(actor.id, objetivoId);
    return {
      ...(fila as UsuarioConProgramas),
      programas: await programasDe(db, objetivoId),
    };
  });
}

/** Reactiva un usuario desactivado. Valida id (uuid). */
export async function reactivarUsuario(
  db: Db,
  actor: ActorDeUsuarios,
  id: string,
): Promise<UsuarioConProgramas> {
  return normalizando(async () => {
    const objetivoId = idValido(id);
    const contexto = await contextoDeActor(db, actor);
    await exigirObjetivoDentroDelAlcance(db, contexto, objetivoId);
    const fila = await moldeUsuarios(db).reactivar(actor.id, objetivoId);
    return {
      ...(fila as UsuarioConProgramas),
      programas: await programasDe(db, objetivoId),
    };
  });
}

// ─────────────────────────────────────────────────────────── cuenta de Calendly por membresia

const esquemaCalendlyDeMembresia = z.object({
  membresiaId: z.string().uuid("La membresía no es válida."),
  /** `null` desvincula la cuenta. */
  calendlyEmail: z.string().trim().toLowerCase().email("El correo de Calendly no es válido.").nullable(),
});

export type EntradaCalendlyDeMembresia = z.input<typeof esquemaCalendlyDeMembresia>;

interface OpcionesDeCuenta {
  fetch?: FetchLike;
  origen?: OrigenOperativo;
  /** Las cuentas ya leídas de Calendly. Quien escribe dentro de una transacción las trae, y entonces aquí no hay red. */
  cuentas?: readonly CuentaDeCalendly[];
}

const NADA_PASA: LoQuePasaAlHost = { citas: 0, deals: 0 };

/** Las cuentas de la organización de Calendly del programa, con su token. */
export async function cuentasParaVincular(db: Db, programId: string, fetchImpl?: FetchLike): Promise<CuentaDeCalendly[]> {
  const token = await tokenCalendly(db, programId);
  if (!token) {
    throw new ErrorDeApp("El programa no tiene token de Calendly: cárgalo antes de vincular cuentas.", 409);
  }
  return traduciendoErrorDeCalendly(() => cuentasDeCalendly({ token, fetch: fetchImpl }));
}

/**
 * Comprueba que una cuenta de Calendly se pueda vincular a una membresia: ninguna OTRA membresia del
 * programa la tiene (ni como principal ni como adicional) y es una cuenta de la organizacion de
 * Calendly del programa, leida con su token (el servidor no confia en el cliente).
 */
async function validarCuentaDeCalendly(
  db: Db,
  programId: string,
  membresiaId: string,
  correo: string,
  opciones: OpcionesDeCuenta,
): Promise<void> {
  const [principal] = await db
    .select({ id: miembrosPrograma.id })
    .from(miembrosPrograma)
    .where(and(eq(miembrosPrograma.programId, programId), eq(sql`lower(${miembrosPrograma.calendlyEmail})`, correo)));
  const [adicional] = await db
    .select({ id: miembrosProgramaCalendlyExtra.membresiaId })
    .from(miembrosProgramaCalendlyExtra)
    .where(and(
      eq(miembrosProgramaCalendlyExtra.programId, programId),
      eq(sql`lower(${miembrosProgramaCalendlyExtra.email})`, correo),
    ));
  if ((principal && principal.id !== membresiaId) || (adicional && adicional.id !== membresiaId)) {
    throw new ErrorDeApp("Esa cuenta de Calendly ya la tiene otra persona del programa.", 409);
  }
  const cuentas = opciones.cuentas ?? await cuentasParaVincular(db, programId, opciones.fetch);
  if (!cuentas.some((c) => c.correo === correo)) {
    throw new ErrorDeApp("Esa cuenta no está en la organización de Calendly del programa.", 422);
  }
}

/**
 * Agrega o quita una cuenta de Calendly ADICIONAL de una membresia (Mani, 6-nov): quien toma
 * llamadas con mas de un correo en el mismo programa. Mismas reglas que la principal (dueño o
 * administrador, cuenta de la organizacion, sin choque) y misma consecuencia: las citas que esa
 * host ya hospedaba se le atribuyen. No toca el evento personal, que sigue siendo de la principal.
 */
export async function gestionarCalendlyExtra(
  db: Db,
  actorId: string,
  input: { membresiaId: string; calendlyEmail: string; accion: "agregar" | "quitar" },
  opciones: OpcionesDeCuenta = {},
): Promise<LoQuePasaAlHost> {
  return normalizando(async () => {
    const { membresiaId } = esquemaCalendlyDeMembresia.pick({ membresiaId: true }).parse(input);
    const correo = esquemaCalendlyDeMembresia.shape.calendlyEmail.unwrap().parse(input.calendlyEmail);
    const [m] = await db
      .select({
        userId: miembrosPrograma.userId,
        activo: miembrosPrograma.activo,
        programId: miembrosPrograma.programId,
        principal: miembrosPrograma.calendlyEmail,
        email: users.email,
        rol: users.rol,
        operaComoCloser: users.operaComoCloser,
      })
      .from(miembrosPrograma)
      .innerJoin(users, eq(users.id, miembrosPrograma.userId))
      .where(eq(miembrosPrograma.id, membresiaId));
    if (!m || !m.activo) throw new ErrorDeApp("No existe esa membresía activa.", 404);
    if (!trabajaLeads(m)) {
      throw new ErrorDeApp("Solo quien trabaja leads puede tener cuenta de Calendly en un programa.", 422);
    }
    const [actor] = await db.select().from(users).where(eq(users.id, actorId));
    if (!actor || !actor.activo || !puedeTocarMembresia(actor.rol, actorId, m.userId)) {
      throw new AuthorizationError("Solo puedes cambiar tu propia cuenta de Calendly.");
    }
    const agregando = input.accion === "agregar";
    if (agregando) {
      if (m.principal?.toLowerCase() === correo) {
        throw new ErrorDeApp("Esa ya es la cuenta principal.", 422);
      }
      await validarCuentaDeCalendly(db, m.programId, membresiaId, correo, opciones);
    }
    try {
      return await db.transaction(async (tx) => {
        const existentes = await tx
          .select({ id: miembrosProgramaCalendlyExtra.id })
          .from(miembrosProgramaCalendlyExtra)
          .where(and(
            eq(miembrosProgramaCalendlyExtra.membresiaId, membresiaId),
            eq(sql`lower(${miembrosProgramaCalendlyExtra.email})`, correo),
          ));
        if (agregando === (existentes.length > 0)) return NADA_PASA;
        if (agregando) {
          await tx.insert(miembrosProgramaCalendlyExtra).values({ membresiaId, programId: m.programId, email: correo });
        } else {
          await tx.delete(miembrosProgramaCalendlyExtra).where(eq(miembrosProgramaCalendlyExtra.id, existentes[0]!.id));
        }
        await tx.insert(changeLog).values({
          tabla: "miembros_programa",
          registroId: membresiaId,
          etiqueta: m.email,
          campo: "calendlyEmailAdicional",
          valorAnterior: agregando ? null : correo,
          valorNuevo: agregando ? correo : null,
          origen: opciones.origen ?? "app",
          userId: actorId,
        });
        return agregando
          ? await asignarLlamadasDelHost(tx, { programId: m.programId, correo, userId: m.userId, actorId, origen: opciones.origen })
          : NADA_PASA;
      });
    } catch (e) {
      if (esViolacionUnica(e)) {
        throw new ErrorDeApp("Esa cuenta de Calendly ya la tiene otra persona del programa.", 409);
      }
      throw e;
    }
  });
}

/**
 * Vincula una membresia (closer × programa) con SU cuenta de Calendly en ese programa
 * (ticket 096, ADR 0049). La cuenta decide de quien es un deal (la closer host se lo
 * queda), asi que:
 *
 *  - **Solo el dueño de la membresía o quien administra puede cambiarla** (ADR 0074).
 *    La mutación lo comprueba con el actor autenticado antes de consultar Calendly.
 *  - **El correo tiene que ser una cuenta de la organizacion de Calendly del programa**,
 *    comprobado contra la API con el token del programa en el momento de guardar. Nadie
 *    teclea un correo: la pantalla ofrece la lista y el servidor no confia en ella.
 *  - Dos closers no reclaman la misma cuenta en un programa: lo garantiza el indice
 *    `miembros_programa_calendly_idx` (ADR 0005), y el choque sale como 409.
 *  - El cambio va a `change_log` con quien lo hizo.
 *
 * Con `opciones.cuentas` tampoco busca el evento personal, que necesita la red: quien llama lo pide después de su commit
 * con `autoAsignarEventoPersonal`.
 */
export async function asignarCalendlyDeMembresia(
  db: Db,
  actorId: string,
  input: EntradaCalendlyDeMembresia,
  opciones: OpcionesDeCuenta = {},
): Promise<LoQuePasaAlHost> {
  return normalizando(async () => {
    const { membresiaId, calendlyEmail } = esquemaCalendlyDeMembresia.parse(input);

    const [m] = await db
      .select({
        id: miembrosPrograma.id,
        userId: miembrosPrograma.userId,
        activo: miembrosPrograma.activo,
        actual: miembrosPrograma.calendlyEmail,
        evento: miembrosPrograma.calendlyEventType,
        programId: miembrosPrograma.programId,
        email: users.email,
        rol: users.rol,
        operaComoCloser: users.operaComoCloser,
      })
      .from(miembrosPrograma)
      .innerJoin(users, eq(users.id, miembrosPrograma.userId))
      .innerJoin(programs, eq(programs.id, miembrosPrograma.programId))
      .where(eq(miembrosPrograma.id, membresiaId));
    if (!m || !m.activo) throw new ErrorDeApp("No existe esa membresía activa.", 404);
    if (!trabajaLeads(m)) {
      throw new ErrorDeApp("Solo quien trabaja leads puede tener cuenta de Calendly en un programa.", 422);
    }
    const [actor] = await db.select().from(users).where(eq(users.id, actorId));
    if (!actor || !actor.activo || !puedeTocarMembresia(actor.rol, actorId, m.userId)) {
      throw new AuthorizationError("Solo puedes cambiar tu propia cuenta de Calendly.");
    }
    if (m.actual === calendlyEmail) return NADA_PASA;

    if (calendlyEmail !== null) {
      await validarCuentaDeCalendly(db, m.programId, membresiaId, calendlyEmail, opciones);
    }

    let pasa: LoQuePasaAlHost;
    try {
      pasa = await db.transaction(
        async (tx) => {
          // El evento personal es de la cuenta que se va: si se quedara, nadie más podría escogerlo.
          await tx.update(miembrosPrograma).set({ calendlyEmail, calendlyEventType: null }).where(eq(miembrosPrograma.id, membresiaId));
          if (m.evento !== null) {
            await tx.insert(changeLog).values({
              tabla: "miembros_programa",
              registroId: membresiaId,
              etiqueta: m.email,
              campo: "calendlyEventType",
              valorAnterior: m.evento,
              valorNuevo: null,
              origen: opciones.origen ?? "app",
              userId: actorId,
            });
          }
          await tx.insert(changeLog).values({
            tabla: "miembros_programa",
            registroId: membresiaId,
            etiqueta: m.email,
            campo: "calendlyEmail",
            valorAnterior: m.actual,
            valorNuevo: calendlyEmail,
            origen: opciones.origen ?? "app",
            userId: actorId,
          });
          // Al vincular una cuenta, las citas que esa host ya hospedaba se le atribuyen y los
          // deals abiertos con cita a futuro pasan a ella, en la MISMA transaccion (ADR 0049),
          // tambien los que tenia el titular anterior de la cuenta.
          return calendlyEmail === null ? NADA_PASA : await asignarLlamadasDelHost(tx, {
            programId: m.programId,
            correo: calendlyEmail,
            userId: m.userId,
            actorId,
            origen: opciones.origen,
          });
        },
      );
    } catch (e) {
      if (esViolacionUnica(e)) {
        throw new ErrorDeApp("Esa cuenta de Calendly ya la tiene otra persona del programa.", 409);
      }
      throw e;
    }
    if (calendlyEmail !== null && !opciones.cuentas) {
      // Lo vinculado ya quedó guardado; si Calendly falla al buscar el evento, se escoge a mano.
      await autoAsignarEventoPersonal(db, actorId, membresiaId, opciones).catch(() => "sin_cambio" as const);
    }
    return pasa;
  });
}

/**
 * El evento personal que le corresponde a una cuenta sin que nadie lo escoja (ADR 0096), solo si hay UN candidato sin duda:
 * los eventos individuales activos de la cuenta en el Calendly del programa, sin contar el evento del formulario del programa
 * (`programs.calendly_url`), que es la entrada de los leads y no la agenda del closer. Con cero o varios no adivina, y tampoco
 * sirve uno que ya es de otra membresía o de un programa (ADR 0098 punto 4).
 */
export async function candidatoDeEventoPersonal(
  db: Db,
  programId: string,
  correo: string,
  fetchImpl?: FetchLike,
): Promise<TipoDeEventoCalendly | null> {
  const [programa] = await db.select({ url: programs.calendlyUrl }).from(programs).where(eq(programs.id, programId));
  const candidatos = (await eventosDeCuenta(db, programId, correo, fetchImpl))
    .filter((evento) => evento.schedulingUrl === null || evento.schedulingUrl !== programa?.url);
  if (candidatos.length !== 1) return null;
  const [deOtraMembresia] = await db.select({ id: miembrosPrograma.id }).from(miembrosPrograma)
    .where(eq(miembrosPrograma.calendlyEventType, candidatos[0].uri)).limit(1);
  const [deUnPrograma] = await db.select({ id: programs.id }).from(programs)
    .where(eq(programs.calendlyEventType, candidatos[0].uri)).limit(1);
  return deOtraMembresia || deUnPrograma ? null : candidatos[0];
}

/** Le pone a la membresía su `candidatoDeEventoPersonal`, si no tiene evento. Sin candidato queda el selector de Mi espacio. */
export async function autoAsignarEventoPersonal(
  db: Db,
  actorId: string,
  membresiaId: string,
  opciones: { fetch?: FetchLike; origen?: OrigenOperativo } = {},
): Promise<"asignado" | "sin_cambio"> {
  const [m] = await db
    .select({
      id: miembrosPrograma.id,
      activo: miembrosPrograma.activo,
      programId: miembrosPrograma.programId,
      calendlyEmail: miembrosPrograma.calendlyEmail,
      actual: miembrosPrograma.calendlyEventType,
      email: users.email,
    })
    .from(miembrosPrograma)
    .innerJoin(users, eq(users.id, miembrosPrograma.userId))
    .where(eq(miembrosPrograma.id, membresiaId));
  if (!m?.activo || !m.calendlyEmail || m.actual) return "sin_cambio";
  const { calendlyEmail } = m;
  const elegido = (await candidatoDeEventoPersonal(db, m.programId, calendlyEmail, opciones.fetch))?.uri;
  if (!elegido) return "sin_cambio";
  return db.transaction(async (tx) => {
    // Mientras Calendly respondía, alguien pudo escoger un evento o cambiar la cuenta: eso manda.
    const puestos = await tx.update(miembrosPrograma).set({ calendlyEventType: elegido })
      .where(and(eq(miembrosPrograma.id, m.id), isNull(miembrosPrograma.calendlyEventType), eq(miembrosPrograma.calendlyEmail, calendlyEmail)))
      .returning();
    if (puestos.length === 0) return "sin_cambio";
    await tx.insert(changeLog).values({
      tabla: "miembros_programa",
      registroId: m.id,
      etiqueta: m.email,
      campo: "calendlyEventType",
      valorAnterior: null,
      valorNuevo: elegido,
      origen: opciones.origen ?? "app",
      userId: actorId,
    });
    return "asignado";
  });
}

const esquemaEventoDeMembresia = z.object({
  membresiaId: z.string().uuid("La membresía no es válida."),
  calendlyEventType: z.string().url("El evento de Calendly no es válido.").nullable(),
});

export type EntradaEventoDeMembresia = z.input<typeof esquemaEventoDeMembresia>;

export async function asignarEventoDeMembresia(
  db: Db,
  actorId: string,
  input: EntradaEventoDeMembresia,
  /** `eventos`: los de la cuenta, ya leídos de Calendly por quien escribe dentro de una transacción; entonces aquí no hay red. */
  opciones: { fetch?: FetchLike; origen?: OrigenOperativo; eventos?: readonly TipoDeEventoCalendly[] } = {},
): Promise<void> {
  return normalizando(async () => {
    const datos = esquemaEventoDeMembresia.parse(input);
    const [m] = await db
      .select({
        id: miembrosPrograma.id,
        userId: miembrosPrograma.userId,
        activo: miembrosPrograma.activo,
        programId: miembrosPrograma.programId,
        calendlyEmail: miembrosPrograma.calendlyEmail,
        actual: miembrosPrograma.calendlyEventType,
        email: users.email,
      })
      .from(miembrosPrograma)
      .innerJoin(users, eq(users.id, miembrosPrograma.userId))
      .where(eq(miembrosPrograma.id, datos.membresiaId));
    if (!m?.activo) throw new ErrorDeApp("No existe esa membresía activa.", 404);
    const [actor] = await db.select().from(users).where(eq(users.id, actorId));
    if (!actor?.activo || !puedeTocarMembresia(actor.rol, actorId, m.userId)) {
      throw new AuthorizationError("Solo puedes cambiar tu propio evento de Calendly.");
    }
    if (m.actual === datos.calendlyEventType) return;
    if (datos.calendlyEventType !== null) {
      if (!m.calendlyEmail) throw new ErrorDeApp("Vincula primero la cuenta de Calendly.", 422);
      const eventos = opciones.eventos ?? await eventosDeCuenta(db, m.programId, m.calendlyEmail, opciones.fetch);
      if (!eventos.some((evento) => evento.uri === datos.calendlyEventType)) {
        throw new ErrorDeApp("Ese evento no pertenece a la cuenta de Calendly vinculada.", 422);
      }
      // Un evento personal no puede ser el round robin de ningun programa (ADR 0098 punto 4).
      // El indice ataja el choque entre dos membresias; este, el choque entre tablas.
      const [choque] = await db
        .select({ id: programs.id })
        .from(programs)
        .where(eq(programs.calendlyEventType, datos.calendlyEventType))
        .limit(1);
      if (choque) throw new ErrorDeApp("Ese evento ya es el round robin de un programa.", 422);
    }
    try {
      await db.transaction(async (tx) => {
        await tx.update(miembrosPrograma).set({ calendlyEventType: datos.calendlyEventType }).where(eq(miembrosPrograma.id, m.id));
        await tx.insert(changeLog).values({
          tabla: "miembros_programa",
          registroId: m.id,
          etiqueta: m.email,
          campo: "calendlyEventType",
          valorAnterior: m.actual,
          valorNuevo: datos.calendlyEventType,
          origen: opciones.origen ?? "app",
          userId: actorId,
        });
      });
    } catch (e) {
      // El indice unico parcial sobre `miembros_programa.calendly_event_type`: dos membresias
      // no pueden tener el mismo evento personal (ADR 0098 punto 4).
      if (esViolacionUnica(e)) throw new ErrorDeApp("Ese evento ya lo tiene otra persona.", 409);
      throw e;
    }
  });
}

/** Una membresia activa de alguien que trabaja leads, con su cuenta de Calendly. */
export interface MembresiaConCalendly {
  id: string;
  userId: string;
  usuario: string;
  emailUsuario: string;
  programId: string;
  calendlyEmail: string | null;
  /** Cuentas de Calendly adicionales (mas de un correo en el mismo programa). */
  calendlyExtras: string[];
  calendlyEventType: string | null;
  rol: Rol;
  operaComoCloser: boolean;
  setterPorDefecto: boolean;
}

/**
 * Las membresias activas de usuarios activos, para vincular su cuenta de Calendly.
 * Con `programId`, solo las de ese programa: es el equipo de la ficha del programa
 * (ticket 100), que no puede traer gente de otro (el programa es frontera).
 */
export async function membresiasConCalendly(
  db: Db = dbDeLaApp,
  programId?: string,
): Promise<MembresiaConCalendly[]> {
  const condiciones = [eq(miembrosPrograma.activo, true), eq(users.activo, true)];
  if (programId !== undefined) condiciones.push(eq(miembrosPrograma.programId, programId));
  return unaVezPorSolicitud(
    db,
    claveDe("membresiasConCalendly", programId),
    () => consultarMembresiasConCalendly(db, condiciones),
  );
}

/** Las membresias activas del usuario, para que vincule su propia cuenta de Calendly. */
export async function membresiasConCalendlyDe(
  db: Db,
  userId: string,
): Promise<MembresiaConCalendly[]> {
  return consultarMembresiasConCalendly(db, [
    eq(miembrosPrograma.activo, true),
    eq(users.activo, true),
    eq(miembrosPrograma.userId, userId),
  ]);
}

async function consultarMembresiasConCalendly(
  db: Db,
  condiciones: SQL[],
): Promise<MembresiaConCalendly[]> {
  const filas = await db
    .select({
      id: miembrosPrograma.id,
      userId: users.id,
      nombre: users.nombre,
      email: users.email,
      programId: miembrosPrograma.programId,
      calendlyEmail: miembrosPrograma.calendlyEmail,
      calendlyEventType: miembrosPrograma.calendlyEventType,
      rol: users.rol,
      operaComoCloser: users.operaComoCloser,
      setterPorDefecto: miembrosPrograma.setterPorDefecto,
    })
    .from(miembrosPrograma)
    .innerJoin(users, eq(users.id, miembrosPrograma.userId))
    .where(and(...condiciones));
  const extras = filas.length === 0 ? [] : await db
    .select({ membresiaId: miembrosProgramaCalendlyExtra.membresiaId, email: miembrosProgramaCalendlyExtra.email })
    .from(miembrosProgramaCalendlyExtra)
    .where(inArray(miembrosProgramaCalendlyExtra.membresiaId, filas.map((f) => f.id)));
  const extrasDe = (id: string) => extras.filter((e) => e.membresiaId === id).map((e) => e.email).sort();
  return filas
    .map((f) => ({
      id: f.id,
      userId: f.userId,
      usuario: f.nombre ?? f.email,
      emailUsuario: f.email,
      programId: f.programId,
      calendlyEmail: f.calendlyEmail,
      calendlyExtras: extrasDe(f.id),
      calendlyEventType: f.calendlyEventType,
      rol: f.rol,
      operaComoCloser: f.operaComoCloser,
      setterPorDefecto: f.setterPorDefecto,
    }))
    .sort((a, b) => a.usuario.localeCompare(b.usuario, "es"));
}
