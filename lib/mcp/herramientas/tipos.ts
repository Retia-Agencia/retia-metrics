import type { Session } from "next-auth";
import type { z } from "zod";
import { abreOperacion, esDeSoloLectura, leeOperacion, type Rol } from "@/lib/auth/roles";
import type { ConexionDeLectura } from "@/lib/db/mcp-lectura";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";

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

/** La puerta de las herramientas que solo leen Leads, Deals y Calls (`leeOperacion`, ADR 0167). Una acción nunca la usa. */
export function leeOperacionMcp(contexto: SujetoDeAccionMcp): boolean {
  return leeOperacion({ rol: contexto.rol, operaComoCloser: contexto.session.user.operaComoCloser });
}

/**
 * La negación de algo que el rol sí tiene pero que escribe, cuando la llamada no puede escribir: suplantando con «Ver como»
 * (siempre solo lectura), con una cuenta de solo lectura (ADR 0167) o con una conexión de lectura. La vista de rol (`vista: "closer"`) conserva la escritura.
 */
export function negacionSinEscritura(contexto: Pick<ContextoMcp, "session" | "rol">, que: string): ErrorDeApp {
  if (!contexto.session.user.suplantadoPor && esDeSoloLectura({ rol: contexto.rol, soloLectura: contexto.session.user.soloLectura })) {
    return new ErrorDeApp(`No puedes usar ${que}: tu cuenta del CRM es de solo lectura y no hace cambios, con ninguna conexión.`, 403, "cuenta_de_solo_lectura");
  }
  return contexto.session.user.suplantadoPor
    ? new ErrorDeApp(`No puedes usar ${que} mientras usas Ver como: ver como otra persona es solo lectura. Quita vista para hacerlo con tu identidad.`, 403, "en_ver_como")
    : new ErrorDeApp(`No puedes usar ${que} con esta conexión: es de solo lectura. Conecta Claude con permiso de escritura para hacer cambios.`, 403, "conexion_de_lectura");
}

/**
 * Negación por rol con lo que el rol sí tiene. Con «Ver como» el rol es el de la persona vista, así que se habla de ella y no
 * de quien pregunta.
 */
export function negacionPorRol(
  contexto: Pick<ContextoMcp, "session">,
  que: { articulo: string; nombre: string; plural: string },
  disponibles: readonly string[],
  causa: string,
): ErrorDeApp {
  const lista = disponibles.join(", ") || "ninguna";
  return new ErrorDeApp(contexto.session.user.suplantadoPor
    ? `La persona que estás viendo no puede usar ${que.articulo} con su rol: ${que.nombre}. ${que.plural} de su rol: ${lista}.`
    : `No puedes usar ${que.articulo} con tu rol: ${que.nombre}. ${que.plural} disponibles: ${lista}.`, 403, causa);
}

/** `estructurado` se tipa desde el esquema de salida: lo que el esquema no admite (un null donde no va) no compila. */
export interface ResultadoDeHerramienta<S extends z.ZodObject = z.ZodObject> {
  texto: string;
  estructurado: z.input<S>;
}

export interface Herramienta<E extends z.ZodObject = z.ZodObject, S extends z.ZodObject = z.ZodObject> {
  nombre: string;
  titulo: string;
  descripcion: string;
  entrada: E;
  salida: S;
  puede(contexto: ContextoMcp): boolean;
  soloLectura: boolean;
  destructiva?: boolean;
  ejecutar(contexto: ContextoMcp, entrada: z.output<E>): Promise<ResultadoDeHerramienta<S>>;
}
