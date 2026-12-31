import type { Session } from "next-auth";
import { headers } from "next/headers";
import { after } from "next/server";
import { ZodError } from "zod";
import { esTiempoAgotado } from "@/lib/db/errores";
import { ErrorDeApp, ErrorTiempoAgotado } from "@/lib/errors";
import { sesionDelRequest } from "./sesion";
import { esEscritura } from "./solicitud";
import {
  AuthenticationError,
  abreFichaDeLead,
  abreOperacion,
  administraGlobal,
  administraUsuarios,
  AuthorizationError,
  esDeSoloLectura,
  etiquetaDeRol,
  leeOperacion,
  puedeAcceder,
  type Rol,
  type SujetoDeCapacidad,
} from "./roles";
import { rolDeVista, sesionEfectiva } from "./vista";
import { iniciarMedicionDeSolicitud } from "@/lib/db/medidor";

/**
 * Guardas de servidor. TODO route handler y server action pasa por aca.
 * La verificacion es en el servidor, no escondiendo componentes en el cliente.
 */

/**
 * Las server actions que pueden usar la guarda de SOLO LECTURA (`requireSessionDeLectura`,
 * `requireOperacionDeLectura` o `requireRoleDeLectura`, ticket 177): las que no mutan nada y
 * por eso un developer que suplanta a un closer ("ver como") debe poder correrlas. La lista ES la excepción, como
 * `TABLAS_PUENTE_BORRABLES`: `tests/reja-solo-lectura.test.ts` barre el código y falla si
 * una server action usa la guarda de lectura sin estar nombrada aquí. Agregar una nueva es
 * una decisión visible, no un bypass silencioso.
 */
export const ACCIONES_DE_SOLO_LECTURA = [
  "revisarMovimientoAccion",
  "masTarjetasDeColumnaAccion",
  "masDelTableroAccion",
  "masVideosDeEdicionAccion",
  "opcionesDeSkuDelDealAccion",
  "trmDeLaFechaAccion",
  "buscarDealsAbiertosAccion",
  "detalleDePuntoAccion",
  "evidenciaDeCeldaSemanalAccion",
  "loQueSeOyoAccion",
  "textoDeGuionAccion",
  "detalleDeLlamadaAccion",
] as const;

/**
 * Las escrituras que una cuenta de solo lectura (ADR 0167) sí puede hacer, porque cambian lo suyo y no un dato del negocio.
 * Son las únicas que usan `requireSessionDeCuentaPropia`; lo vigila `tests/reja-solo-lectura.test.ts`.
 */
export const ACCIONES_DE_CUENTA_PROPIA = ["desconectarMiConexionAccion"] as const;

/**
 * La sesion REAL, sin resolver la suplantacion ni aplicar la reja de solo lectura. Es
 * la ÚNICA excepción nombrada a `requireSession` (ticket 172): `cambiarVista` la usa
 * para decidir con el rol REAL quién puede cambiar de vista (`esAccesoTotal`) y para que
 * "Salir" funcione aunque la vista esté suplantando a un closer —si usara la sesión
 * efectiva, saldría como un closer sin acceso total y no podría salir de la vista—.
 * No es un bypass genérico: solo cambia la cookie, nunca toca datos del negocio.
 */
export async function requireSesionReal(): Promise<Session> {
  const session = await sesionDelRequest();
  if (!session?.user?.id) throw new AuthenticationError();
  return session;
}

export async function requireSession(): Promise<Session> {
  const real = await requireSesionReal();
  const session = await sesionEfectiva(real);
  // Reja de solo lectura (ticket 172): una sesión suplantada ("ver como") puede LEER
  // todo lo del closer, pero no ESCRIBIR nada. La reja vive en UN solo lugar —aquí, por
  // donde pasa toda server action— y da el mismo mensaje que ve la barra fija.
  await rechazarEscrituraSuplantada(session);
  // La misma reja para una cuenta de solo lectura (ADR 0167): por su rol o por su marca, releídos en cada emisión del token.
  // Con el ROL DE VISTA, para que un developer que proyecta el rol vea lo mismo que él.
  if (esDeSoloLectura({ rol: await rolDeVista(session), soloLectura: session.user.soloLectura }) && (await esEscritura())) {
    throw new AuthorizationError("Tu cuenta es de solo lectura: no puedes hacer cambios.");
  }
  return session;
}

async function rechazarEscrituraSuplantada(session: Session): Promise<void> {
  if (session.user.suplantadoPor && (await esEscritura())) {
    throw new AuthorizationError(
      `Estás viendo como ${session.user.name ?? session.user.email}: solo lectura.`,
    );
  }
}

/** Como `requireSession`, pero deja pasar a una cuenta de solo lectura: solo para `ACCIONES_DE_CUENTA_PROPIA`. */
export async function requireSessionDeCuentaPropia(): Promise<Session> {
  const session = await requireSessionDeLectura();
  await rechazarEscrituraSuplantada(session);
  return session;
}

/**
 * La sesión efectiva SIN la reja de solo lectura (ticket 177). Es la hermana de
 * `requireSession` para una server action que **solo LEE**: bajo suplantación ("ver como")
 * una lectura por server action tiene la misma cabecera `next-action` que una escritura, y
 * `requireSession` la rechazaría igual (172). Una acción que de verdad no muta nada —el
 * ensayo del motor, el buscador del Inbox— la usa en vez de `requireSession`.
 *
 * ⚠️ Esto NO es un bypass genérico: la lista de acciones que pueden usarla es cerrada y
 * nombrada en `ACCIONES_DE_SOLO_LECTURA`, y `tests/reja-solo-lectura.test.ts` falla si una
 * server action usa esta guarda sin estar en la lista. Resuelve la suplantación igual que
 * `requireSession` (así la lectura proyecta con el closer suplantado), solo que no mira la
 * cabecera `next-action`.
 */
export async function requireSessionDeLectura(): Promise<Session> {
  const real = await requireSesionReal();
  return sesionEfectiva(real);
}

/** El acceso por rol sobre una sesión ya resuelta. */
async function exigirRol(session: Session, permitidos: Rol[]): Promise<Session> {
  // Se evalua contra el ROL DE VISTA (ticket 028): un developer en vista `closer` es
  // un closer para el servidor, y en vista `gerente` vuelve a tener prohibido lo del
  // closer (ADR 0003). Estrechar nunca otorga: un no-developer ignora la cookie y
  // `rolDeVista` le devuelve su rol real, asi que la disjuncion no cambia.
  const rol = await rolDeVista(session);
  if (!puedeAcceder(rol, permitidos)) {
    throw new AuthorizationError(
      `Esta vista es solo para: ${permitidos.map(etiquetaDeRol).join(", ")}.`,
    );
  }
  return session;
}

/**
 * Exige uno de los roles indicados. Lanza AuthorizationError (403) si no cuadra.
 * Un closer NUNCA pasa un requireRole("gerente"), sin importar la ruta.
 */
export async function requireRole(...permitidos: Rol[]): Promise<Session> {
  await medirSolicitud();
  return exigirRol(await requireSession(), permitidos);
}

/** Como `requireRole` pero SIN la reja de solo lectura: solo para las acciones de `ACCIONES_DE_SOLO_LECTURA`. */
export async function requireRoleDeLectura(...permitidos: Rol[]): Promise<Session> {
  return exigirRol(await requireSessionDeLectura(), permitidos);
}

/** Server actions y handlers reciben del proxy la misma ruta que las páginas: se mide igual. */
async function medirSolicitud(): Promise<void> {
  let ruta: string | null = null;
  try {
    ruta = (await headers()).get("x-retia-ruta");
  } catch {
    // Tests y llamadas directas no tienen un request de Next: no miden implícitamente.
  }
  if (ruta) {
    const finalizar = iniciarMedicionDeSolicitud(ruta);
    if (finalizar) after(finalizar);
  }
}

/**
 * La operación por capacidad (ADR 0149), con la sesión ya resuelta. Se evalúa contra el ROL DE
 * VISTA, igual que `exigirRol`: un developer en vista `customer_success` no la abre (la vista solo
 * estrecha), y un customer success con «Opera como closer» sí, sin cambiar su rol.
 */
async function exigirOperacion(
  session: Session,
  entra: (sujeto: SujetoDeCapacidad) => boolean = abreOperacion,
): Promise<Session> {
  const rol = await rolDeVista(session);
  if (!entra({ rol, operaComoCloser: session.user.operaComoCloser })) {
    throw new AuthorizationError("Esta vista es solo para quien trabaja leads o administra.");
  }
  return session;
}

/**
 * La guarda de las acciones y handlers de trabajar leads (Inbox, Leads, Deals, Calls, Recursos y
 * sus CSV, ADR 0149): entra quien `abreOperacion`, no una lista de roles. Reemplaza al
 * `requireRole("gerente", "closer")` de esas acciones; la configuración del programa, Próxima
 * cohorte y los objetivos siguen pidiendo rol. QUIÉN toca ESTA fila lo sigue decidiendo cada
 * función de `lib/` (alcance del programa, dueño, `esDuenoPosible`).
 */
export async function requireOperacion(): Promise<Session> {
  await medirSolicitud();
  return exigirOperacion(await requireSession());
}

/**
 * Como `requireOperacion` pero SIN la reja de solo lectura (ticket 177), para una acción de
 * operación que solo lee. Su uso está acotado por `ACCIONES_DE_SOLO_LECTURA` y lo vigila
 * `tests/reja-solo-lectura.test.ts`.
 */
export async function requireOperacionDeLectura(): Promise<Session> {
  return exigirOperacion(await requireSessionDeLectura());
}

/**
 * Lo que solo LEE Deals o Calls (más tarjetas, el detalle de una llamada, sus CSV): entra quien `leeOperacion`, también
 * quien solo consulta lo comercial (ADR 0167). Sin la reja, acotada por `ACCIONES_DE_SOLO_LECTURA`.
 */
export async function requireConsultaDeOperacion(): Promise<Session> {
  await medirSolicitud();
  return exigirOperacion(await requireSessionDeLectura(), leeOperacion);
}

/**
 * La guarda de las acciones de la ficha del lead (ADR 0149): entra quien `abreFichaDeLead` (la
 * operación, por rol o por «Opera como closer», o el customer success por su rol en la vista
 * básica). El programa lo decide `programaDeFichaDeLead`; QUIÉN toca ESTA fila, cada función de `lib/`.
 */
export async function requireFichaDeLead(): Promise<Session> {
  await medirSolicitud();
  const session = await requireSession();
  const rol = await rolDeVista(session);
  if (!abreFichaDeLead({ rol, operaComoCloser: session.user.operaComoCloser })) {
    throw new AuthorizationError("Esta vista es solo para quien trabaja leads, administra o acompaña a los students.");
  }
  return session;
}

/** Guarda de servidor para escrituras y handlers que administran datos globales. */
export async function requireAdministracionGlobal(): Promise<Session> {
  const session = await requireSession();
  const rol = await rolDeVista(session);
  if (!administraGlobal({ rol, alcanceLimitado: session.user.alcanceLimitado })) {
    throw new AuthorizationError("No tienes permiso para administrar la configuración global.");
  }
  return session;
}

/** Guarda de servidor para administrar usuarios dentro del alcance del actor. */
export async function requireAdministracionDeUsuarios(): Promise<Session> {
  const session = await requireSession();
  const rol = await rolDeVista(session);
  if (!administraUsuarios(rol)) {
    throw new AuthorizationError("No tienes permiso para administrar usuarios.");
  }
  return session;
}

/**
 * Traduce los errores de las guardas a una respuesta HTTP.
 * Uso: `try { await requireRole("gerente") } catch (e) { return respuestaDeError(e) }`
 */
export function respuestaDeError(error: unknown): Response {
  if (esTiempoAgotado(error)) {
    const traducido = new ErrorTiempoAgotado();
    return Response.json({ error: traducido.message }, { status: traducido.status });
  }
  if (error instanceof ErrorDeApp) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  // Entrada invalida = 400. Se manda el mensaje del primer problema y no el arbol
  // completo de issues: alcanza para corregir la peticion y no describe la forma
  // interna del esquema.
  if (error instanceof ZodError) {
    return Response.json({ error: error.issues[0]?.message ?? "Peticion invalida." }, { status: 400 });
  }
  console.error("[error no controlado]", error);
  return Response.json({ error: "Error interno." }, { status: 500 });
}

export { AuthorizationError };
export type { Rol };
