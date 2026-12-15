import type { McpServer } from "@modelcontextprotocol/server";
import { z, ZodError } from "zod";
import { ErrorDeApp } from "@/lib/errors";
import { codigoDeEntradaInvalida, codigoDeFallaDeApp, codigoDeSalidaInvalida, registrarLlamada, SalidaInvalidaMcp, segundosDeEspera, type EntradaDeLlamada } from "./bitacora";
import { analizarEntrada, MENSAJE_DE_CHOQUE, MENSAJE_DE_DESBORDE, mensajeDeErrorDeZod } from "./entrada-invalida";
import { esquemaPublicado } from "./esquema-publicado";
import { ejecutarHerramienta, herramientasPara, negacionDeHerramienta } from "./herramientas";
import { registrarPrompts } from "./prompts";
import type { ContextoMcp, Herramienta, AnotacionDeLlamada } from "./herramientas/tipos";
import { sesionDeToken } from "./sesion";
import { esVistaValida, PREFIJO_SUPLANTACION } from "@/lib/auth/vista";
import { esChoqueDeCambios, esDesbordeNumerico } from "@/lib/db/errores";
import { conContadorDeConsultas } from "@/lib/db/medidor";
import type { Db } from "@/lib/db/tipos";

function bytesDe(respuesta: unknown): number {
  return Buffer.byteLength(JSON.stringify(respuesta), "utf8");
}

function clienteDe(server: McpServer): string | null {
  const cliente = server.server.getClientVersion();
  return cliente ? `${cliente.name} ${cliente.version}` : null;
}

/**
 * La bitácora es de mejor esfuerzo (ticket 529): un INSERT que falla se anota en el log y nunca cambia la respuesta de
 * algo que ya corrió. El rastro de negocio de un cambio vive en `change_log`, no aquí.
 */
// ponytail: el tope de 300/min cuenta filas de `mcp_llamadas`; si los INSERT fallan de forma persistente, el tope deja de
// frenar (falla abierto) y el único rastro es este `console.error`. Techo aceptado; salida: alertar sobre ese log o contar el tope fuera de la tabla.
async function anotarLlamada(db: Db, entrada: EntradaDeLlamada): Promise<void> {
  try {
    await registrarLlamada(db, entrada);
  } catch (falloDeBitacora) {
    console.error("[mcp: no se pudo anotar la llamada]", falloDeBitacora);
  }
}

/** Una entrada que no cumple el esquema: el mensaje ya está en español y el error de zod queda para la bitácora. */
class EntradaInvalidaMcp extends Error {
  constructor(mensaje: string, readonly error: ZodError) {
    super(mensaje);
  }
}

/** Una falla que nadie previó: el detalle va al log, y la persona sabe si algo cambió y qué hacer. */
function mensajeDeFallaInterna(soloLectura: boolean): string {
  return soloLectura
    ? "Error interno del CRM; no se cambió nada. Vuelve a intentar y, si se repite, avisa a quien administra el CRM con lo que pediste y la hora."
    : "Error interno del CRM; puede que una parte sí se haya aplicado. Repite esta misma confirmación para saber cómo quedó cada fila (no se aplica dos veces); no prepares otra antes. Si se repite, avisa a quien administra el CRM.";
}

function respuestaDeFalla(error: unknown, soloLectura: boolean): {
  mensaje: string;
  resultado: "error" | "denegado";
  codigo: string;
} {
  if (error instanceof ErrorDeApp) {
    return {
      mensaje: error.message,
      resultado: error.status === 401 || error.status === 403 || error.status === 404
        ? "denegado"
        : "error",
      codigo: codigoDeFallaDeApp(error.status, error.causa),
    };
  }
  if (error instanceof EntradaInvalidaMcp) {
    return { mensaje: error.message, resultado: "error", codigo: codigoDeEntradaInvalida(error.error) };
  }
  // Un `.parse` dentro de una acción (revisar o aplicar) no es una falla interna: dice qué dato no sirve.
  if (error instanceof ZodError) {
    console.error("[mcp: ZodError dentro de una herramienta]", error);
    return { mensaje: mensajeDeErrorDeZod(error), resultado: "error", codigo: codigoDeEntradaInvalida(error) };
  }
  if (esDesbordeNumerico(error)) return { mensaje: MENSAJE_DE_DESBORDE, resultado: "error", codigo: "DESBORDE_NUMERICO" };
  if (esChoqueDeCambios(error)) return { mensaje: MENSAJE_DE_CHOQUE, resultado: "error", codigo: "CHOQUE_DE_CAMBIOS" };
  console.error("[mcp: error no controlado]", error);
  return { mensaje: mensajeDeFallaInterna(soloLectura), resultado: "error", codigo: error instanceof SalidaInvalidaMcp ? error.codigo : "INTERNO" };
}

/** El esquema que el servidor valida y publica: el de la herramienta más `vista`, sin claves extra. */
function esquemaDeEntrada<E extends z.ZodObject>(herramienta: Herramienta<E>) {
  return herramienta.entrada.safeExtend({ vista: z.string().optional() }).strict();
}

function registrarUna<E extends z.ZodObject>(
  server: McpServer,
  herramienta: Herramienta<E>,
  contextoBase: ContextoMcp,
): void {
  const entradaComun = esquemaDeEntrada(herramienta);
  server.registerTool(
    herramienta.nombre,
    {
      title: herramienta.titulo,
      description: herramienta.descripcion,
      inputSchema: entradaComun,
      outputSchema: esquemaPublicado(herramienta.salida),
      annotations: {
        readOnlyHint: herramienta.soloLectura,
        idempotentHint: herramienta.soloLectura,
        openWorldHint: false,
        destructiveHint: herramienta.destructiva ?? false,
      },
    },
    async (argumentos) => conContadorDeConsultas(async (consultas) => {
      const inicio = Date.now();
      const ahora = new Date();
      const cliente = clienteDe(server);
      const espera = await segundosDeEspera(contextoBase.db, contextoBase.tokenId, ahora);
      if (espera !== null) {
        const mensaje = `Muchas consultas seguidas: espera ${espera} segundos.`;
        const respuesta = { isError: true, content: [{ type: "text" as const, text: mensaje }] };
        await anotarLlamada(contextoBase.db, {
          tokenId: contextoBase.tokenId,
          userId: contextoBase.session.user.id,
          userIdVista: null,
          herramienta: herramienta.nombre,
          programId: null,
          resultado: "tope",
          codigoError: "TOPE",
          duracionMs: Date.now() - inicio,
          bytesRespuesta: bytesDe(respuesta),
          consultas: consultas(),
          cliente,
        });
        return respuesta;
      }

      const anotacion: AnotacionDeLlamada = { programId: null, ambiguo: false };
      let userIdVista: string | null = null;
      let resultado: "ok" | "error" | "denegado" = "ok";
      let codigoError: string | null = null;
      let respuesta;
      try {
        const vistaCruda = argumentos.vista;
        const tieneVistaPropia = "vista" in herramienta.entrada.shape;
        const vistaPropiaAcepta = tieneVistaPropia
          && herramienta.entrada.shape.vista.safeParse(vistaCruda).success;
        const esVistaDeSesion = typeof vistaCruda === "string"
          && (!vistaPropiaAcepta && (esVistaValida(vistaCruda) || vistaCruda.startsWith(PREFIJO_SUPLANTACION)));
        const vista = esVistaDeSesion ? vistaCruda : undefined;
        const propios = { ...argumentos };
        if (esVistaDeSesion) delete propios.vista;
        const sesion = await sesionDeToken(contextoBase.db, {
          userId: contextoBase.session.user.id,
          scope: contextoBase.escritura ? "escritura" : "lectura",
          vista,
        });
        userIdVista = sesion.session.user.suplantadoPor ? sesion.session.user.id : null;
        const contexto: ContextoMcp = {
          ...contextoBase,
          session: sesion.session,
          rol: sesion.rol,
          escritura: sesion.escritura,
          anotacion,
        };
        if (!herramienta.puede(contexto)) throw negacionDeHerramienta(herramienta.nombre, contexto);
        const analisis = analizarEntrada(herramienta.entrada, propios);
        if (!analisis.success) throw new EntradaInvalidaMcp(analisis.mensaje, analisis.error);
        const entrada = analisis.data;
        const salida = await ejecutarHerramienta(herramienta, contexto, entrada);
        let estructurado = salida.estructurado;
        const validada = herramienta.salida.safeParse(estructurado);
        if (!validada.success) {
          console.error(`[mcp: salida inválida de ${herramienta.nombre}]`, validada.error);
          throw new SalidaInvalidaMcp(herramienta.nombre, codigoDeSalidaInvalida(validada.error));
        }
        estructurado = validada.data;
        respuesta = {
          content: [{ type: "text" as const, text: salida.texto }],
          structuredContent: estructurado,
        };
      } catch (error) {
        const falla = respuestaDeFalla(error, herramienta.soloLectura);
        resultado = falla.resultado;
        codigoError = falla.codigo;
        respuesta = {
          isError: true,
          content: [{ type: "text" as const, text: falla.mensaje }],
        };
      }

      // ponytail: Next `after()` requiere un contexto de request de Next y rompe la
      // invocación directa del adaptador en tests. Por ahora se espera este INSERT;
      // moverlo a una cola durable cuando el volumen haga visible este techo.
      await anotarLlamada(contextoBase.db, {
        tokenId: contextoBase.tokenId,
        userId: contextoBase.session.user.id,
        userIdVista,
        herramienta: herramienta.nombre,
        programId: anotacion.ambiguo ? null : anotacion.programId,
        resultado,
        codigoError,
        duracionMs: Date.now() - inicio,
        bytesRespuesta: bytesDe(respuesta),
        consultas: consultas(),
        cliente,
      });
      return respuesta;
    }),
  );
}

/**
 * El SDK valida la entrada contra el esquema ANTES de llamar al handler, así que un rechazo (un
 * `periodo: "octubre"`) nunca llegaba a `mcp_llamadas` (ticket 400). Se envuelve ese paso: si falla,
 * se anota quién, qué herramienta y qué campos, y la persona recibe el mensaje en español de
 * `analizarEntrada` en vez del texto en inglés del SDK.
 * ponytail: `validateToolInput` es un método del SDK sin contrato público; si una versión nueva lo
 * mueve, `tests/mcp-rechazos.test.ts` falla (la fila no aparece) y se cambia por el gancho que traiga.
 */
function auditarRechazosDeEntrada(
  server: McpServer,
  contexto: ContextoMcp,
  porNombre: Map<string, Herramienta<z.ZodObject>>,
): void {
  const original = (server as unknown as {
    validateToolInput: (tool: unknown, args: unknown, nombre: string) => Promise<unknown>;
  }).validateToolInput;
  if (typeof original !== "function") {
    throw new Error("El SDK del MCP ya no expone validateToolInput: no se pueden auditar los rechazos.");
  }
  (server as unknown as { validateToolInput: typeof original }).validateToolInput = async function (
    this: unknown,
    tool,
    args,
    nombre,
  ) {
    const inicio = Date.now();
    try {
      return await original.call(server, tool, args, nombre);
    } catch (error) {
      const herramienta = porNombre.get(nombre);
      if (herramienta) {
        const analisis = analizarEntrada(esquemaDeEntrada(herramienta), args ?? {});
        try {
          await registrarLlamada(contexto.db, {
            tokenId: contexto.tokenId,
            userId: contexto.session.user.id,
            userIdVista: null,
            herramienta: nombre,
            programId: null,
            resultado: "error",
            codigoError: analisis.success ? "ENTRADA_INVALIDA" : codigoDeEntradaInvalida(analisis.error),
            duracionMs: Date.now() - inicio,
            cliente: clienteDe(server),
          });
        } catch (falloDeBitacora) {
          console.error("[mcp: no se pudo anotar el rechazo]", falloDeBitacora);
        }
        if (!analisis.success) throw new Error(analisis.mensaje);
      }
      throw error;
    }
  };
}

export function registrarHerramientas(server: McpServer, contexto: ContextoMcp): void {
  const herramientas = herramientasPara(contexto);
  auditarRechazosDeEntrada(
    server,
    contexto,
    new Map(herramientas.map((herramienta) => [herramienta.nombre, herramienta as Herramienta<z.ZodObject>])),
  );
  for (const herramienta of herramientas) {
    registrarUna(server, herramienta, contexto);
  }
  registrarPrompts(server, { rol: contexto.rol, herramientas: new Set(herramientas.map((herramienta) => herramienta.nombre)) });
}
