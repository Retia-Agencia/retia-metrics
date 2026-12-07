import { trabajaLeads } from "@/lib/auth/roles";
import type { ContextoMcp } from "@/lib/mcp/herramientas/tipos";

/** `trabajaLeads` sobre el contexto del MCP: el mismo sujeto (rol y `operaComoCloser`) que las pantallas arman desde la sesión. */
export function trabajaLeadsEnMcp(contexto: ContextoMcp): boolean {
  return trabajaLeads({ rol: contexto.rol, operaComoCloser: contexto.session.user.operaComoCloser === true });
}
