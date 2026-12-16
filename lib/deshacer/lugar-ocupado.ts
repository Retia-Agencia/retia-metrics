import { and, eq, ne } from "drizzle-orm";
import { exigirComprobanteSinRepetir } from "@/lib/abonos/comprobante-repetido";
import { calls, deals, leads } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ocupaElCupo } from "@/lib/deals/deal-abierto";
import { llamadaYaPudoOcurrir } from "@/lib/deals/estado-de-llamada";
import { aceptaAbono, NOMBRE_DE_ETAPA, type EtapaDeal } from "@/lib/deals/etapas";
import { estaAgendada } from "@/lib/deals/resultados-de-llamada";
import { ErrorDeApp } from "@/lib/errors";
import { fecha, fechaHoraEnBogota, monto } from "@/lib/format";
import { saldosDeLineas } from "@/lib/queries/saldo";
import { vigente } from "@/lib/queries/vigente";
import type { ReservasDeCitas } from "./anulacion";
import { esAnulacion, esRecuperacion, queVuelven, quitoLaCortesia, type AbonoDelDeal, type EventosDelDeal, type Grupo } from "./grupos";

/** ¿Otro registro ocupó el lugar de lo que se quiere recuperar? Si volviera, contaría dos veces. */

type Llamada = typeof calls.$inferSelect;

const seRegistroDespues = (grupo: Grupo, abono: AbonoDelDeal) => abono.createdAt > grupo[0].detectadoEn;

/** ¿Este registro volvió a estar vigente después de esta anulación? */
const volvioDespues = (eventos: EventosDelDeal, grupo: Grupo, registroId: string) =>
  eventos.grupos.some((otro) => otro[0].registroId === registroId && otro[0].detectadoEn > grupo[0].detectadoEn && esRecuperacion(otro));

/** ¿Contaron los dos a la vez alguna vez? Si el más viejo ya estaba anulado cuando se registró el otro, uno reemplazó al otro. */
function convivieron(eventos: EventosDelDeal, a: { id: string; createdAt: Date }, b: { id: string; createdAt: Date }): boolean {
  const [viejo, nuevo] = a.createdAt < b.createdAt ? [a, b] : [b, a];
  const anterior = eventos.grupos.find((otro) =>
    otro[0].registroId === viejo.id && otro[0].detectadoEn < nuevo.createdAt && (esAnulacion(otro) || esRecuperacion(otro)));
  return !anterior || esRecuperacion(anterior);
}

/** Los abonos que entraron o volvieron después, del mismo monto que uno que volvería. Con la misma fecha es el mismo pago; con otra puede ser una cuota igual. */
export function abonosIguales(eventos: EventosDelDeal, grupo: Grupo): { otro: AbonoDelDeal; mismaFecha: boolean }[] {
  const posteriores = eventos.abonos.filter((abono) =>
    abono.anuladoEn == null && (seRegistroDespues(grupo, abono) || volvioDespues(eventos, grupo, abono.id)));
  return queVuelven(eventos.abonos, eventos, grupo).flatMap((abono) => posteriores
    .filter((otro) => otro.monto === abono.monto && otro.moneda === abono.moneda)
    .map((otro) => ({ otro, mismaFecha: otro.fecha === abono.fecha })));
}

export type AbonoNombrado = Pick<AbonoDelDeal, "monto" | "moneda" | "fecha">;
export const nombrarAbono = (abono: AbonoNombrado) => `${monto(Number(abono.monto), abono.moneda)} del ${fecha(abono.fecha)}`;

/** Lo que volvería contaría dos veces: el deal ya tiene otra línea del mismo SKU, es una cortesía o el pago se registró de nuevo. */
export function loQueTomoSuLugar(eventos: EventosDelDeal, grupo: Grupo): string | null {
  const { deal } = eventos;
  const lineas = queVuelven(eventos.lineas, eventos, grupo);
  // Dos líneas del mismo SKU pueden convivir: solo estorba la que llegó a ese SKU, o volvió, después de esta anulación.
  // Dos cupos que alguna vez contaron juntos no se reemplazan: que uno vuelva no estorba al otro.
  const llegoDespues = (otra: (typeof lineas)[number], linea: (typeof lineas)[number]) =>
    (volvioDespues(eventos, grupo, otra.id) && !convivieron(eventos, otra, linea)) || eventos.grupos.flat().some((fila) =>
      fila.registroId === otra.id && fila.detectadoEn > grupo[0].detectadoEn && fila.campo === "skuId" && fila.valorNuevo === otra.skuId);
  const otraLinea = eventos.lineas.find((otra) =>
    otra.anuladoEn == null && lineas.some((linea) => linea.skuId === otra.skuId && llegoDespues(otra, linea)));
  if (otraLinea) {
    return `El deal ya tiene otra línea vigente del mismo SKU (${otraLinea.codigoSku}, ${monto(Number(otraLinea.valorVendidoUsd), "USD")}): anula esa primero si la que vale es esta. Si son dos cupos, asigna el SKU otra vez.`;
  }
  if (deal.cortesia && queVuelven(eventos.abonos, eventos, grupo).length > 0) {
    return "El deal es una cortesía y una cortesía no lleva pagos: deshaz primero la cortesía si este pago cuenta.";
  }
  if (quitoLaCortesia(eventos, grupo) && !deal.cortesia) {
    if (eventos.abonos.some((abono) => abono.anuladoEn == null)) {
      return "Al anular esta línea el deal dejó de ser cortesía y después recibió pagos: una cortesía no lleva pagos. Anula esos pagos primero si la cortesía vale.";
    }
    // ADR 0117: la cortesía es del SKU regalado; devolverle la marca con otra línea vigente regalaría también esa.
    const agregada = eventos.lineas.find((otra) => otra.anuladoEn == null && !lineas.some((linea) => linea.id === otra.id));
    if (agregada) {
      return `Al anular esta línea el deal dejó de ser cortesía y después recibió otra línea (${agregada.codigoSku}, ${monto(Number(agregada.valorVendidoUsd), "USD")}): la cortesía vale solo para el SKU regalado. Anula primero la línea que entró después si la cortesía vale.`;
    }
  }
  const repetido = abonosIguales(eventos, grupo).find(({ mismaFecha }) => mismaFecha);
  if (repetido) {
    const salida = aceptaAbono(deal.etapa) ? " Si son dos pagos distintos, registra otra vez el que falta." : "";
    return `Después de esta anulación entró otro abono igual (${nombrarAbono(repetido.otro)}): si es el mismo pago, no hay nada que recuperar.${salida}`;
  }
  return null;
}

export const nombrarCita = (llamada: Pick<Llamada, "fechaAgenda">) =>
  llamada.fechaAgenda ? `la cita del ${fechaHoraEnBogota(llamada.fechaAgenda)}` : "la llamada sin fecha";

const llamadasVivas = (tx: Db, dealId: string) =>
  tx.select().from(calls).where(and(eq(calls.dealId, dealId), vigente(calls)));

/** ¿Falta que ocurra y su reserva sigue en pie? Una cita que ya pasó no ocupa el lugar de otra, aunque nadie le haya puesto resultado. */
const porVenir = (llamada: Llamada, reservas: ReservasDeCitas) =>
  estaAgendada(llamada.resultado) && !llamadaYaPudoOcurrir(llamada.fechaAgenda, new Date()) && reservas.get(llamada.id) !== "cancelada";

export const citaPorVenirDelDeal = async (tx: Db, dealId: string, reservas: ReservasDeCitas) =>
  (await llamadasVivas(tx, dealId)).find((llamada) => porVenir(llamada, reservas));

/** Marcar cancelada la otra deja el deal en Re-agenda, o lo impide; reagendarla no. En Ganado Completo es al revés: ya no se reagenda. */
function comoLiberarLaCita(etapa: EtapaDeal): string {
  if (ocupaElCupo(etapa)) return " Si la hora que vale es la de esta, reagenda esa.";
  return etapa === "ganado_completo" ? " Si la que vale es esta, marca esa como cancelada primero." : "";
}

/** Un envío abre un solo deal vigente de otra persona: si mientras este estaba anulado su envío pasó a otra (al separar un correo), no vuelve. */
export async function exigirEnvioDeOrigenLibre(tx: Db, deal: EventosDelDeal["deal"]): Promise<void> {
  if (!deal.submissionOrigenId) return;
  const [otro] = await tx.select({ etapa: deals.etapa, nombre: leads.nombre, correo: leads.emailNormalizado })
    .from(deals).innerJoin(leads, eq(leads.id, deals.leadId))
    // Los deals del mismo lead pueden compartir envío (migración, `rellenar-origen`); entre ellos decide `exigirSinOtroDealAbierto`.
    .where(and(
      eq(deals.submissionOrigenId, deal.submissionOrigenId), ne(deals.id, deal.id), ne(deals.leadId, deal.leadId), vigente(deals),
    ))
    .limit(1);
  if (otro) {
    throw new ErrorDeApp(
      `El envío que abrió este deal ya es el origen de otro deal vigente (el deal de ${otro.correo ?? otro.nombre}, en ${NOMBRE_DE_ETAPA[otro.etapa]}): un envío abre un solo deal. Anula ese deal primero si el que vale es este.`,
      409,
    );
  }
}

export async function exigirLugarDeLasLlamadas(tx: Db, deal: EventosDelDeal["deal"], vuelven: readonly Llamada[], reservas: ReservasDeCitas): Promise<void> {
  if (vuelven.length === 0) return;
  const vivas = await llamadasVivas(tx, deal.id);
  const conCredito = vivas.find((llamada) => llamada.setterUserId);
  if (conCredito && vuelven.some((llamada) => llamada.setterUserId)) {
    throw new ErrorDeApp(`El crédito de setteo del deal ya lo tiene ${nombrarCita(conCredito)}.`, 409);
  }
  const agendada = vivas.find((llamada) => porVenir(llamada, reservas));
  if (agendada && vuelven.some((llamada) => porVenir(llamada, reservas))) {
    throw new ErrorDeApp(`El deal ya tiene agendada ${nombrarCita(agendada)}.${comoLiberarLaCita(deal.etapa)}`, 409);
  }
}

/**
 * El saldo que el abono dejó libre ya lo tomó otro posterior. Uno recuperado solo cuenta si nunca convivieron: si ya
 * contaban los dos, ese sobrepago existía antes de anular y tiene que poder volver.
 */
export async function exigirSaldoLibre(tx: Db, eventos: EventosDelDeal, grupo: Grupo): Promise<void> {
  for (const abono of queVuelven(eventos.abonos, eventos, grupo)) {
    const posterior = eventos.abonos.find((otro) => otro.anuladoEn == null && otro.lineaId === abono.lineaId
      && (seRegistroDespues(grupo, otro) || (volvioDespues(eventos, grupo, otro.id) && !convivieron(eventos, otro, abono))));
    if (!posterior) continue;
    const saldo = (await saldosDeLineas(tx, [eventos.deal.id])).get(abono.lineaId)?.saldo;
    if (saldo != null && Number(abono.monto) > saldo) {
      throw new ErrorDeApp(
        `Después de esta anulación entró otro abono (${nombrarAbono(posterior)}) que ya ocupa ese saldo: si es el mismo pago, no hay nada que recuperar.`,
        409,
      );
    }
  }
}

export interface ComprobanteRepetido {
  abono: AbonoDelDeal;
  deQuien: string;
}

/** Los abonos que volverían y cuyo comprobante ya respalda un pago vigente de otro deal. No impide recuperar: puede ser un pago de dos personas. */
export async function comprobantesRepetidos(db: Db, eventos: EventosDelDeal, grupo: Grupo): Promise<ComprobanteRepetido[]> {
  const repetidos: ComprobanteRepetido[] = [];
  for (const abono of queVuelven(eventos.abonos, eventos, grupo)) {
    const deQuien = await exigirComprobanteSinRepetir(db, {
      programId: eventos.deal.programId, dealId: eventos.deal.id, url: abono.comprobanteUrl?.trim(), sha256: abono.sha256DelComprobante, confirmado: true,
    });
    if (deQuien) repetidos.push({ abono, deQuien });
  }
  return repetidos;
}
