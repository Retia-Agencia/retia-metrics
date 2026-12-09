import { randomBytes, randomUUID } from "node:crypto";
import { and, eq, gt, isNull, or } from "drizzle-orm";
import { changeLog, mcpTokens, oauthRefrescosRotados, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { generarToken, hashDeToken, type McpScope } from "@/lib/mcp/token";
import { marcarCodigoUsado } from "./codigos";

const HORA = 3_600_000;
const NOVENTA_DIAS = 90 * 24 * HORA;
function generarRefresh() {
  const valor = `retia_mcp_r_${randomBytes(32).toString("base64url")}`;
  return { valor, hash: hashDeToken(valor) };
}

async function rastro(db: Db, entrada: { id: string; etiqueta: string; campo: string; userId: string; valor: string }) {
  await db.insert(changeLog).values({ tabla: "mcp_tokens", registroId: entrada.id, etiqueta: entrada.etiqueta,
    campo: entrada.campo, valorNuevo: entrada.valor, origen: "app", userId: entrada.userId });
}

async function insertarParOauth(db: Db, entrada: {
  userId: string; clientId: string; resource: string; scope: McpScope; codigoId: string; ahora?: Date;
}) {
  const ahora = entrada.ahora ?? new Date();
  const id = randomUUID();
  const acceso = generarToken();
  const refresh = generarRefresh();
  await db.insert(mcpTokens).values({ id, userId: entrada.userId, nombre: entrada.clientId, hash: acceso.hash,
    scope: entrada.scope, tipo: "oauth", venceEn: new Date(ahora.getTime() + HORA), clientId: entrada.clientId,
    resource: entrada.resource, refreshHash: refresh.hash, refreshVenceEn: new Date(ahora.getTime() + NOVENTA_DIAS), codigoId: entrada.codigoId });
  await rastro(db, { id, etiqueta: entrada.clientId, campo: "creado", userId: entrada.userId, valor: entrada.scope });
  return { accessToken: acceso.valor, refreshToken: refresh.valor, scope: entrada.scope };
}

export async function emitirParOauth(db: Db, entrada: {
  userId: string; clientId: string; resource: string; scope: McpScope; codigoId: string; ahora?: Date;
}) {
  return db.transaction((tx) => insertarParOauth(tx, entrada));
}

export async function consumirCodigoYEmitirParOauth(db: Db, entrada: {
  codigoId: string; userId: string; clientId: string; resource: string; scope: McpScope; ahora?: Date;
}) {
  const ahora = entrada.ahora ?? new Date();
  return db.transaction(async (tx) => {
    const consumido = await marcarCodigoUsado(tx, entrada.codigoId, ahora);
    if (!consumido) return null;
    return insertarParOauth(tx, { ...entrada, ahora });
  });
}

/**
 * Gracia tras la rotación de UN refresh en la que ese mismo refresh, si vuelve a llegar, NO se toma como robo
 * (ticket 531). Cubre dos casos legítimos: el cliente que reintenta porque se le perdió la respuesta de la rotación, y
 * dos peticiones del mismo cliente que rotan a la vez (la segunda pierde la carrera del UPDATE y revocar tumbaría la
 * conexión de la primera). 30 s superan con margen un reintento tras un timeout de red y no le dan nada a quien copió el
 * valor: dentro de la gracia igual recibe `invalid_grant`, sin tokens; lo único que se aplaza es la revocación.
 * La gracia solo evita revocar: el cliente que perdió la respuesta no recibió el refresh nuevo, así que igual queda sin
 * conexión y tiene que volver a autorizar.
 */
const GRACIA_DE_REINTENTO_MS = 30_000;

/**
 * Rota el par y guarda el refresh recibido en `oauth_refrescos_rotados` (0179). Si después llega cualquier refresh ya
 * rotado de la conexión (RFC 9700 §4.14.2), no solo el último, y ese refresh se rotó hace 30 s o más, alguien lo
 * copió: se revoca la conexión entera, como al reusar el código (`revocarPorCodigo`).
 */
export async function rotarRefresh(db: Db, entrada: { refreshToken: string; clientId: string; ahora?: Date }) {
  const ahora = entrada.ahora ?? new Date();
  const hashRecibido = hashDeToken(entrada.refreshToken);
  const acceso = generarToken();
  const refresh = generarRefresh();
  return db.transaction(async (tx) => {
    const [vigente] = await tx.select({ id: mcpTokens.id, refreshVenceEn: mcpTokens.refreshVenceEn }).from(mcpTokens)
      .innerJoin(users, eq(users.id, mcpTokens.userId))
      .where(and(eq(mcpTokens.refreshHash, hashRecibido), eq(mcpTokens.clientId, entrada.clientId),
        eq(mcpTokens.tipo, "oauth"), isNull(mcpTokens.revocadoEn), gt(mcpTokens.refreshVenceEn, ahora), eq(users.activo, true)))
      .limit(1);
    if (!vigente?.refreshVenceEn) {
      await revocarSiEsReuso(tx, hashRecibido, ahora);
      return null;
    }
    // El filtro por el refresh recibido es la guarda de concurrencia: de dos rotaciones simultáneas solo una cambia la fila.
    const [fila] = await tx.update(mcpTokens).set({ hash: acceso.hash, refreshHash: refresh.hash, rotadoEn: ahora,
      venceEn: new Date(ahora.getTime() + HORA), refreshVenceEn: new Date(ahora.getTime() + NOVENTA_DIAS) })
      .where(and(eq(mcpTokens.id, vigente.id), eq(mcpTokens.refreshHash, hashRecibido),
        isNull(mcpTokens.revocadoEn))).returning();
    if (!fila) return null;
    // Vence cuando habría vencido el refresh rotado: pasado ese día ya no serviría ni robado, y la retención lo borra.
    await tx.insert(oauthRefrescosRotados).values({ hash: hashRecibido, tokenId: fila.id, rotadoEn: ahora,
      venceEn: vigente.refreshVenceEn });
    await rastro(tx, { id: fila.id, etiqueta: fila.nombre, campo: "rotado", userId: fila.userId, valor: fila.scope });
    return { accessToken: acceso.valor, refreshToken: refresh.valor, scope: fila.scope };
  });
}

/**
 * La gracia se mide contra la rotación del refresh recibido (`oauth_refrescos_rotados.rotado_en`), no contra la última de
 * la conexión (`mcp_tokens.rotado_en`). Los dos casos legítimos presentan un refresh que se acaba de rotar: el perdedor
 * de una rotación simultánea y el cliente que reintenta. Medir contra la conexión dejaba escapar a quien rota cada menos
 * de 30 s: cuando la persona legítima presentara su refresh viejo, la conexión siempre parecería recién rotada. Sin filtrar por cliente a propósito: quien presenta el refresh rotado de otra conexión ya tiene un valor
 * copiado, y revocar es el lado seguro.
 */
async function revocarSiEsReuso(tx: Db, hashRecibido: string, ahora: Date) {
  const [rotada] = await tx.select({ id: mcpTokens.id, rotadoEn: oauthRefrescosRotados.rotadoEn }).from(oauthRefrescosRotados)
    .innerJoin(mcpTokens, eq(mcpTokens.id, oauthRefrescosRotados.tokenId))
    .where(and(eq(oauthRefrescosRotados.hash, hashRecibido), eq(mcpTokens.tipo, "oauth"), isNull(mcpTokens.revocadoEn)))
    .limit(1);
  if (!rotada) return;
  if (rotada.rotadoEn.getTime() > ahora.getTime() - GRACIA_DE_REINTENTO_MS) return;
  const [fila] = await tx.update(mcpTokens).set({ revocadoEn: ahora })
    .where(and(eq(mcpTokens.id, rotada.id), isNull(mcpTokens.revocadoEn))).returning();
  if (fila) await rastro(tx, { id: fila.id, etiqueta: fila.nombre, campo: "revocado", userId: fila.userId, valor: "si" });
}

export async function revocarValorOauth(db: Db, valor: string, ahora = new Date()): Promise<void> {
  const hash = hashDeToken(valor);
  await db.transaction(async (tx) => {
    const [fila] = await tx.update(mcpTokens).set({ revocadoEn: ahora })
      .where(and(isNull(mcpTokens.revocadoEn), eq(mcpTokens.tipo, "oauth"),
        or(eq(mcpTokens.hash, hash), eq(mcpTokens.refreshHash, hash)))).returning();
    if (!fila) return;
    await rastro(tx, { id: fila.id, etiqueta: fila.nombre, campo: "revocado", userId: fila.userId, valor: "si" });
  });
}

export async function revocarPorCodigo(db: Db, codigoId: string, ahora = new Date()): Promise<void> {
  await db.transaction(async (tx) => {
    const filas = await tx.update(mcpTokens).set({ revocadoEn: ahora })
      .where(and(eq(mcpTokens.codigoId, codigoId), isNull(mcpTokens.revocadoEn))).returning();
    for (const fila of filas) await rastro(tx, { id: fila.id, etiqueta: fila.nombre, campo: "revocado", userId: fila.userId, valor: "si" });
  });
}
