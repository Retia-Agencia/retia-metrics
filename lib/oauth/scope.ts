import { esDeSoloLectura, type Rol } from "@/lib/auth/roles";
import { escribeEnMcp } from "@/lib/mcp/acciones/escribe";
import type { McpScope } from "@/lib/mcp/token";

export function parsearScopePedido(valor: string | null | undefined): Set<string> {
  return new Set((valor ?? "").split(/\s+/).filter((scope) => scope && scope !== "offline_access"));
}

/** `escritura` solo si se pidió, la cuenta no es de solo lectura (ADR 0167) y alguna acción del MCP existe para este sujeto (rol y «Opera como closer» reales). */
export function scopeConcedido(sujeto: { rol: Rol; operaComoCloser: boolean; soloLectura: boolean; alcanceLimitado?: boolean }, pedido: string | Set<string>): McpScope {
  const scopes = typeof pedido === "string" ? parsearScopePedido(pedido) : pedido;
  return scopes.has("escritura") && !esDeSoloLectura(sujeto) && escribeEnMcp(sujeto) ? "escritura" : "lectura";
}
