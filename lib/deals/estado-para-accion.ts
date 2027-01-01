import { createHash } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { abonos, calls, dealEtapaHistorial, dealLineas, deals, devoluciones, leads, motivos, plataformasPago, skus } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { huellaDeEstado } from "@/lib/db/huella";
import { textoDeBitacora } from "@/lib/db/texto-de-bitacora";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { saldosDeDeals } from "@/lib/queries/saldo";
import { agendadaSql } from "./resultados-de-llamada";

export interface EstadoParaAccionDeal {
  id: string;
  programId: string;
  etapa: typeof deals.$inferSelect.etapa;
  pendiente: typeof deals.$inferSelect.pendiente;
  ownerUserId: string | null;
  cohortId: string | null;
  motivoId: string | null;
  anuladoEn: Date | null;
  ultimoMovimientoId: string | null;
  nombreLead: string | null;
  cortesia: boolean;
}

export async function estadoParaAccionDeal(
  db: Db,
  dealId: string,
  opciones: { bloquear?: true } = {},
): Promise<EstadoParaAccionDeal | null> {
  const consulta = db.select({
    id: deals.id,
    programId: deals.programId,
    etapa: deals.etapa,
    pendiente: deals.pendiente,
    ownerUserId: deals.ownerUserId,
    cohortId: deals.cohortId,
    motivoId: deals.motivoId,
    anuladoEn: deals.anuladoEn,
    nombreLead: leads.nombre,
    cortesia: deals.cortesia,
  }).from(deals).innerJoin(leads, eq(leads.id, deals.leadId))
    .where(and(eq(deals.id, dealId), incluyendoAnulados(deals)));
  const [deal] = opciones.bloquear
    ? await consulta.for("update", { of: deals })
    : await consulta;
  if (!deal) return null;
  const [ultimo] = await db.select({ id: dealEtapaHistorial.id }).from(dealEtapaHistorial)
    .where(eq(dealEtapaHistorial.dealId, dealId))
    .orderBy(desc(dealEtapaHistorial.fecha), desc(dealEtapaHistorial.id)).limit(1);
  return { ...deal, ultimoMovimientoId: ultimo?.id ?? null };
}

export async function huellaDeAccionDeal(db: Db, dealId: string, opciones: { bloquear?: true } = {}): Promise<string | null> {
  const estado = await estadoParaAccionDeal(db, dealId, opciones);
  if (!estado) return null;
  return huellaDeEstado({
    etapa: estado.etapa,
    pendiente: estado.pendiente,
    ownerUserId: estado.ownerUserId,
    cohortId: estado.cohortId,
    motivoId: estado.motivoId,
    anuladoEn: estado.anuladoEn,
    ultimoMovimientoId: estado.ultimoMovimientoId,
  });
}

/** Los campos del deal que cobro y onboarding leen y escriben; una sola lectura para vista previa, ensayo y huella. */
export interface CamposDeCobroDeDeal {
  handoffEn: Date | null;
  acuerdoPago: string | null;
  fechaLimitePago: string | null;
  onboardedAt: Date | null;
  cortesia: boolean;
}

export async function camposDeCobroDeDeal(
  db: Db,
  dealId: string,
  opciones: { bloquear?: true } = {},
): Promise<CamposDeCobroDeDeal | null> {
  const consulta = db.select({
    handoffEn: deals.handoffEn,
    acuerdoPago: deals.acuerdoPago,
    fechaLimitePago: deals.fechaLimitePago,
    onboardedAt: deals.onboardedAt,
    cortesia: deals.cortesia,
  }).from(deals).where(and(eq(deals.id, dealId), incluyendoAnulados(deals)));
  const [fila] = opciones.bloquear ? await consulta.for("update", { of: deals }) : await consulta;
  return fila ?? null;
}

/** Como `huellaDeAccionDeal`, y además cambia si cambia cualquiera de los campos de `camposDeCobroDeDeal`. */
export async function huellaDeAccionDealConCamposDeCobro(
  db: Db,
  dealId: string,
  opciones: { bloquear?: true } = {},
): Promise<string | null> {
  const base = await huellaDeAccionDeal(db, dealId, opciones);
  const campos = await camposDeCobroDeDeal(db, dealId, opciones);
  if (!base || !campos) return null;
  return createHash("sha256").update(`${base}\u0000${textoDeBitacora(campos) ?? "null"}`).digest("hex");
}

/** La llamada, solo si es de ese deal (`null`: solo si está suelta): una vista previa no muestra nada de otro deal. */
export async function estadoParaAccionLlamada(db: Db, dealId: string | null, callId: string, opciones: { bloquear?: true } = {}) {
  const consulta = db.select({
    id: calls.id, dealId: calls.dealId, resultado: calls.resultado, linkGrain: calls.linkGrain,
    fechaAgenda: calls.fechaAgenda, confirmacion: calls.confirmacion, confirmacionEn: calls.confirmacionEn,
    setterUserId: calls.setterUserId, anuladoEn: calls.anuladoEn, origen: calls.origen,
  }).from(calls).where(and(eq(calls.id, callId), dealId === null ? isNull(calls.dealId) : eq(calls.dealId, dealId), incluyendoAnulados(calls)));
  const [fila] = opciones.bloquear ? await consulta.for("update", { of: calls }) : await consulta;
  return fila ?? null;
}

/** El abono, solo si es de ese deal (misma razón que la llamada). */
export async function estadoParaAccionAbono(db: Db, dealId: string, abonoId: string, opciones: { bloquear?: true } = {}) {
  const consulta = db.select({
    id: abonos.id, dealId: abonos.dealId, monto: abonos.monto, moneda: abonos.moneda, fecha: abonos.fecha,
    plataformaId: abonos.plataformaId, anuladoEn: abonos.anuladoEn,
    comprobanteUrl: abonos.comprobanteUrl, comprobanteArchivoId: abonos.comprobanteArchivoId,
  }).from(abonos).where(and(eq(abonos.id, abonoId), eq(abonos.dealId, dealId), incluyendoAnulados(abonos)));
  const [fila] = opciones.bloquear ? await consulta.for("update", { of: abonos }) : await consulta;
  return fila ?? null;
}

export async function huellaDeAccionLlamada(db: Db, dealId: string, callId: string, opciones: { bloquear?: true } = {}): Promise<string | null> {
  const deal = await huellaDeAccionDeal(db, dealId, opciones);
  const llamada = await estadoParaAccionLlamada(db, dealId, callId, opciones);
  if (!deal || !llamada) return null;
  return createHash("sha256").update(`${deal}\u0000${textoDeBitacora(llamada) ?? "null"}`).digest("hex");
}

export async function huellaDeAccionLlamadaSuelta(
  db: Db,
  dealId: string,
  callId: string,
  opciones: { bloquear?: true } = {},
): Promise<string | null> {
  const deal = await huellaDeAccionDeal(db, dealId, opciones);
  const llamada = await estadoParaAccionLlamada(db, null, callId, opciones);
  if (!deal || !llamada) return null;
  // Colgarla cancela las citas pendientes del deal: una nueva o movida de fecha invalida la vista previa.
  const consulta = db.select({ id: calls.id, fechaAgenda: calls.fechaAgenda }).from(calls)
    .where(and(eq(calls.dealId, dealId), agendadaSql(), vigente(calls))).orderBy(asc(calls.id));
  const citas = opciones.bloquear ? await consulta.for("update", { of: calls }) : await consulta;
  return huellaDeEstado({ deal, llamada, citas });
}

export async function huellaDeAccionAbono(db: Db, dealId: string, abonoId: string, opciones: { bloquear?: true } = {}): Promise<string | null> {
  const deal = await huellaDeAccionAbonos(db, dealId, opciones);
  const abono = await estadoParaAccionAbono(db, dealId, abonoId, opciones);
  if (!deal || !abono) return null;
  return createHash("sha256").update(`${deal}\u0000${textoDeBitacora(abono) ?? "null"}`).digest("hex");
}

export async function huellaDeAccionAbonos(
  db: Db,
  dealId: string,
  opciones: { bloquear?: true } = {},
): Promise<string | null> {
  const deal = await huellaDeAccionDeal(db, dealId, opciones);
  if (!deal) return null;
  const consulta = db.select({ id: abonos.id }).from(abonos)
    .where(and(eq(abonos.dealId, dealId), vigente(abonos)));
  const filas = opciones.bloquear
    ? await consulta.for("update", { of: abonos })
    : await consulta;
  const saldo = (await saldosDeDeals(db, [dealId])).get(dealId);
  return huellaDeEstado({
    deal,
    saldo: saldo?.saldo ?? null,
    abonado: saldo?.abonado ?? null,
    abonos: filas.map((fila) => fila.id).sort(),
  });
}

/** La devolución, solo si es de ese deal (ticket 242; misma razón que el abono: un id de otro deal responde como inexistente). */
export async function estadoParaAccionDevolucion(db: Db, dealId: string, devolucionId: string, opciones: { bloquear?: true } = {}) {
  const consulta = db.select({
    id: devoluciones.id, dealId: devoluciones.dealId, lineaId: devoluciones.lineaId, monto: devoluciones.monto,
    moneda: devoluciones.moneda, fecha: devoluciones.fecha, motivo: devoluciones.motivo, anuladoEn: devoluciones.anuladoEn,
    comprobanteUrl: devoluciones.comprobanteUrl, comprobanteArchivoId: devoluciones.comprobanteArchivoId,
  }).from(devoluciones).where(and(eq(devoluciones.id, devolucionId), eq(devoluciones.dealId, dealId), incluyendoAnulados(devoluciones)));
  const [fila] = opciones.bloquear ? await consulta.for("update", { of: devoluciones }) : await consulta;
  return fila ?? null;
}

/** Como `huellaDeAccionAbonos`, y además cambia si cambia cualquiera de las devoluciones vigentes del deal. */
export async function huellaDeAccionDevoluciones(db: Db, dealId: string, opciones: { bloquear?: true } = {}): Promise<string | null> {
  const deal = await huellaDeAccionAbonos(db, dealId, opciones);
  if (!deal) return null;
  const consulta = db.select({ id: devoluciones.id }).from(devoluciones).where(and(eq(devoluciones.dealId, dealId), vigente(devoluciones)));
  const filas = opciones.bloquear ? await consulta.for("update", { of: devoluciones }) : await consulta;
  return createHash("sha256").update(`${deal}\u0000${filas.map((fila) => fila.id).sort().join(",")}`).digest("hex");
}

export async function huellaDeAccionDevolucion(db: Db, dealId: string, devolucionId: string, opciones: { bloquear?: true } = {}): Promise<string | null> {
  const deal = await huellaDeAccionDevoluciones(db, dealId, opciones);
  const devolucion = await estadoParaAccionDevolucion(db, dealId, devolucionId, opciones);
  if (!deal || !devolucion) return null;
  return createHash("sha256").update(`${deal}\u0000${textoDeBitacora(devolucion) ?? "null"}`).digest("hex");
}

/**
 * Los nombres que la vista previa de una acción dice en lugar de los ids que recibe: plataforma de pago, motivo, SKU y la
 * línea (por el código de su SKU). Un id que no existe no sale en el mapa; quien arma la frase omite ese dato, nunca escribe el id.
 * El SKU se busca en el programa del deal y la línea en el deal: uno ajeno responde como inexistente (frontera de programa).
 */
export async function nombresDeCatalogosParaAccion(
  db: Db,
  dealId: string,
  ids: { plataformas?: readonly (string | null | undefined)[]; motivos?: readonly (string | null | undefined)[]; skus?: readonly (string | null | undefined)[]; lineas?: readonly (string | null | undefined)[] },
) {
  const limpios = (lista: readonly (string | null | undefined)[] = []) => [...new Set(lista.filter((id): id is string => !!id))];
  const [pPlataformas, pMotivos, pSkus, pLineas] = [limpios(ids.plataformas), limpios(ids.motivos), limpios(ids.skus), limpios(ids.lineas)];
  const [filasPlataformas, filasMotivos, filasSkus, filasLineas] = await Promise.all([
    pPlataformas.length ? db.select({ id: plataformasPago.id, nombre: plataformasPago.nombre }).from(plataformasPago).where(inArray(plataformasPago.id, pPlataformas)) : [],
    pMotivos.length ? db.select({ id: motivos.id, nombre: motivos.nombre }).from(motivos).where(inArray(motivos.id, pMotivos)) : [],
    pSkus.length ? db.select({ id: skus.id, nombre: skus.codigo }).from(skus).innerJoin(deals, eq(deals.programId, skus.programId)).where(and(eq(deals.id, dealId), inArray(skus.id, pSkus), incluyendoAnulados(deals))) : [],
    pLineas.length
      ? db.select({ id: dealLineas.id, nombre: skus.codigo }).from(dealLineas).innerJoin(skus, eq(skus.id, dealLineas.skuId)).where(and(eq(dealLineas.dealId, dealId), inArray(dealLineas.id, pLineas)))
      : [],
  ]);
  const mapa = (filas: { id: string; nombre: string }[]) => new Map(filas.map((fila) => [fila.id, fila.nombre]));
  return { plataformas: mapa(filasPlataformas), motivos: mapa(filasMotivos), skus: mapa(filasSkus), lineas: mapa(filasLineas) };
}
