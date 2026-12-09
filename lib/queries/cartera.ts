import { and, eq } from "drizzle-orm";
import { deals, leads } from "@/lib/db/schema";
import { inicioClasesDelDealSql } from "@/lib/cohortes/del-sku";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import type { Db } from "@/lib/db/tipos";
import { fechaEfectivaDePago } from "@/lib/deals/pago";
import { hoyEnBogota } from "@/lib/format";
import { cohorteActiva } from "@/lib/queries/cohortes";
import { saldosDeDeals } from "@/lib/queries/saldo";
import { vigente } from "@/lib/queries/vigente";
import { dealEnCiclo } from "@/lib/queries/deal-en-ciclo";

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
 * - **Vencida es estrictamente anterior a hoy** (día de Bogotá): el día de la fecha límite aún
 *   es plazo. No hay gracia ni movimiento automático: solo lista (Mani, 28-sep).
 */
export interface DealEnCartera {
  dealId: string;
  leadId: string;
  nombreLead: string | null;
  emailLead: string;
  ownerUserId: string | null;
  saldo: number;
  moneda: string | null;
  /** La fecha efectiva contra la que se midió (`YYYY-MM-DD`). */
  fechaLimite: string;
  /** Si la fecha viene del deal (`true`) o del inicio de clases de sus SKUs (`false`). */
  fechaPropia: boolean;
  diasDeAtraso: number;
  acuerdoPago: string | null;
}

export interface CarteraVencida {
  vencidos: DealEnCartera[];
  /** Deals en Abonado con saldo y sin fecha de referencia alguna: ni vencidos ni al día. */
  sinFechaDeReferencia: number;
}

const MS_POR_DIA = 24 * 60 * 60 * 1000;

/** Días de calendario entre dos `YYYY-MM-DD` (b - a). Sin zonas: se compara en UTC a medianoche. */
function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / MS_POR_DIA);
}

/**
 * Una vez por solicitud (528): la cartera de Students la piden la lista de Students (para marcar lo vencido) y la cartera
 * misma; con la misma cohorte es la misma lectura.
 */
export function carteraVencida(db: Db, programId: string, hoy: string = hoyEnBogota(), cohorteId?: string | null): Promise<CarteraVencida> {
  return unaVezPorSolicitud(db, claveDe("carteraVencida", programId, hoy, cohorteId ?? null), () => leerCarteraVencida(db, programId, hoy, cohorteId));
}

async function leerCarteraVencida(db: Db, programId: string, hoy: string, cohorteId?: string | null): Promise<CarteraVencida> {
  // La cohorte activa no depende de los deals: se pide a la vez (una ida a la base menos).
  const [filas, activa] = await Promise.all([
    db
    .select({
      dealId: deals.id,
      leadId: deals.leadId,
      ownerUserId: deals.ownerUserId,
      fechaLimitePago: deals.fechaLimitePago,
      acuerdoPago: deals.acuerdoPago,
      inicioDelDeal: inicioClasesDelDealSql(undefined, { cicloId: cohorteId ?? null }),
      nombreLead: leads.nombre,
      emailLead: leads.emailNormalizado,
    })
    .from(deals)
    .innerJoin(leads, eq(leads.id, deals.leadId))
    .where(and(eq(deals.programId, programId), eq(deals.etapa, "ganado_parcial"), cohorteId ? dealEnCiclo(db, cohorteId) : undefined, vigente(deals))),
    cohorteActiva(programId, db, hoy),
  ]);
  if (filas.length === 0) return { vencidos: [], sinFechaDeReferencia: 0 };

  const inicioDeLaActiva = activa?.fechaInicioClases ?? null;
  const saldos = await saldosDeDeals(db, filas.map((f) => f.dealId), { cicloId: cohorteId ?? null });

  const vencidos: DealEnCartera[] = [];
  let sinFechaDeReferencia = 0;
  for (const f of filas) {
    const saldo = saldos.get(f.dealId);
    // Sin saldo calculable (sin total vendido) no hay cartera que medir; el
    // saldo en cero es un deal pagado. En los dos casos no es cartera.
    if (!saldo || saldo.saldo === null || saldo.saldo <= 0) continue;

    const fechaLimite = fechaEfectivaDePago(f.fechaLimitePago, f.inicioDelDeal, inicioDeLaActiva);
    if (fechaLimite === null) {
      sinFechaDeReferencia++;
      continue;
    }
    if (fechaLimite >= hoy) continue;
    vencidos.push({
      dealId: f.dealId,
      leadId: f.leadId,
      nombreLead: f.nombreLead,
      emailLead: f.emailLead,
      ownerUserId: f.ownerUserId,
      saldo: saldo.saldo,
      moneda: saldo.moneda,
      fechaLimite,
      fechaPropia: f.fechaLimitePago !== null,
      diasDeAtraso: diasEntre(fechaLimite, hoy),
      acuerdoPago: f.acuerdoPago,
    });
  }
  // Lo más atrasado primero: es a quien hay que perseguir antes.
  vencidos.sort((a, b) => b.diasDeAtraso - a.diasDeAtraso || a.emailLead.localeCompare(b.emailLead));
  return { vencidos, sinFechaDeReferencia };
}
