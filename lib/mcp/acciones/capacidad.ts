import { editaObjetivo, trabajaLeads } from "@/lib/auth/roles";
import { abreOperacionMcp, type ContextoMcp } from "@/lib/mcp/herramientas/tipos";

/** `trabajaLeads` sobre el contexto del MCP: el mismo sujeto (rol y `operaComoCloser`) que las pantallas arman desde la sesión. */
export function trabajaLeadsEnMcp(contexto: ContextoMcp): boolean {
  return trabajaLeads({ rol: contexto.rol, operaComoCloser: contexto.session.user.operaComoCloser === true });
}

/**
 * Quién ve las acciones de objetivos: la pregunta de la pantalla Programa (`editaObjetivo`), que para el paid trafficker
 * depende de la métrica y por eso la decide cada fila al preparar. A nivel de lista, quien administra siempre, y quien
 * maneja pauta solo cuando la puerta del programa se lo abre (opera como closer con membresía, ADR 0149): sin eso
 * la acción le saldría en `capacidades` y respondería «No existe ese programa» siempre.
 */
export function editaObjetivosEnMcp(contexto: ContextoMcp): boolean {
  return editaObjetivo(contexto.rol, false) || (editaObjetivo(contexto.rol, true) && abreOperacionMcp(contexto));
}
