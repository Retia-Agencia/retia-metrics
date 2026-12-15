import { and, asc, desc, eq, ne, or, sql } from "drizzle-orm";
import { abonos, archivos, changeLog, deals, leads, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { OrigenOperativo } from "@/lib/crm/rastro";
import { alcanceDeDealsDeRol, dealVisiblePara } from "@/lib/auth/alcance-deals";
import type { Rol } from "@/lib/auth/roles";
import { NOMBRE_DE_ETAPA } from "@/lib/deals/etapas";
import { ErrorDeApp } from "@/lib/errors";
import { vigente } from "@/lib/queries/vigente";

/** El comprobante ya respalda un pago de otro deal; quien lo registra puede confirmarlo. */
export class ComprobanteRepetidoError extends ErrorDeApp {
  constructor(deQuien: string) {
    super(`Este comprobante ya está en el deal de ${deQuien}. Revisa que no sea el mismo pago; si está bien, confírmalo para guardarlo de todos modos.`, 422);
  }
}

/**
 * Qué hace a dos enlaces el mismo comprobante: protocolo y dominio no distinguen mayúsculas; ruta, consulta y fragmento sí
 * (dos archivos cuya ruta solo cambia en mayúsculas son distintos). Un texto que no es URL se compara tal cual, sin bordes.
 */
export function identidadDeComprobante(url: string): string {
  const texto = url.trim();
  try {
    const { protocol, host, pathname, search, hash } = new URL(texto);
    return `${protocol}//${host}${pathname}${search}${hash}`;
  } catch {
    return texto;
  }
}

/**
 * Rechaza un comprobante que ya está en otro deal del MISMO programa, salvo que venga confirmado; entonces devuelve de
 * quién es, para el rastro. En el mismo deal es normal: un pago repartido en varias líneas.
 * shortcut: avisa pero no garantiza (dos registros simultáneos no se ven), la garantía va en la base si pasa a ser prohibición.
 */
export async function exigirComprobanteSinRepetir(tx: Db, entrada: {
  programId: string;
  dealId: string;
  url?: string;
  sha256?: string | null;
  confirmado: boolean;
  /**
   * Quien lo pregunta. Con él, el otro deal solo se nombra si cae en su alcance (`dealVisiblePara`); si no, se dice que existe,
   * en qué etapa está y de quién es, sin el nombre de la persona (decisión 2 del 561). Sin él (el sistema), se nombra completo.
   */
  actor?: { userId: string; rol: Rol | null };
}): Promise<string | null> {
  const mismoComprobante = or(
    entrada.url ? eq(sql`trim(${abonos.comprobanteUrl})`, entrada.url) : undefined,
    entrada.sha256 ? eq(archivos.sha256, entrada.sha256) : undefined,
  );
  if (!mismoComprobante) return null;
  const [otro] = await tx
    .select({ lead: leads.nombre, correo: leads.emailNormalizado, dueno: users.nombre, correoDelDueno: users.email, duenoId: deals.ownerUserId, etapa: deals.etapa })
    .from(abonos)
    .innerJoin(deals, eq(deals.id, abonos.dealId))
    .innerJoin(leads, eq(leads.id, deals.leadId))
    .leftJoin(users, eq(users.id, deals.ownerUserId))
    .leftJoin(archivos, eq(archivos.id, abonos.comprobanteArchivoId))
    .where(and(
      eq(abonos.programId, entrada.programId),
      ne(abonos.dealId, entrada.dealId),
      vigente(abonos),
      vigente(deals),
      mismoComprobante,
    ))
    .orderBy(asc(abonos.createdAt))
    .limit(1);
  if (!otro) return null;
  const dueno = otro.dueno ?? otro.correoDelDueno;
  const visible = !entrada.actor || dealVisiblePara(alcanceDeDealsDeRol(entrada.actor.rol, entrada.actor.userId), otro.duenoId);
  const deQuien = visible
    ? `${otro.lead?.trim() || otro.correo}${dueno ? ` (dueño: ${dueno})` : ""}`
    : `otra persona (${dueno ? `dueño: ${dueno}, ` : ""}etapa: ${NOMBRE_DE_ETAPA[otro.etapa]})`;
  if (!entrada.confirmado) throw new ComprobanteRepetidoError(deQuien);
  return deQuien;
}

/**
 * El abono vigente del MISMO deal que puede ser este mismo pago: igual monto, moneda y fecha, o el mismo enlace de
 * comprobante. Solo para avisar antes de registrarlo: un pago repartido en varias líneas también se ve así.
 */
export async function abonoIgualEnElDeal(db: Db, entrada: { dealId: string; fecha: string; monto: string; moneda: string; url: string }) {
  const mismoComprobante = sql<boolean>`coalesce(trim(${abonos.comprobanteUrl}) = ${entrada.url}, false)`;
  const mismoPago = sql<boolean>`${and(eq(abonos.monto, entrada.monto), eq(abonos.moneda, entrada.moneda), eq(abonos.fecha, entrada.fecha))}`;
  const [igual] = await db
    .select({ monto: abonos.monto, moneda: abonos.moneda, fecha: abonos.fecha, mismoComprobante, mismoPago })
    .from(abonos)
    .where(and(
      eq(abonos.dealId, entrada.dealId),
      vigente(abonos),
      or(mismoPago, mismoComprobante),
    ))
    .orderBy(desc(mismoPago), desc(mismoComprobante), desc(abonos.createdAt))
    .limit(1);
  return igual ?? null;
}

export async function dejarRastroDeRepetido(tx: Db, entrada: {
  abonoId: string;
  etiqueta: string;
  deQuien: string;
  actorId: string;
  origen?: OrigenOperativo;
  reversionId?: string;
}): Promise<void> {
  await tx.insert(changeLog).values({
    tabla: "abonos",
    registroId: entrada.abonoId,
    etiqueta: entrada.etiqueta,
    campo: "comprobante_repetido",
    valorAnterior: null,
    valorNuevo: `Comprobante repetido confirmado: ya estaba en el deal de ${entrada.deQuien}.`,
    origen: entrada.origen ?? "app",
    userId: entrada.actorId,
    reversionId: entrada.reversionId,
  });
}
