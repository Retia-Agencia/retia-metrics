import type { Session } from "next-auth";
import { esAccesoTotal, esRolValido, type Rol } from "./roles";
import { db as dbDeLaApp } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import type { Db } from "@/lib/db/tipos";
import { memoizadaPorSolicitud } from "./solicitud";
import { alcanceLimitadoDe } from "./campos-de-sesion";

/**
 * "Ver como": con que rol se proyecta y se guarda una pantalla (ticket 028, enmienda
 * al ADR 0025).
 *
 * El problema de fondo que resuelve: la pregunta "¿con que rol pinto esta pantalla?"
 * vivía contestada a mano en `/mi-dia`, `/recursos` y otros catálogos, con tres
 * expresiones distintas (`rol === "closer" ? ... : ...`, `esAdministrador`, y su
 * propia inversion). Tres copias que se desincronizan: fue la causa de que el hueco
 * de `/recursos` sobreviviera al 024. `rolDeVista` es LA definicion, una sola: ninguna
 * pagina vuelve a comparar `session.user.rol` a mano (ADR 0024, una respuesta por
 * pregunta).
 *
 * Un developer ve toda la app y ademas puede CAMBIAR DE VISTA para usarla como la ve
 * un gerente o un closer, sin cambiarse el rol en la base (ADR 0025 lo dejaba fuera;
 * este ticket lo enmienda). La vista vive en una cookie, la escribe una server action
 * y la lee `rolDeVista`. Un punto de lectura, uno de escritura.
 */

/** El nombre de la cookie que guarda la vista elegida. Un solo literal, aca. */
export const COOKIE_VISTA = "vista";

/**
 * Las vistas de SELECTOR (el radio del menú): `todo` es la proyeccion mas ancha (el
 * developer ve la union de la interfaz y pasa toda guarda); `gerente` y `closer`
 * estrechan a lo que ve ese rol. Es el valor de la COOKIE, no un rol: `todo` no es un
 * rol de la base.
 *
 * La cookie admite ADEMAS un valor que NO es del selector: `usuario:<users.id>`, la
 * **suplantación** de una persona de verdad, de cualquier rol menos el de acceso total
 * (ticket 172, enmienda al ADR 0028; ampliada del closer a todos los roles el 31-oct). No
 * entra en `VISTAS` porque no es una opción fija del radio —se arma con el id de la
 * persona elegida— y porque proyectar un rol a secas y suplantar a alguien concreto son
 * dos cosas distintas: la primera solo estrecha el rol, la segunda cambia TAMBIÉN la
 * identidad (id, closerId, membresías, alcance) con la que se leen los datos.
 */
export const VISTAS = ["todo", "gerente", "closer", "paid_trafficker", "customer_success", "media", "editor", "audiovisual", "consulta"] as const;
export type Vista = (typeof VISTAS)[number];

/**
 * El prefijo de la cookie cuando el developer suplanta a una persona de verdad: el valor
 * es `usuario:<users.id>`. Un solo literal, aca.
 */
export const PREFIJO_SUPLANTACION = "usuario:";

/** La vista por defecto: la mas ancha. Sin cookie, un developer ve todo. */
export const VISTA_POR_DEFECTO: Vista = "todo";

/** Rol guardado en la identidad de una sesion, sin aplicar la vista elegida. */
export function rolRealDeSesion(session: Session): Rol | null {
  return esRolValido(session.user.rol) ? session.user.rol : null;
}

/** `true` si el texto (de la cookie) es una vista valida. */
export function esVistaValida(valor: unknown): valor is Vista {
  return typeof valor === "string" && (VISTAS as readonly string[]).includes(valor);
}

/**
 * Con que rol se proyecta y se guarda la pantalla, dado el rol real de la sesion y la
 * vista elegida (el valor de la cookie, ya leido por quien llama).
 *
 * **La vista solo puede ESTRECHAR, nunca ensanchar.** Si el rol de la sesion no es
 * `developer`, el valor de vista se IGNORA ENTERO y se devuelve el rol real. Por
 * construccion no nace un segundo camino al privilegio: un closer con una cookie de
 * vista `gerente` puesta a mano sigue siendo closer. El unico efecto posible de la
 * vista es que un developer PIERDA acceso, nunca que alguien gane.
 *
 * Para un developer:
 *   - `todo` (por defecto) → `developer`: pasa toda guarda, proyeccion mas ancha.
 *   - `gerente` → `gerente`: guarda y proyeccion de gerente.
 *   - `closer` → `closer`: guarda y proyeccion de closer.
 *   - `paid_trafficker` → `paid_trafficker`: Mi espacio con Canales y Ajustes (179).
 *   - `customer_success` → `customer_success`: los Students y los Leads de sus programas (145).
 *   - `media` → `media`: la vista de contenido (ADR 0107).
 *   - `editor` → `editor`: su cola de edición (ADR 0164).
 *   - `audiovisual` → `audiovisual`: sus grabaciones (ADR 0164).
 *   - `consulta` → `consulta`: Leads, Deals y Calls, sin escribir (ADR 0167).
 *
 * El literal `"developer"` NO se escribe en ningun `requireRole` ni `paginaConRol`
 * (ADR 0025): la excepcion sigue viviendo en `esAccesoTotal`. Aca se decide con
 * `esAccesoTotal(rol)`, no comparando el string.
 */
export function proyectarRol(rol: Rol | null, vista: Vista): Rol | null {
  // La vista solo tiene efecto para quien pasa toda guarda (el developer). Cualquier
  // otro rol devuelve su rol real, sin mirar la cookie.
  if (!esAccesoTotal(rol)) return rol;
  return vista === "todo" ? rol : vista; // vista `todo`: el developer se proyecta como si mismo.
}

/**
 * El rol de vista de una sesion, leyendo la cookie. Es la unica funcion que las
 * paginas y las guardas llaman para saber con que rol proyectar/guardar.
 *
 * Se lee la cookie aca dentro (un solo punto de lectura). La escribe la server action
 * `cambiarVista` en `acciones.ts`.
 */
async function leerRolDeVista(session: Session): Promise<Rol | null> {
  // Un no-developer ignora la cookie entero: ni se lee (leerla fuera de una peticion lanza).
  const rolReal = rolRealDeSesion(session);
  if (!esAccesoTotal(rolReal)) return rolReal;
  const { cookies } = await import("next/headers");
  const store = await cookies();
  return rolDeVistaConValor(session, store.get(COOKIE_VISTA)?.value);
}

export async function rolDeVistaConValor(
  session: Session,
  cruda: string | undefined,
): Promise<Rol | null> {
  const rol = rolRealDeSesion(session);
  // Un no-developer ignora la cookie entero: no hace falta ni leerla. Una sesion ya
  // SUPLANTADA llega aqui con rol `closer` (no es acceso total), asi que cae por este
  // camino y devuelve `closer`, que es exactamente lo que se quiere.
  if (!esAccesoTotal(rol)) return rol;
  // Suplantando a alguien de verdad, el rol de vista es el SUYO. Se pregunta a
  // `sesionEfectiva`, que valida el id contra `users`: una cookie vieja (id inexistente,
  // inactivo o con acceso total) vuelve a `todo` y no proyecta como nadie.
  if (cruda?.startsWith(PREFIJO_SUPLANTACION)) {
    const efectiva = await sesionEfectivaConVista(session, cruda, dbDeLaApp);
    if (efectiva.user.suplantadoPor) return efectiva.user.rol;
    return proyectarRol(rol, VISTA_POR_DEFECTO);
  }
  const vista = esVistaValida(cruda) ? cruda : VISTA_POR_DEFECTO;
  return proyectarRol(rol, vista);
}

/**
 * Una vez por request (`solicitud.ts`): el layout y la guarda de la pagina preguntan lo
 * mismo con el MISMO objeto de sesion. Una server action lee directo, sin memoria.
 */
export const rolDeVista = memoizadaPorSolicitud(leerRolDeVista);

/** El id de la persona suplantada en el valor de la cookie, o `null` si no suplanta. */
function idSuplantadoDeCookie(cruda: string | undefined): string | null {
  if (!cruda || !cruda.startsWith(PREFIJO_SUPLANTACION)) return null;
  const id = cruda.slice(PREFIJO_SUPLANTACION.length).trim();
  return id.length > 0 ? id : null;
}

/**
 * La SESIÓN EFECTIVA: la que las guardas devuelven y con la que TODA lectura proyecta
 * (ticket 172, enmienda al ADR 0028).
 *
 * Si el rol REAL es acceso total (el developer) y la cookie dice `usuario:<id>`, se
 * valida ese id contra `users` EN CADA LECTURA —tiene que existir, estar activo y no ser
 * de acceso total— y se devuelve una sesion cuyo `user.id`, `user.rol`, `user.closerId`,
 * `operaComoCloser` y `alcanceLimitado` son los de esa persona, con `user.suplantadoPor`
 * apuntando al developer real. Así toda consulta existente (alcance, deals, llamadas,
 * students) proyecta con ese usuario sin tocar una línea más.
 *
 * Si la cookie es inválida (id inexistente, inactivo o con acceso total) se vuelve a la
 * sesión real: la vista solo ESTRECHA y nunca otorga, y un dato viejo en la cookie no
 * puede dejar al developer atrapado. Un rol que NO es acceso total ignora la cookie
 * entero (un closer real con `closer:<id>` puesto a mano sigue siendo él mismo).
 */
async function leerSesionEfectiva(session: Session, db: Db): Promise<Session> {
  // Igual que arriba: sin acceso total no hay vista que leer ni cookie que tocar.
  const rolReal = rolRealDeSesion(session);
  if (!esAccesoTotal(rolReal)) return session;
  const { cookies } = await import("next/headers");
  const store = await cookies();
  return sesionEfectivaConVista(session, store.get(COOKIE_VISTA)?.value, db);
}

export async function sesionEfectivaConVista(
  session: Session,
  cruda: string | undefined,
  db: Db,
): Promise<Session> {
  const rol = esRolValido(session.user.rol) ? session.user.rol : null;
  if (!esAccesoTotal(rol)) return session;

  const id = idSuplantadoDeCookie(cruda);
  if (!id) return session;

  const [suplantado] = await db
    .select({
      id: users.id,
      rol: users.rol,
      operaComoCloser: users.operaComoCloser,
      soloLectura: users.soloLectura,
      closerId: users.closerId,
      nombre: users.nombre,
      email: users.email,
      activo: users.activo,
    })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);

  // Inexistente, inactivo, de rol desconocido o de acceso total: la suplantacion no
  // aplica (vuelve a `todo`). Suplantar a otro developer no estrecha nada.
  if (!suplantado || !suplantado.activo) return session;
  const rolSuplantado = suplantado.rol;
  if (!esRolValido(rolSuplantado) || esAccesoTotal(rolSuplantado)) return session;

  // El alcance limitado se decide con las filas de ESA persona, igual que al iniciar su
  // sesion (`revalidarToken`): un gerente con filas ve solo esos programas.
  const alcanceLimitado = await alcanceLimitadoDe(rolSuplantado, suplantado.id, db);

  return {
    ...session,
    user: {
      ...session.user,
      id: suplantado.id,
      // Nombre, correo y foto también son del suplantado: la barra, el perfil de Mi
      // espacio y el mensaje de solo lectura dicen a QUIÉN se está viendo.
      name: suplantado.nombre ?? suplantado.email,
      email: suplantado.email,
      image: null,
      rol: rolSuplantado,
      operaComoCloser: suplantado.operaComoCloser,
      soloLectura: suplantado.soloLectura,
      closerId: suplantado.closerId,
      alcanceLimitado,
      suplantadoPor: {
        id: session.user.id,
        nombre: session.user.name ?? session.user.email ?? "Desarrollo",
      },
    },
  };
}

const sesionEfectivaDelRequest = memoizadaPorSolicitud((session: Session) =>
  leerSesionEfectiva(session, dbDeLaApp),
);

/**
 * Con la base de la app, una vez por request y por objeto de sesion (`solicitud.ts`);
 * con una base inyectada (tests), siempre directo.
 */
export function sesionEfectiva(session: Session, db?: Db): Promise<Session> {
  return db ? leerSesionEfectiva(session, db) : sesionEfectivaDelRequest(session);
}

/**
 * La vista actual tal cual esta en la cookie (para pintar el selector). No proyecta
 * nada: solo dice cual esta marcada. Para un no-developer no tiene sentido, pero se
 * devuelve el valor de la cookie igual —el selector solo se le muestra al developer—.
 */
export async function vistaActual(): Promise<Vista> {
  const { cookies } = await import("next/headers");
  const store = await cookies();
  const cruda = store.get(COOKIE_VISTA)?.value;
  return esVistaValida(cruda) ? cruda : VISTA_POR_DEFECTO;
}
