import type { Rol } from "@/lib/auth/roles";
import type { SujetoDeAccionMcp } from "@/lib/mcp/herramientas/tipos";
import { ACCIONES } from "./index";

/**
 * ¿Este sujeto tiene alguna acción de escritura en el MCP? Se deriva del registro `ACCIONES`: una acción nueva para un
 * rol nuevo lo concede sin tocar el OAuth. Es la pregunta del scope `escritura` al conectar una IA.
 *
 * `puede` recibe un `SujetoDeAccionMcp` (rol y `operaComoCloser`), así que basta ese sujeto mínimo, sin `db` ni token y
 * sin cast: una acción que pase a leer algo más no compila.
 */
export function escribeEnMcp(sujeto: { rol: Rol; operaComoCloser: boolean; alcanceLimitado?: boolean }): boolean {
  const contexto: SujetoDeAccionMcp = {
    rol: sujeto.rol,
    session: { user: { operaComoCloser: sujeto.operaComoCloser, alcanceLimitado: sujeto.alcanceLimitado ?? false } },
  };
  return ACCIONES.some((accion) => accion.puede(contexto));
}
