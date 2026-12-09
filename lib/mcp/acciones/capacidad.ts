import { administraGlobal, editaObjetivo, trabajaLeads } from "@/lib/auth/roles";
import type { SujetoDeAccionMcp } from "@/lib/mcp/herramientas/tipos";

/** `trabajaLeads` sobre el contexto del MCP: el mismo sujeto (rol y `operaComoCloser`) que las pantallas arman desde la sesión. */
export function trabajaLeadsEnMcp(contexto: SujetoDeAccionMcp): boolean {
  return trabajaLeads({ rol: contexto.rol, operaComoCloser: contexto.session.user.operaComoCloser === true });
}

/**
 * Quién ve las acciones de objetivos: la pregunta de la pantalla Programa, sin condiciones extra (ADR 0150). A nivel de
 * lista, `editaObjetivo` en sus dos mitades: administración, o quien maneja pauta, aunque no opere como closer. Qué
 * métricas puede tocar el paid trafficker lo decide cada fila en `lib/catalogo/objetivos.ts`, y el programa, la puerta
 * `"ficha"` de la acción.
 */
export function editaObjetivosEnMcp(contexto: SujetoDeAccionMcp): boolean {
  return editaObjetivo(contexto.rol, false) || editaObjetivo(contexto.rol, true);
}

/**
 * Quién ve las acciones de los valores de catálogo: la pregunta de la pantalla de catálogos (`administraGlobal`), a nivel
 * de lista, sin el alcance de la persona (el contexto del MCP no lo trae). Quien administra con alcance limitado la ve pero
 * cada escritura la rechaza `exigirAdministracionGlobal`, que lee ese alcance de la base, igual que la server action.
 */
export function administraCatalogosEnMcp(contexto: SujetoDeAccionMcp): boolean {
  return administraGlobal({ rol: contexto.rol, alcanceLimitado: false });
}
