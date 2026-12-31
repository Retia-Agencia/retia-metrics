import { redirect, notFound } from "next/navigation";
import { headers } from "next/headers";
import { after } from "next/server";
import type { Session } from "next-auth";
import { sesionDelRequest } from "./sesion";
import { abreFichaDeLead, abreOperacion, administraGlobal, administraUsuarios, leeOperacion, manejaPautaGlobal, puedeAcceder, soloConsultaLoComercial, type Rol } from "./roles";
import { operaEnPrograma } from "./operacion";
import { db } from "@/lib/db";
import { rolDeVista, sesionEfectiva } from "./vista";
import { rutaDePrograma, rutaInicial } from "@/lib/nav";
import {
  programaDeLaFichaPorSlug,
  programaVisiblePorSlug,
  programasVisibles,
  type ProgramaVisible,
} from "@/lib/auth/alcance";
import { elegirPrograma } from "@/lib/programa-preferido";
import { programaPreferidoDeCookie } from "@/lib/programa-preferido-servidor";
import { iniciarMedicionDeSolicitud } from "@/lib/db/medidor";

/**
 * Guardas para paginas (no para APIs).
 * En vez de lanzar un 500, mandan al usuario a donde si puede estar.
 * Las APIs usan requireRole() de ./guards.ts, que responde 403.
 */

/**
 * A donde mandar a alguien segun su rol, resolviendo el programa preferido contra la
 * base solo cuando hace falta. El slug de respaldo vive en la base
 * (ADR 0012), asi que no puede salir de `rutaInicial`, que es pura; se resuelve
 * aqui y se le pasa como dato.
 *
 * El programa se resuelve por el ALCANCE del rol (`programasVisibles`, ADR 0048):
 * el gerente y el developer ven todos los activos; el closer, solo aquellos donde tiene
 * membresia activa. Asi el closer aterriza en el Inbox de un programa que SI ve (ticket
 * 071); si no ve ninguno, `rutaInicial` decide el respaldo. El developer
 * nunca es redirigido en la practica (pasa toda guarda), pero se resuelve igual.
 */
export async function destinoInicial(
  userId: string,
  rol: Rol | null,
  operaComoCloser = false,
): Promise<string> {
  const [visibles, preferido] = await Promise.all([
    programasVisibles(userId, rol),
    programaPreferidoDeCookie(),
  ]);
  return rutaInicial({ rol, operaComoCloser }, elegirPrograma(visibles, preferido)?.slug ?? null);
}

/**
 * La salida de quien no puede ver una página: va a donde sí puede estar. Quien solo consulta lo comercial recibe 404
 * (ADR 0167): para una cuenta externa, las demás pantallas no existen.
 */
async function sacarDeAqui(session: Session, rol: Rol | null): Promise<never> {
  if (soloConsultaLoComercial(rol)) notFound();
  redirect(await destinoInicial(session.user.id, rol, session.user.operaComoCloser));
}

export async function paginaConSesion(): Promise<Session> {
  // Sin la cabecera del proxy (tests y scripts) la guarda no abre medición implícita.
  let ruta: string | null = null;
  try {
    ruta = (await headers()).get("x-retia-ruta");
  } catch {
    // Fuera de un request de Next no existe un store de headers.
  }
  if (ruta) {
    const finalizar = iniciarMedicionDeSolicitud(ruta);
    if (finalizar) after(finalizar);
  }
  const session = await sesionDelRequest();
  if (!session?.user?.id) redirect("/login");
  // La sesión EFECTIVA: si un developer suplanta a un closer ("ver como", ticket 172),
  // esta sesión ya trae el id, el rol y el closerId del suplantado, así que TODA lectura
  // de la página proyecta con ese usuario sin tocar una línea más. Las páginas son
  // lectura (GET): la reja de solo lectura vive en `requireSession`, no aquí.
  return sesionEfectiva(session);
}

export async function programaDeTabOConfigurar(
  userId: string,
  rol: Rol | null,
  slug: string,
): Promise<ProgramaVisible> {
  const visible = await programaVisiblePorSlug(userId, rol, slug);
  if (visible) return visible;
  const deLaFicha = await programaDeLaFichaPorSlug(userId, rol, slug);
  if (deLaFicha && !deLaFicha.activo) redirect(rutaDePrograma(slug, "programa"));
  notFound();
}

export async function paginaConRol(...permitidos: Rol[]): Promise<Session> {
  const session = await paginaConSesion();
  // La guarda se evalua contra el ROL DE VISTA, no contra el rol de la sesion: un
  // developer en vista `closer` no entra a `/ajustes` (la vista estrecha tambien la
  // guarda, ticket 028). Estrechar nunca otorga: un no-developer ignora la cookie y
  // `rolDeVista` le devuelve su rol real, asi que la disjuncion del ADR 0003 no se
  // toca. La salida cuando la vista esconde una ruta es el selector del menu de
  // usuario, que no depende de la vista.
  const rol = await rolDeVista(session);
  if (!puedeAcceder(rol, permitidos)) {
    await sacarDeAqui(session, rol);
  }
  return session;
}

/**
 * Las pantallas de trabajar leads (Inbox, Recursos; ADR 0149): entra
 * quien `abreOperacion` contra el ROL DE VISTA, no una lista de roles. Así un customer success con
 * «Opera como closer» abre la operación sin dejar de ser customer success. Quien no la abre va a
 * donde sí puede estar, igual que con `paginaConRol`. El programa se decide aparte, con
 * `programaDeOperacion`.
 */
export async function paginaDeOperacion(): Promise<Session> {
  const session = await paginaConSesion();
  const rol = await rolDeVista(session);
  if (!abreOperacion({ rol, operaComoCloser: session.user.operaComoCloser })) {
    await sacarDeAqui(session, rol);
  }
  return session;
}

/** Deals, su ficha y Calls: entra quien `leeOperacion`, es decir, quien las trabaja y quien solo las consulta (ADR 0167). */
export async function paginaDeLecturaDeOperacion(): Promise<Session> {
  const session = await paginaConSesion();
  const rol = await rolDeVista(session);
  if (!leeOperacion({ rol, operaComoCloser: session.user.operaComoCloser })) await sacarDeAqui(session, rol);
  return session;
}

/**
 * El programa de una pantalla de operación: `programaDeTabOConfigurar` (alcance de la sesión) y,
 * para quien entra solo por la capacidad, que trabaje leads en ESE programa (`operaEnPrograma`,
 * membresía activa, ADR 0148 punto 5). Fuera de eso responde 404, como un programa que no ve.
 * Gerente, closer y developer no leen nada más que antes.
 */
export async function programaDeOperacion(
  session: Session,
  rol: Rol | null,
  slug: string,
): Promise<ProgramaVisible> {
  const programa = await programaDeTabOConfigurar(session.user.id, rol, slug);
  const actor = { userId: session.user.id, rol, operaComoCloser: session.user.operaComoCloser };
  if (!(await operaEnPrograma(db, actor, programa.id))) notFound();
  return programa;
}

/**
 * La lista Leads y la ficha del lead (ADR 0149): entra quien `abreFichaDeLead`, es decir, quien abre la operación
 * (por rol o por «Opera como closer») y el customer success por su rol, en su vista básica.
 * Quien no, va a donde sí puede estar, igual que `paginaDeOperacion`.
 */
export async function paginaDeFichaDeLead(): Promise<Session> {
  const session = await paginaConSesion();
  const rol = await rolDeVista(session);
  if (!abreFichaDeLead({ rol, operaComoCloser: session.user.operaComoCloser })) {
    await sacarDeAqui(session, rol);
  }
  return session;
}

/**
 * El programa de la ficha del lead, la misma regla que `programaDeFichaDeLead` de `./operacion`:
 * quien abre la operación lo pide operativo (`programaDeOperacion`); quien la ve solo por su rol
 * conserva el alcance de la sesión (`programaDeTabOConfigurar`), que para el customer success es
 * su membresía.
 */
export async function programaDeFichaDeLeadPorSlug(
  session: Session,
  rol: Rol | null,
  slug: string,
): Promise<ProgramaVisible> {
  return leeOperacion({ rol, operaComoCloser: session.user.operaComoCloser })
    ? programaDeOperacion(session, rol, slug)
    : programaDeTabOConfigurar(session.user.id, rol, slug);
}

/** Ajustes y cualquier otra pantalla global: el alcance explícito los cierra completos. */
export async function paginaConAdministracionGlobal(): Promise<Session> {
  const session = await paginaConSesion();
  const rol = await rolDeVista(session);
  if (!administraGlobal({ rol, alcanceLimitado: session.user.alcanceLimitado })) {
    await sacarDeAqui(session, rol);
  }
  return session;
}

/** Pantalla de usuarios: todo gerente administra únicamente dentro de su alcance. */
export async function paginaConAdministracionDeUsuarios(): Promise<Session> {
  const session = await paginaConSesion();
  const rol = await rolDeVista(session);
  if (!administraUsuarios(rol)) {
    await sacarDeAqui(session, rol);
  }
  return session;
}

/** Índice de Ajustes, Canales y Meta: pauta global conserva su acceso histórico. */
export async function paginaConPautaGlobal(): Promise<Session> {
  const session = await paginaConSesion();
  const rol = await rolDeVista(session);
  if (!manejaPautaGlobal({ rol, alcanceLimitado: session.user.alcanceLimitado })) {
    await sacarDeAqui(session, rol);
  }
  return session;
}

/**
 * Una pagina que se CIERRA con 404 a quien no cumple una capacidad (ticket 224, ADR 0082).
 *
 * A diferencia de `paginaConRol`, que redirige a donde el usuario SI puede estar, esta
 * responde `notFound()`: la ruta no existe para quien no cumple el predicado. Es lo que
 * pidio Mani para el Dashboard, su lista, Metas y la ficha del Programa, cerradas al closer
 * en el servidor y no solo escondidas del menu.
 *
 * El predicado se evalua contra el ROL DE VISTA (`rolDeVista`), no el de la sesion: un
 * developer en vista `closer` ve lo del closer (404 en estas rutas), y en vista `todo` pasa
 * —`esAccesoTotal`, dentro de las preguntas por capacidad, siempre responde `true`—. Asi el
 * literal "developer" nunca se escribe en la guarda (ADR 0025). Recibe la pregunta por
 * CAPACIDAD (`veTableroDelPrograma`, `configuraPrograma`), nunca un `rol === "..."`.
 */
export async function paginaConCapacidad(
  puede: (rol: Rol | null) => boolean,
): Promise<Session> {
  const session = await paginaConSesion();
  const rol = await rolDeVista(session);
  if (!puede(rol)) notFound();
  return session;
}

/**
 * `/nerd-stats` y su bitacora. Es `paginaConRol` sin ningun rol permitido: gerente y
 * closer, disjuntos entre si, quedan los dos afuera, y el unico que entra lo decide
 * `puedeAcceder`. Asi el rol nunca se escribe a mano en la guarda (ticket 068).
 */
export async function paginaDeAccesoTotal(): Promise<Session> {
  return paginaConRol();
}
