import { administraGlobal, editaObjetivo, esAdministrador, trabajaLeads } from "@/lib/auth/roles";
import type { SujetoDeAccionMcp } from "@/lib/mcp/herramientas/tipos";

/** `trabajaLeads` sobre el contexto del MCP: el mismo sujeto (rol y `operaComoCloser`) que las pantallas arman desde la sesión. */
export function trabajaLeadsEnMcp(contexto: SujetoDeAccionMcp): boolean {
  return trabajaLeads({ rol: contexto.rol, operaComoCloser: contexto.session.user.operaComoCloser === true });
}

/**
 * Quién ve las acciones de devoluciones: la pregunta de `puedeRegistrarDevolucion` (ticket 242, D-6) a nivel de rol, sin el deal:
 * quien administra, o quien trabaja leads. Si el deal es suyo lo decide la función de `lib/deals`, que repite la pregunta completa.
 */
export function registraDevolucionesEnMcp(contexto: SujetoDeAccionMcp): boolean {
  return esAdministrador(contexto.rol) || trabajaLeadsEnMcp(contexto);
}

/**
 * Quién ve las acciones de objetivos: la pregunta de la pantalla Programa, sin condiciones extra (ADR 0119 punto 1). A nivel de
 * lista, `editaObjetivo` en sus dos mitades: administración, o quien maneja pauta, aunque no opere como closer. Qué
 * métricas puede tocar el paid trafficker lo decide cada fila en `lib/catalogo/objetivos.ts`, y el programa, la puerta
 * `"ficha"` de la acción.
 */
export function editaObjetivosEnMcp(contexto: SujetoDeAccionMcp): boolean {
  return editaObjetivo(contexto.rol, false) || editaObjetivo(contexto.rol, true);
}

/**
 * Quién ve las acciones de los valores de catálogo: la pregunta de la pantalla de catálogos (`administraGlobal`) con el
 * alcance real de la sesión (`session.user.alcanceLimitado`, que llena `lib/mcp/sesion.ts`; ausente es sin límite).
 * `exigirAdministracionGlobal` repite la pregunta leyendo el alcance de la base en cada escritura: segunda puerta.
 */
export function administraCatalogosEnMcp(contexto: SujetoDeAccionMcp): boolean {
  return administraGlobal({ rol: contexto.rol, alcanceLimitado: contexto.session.user.alcanceLimitado ?? false });
}
