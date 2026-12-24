import type { AuthInfo } from "@modelcontextprotocol/server";
import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { db } from "@/lib/db";
import { conexionMcpLectura } from "@/lib/db/mcp-lectura";
import { ErrorDeApp } from "@/lib/errors";
import { INSTRUCCIONES_MCP } from "@/lib/mcp/instrucciones";
import { registrarHerramientas } from "@/lib/mcp/servidor";
import { sesionDeToken } from "@/lib/mcp/sesion";
import { verificarToken, type McpScope } from "@/lib/mcp/token";

export const runtime = "nodejs";

const RUTA_METADATA = "/.well-known/oauth-protected-resource/api/mcp";

async function verificar(_request: Request, valor?: string): Promise<AuthInfo | undefined> {
  if (!valor) return undefined;
  const token = await verificarToken(db, valor);
  if (!token) return undefined;
  return {
    token: valor,
    clientId: token.userId,
    scopes: [token.scope],
    extra: token,
  };
}

async function atender(request: Request): Promise<Response> {
  const auth = request.auth;
  const extra = auth?.extra as
    | { tokenId: string; userId: string; scope: McpScope }
    | undefined;
  if (!extra) return new Response(null, { status: 401 });
  const sesion = await sesionDeToken(db, { userId: extra.userId, scope: extra.scope });
  const handler = createMcpHandler(
    (server) => registrarHerramientas(server, {
      db,
      session: sesion.session,
      rol: sesion.rol,
      tokenId: extra.tokenId,
      escritura: sesion.escritura,
      conexionDeLectura: conexionMcpLectura(),
    }),
    {
      serverInfo: { name: "retia-crm", version: "1.0.0" },
      instructions: INSTRUCCIONES_MCP,
      // Herramientas y prompts se fijan al armar el servidor (por rol) y no cambian durante la
      // conexión. Declararlo hace que `subscriptions/listen` (MCP 2026-07-28) cierre de inmediato
      // en vez de dejar un SSE abierto: aquí nadie podría notificar (servidor por petición) y
      // Vercel lo cortaba a los 60 s, cada minuto, por cliente conectado (ticket 471, punto 6).
      // Si algún día se registran recursos, declararlos igual o el stream vuelve.
      capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } },
    },
  );
  return handler(request);
}

async function manejar(request: Request): Promise<Response> {
  const protegido = withMcpAuth(atender, verificar, {
    required: true,
    resourceMetadataPath: RUTA_METADATA,
  });
  let response: Response;
  try {
    response = await protegido(request);
  } catch (error) {
    // La sesión rechazó a la persona (inactiva o con un rol que no conecta su IA): es su respuesta, no un fallo del servidor.
    if (error instanceof ErrorDeApp) return new Response(null, { status: error.status });
    throw error;
  }
  if (response.status !== 401) return response;
  // `withMcpAuth` arma el challenge correcto; el CRM no entrega un cuerpo útil.
  return new Response(null, { status: 401, headers: response.headers });
}

export const GET = manejar;
export const POST = manejar;
export const maxDuration = 60;
