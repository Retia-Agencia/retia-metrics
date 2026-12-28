import { and, asc, eq, min, sql } from "drizzle-orm";
import { db as dbDeLaApp } from "@/lib/db";
import { cohorts, dealLineas, deals, leads, reglasComision, skus, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { claveHistorica, etiquetaDeCloser } from "@/lib/closers/identidad";
import {
  comisionDelMovimiento, fijoCausado, reglaDelMes, sumarLoCalculable, totalAPagarUsd,
  type MonedaDelFijo, type MotivoSinComision, type ReglaDeComision,
} from "@/lib/comision/regla";
import type { Rango } from "@/lib/queries/dashboard";
import { cohortesDelFiltro } from "@/lib/queries/deal-en-ciclo";
import { claveDeFiltroDeDeals, movimientosDeCaja, sumaDeCaja, type FiltroDeDeals } from "@/lib/queries/metricas-filtros";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";

/**
 * La comisión leída de la base (ADR 0165): el único lector de `reglas_comision` y de lo recaudado para comisionar. La cuenta
 * es de `lib/comision/regla.ts`. Hub, Mi espacio, la ficha del programa y el MCP llaman a este módulo.
 */

/** Las reglas de un programa, con la persona de cada una. Por persona, de la más vieja a la más nueva. */
export function reglasDelPrograma(db: Db, programId: string): Promise<(ReglaDeComision & { persona: string })[]> {
  return unaVezPorSolicitud(db, claveDe("reglasDeComision", programId), async () => {
    const filas = await db.select({ regla: reglasComision, closerId: users.closerId, nombre: users.nombre, email: users.email })
      .from(reglasComision)
      .innerJoin(users, eq(users.id, reglasComision.userId))
      .where(eq(reglasComision.programId, programId))
      .orderBy(asc(reglasComision.userId), asc(reglasComision.vigenteDesde));
    return filas.map(({ regla, ...usuario }) => ({
      id: regla.id,
      userId: regla.userId,
      persona: etiquetaDeCloser(usuario) ?? usuario.email,
      vigenteDesde: regla.vigenteDesde,
      porcentaje: regla.porcentaje === null ? null : Number(regla.porcentaje),
      fijoMensual: regla.fijoMensual === null ? null : Number(regla.fijoMensual),
      fijoMoneda: regla.fijoMoneda as MonedaDelFijo | null,
    }));
  });
}

/** Lo que recaudó una línea en el periodo bajo un mismo %: si la regla cambió a mitad del periodo, la línea sale una vez por cada %. */
export interface LineaDeComision {
  lineaId: string;
  skuNombre: string;
  skuCodigo: string;
  cicloCodigo: string;
  /** Abonos menos devoluciones del periodo, en `moneda`. */
  recaudado: number;
  moneda: string;
  /** En puntos; nulo cuando `motivo` dice por qué no hay. */
  porcentaje: number | null;
  /** Nulo: no se puede calcular. Un SKU que no paga comisión es 0. */
  comisionUsd: number | null;
  motivo: MotivoSinComision | null;
}

/** Un deal con movimientos en el periodo. */
export interface DealDeComision {
  dealId: string;
  persona: string | null;
  /** La suma de sus líneas; nula si ninguna se pudo calcular. */
  comisionUsd: number | null;
  lineas: LineaDeComision[];
}

export interface ResumenDeComision {
  /** Nula si entró plata y de ninguna línea se pudo calcular la comisión. */
  variableUsd: number | null;
  fijoUsd: number;
  /** Se muestra al lado: nunca se convierte ni entra en `totalUsd`. */
  fijoCop: number;
  totalUsd: number | null;
  /** Recaudado de un closer que no tenía regla ese mes: no suma comisión y gerencia lo resuelve fijándole una. */
  sinReglaUsd: number;
  /** Recaudado de deals sin dueño: no le paga a nadie. */
  sinDuenoUsd: number;
  lineasEnOtraMoneda: number;
}

/** La comisión de un closer en un programa. `userId` nulo es la fila «Sin dueño». */
export interface ComisionDeCloser extends ResumenDeComision {
  userId: string | null;
  closerId: string | null;
  deals: DealDeComision[];
}

const aCentavos = (valor: number) => Math.round(valor * 100) / 100;

/** Las líneas con movimientos de caja del alcance, cada una con su dueño y su comisión. */
async function lineasConComision(db: Db, alcance: FiltroDeDeals & { rango: Rango }, dealId?: string) {
  const { programId, rango, cohorteId, nombreDeSku, skuId, canal } = alcance;
  // Sin `claveCloser`: en la caja es quien registró el pago, y la comisión es del dueño del deal.
  const caja = movimientosDeCaja({ programId, rango, cohorteId, nombreDeSku, skuId, canal }, db);
  const mes = sql<string>`to_char(${caja.fecha}, 'YYYY-MM')`;
  const [reglas, filas] = await Promise.all([
    reglasDelPrograma(db, programId),
    db.select({
      lineaId: dealLineas.id, dealId: deals.id, persona: leads.nombre, mes, moneda: caja.moneda, recaudado: sumaDeCaja(caja),
      skuNombre: skus.nombre, skuCodigo: skus.codigo, cicloCodigo: cohorts.codigo, pagaComision: skus.pagaComision,
      userId: users.id, closerId: users.closerId, nombre: users.nombre, email: users.email,
    })
      .from(caja)
      .innerJoin(dealLineas, and(eq(dealLineas.id, caja.lineaId), vigente(dealLineas)))
      .innerJoin(deals, and(eq(deals.id, dealLineas.dealId), vigente(deals)))
      .innerJoin(skus, eq(skus.id, dealLineas.skuId))
      .innerJoin(cohorts, eq(cohorts.id, skus.cohortId))
      .leftJoin(leads, eq(leads.id, deals.leadId))
      .leftJoin(users, eq(users.id, deals.ownerUserId))
      .where(and(incluyendoAnulados(caja), dealId === undefined ? undefined : eq(caja.dealId, dealId)))
      .groupBy(dealLineas.id, deals.id, leads.id, mes, caja.moneda, skus.id, cohorts.id, users.id)
      .orderBy(asc(min(caja.fecha)), asc(deals.id), asc(dealLineas.id)),
  ]);

  // Dos meses con el mismo % son una sola fila: se suma lo recaudado y se redondea una vez.
  const porLinea = new Map<string, (typeof filas)[number] & ReturnType<typeof comisionDelMovimiento>>();
  for (const fila of filas) {
    const regla = reglaDelMes(reglas.filter((una) => una.userId === fila.userId), fila.mes);
    const calcular = (recaudado: number) => comisionDelMovimiento({
      recaudado, moneda: fila.moneda, pagaComision: fila.pagaComision, duenoId: fila.userId, regla,
    });
    const { porcentaje, motivo } = calcular(0);
    const clave = claveDe(fila.lineaId, fila.moneda, porcentaje, motivo);
    const recaudado = aCentavos((porLinea.get(clave)?.recaudado ?? 0) + fila.recaudado);
    porLinea.set(clave, { ...fila, recaudado, ...calcular(recaudado) });
  }
  return { reglas, lineas: [...porLinea.values()] };
}

/** Quien no recaudó nada en el periodo ni tiene fijo. */
export const RESUMEN_VACIO: ResumenDeComision = {
  variableUsd: 0, fijoUsd: 0, fijoCop: 0, totalUsd: 0, sinReglaUsd: 0, sinDuenoUsd: 0, lineasEnOtraMoneda: 0,
};

/** Suma resúmenes ya redondeados: el total del equipo es exactamente la suma de sus closers. */
export function sumarComisiones(resumenes: readonly ResumenDeComision[]): ResumenDeComision {
  const sumar = (campo: "fijoUsd" | "fijoCop" | "sinReglaUsd" | "sinDuenoUsd" | "lineasEnOtraMoneda") =>
    aCentavos(resumenes.reduce((suma, uno) => suma + uno[campo], 0));
  return {
    variableUsd: sumarLoCalculable(resumenes.map((uno) => uno.variableUsd)),
    fijoUsd: sumar("fijoUsd"),
    fijoCop: sumar("fijoCop"),
    totalUsd: sumarLoCalculable(resumenes.map((uno) => uno.totalUsd)),
    sinReglaUsd: sumar("sinReglaUsd"),
    sinDuenoUsd: sumar("sinDuenoUsd"),
    lineasEnOtraMoneda: sumar("lineasEnOtraMoneda"),
  };
}

/** El fijo es del closer y no de una venta: con cohorte, SKU o canal elegidos no se puede repartir y no se cuenta (ADR 0165). */
export function cuentaElFijo({ cohorteId, nombreDeSku, skuId, canal }: Omit<FiltroDeDeals, "programId">): boolean {
  return cohortesDelFiltro(cohorteId).length === 0 && !nombreDeSku && !skuId && canal === undefined;
}

/**
 * La comisión de cada closer en un periodo, con las líneas que la sostienen: la cifra ES la suma de su lista, así que no
 * pueden discrepar. Siempre trae a todo el equipo; quien necesita a uno filtra con `delCloser`, sin volver a leer.
 */
export function comisionesPorCloser(alcance: FiltroDeDeals & { rango: Rango }, db: Db = dbDeLaApp): Promise<ComisionDeCloser[]> {
  return unaVezPorSolicitud(db, claveDe("comisionesPorCloser", claveDeFiltroDeDeals(alcance), alcance.rango.desde, alcance.rango.hasta), async () => {
    const { reglas, lineas } = await lineasConComision(db, alcance);
    const porCloser = new Map<string | null, ComisionDeCloser>();
    const filaDe = (userId: string | null, closerId: string | null) => {
      const fila = porCloser.get(userId) ?? { ...RESUMEN_VACIO, userId, closerId, deals: [] };
      porCloser.set(userId, fila);
      return fila;
    };

    for (const linea of lineas) {
      const fila = filaDe(linea.userId, linea.userId === null ? null : etiquetaDeCloser({ closerId: linea.closerId, nombre: linea.nombre, email: linea.email }));
      let deal = fila.deals.find((uno) => uno.dealId === linea.dealId);
      if (!deal) fila.deals.push(deal = { dealId: linea.dealId, persona: linea.persona, comisionUsd: null, lineas: [] });
      const { lineaId, skuNombre, skuCodigo, cicloCodigo, recaudado, moneda, porcentaje, comisionUsd, motivo } = linea;
      deal.lineas.push({ lineaId, skuNombre, skuCodigo, cicloCodigo, recaudado, moneda, porcentaje, comisionUsd, motivo });
      deal.comisionUsd = sumarLoCalculable(deal.lineas.map((una) => una.comisionUsd));
      if (motivo === "sin_regla") fila.sinReglaUsd = aCentavos(fila.sinReglaUsd + recaudado);
      if (motivo === "sin_dueno") fila.sinDuenoUsd = aCentavos(fila.sinDuenoUsd + recaudado);
      if (motivo === "otra_moneda") fila.lineasEnOtraMoneda += 1;
    }
    if (cuentaElFijo(alcance)) {
      for (const userId of new Set(reglas.map((regla) => regla.userId))) {
        const suyas = reglas.filter((regla) => regla.userId === userId);
        const fijo = fijoCausado(suyas, alcance.rango);
        if (fijo.USD === 0 && fijo.COP === 0) continue;
        Object.assign(filaDe(userId, suyas[0].persona), { fijoUsd: aCentavos(fijo.USD), fijoCop: aCentavos(fijo.COP) });
      }
    }
    return [...porCloser.values()]
      .map((fila) => ({ ...fila, variableUsd: sumarLoCalculable(fila.deals.map((deal) => deal.comisionUsd)) }))
      .map((fila) => ({ ...fila, totalUsd: totalAPagarUsd(fila) }))
      .sort((a, b) => Number(a.userId === null) - Number(b.userId === null) || (a.closerId ?? "").localeCompare(b.closerId ?? ""));
  });
}

/** Las filas del closer elegido en el Hub (su `claveCloser`; la histórica vacía es «Sin dueño»); sin elegir, todas. */
export function delCloser(filas: readonly ComisionDeCloser[], claveCloser: string | null | undefined): ComisionDeCloser[] {
  return claveCloser == null ? [...filas] : filas.filter((fila) => (fila.userId ?? claveHistorica("")) === claveCloser);
}

const TODA_LA_HISTORIA: Rango = { desde: "0001-01-01", hasta: "9999-12-31" };

/** La comisión que ha pagado un deal con todo lo recaudado hasta hoy; `null` si alguna parte no se puede calcular. */
export async function comisionDeUnDeal(db: Db, dealId: string): Promise<number | null> {
  const [deal] = await db.select({ programId: deals.programId }).from(deals).where(and(eq(deals.id, dealId), vigente(deals)));
  if (!deal) return null;
  const { lineas } = await lineasConComision(db, { programId: deal.programId, rango: TODA_LA_HISTORIA }, dealId);
  if (lineas.some((linea) => linea.comisionUsd === null)) return null;
  return sumarLoCalculable(lineas.map((linea) => linea.comisionUsd));
}
