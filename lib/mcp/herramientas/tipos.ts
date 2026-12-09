import type { Session } from "next-auth";
import type { z } from "zod";
import { abreOperacion, type Rol } from "@/lib/auth/roles";
import type { ConexionDeLectura } from "@/lib/db/mcp-lectura";
import type { Db } from "@/lib/db/tipos";

/** Lo que una llamada deja anotado en `mcp_llamadas` además de su resultado: el programa que resolvió (ticket 529). */
export interface AnotacionDeLlamada {
  programId: string | null;
  /** Resolvió dos programas distintos: no se anota ninguno, para no atribuir la llamada a uno solo. */
  ambiguo: boolean;
}

export interface ContextoMcp {
  db: Db;
  session: Session;
  rol: Rol | null;
  tokenId: string;
  escritura: boolean;
  /** La conexión de solo lectura de `consultar_datos`; ausente si `DATABASE_URL_MCP_LECTURA` no está configurada. */
  conexionDeLectura?: ConexionDeLectura | null;
  /** Lo arma `servidor.ts` por llamada; lo llenan los resolvedores de `herramientas/programa.ts`. Ausente fuera del servidor (tests directos). */
  anotacion?: AnotacionDeLlamada;
}

/**
 * Lo único que `puede` de una acción lee del contexto: el rol de la conexión, su «Opera como closer» y, si se conoce, su
 * alcance limitado (`administraGlobal` lo pregunta; ausente es sin límite). Se deriva de
 * `ContextoMcp`, así que un contexto completo lo cumple y `escribeEnMcp` lo arma sin `db` ni token, sin cast.
 */
export type SujetoDeAccionMcp = Pick<ContextoMcp, "rol"> & { session: { user: Pick<ContextoMcp["session"]["user"], "operaComoCloser"> & { alcanceLimitado?: boolean } } };

/**
 * La puerta de las herramientas y acciones de operación (ADR 0149): la misma pregunta que sus
 * pantallas (`abreOperacion`), con el rol de la conexión y su «Opera como closer». El alcance y el
 * dueño los siguen decidiendo las consultas y las funciones de `lib/` que cada una llama.
 */
export function abreOperacionMcp(contexto: SujetoDeAccionMcp): boolean {
  return abreOperacion({ rol: contexto.rol, operaComoCloser: contexto.session.user.operaComoCloser });
}

export interface ResultadoDeHerramienta {
  texto: string;
  estructurado: Record<string, unknown>;
}

export interface Herramienta<E extends z.ZodObject = z.ZodObject> {
  nombre: string;
  titulo: string;
  descripcion: string;
  entrada: E;
  salida: z.ZodObject;
  puede(contexto: ContextoMcp): boolean;
  soloLectura: boolean;
  destructiva?: boolean;
  ejecutar(contexto: ContextoMcp, entrada: z.output<E>): Promise<ResultadoDeHerramienta>;
}
