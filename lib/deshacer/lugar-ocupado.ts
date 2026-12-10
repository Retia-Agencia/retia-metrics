import { and, eq } from "drizzle-orm";
import { calls } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { llamadaYaPudoOcurrir } from "@/lib/deals/estado-de-llamada";
import { aceptaAbono } from "@/lib/deals/etapas";
import { estaAgendada } from "@/lib/deals/resultados-de-llamada";
import { ErrorDeApp } from "@/lib/errors";
import { fecha, fechaHoraEnBogota, monto } from "@/lib/format";
import { saldosDeLineas } from "@/lib/queries/saldo";
import { vigente } from "@/lib/queries/vigente";
import type { ReservasDeCitas } from "./anulacion";
import { esRecuperacion, queVuelven, type AbonoDelDeal, type EventosDelDeal, type Grupo } from "./grupos";

/** ¿Otro registro ocupó el lugar de lo que se quiere recuperar? Si volviera, contaría dos veces. */

type Llamada = typeof calls.$inferSelect;

/** Los abonos vigentes que entraron después de esta anulación: registrados desde entonces o recuperados desde entonces. */
function abonosPosteriores(eventos: EventosDelDeal, grupo: Grupo): AbonoDelDeal[] {
  const { detectadoEn } = grupo[0];
  const recuperados = new Set(eventos.grupos
    .filter((otro) => otro[0].tabla === "abonos" && otro[0].detectadoEn > detectadoEn && esRecuperacion(otro))
    .map((otro) => otro[0].registroId));
  return eventos.abonos.filter((abono) => abono.anuladoEn == null && (abono.createdAt > detectadoEn || recuperados.has(abono.id)));
}

/** De los posteriores, los del mismo monto que uno que volvería. Con la misma fecha es el mismo pago; con otra puede ser una cuota igual. */
export function abonosIguales(eventos: EventosDelDeal, grupo: Grupo): { otro: AbonoDelDeal; mismaFecha: boolean }[] {
  const posteriores = abonosPosteriores(eventos, grupo);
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
  const otraLinea = eventos.lineas.find((otra) => otra.anuladoEn == null && lineas.some((linea) => linea.skuId === otra.skuId));
  if (otraLinea) {
    return `El deal ya tiene otra línea vigente del mismo SKU (${otraLinea.codigoSku}, ${monto(Number(otraLinea.valorVendidoUsd), "USD")}): anula esa primero si la que vale es esta.`;
  }
  if (deal.cortesia && queVuelven(eventos.abonos, eventos, grupo).length > 0) {
    return "El deal es una cortesía y una cortesía no lleva pagos: deshaz primero la cortesía si este pago cuenta.";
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

export async function exigirLugarDeLasLlamadas(tx: Db, dealId: string, vuelven: readonly Llamada[], reservas: ReservasDeCitas): Promise<void> {
  if (vuelven.length === 0) return;
  const vivas = await tx.select().from(calls).where(and(eq(calls.dealId, dealId), vigente(calls)));
  const ahora = new Date();
  // Una cita que ya pasó no ocupa el lugar de otra, aunque nadie le haya puesto resultado.
  const porVenir = (llamada: Llamada) => estaAgendada(llamada.resultado) && !llamadaYaPudoOcurrir(llamada.fechaAgenda, ahora);
  const conCredito = vivas.find((llamada) => llamada.setterUserId);
  if (conCredito && vuelven.some((llamada) => llamada.setterUserId)) {
    throw new ErrorDeApp(`El crédito de setteo del deal ya lo tiene ${nombrarCita(conCredito)}.`, 409);
  }
  const agendada = vivas.find(porVenir);
  if (agendada && vuelven.some((llamada) => porVenir(llamada) && reservas.get(llamada.id) !== "cancelada")) {
    throw new ErrorDeApp(`El deal ya tiene agendada ${nombrarCita(agendada)}: márcala como cancelada primero si la que vale es esta.`, 409);
  }
}

/** El saldo que el abono dejó libre ya lo tomó otro posterior: recuperarlo lo dejaría pagado de más. */
export async function exigirSaldoLibre(tx: Db, eventos: EventosDelDeal, grupo: Grupo): Promise<void> {
  const posteriores = abonosPosteriores(eventos, grupo);
  for (const abono of queVuelven(eventos.abonos, eventos, grupo)) {
    const posterior = posteriores.find((otro) => otro.lineaId === abono.lineaId);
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
