import type { Rol } from "@/lib/auth/roles";
import { escribeEnMcp } from "@/lib/mcp/acciones/escribe";
import type { McpScope } from "@/lib/mcp/token";

export function parsearScopePedido(valor: string | null | undefined): Set<string> {
  return new Set((valor ?? "").split(/\s+/).filter((scope) => scope && scope !== "offline_access"));
}

/** `escritura` solo si se pidió y alguna acción del MCP existe para este sujeto (rol y «Opera como closer» reales). */
export function scopeConcedido(sujeto: { rol: Rol; operaComoCloser: boolean; alcanceLimitado?: boolean }, pedido: string | Set<string>): McpScope {
  const scopes = typeof pedido === "string" ? parsearScopePedido(pedido) : pedido;
  return scopes.has("escritura") && escribeEnMcp(sujeto) ? "escritura" : "lectura";
}
