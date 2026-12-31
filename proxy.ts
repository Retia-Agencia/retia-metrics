import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/lib/auth/config";
import { COOKIE_PROGRAMA_PREFERIDO, slugParaRecordar } from "@/lib/programa-preferido";
import { COOKIE_MENU_COLAPSADO } from "@/lib/navegacion/menu-colapsado";
import { COOKIE_VISTA_DEL_TABLERO, vistaParaRecordar } from "@/lib/deals/vista-recordada";

/**
 * Next 16 renombro `middleware.ts` a `proxy.ts`.
 * Usa la config edge-safe (sin base de datos): solo lee y valida el JWT.
 *
 * Esto es la primera barrera, no la unica. Cada ruta vuelve a validar el rol en el
 * servidor con requireRole() — el proxy no sabe de roles, solo de "hay sesion o no".
 */
const { auth } = NextAuth(authConfig);

export default auth((req) => {
  const { pathname, search } = req.nextUrl;
  const headersDeSolicitud = new Headers(req.headers);
  // Contrato propio de Retia: el servidor recibe el pathname real y lo anonimiza antes
  // de medirlo. No dependemos de una cabecera ni de un patrón interno de Next.
  headersDeSolicitud.set("x-retia-ruta", pathname);

  const esRutaPublica =
    pathname === "/login" ||
    pathname.startsWith("/api/auth/") ||
    pathname === "/api/health" ||
    // El MCP no usa la cookie de Auth.js: valida su bearer token en el handler.
    pathname === "/api/mcp" ||
    // Metadata pública RFC 9728 para que el cliente descubra cómo autenticarse.
    pathname.startsWith("/.well-known/oauth-protected-resource") ||
    // Descubrimiento y canje OAuth no usan cookie; cada endpoint valida su propio protocolo.
    pathname === "/.well-known/oauth-authorization-server" ||
    pathname.startsWith("/api/oauth/") ||
    // Los cron no tienen sesion: cada handler exige su propio secreto de Vercel.
    pathname.startsWith("/api/cron/") ||
    // Juanito consulta que reportes enviar y se autentica en el handler con su secreto.
    pathname === "/api/semaforo/envios" ||
    // Y le reenvia la clasificacion de campañas del grupo (ticket 314), con el mismo secreto.
    pathname === "/api/semaforo/clasificar" ||
    // Y los avisos de estudiante nuevo a CS (ticket 408, ADR 0128): consulta y confirmacion, con el mismo secreto.
    pathname === "/api/semaforo/estudiantes-nuevos" ||
    pathname === "/api/semaforo/estudiantes-nuevos/confirmar" ||
    // Avisos personales de registros pendientes (ticket 428): consulta y confirmacion con el secreto de Juanito.
    pathname === "/api/pendientes/avisos" ||
    pathname === "/api/pendientes/avisos/confirmar" ||
    // El cierre de ventas de la mañana (ticket 509): solo lectura, con el mismo secreto de Juanito.
    pathname === "/api/cierre-de-ventas" ||
    // El aviso de agenda nueva (ticket 553): solo lectura, con el mismo secreto de Juanito.
    pathname === "/api/agendas-nuevas" ||
    // Los avisos de citas sin resultado (ticket 587): solo lectura, con el mismo secreto de Juanito.
    pathname === "/api/citas-sin-resultado" ||
    pathname === "/api/citas-sin-resultado/resumen" ||
    // Las alertas tecnicas (ADR 0130, ticket 425): Juanito, con su propio secreto en el handler.
    pathname === "/api/salud/alertas" ||
    // El cierre diario de salud (ticket 426): usa el mismo secreto y no lleva datos personales.
    pathname === "/api/salud/cierre" ||
    // El webhook de formularios (ADR 0055): no tiene sesion, se autentica con la firma
    // HMAC en el propio handler. Nunca redirige a /login, o cada envio se perderia.
    pathname.startsWith("/api/webhooks/formularios/") ||
    // El webhook de Calendly (ticket 096): mismo caso, firma con la clave del programa.
    pathname.startsWith("/api/webhooks/calendly/") ||
    pathname.startsWith("/api/webhooks/pagos/") ||
    // Los avisos de Fluxi (ticket 591): una sola direccion para toda la cuenta, sin id.
    pathname === "/api/webhooks/fluxi";

  if (esRutaPublica) return NextResponse.next({ request: { headers: headersDeSolicitud } });

  if (req.auth?.user?.id) {
    // Una precarga de Next no es una visita: si contara, un link precargado a otro
    // programa cambiaria el recordado sin que nadie hiciera clic.
    const esPrecarga = req.headers.has("next-router-prefetch") || req.headers.get("purpose") === "prefetch";
    const slug = esPrecarga ? null : slugParaRecordar(pathname, req.nextUrl.searchParams);
    const actual = req.cookies.get(COOKIE_PROGRAMA_PREFERIDO)?.value;
    const response = NextResponse.next({ request: { headers: headersDeSolicitud } });
    const preferencia = {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      secure: process.env.NODE_ENV === "production",
    } as const;
    if (slug && slug !== actual) {
      response.cookies.set(COOKIE_PROGRAMA_PREFERIDO, slug, preferencia);
    }
    // La última vista del Kanban (ADR 0103), con la misma regla de la precarga.
    const vista = esPrecarga ? null : vistaParaRecordar(pathname, req.nextUrl.searchParams);
    if (vista && vista !== req.cookies.get(COOKIE_VISTA_DEL_TABLERO)?.value) {
      response.cookies.set(COOKIE_VISTA_DEL_TABLERO, vista, preferencia);
    }
    // El menú la escribe en el navegador y Safari borra esas a los 7 días: aquí se renueva. Solo al cargar el
    // documento, para que otra petición en vuelo no pise un clic reciente.
    const menu = req.cookies.get(COOKIE_MENU_COLAPSADO)?.value;
    if ((menu === "0" || menu === "1") && req.headers.get("sec-fetch-dest") === "document") {
      response.cookies.set(COOKIE_MENU_COLAPSADO, menu, { ...preferencia, httpOnly: false });
    }
    return response;
  }

  // Las APIs responden 401 en JSON; las paginas redirigen al login.
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Necesitas iniciar sesion." }, { status: 401 });
  }

  const url = new URL("/login", req.nextUrl.origin);
  if (pathname !== "/") url.searchParams.set("desde", `${pathname}${search}`);
  return NextResponse.redirect(url);
});

export const config = {
  matcher: [
    // Todo, salvo assets estaticos y archivos con extension.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
