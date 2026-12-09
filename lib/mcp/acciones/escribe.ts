import type { Rol } from "@/lib/auth/roles";
import type { ContextoMcp } from "@/lib/mcp/herramientas/tipos";
import { ACCIONES } from "./index";

/**
 * ¿Este sujeto tiene alguna acción de escritura en el MCP? Se deriva del registro `ACCIONES`: una acción nueva para un
 * rol nuevo lo concede sin tocar el OAuth. Es la pregunta del scope `escritura` al conectar una IA.
 *
 * Los `puede` de las acciones solo leen `contexto.rol` y `contexto.session.user.operaComoCloser` (verificado por grep en
 * `lib/mcp/acciones`); por eso basta ese contexto mínimo, sin `db` ni token. Si una acción pasa a leer algo más, este
 * cast deja de ser honesto y debe construirse el contexto completo.
 */
export function escribeEnMcp(sujeto: { rol: Rol; operaComoCloser: boolean }): boolean {
  const contexto = { rol: sujeto.rol, session: { user: { operaComoCloser: sujeto.operaComoCloser } } } as ContextoMcp;
  return ACCIONES.some((accion) => accion.puede(contexto));
}
