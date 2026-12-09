import { and, eq, isNotNull } from "drizzle-orm";
import { oauthClientes } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";

/**
 * Si el cliente OAuth está bloqueado (`docs/operations.md`, procedimiento de bloqueo). Solo lee la base, sin descargar el
 * documento CIMD: el endpoint de token no lo necesita. Un cliente sin fila no cuenta como bloqueado.
 */
export async function clienteOauthBloqueado(db: Db, clientId: string): Promise<boolean> {
  const [fila] = await db.select({ id: oauthClientes.id }).from(oauthClientes)
    .where(and(eq(oauthClientes.clientId, clientId), isNotNull(oauthClientes.bloqueadoEn))).limit(1);
  return fila !== undefined;
}
