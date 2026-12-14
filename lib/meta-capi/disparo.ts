import { and, eq, inArray, sql } from "drizzle-orm";
import { abonos, calls, eventosMeta } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ocurrioSql } from "@/lib/deals/resultados-de-llamada";
import { credencialesMetaCapi } from "@/lib/integraciones";
import { medianocheDeBogota } from "@/lib/format";
import { vigente } from "@/lib/queries/vigente";
import type { EventoMeta } from "./payload";

type DealEncolable = {
  id: string;
  programId: string;
  cortesia: boolean;
  valorVendidoUsd: string | null;
};

const DIA = 24 * 60 * 60 * 1000;
// Meta rechaza un evento de mas de 7 dias; con 6 queda margen para reintentar.
const ANTIGUEDAD_MAXIMA = 6 * DIA;

export function estadoInicial(input: {
  evento: EventoMeta;
  cortesia: boolean;
  valor: string | null;
  programaEncendido: boolean;
}): { estado: "pendiente" | "omitido"; razon: string | null } {
  if (input.cortesia) return { estado: "omitido", razon: "cortesia" };
  // El valor es de la venta: Atendido no lleva custom_data, asi que no se omite por no tenerlo.
  if (input.evento === "purchase" && (input.valor === null || Number(input.valor) === 0)) {
    return { estado: "omitido", razon: "sin_valor" };
  }
  if (!input.programaEncendido) return { estado: "omitido", razon: "programa_apagado" };
  return { estado: "pendiente", razon: null };
}

/**
 * Cuando paso de verdad lo que se manda a Meta, que lo exige (maximo 7 dias). Sin dato, futuro o de
 * mas de 6 dias, vale el momento del envio: es lo que se hacia antes de tener la fecha real.
 */
export function momentoDelEvento(ocurrioEn: Date | null, ahora: Date): Date {
  if (ocurrioEn === null || ocurrioEn.getTime() > ahora.getTime()) return ahora;
  if (ahora.getTime() - ocurrioEn.getTime() > ANTIGUEDAD_MAXIMA) return ahora;
  return ocurrioEn;
}

/**
 * Un abono guarda solo el dia (Bogota). Se toma el ultimo segundo de ese dia, para que un clic en el
 * anuncio ese mismo dia siga siendo anterior a la venta. Si el dia es hoy, ese instante es futuro y
 * `momentoDelEvento` lo manda a `ahora`.
 */
async function primerAbonoDelDeal(tx: Db, dealId: string): Promise<Date | null> {
  const [fila] = await tx.select({ fecha: sql<string | null>`min(${abonos.fecha})` }).from(abonos)
    .where(and(eq(abonos.dealId, dealId), vigente(abonos)));
  return fila?.fecha ? new Date(medianocheDeBogota(fila.fecha).getTime() + DIA - 1000) : null;
}

async function ultimaAsistenciaDelDeal(tx: Db, dealId: string): Promise<Date | null> {
  const cuando = sql<Date | string | null>`coalesce(${calls.fechaLlamada}, ${calls.fechaAgenda})`;
  const [fila] = await tx.select({ cuando }).from(calls)
    .where(and(eq(calls.dealId, dealId), ocurrioSql(), vigente(calls)))
    .orderBy(sql`${cuando} desc nulls last`).limit(1);
  return fila?.cuando ? new Date(fila.cuando) : null;
}

async function filaDelEvento(tx: Db, evento: EventoMeta, deal: DealEncolable) {
  const credenciales = await credencialesMetaCapi(tx, deal.programId);
  const valor = evento === "purchase" ? deal.valorVendidoUsd : null;
  const inicial = estadoInicial({
    evento,
    cortesia: deal.cortesia,
    valor,
    programaEncendido: credenciales?.encendido === true,
  });
  const ahora = new Date();
  const ocurrioEn = evento === "purchase"
    ? await primerAbonoDelDeal(tx, deal.id)
    : await ultimaAsistenciaDelDeal(tx, deal.id);
  return { eventTime: momentoDelEvento(ocurrioEn, ahora), valor, estado: inicial.estado, razon: inicial.razon };
}

async function encolar(tx: Db, evento: EventoMeta, deal: DealEncolable): Promise<void> {
  await tx.insert(eventosMeta).values({
    programId: deal.programId,
    dealId: deal.id,
    evento,
    eventId: deal.id,
    ...(await filaDelEvento(tx, evento, deal)),
  }).onConflictDoNothing({ target: [eventosMeta.dealId, eventosMeta.evento] });
}

/** Únicos que crean filas de eventos_meta: se llaman dentro de la transacción de moverEtapa. */
export const encolarVenta = (tx: Db, deal: DealEncolable) => encolar(tx, "purchase", deal);
export const encolarAtendido = (tx: Db, deal: DealEncolable) => encolar(tx, "atendido", deal);

/**
 * Razones de omisión que dejan de valer cuando el deal vuelve a la etapa: una cortesía que se quitó no fue venta, y una venta
 * o una asistencia que se deshizo no ocurrió (lo decide `enviarEventosPendientes` al enviar), así que la entrada de ahora es
 * la primera real y se evalúa de nuevo.
 */
const OMISIONES_QUE_SE_REEVALUAN: Record<EventoMeta, string[]> = {
  purchase: ["cortesia", "venta_deshecha"],
  atendido: ["atendido_deshecho"],
};

/**
 * Nunca crea fila: un deal sin ella es una venta o una asistencia de antes de la bandeja. La fila toma la fecha y el valor de
 * ahora y vuelve a encolarse (`createdAt`): el clic de Meta se busca hasta la entrada real, no hasta la que se deshizo, y
 * Meta no aceptaría la fecha vieja pasados 7 días.
 */
async function reencolarOmitido(tx: Db, evento: EventoMeta, deal: DealEncolable): Promise<void> {
  await tx.update(eventosMeta).set({ ...(await filaDelEvento(tx, evento, deal)), createdAt: new Date(), updatedAt: new Date() })
    .where(and(
      eq(eventosMeta.dealId, deal.id),
      eq(eventosMeta.evento, evento),
      eq(eventosMeta.estado, "omitido"),
      inArray(eventosMeta.razon, OMISIONES_QUE_SE_REEVALUAN[evento]),
    ));
}

export const reencolarVentaOmitida = (tx: Db, deal: DealEncolable) => reencolarOmitido(tx, "purchase", deal);
export const reencolarAtendidoOmitido = (tx: Db, deal: DealEncolable) => reencolarOmitido(tx, "atendido", deal);
