import { and, eq } from "drizzle-orm";
import { deals, leads, users } from "@/lib/db/schema";
import { inicioClasesDelDealSql } from "@/lib/cohortes/del-sku";
import { claveCloserSql, etiquetaDeCloserSql } from "@/lib/closers/identidad";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import type { Db } from "@/lib/db/tipos";
import { fechaEfectivaDePago } from "@/lib/deals/pago";
import { diasEntre } from "@/lib/dias-habiles";
import { hoyEnBogota } from "@/lib/format";
import { cohorteActiva } from "@/lib/queries/cohortes";
import { claveDeFiltroDeDeals, delFiltroDeDeals, porClaveDeDeal, type FiltroDeDeals } from "@/lib/queries/metricas-filtros";
import { saldosDeDeals } from "@/lib/queries/saldo";
import { vigente } from "@/lib/queries/vigente";
import { cohortesDelFiltro, type FiltroDeCohorte } from "@/lib/queries/deal-en-ciclo";

/**
 * La cartera vencida de un programa (ticket 061, ADR 0053): los deals vigentes en Abonado con
 * **saldo > 0** cuya **fecha límite de pago ya pasó**. Un deal no se cierra sin el pago
 * completo (Mani, 28-sep), así que esta es la lista a la que se le hace seguimiento.
 *
 * - **El saldo no se suma aquí:** sale de `saldosDeDeals` (ADR 0024), la misma cifra que la
 *   reja del sobrepago y que ve el closer.
 * - **La fecha efectiva** es la `fecha_limite_pago` del deal; si no la tiene, el inicio de
 *   clases del deal, el más temprano de los SKUs de sus líneas (ADR 0151 punto 1), o el de la
 *   cohorte activa del programa: así un deal con saldo y sin fecha nunca queda sin vigilar (Mani, 28-sep).
 * - **Con una cohorte elegida** (525 fase 2b) el deal cuenta solo con sus líneas de ese ciclo: su
 *   saldo es el de esas líneas y sus abonos (la regla del dinero de `lineasDelFiltro`), y su inicio de
 *   clases el de los SKUs de esas líneas. La fecha pactada del deal sigue mandando: es del deal entero. Lo que no tiene NINGUNA fecha de referencia
 *   no puede decirse vencido ni al día: se cuenta aparte en `sinFechaDeReferencia` para que la
 *   pantalla lo muestre en vez de esconderlo.
 * - **El programa es frontera** (ADR 0043): la función recibe UN programa y no admite "todos".
 * - **Toda la cartera, y lo vencido es un filtro de ella** (`cartera`): «Por cobrar hoy» la reparte en tramos por la misma fecha
 *   efectiva. Con closer (el dueño del deal), cohorte o SKU, el saldo es solo el de las líneas que cumplen.
 * - **Vencida es estrictamente anterior a hoy** (día de Bogotá): el día de la fecha límite aún
 *   es plazo. No hay gracia ni movimiento automático: solo lista (Mani, 28-sep).
 */
/** Un deal con saldo > 0: su fecha efectiva y cuánto se pasó (negativo o cero: aún es plazo). `null` sin fecha de referencia. */
export interface DealPorCobrar {
  dealId: string;
  leadId: string;
  nombreLead: string | null;
  emailLead: string;
  ownerUserId: string | null;
  closer: string | null;
  claveCloser: string;
  saldo: number;
  moneda: string | null;
  /** La fecha efectiva contra la que se midió (`YYYY-MM-DD`). */
  fechaLimite: string | null;
  /** Si la fecha viene del deal (`true`) o del inicio de clases de sus SKUs (`false`). */
  fechaPropia: boolean;
  diasDeAtraso: number | null;
  acuerdoPago: string | null;
}

export interface DealEnCartera extends DealPorCobrar {
  fechaLimite: string;
  diasDeAtraso: number;
}

export interface CarteraVencida {
  vencidos: DealEnCartera[];
  /** Deals en Abonado con saldo y sin fecha de referencia alguna: ni vencidos ni al día. */
  sinFechaDeReferencia: number;
}

/** Los deals de la cartera y, aparte, los que no se pueden medir: un saldo sin calcular no es cero ni cae en un tramo. */
export interface Cartera {
  conSaldo: DealPorCobrar[];
  sinSaldoCalculable: number;
}

export type FiltroDeCartera = FiltroDeDeals & { claveCloser?: string | null };

/** Los tramos de «Por cobrar hoy», por la fecha efectiva de pago contra hoy. `vencido` marca lo que ya pasó de plazo. */
export const TRAMOS_POR_COBRAR = [
  { clave: "al_dia", nombre: "Al día" },
  { clave: "vencido_1_a_7", nombre: "Vencido 1 a 7 días", vencido: true },
  { clave: "vencido_8_a_30", nombre: "Vencido 8 a 30 días", vencido: true },
  { clave: "vencido_mas_de_30", nombre: "Vencido más de 30 días", vencido: true },
  { clave: "sin_fecha", nombre: "Sin fecha de referencia" },
] as const;
export type TramoPorCobrar = (typeof TRAMOS_POR_COBRAR)[number]["clave"];

export function tramoPorCobrar(diasDeAtraso: number | null): TramoPorCobrar {
  if (diasDeAtraso === null) return "sin_fecha";
  if (diasDeAtraso <= 0) return "al_dia";
  return diasDeAtraso <= 7 ? "vencido_1_a_7" : diasDeAtraso <= 30 ? "vencido_8_a_30" : "vencido_mas_de_30";
}

function esVencido(deal: DealPorCobrar): deal is DealEnCartera {
  return deal.diasDeAtraso !== null && deal.diasDeAtraso >= 1;
}

/**
 * Una vez por solicitud (528): la cartera de Students la piden la lista de Students (para marcar lo vencido) y la cartera
 * misma; con la misma cohorte es la misma lectura. Con `dealId` mira solo ese deal, con las mismas reglas.
 */
export async function carteraVencida(db: Db, programId: string, hoy: string = hoyEnBogota(), cohorteId?: FiltroDeCohorte, dealId?: string): Promise<CarteraVencida> {
  const { conSaldo } = await cartera(db, { programId, cohorteId }, hoy, dealId);
  const vencidos = conSaldo.filter(esVencido);
  // Lo más atrasado primero: es a quien hay que perseguir antes.
  vencidos.sort((a, b) => b.diasDeAtraso - a.diasDeAtraso || a.emailLead.localeCompare(b.emailLead));
  return { vencidos, sinFechaDeReferencia: conSaldo.filter((deal) => deal.fechaLimite === null).length };
}

/** Toda la cartera del filtro: los deals en Abonado con saldo > 0 (al día o vencidos) y cuántos no tienen saldo calculable. */
export function cartera(db: Db, filtro: FiltroDeCartera, hoy: string = hoyEnBogota(), dealId?: string): Promise<Cartera> {
  return unaVezPorSolicitud(db, claveDe("cartera", claveDeFiltroDeDeals(filtro), filtro.claveCloser ?? null, hoy, dealId ?? null), () => leerCartera(db, filtro, hoy, dealId));
}

async function leerCartera(db: Db, filtro: FiltroDeCartera, hoy: string, dealId?: string): Promise<Cartera> {
  // La cohorte activa no depende de los deals: se pide a la vez (una ida a la base menos).
  const [filas, activa] = await Promise.all([
    db
    .select({
      dealId: deals.id,
      leadId: deals.leadId,
      ownerUserId: deals.ownerUserId,
      closer: etiquetaDeCloserSql(),
      claveCloser: claveCloserSql(users.id, users.closerId),
      fechaLimitePago: deals.fechaLimitePago,
      acuerdoPago: deals.acuerdoPago,
      inicioDelDeal: inicioClasesDelDealSql(undefined, { cicloId: filtro.cohorteId, nombreDeSku: filtro.nombreDeSku, skuId: filtro.skuId }),
      nombreLead: leads.nombre,
      emailLead: leads.emailNormalizado,
    })
    .from(deals)
    .innerJoin(leads, eq(leads.id, deals.leadId))
    .leftJoin(users, eq(users.id, deals.ownerUserId))
    .where(and(delFiltroDeDeals(filtro, db), porClaveDeDeal(filtro.claveCloser), eq(deals.etapa, "ganado_parcial"), dealId ? eq(deals.id, dealId) : undefined, vigente(deals))),
    cohorteActiva(filtro.programId, db, hoy),
  ]);
  if (filas.length === 0) return { conSaldo: [], sinSaldoCalculable: 0 };

  const inicioDeLaActiva = activa?.fechaInicioClases ?? null;
  const saldos = await saldosDeDeals(db, filas.map((f) => f.dealId), { cicloId: filtro.cohorteId, nombreDeSku: filtro.nombreDeSku, skuId: filtro.skuId });

  const conSaldo: DealPorCobrar[] = [];
  let sinSaldoCalculable = 0;
  const conFiltroDeLineas = cohortesDelFiltro(filtro.cohorteId).length > 0 || Boolean(filtro.nombreDeSku || filtro.skuId);
  for (const f of filas) {
    const saldo = saldos.get(f.dealId);
    // Sin total vendido o con abonos en otra moneda no hay saldo que medir: se cuenta aparte, nunca como cero.
    if (!saldo || saldo.saldo === null) {
      // Con filtro, un deal que entró por su cohorte derivada sin línea vendida del filtro no tiene qué medir: no es un saldo roto.
      if (!conFiltroDeLineas || saldo?.sinSaldoPorque === "moneda_distinta") sinSaldoCalculable++;
      continue;
    }
    // El saldo en cero es un deal pagado: no es cartera.
    if (saldo.saldo <= 0) continue;

    const fechaLimite = fechaEfectivaDePago(f.fechaLimitePago, f.inicioDelDeal, inicioDeLaActiva);
    conSaldo.push({
      dealId: f.dealId,
      leadId: f.leadId,
      nombreLead: f.nombreLead,
      emailLead: f.emailLead,
      ownerUserId: f.ownerUserId,
      closer: f.closer,
      claveCloser: f.claveCloser,
      saldo: saldo.saldo,
      moneda: saldo.moneda,
      fechaLimite,
      fechaPropia: f.fechaLimitePago !== null,
      diasDeAtraso: fechaLimite === null ? null : diasEntre(fechaLimite, hoy),
      acuerdoPago: f.acuerdoPago,
    });
  }
  return { conSaldo, sinSaldoCalculable };
}
