import { editaObjetivo, trabajaLeads } from "@/lib/auth/roles";
import type { ContextoMcp } from "@/lib/mcp/herramientas/tipos";

/** `trabajaLeads` sobre el contexto del MCP: el mismo sujeto (rol y `operaComoCloser`) que las pantallas arman desde la sesión. */
export function trabajaLeadsEnMcp(contexto: ContextoMcp): boolean {
  return trabajaLeads({ rol: contexto.rol, operaComoCloser: contexto.session.user.operaComoCloser === true });
}

/**
 * Quién ve las acciones de objetivos: la pregunta de la pantalla Programa, sin condiciones extra (ADR 0150). A nivel de
 * lista, `editaObjetivo` en sus dos mitades: administración, o quien maneja pauta, aunque no opere como closer. Qué
 * métricas puede tocar el paid trafficker lo decide cada fila en `lib/catalogo/objetivos.ts`, y el programa, la puerta
 * `"alcance"` de la acción.
 */
export function editaObjetivosEnMcp(contexto: ContextoMcp): boolean {
  return editaObjetivo(contexto.rol, false) || editaObjetivo(contexto.rol, true);
}
