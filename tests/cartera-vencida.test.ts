import { abonoDePrueba, skuVirtualDePrueba } from "./helpers/catalogo-de-prueba";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { changeLog, cohorts, dealLineas, deals, leads, programs, users } from "@/lib/db/schema";
import { asignarLinea } from "@/lib/deals/lineas";
import type { Db } from "@/lib/db/tipos";
import type { EtapaDeal } from "@/lib/deals/etapas";
import { desglosesDelResumen } from "@/lib/queries/metricas-con-filas";
import { nombreDeEtapa, urlDeLista, vistaDeLista } from "@/lib/queries/vista-metrica";
import { cartera, carteraVencida, tramoPorCobrar, type TramoPorCobrar } from "@/lib/queries/cartera";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

/**
 * Ticket 061: cartera vencida = deals vigentes en Abonado con saldo > 0 y fecha límite
 * anterior a hoy. La fecha sin dueño es el inicio de clases de la cohorte. El saldo lo pone
 * `lib/queries/saldo.ts`, nunca esta consulta.
 */

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let cohortId: string;
let closer: string;
let leadN = 0;

const HOY = "2026-10-20";

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => {
  await vaciar();
  const [p] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "p", nombre: "P" }).returning();
  programId = p.id;
  const [c] = await insertarCiclosDePrueba(db, { programId, codigo: "C1", metaCupos: 10, fechaInicioClases: "2026-10-15", fechaInicioVentas: "2026-09-01", fechaCierreVentas: "2026-10-10" });
  cohortId = c.id;
  const [u] = await db.insert(users).values({ email: "maru@retiagrowth.com", rol: "closer", closerId: "Maru" }).returning();
  closer = u.id;
});

afterAll(async () => {
  await cerrar();
});

/** Un deal con un abono de `pagado` USD (o ninguno si es 0). */
async function deal(etapa: EtapaDeal, pagado: string, extra: Partial<typeof deals.$inferInsert> = {}, programa = programId) {
  const [l] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programa, emailNormalizado: `l${++leadN}@correo.co`, nombre: `Lead ${leadN}` }).returning();
  const [d] = await db
    .insert(deals)
    .values({ leadId: l.id, programId: programa, cohortId, etapa, ownerUserId: closer,valorVendidoUsd: "1000.00", ...extra })
    .returning();
  if (Number(pagado) > 0) await abonoDePrueba(db, { dealId: d.id, programId: programa, fecha: "2026-10-01", monto: pagado });
  return d;
}

describe("carteraVencida", () => {
  // «Una cohorte ajena no presta su fecha» ya no se puede construir: la base rechaza un deal con la cohorte de
  // otro programa (ADR 0125, `tests/programa-garantizado.test.ts`).

  it("un deal con saldo y fecha límite vencida sale, con su saldo y sus días de atraso", async () => {
    const d = await deal("ganado_parcial", "400", { fechaLimitePago: "2026-10-10", acuerdoPago: "el resto antes de clases" });
    const r = await carteraVencida(db, programId, HOY);
    expect(r.vencidos).toHaveLength(1);
    expect(r.vencidos[0]).toMatchObject({
      dealId: d.id,
      saldo: 600,
      moneda: "USD",
      fechaLimite: "2026-10-10",
      fechaPropia: true,
      diasDeAtraso: 10,
      acuerdoPago: "el resto antes de clases",
    });
  });

  it("con saldo en cero no sale; con la fecha de hoy o futura tampoco (el día límite aún es plazo)", async () => {
    await deal("ganado_parcial", "1000", { fechaLimitePago: "2026-10-01" });
    // Una fecha pactada no pasa del inicio de clases del deal (ADR 0053): las de hoy y futuras van en un ciclo que
    // arranca después; en C1 (15-oct) la línea las bajaría a su inicio.
    const [c2] = await insertarCiclosDePrueba(db, {
      programId, codigo: "C2", metaCupos: 10, fechaInicioClases: "2026-11-15", fechaInicioVentas: "2026-10-11", fechaCierreVentas: "2026-10-31",
    });
    await deal("ganado_parcial", "400", { fechaLimitePago: HOY, cohortId: c2.id });
    await deal("ganado_parcial", "400", { fechaLimitePago: "2026-10-30", cohortId: c2.id });
    expect((await carteraVencida(db, programId, HOY)).vencidos).toHaveLength(0);
  });

  it("un deal anulado no sale (vigente)", async () => {
    await deal("ganado_parcial", "0", { fechaLimitePago: "2026-10-01", anuladoEn: new Date(), anuladoPor: closer, motivoAnulacion: "error" });
    expect((await carteraVencida(db, programId, HOY)).vencidos).toHaveLength(0);
  });

  it("un abono anulado no cuenta: el saldo es el del módulo", async () => {
    const d = await deal("ganado_parcial", "400", { fechaLimitePago: "2026-10-01" });
    await abonoDePrueba(db, { dealId: d.id, programId, fecha: "2026-10-02", monto: "600", anuladoEn: new Date(), anuladoPor: closer, motivoAnulacion: "error" });
    const r = await carteraVencida(db, programId, HOY);
    expect(r.vencidos[0].saldo).toBe(600);
  });

  it("sin fecha propia rige el inicio de clases de su cohorte", async () => {
    await deal("ganado_parcial", "400");
    const r = await carteraVencida(db, programId, HOY);
    expect(r.vencidos[0]).toMatchObject({ fechaLimite: "2026-10-15", fechaPropia: false, diasDeAtraso: 5 });
  });

  it("ADR 0137 puntos 11 y 12: el abono completa la cohorte y conserva su fecha de referencia", async () => {
    const d = await deal("ganado_parcial", "400", { cohortId: null });
    expect((await db.select().from(deals).where(eq(deals.id, d.id)))[0].cohortId).toBe(cohortId);
    let r = await carteraVencida(db, programId, HOY);
    expect(r.vencidos[0].fechaLimite).toBe("2026-10-15");

    await db.update(cohorts).set({ fechaInicioVentas: "2000-01-01", fechaCierreVentas: "2000-01-02" }).where(eq(cohorts.id, cohortId));
    r = await carteraVencida(db, programId, HOY);
    expect(r).toMatchObject({ sinFechaDeReferencia: 0 });
    expect(r.vencidos[0].fechaLimite).toBe("2026-10-15");
  });

  it("solo Abonado: un deal perdido con abonos no es cartera", async () => {
    await deal("cierre_perdido", "400", { fechaLimitePago: "2026-10-01" });
    expect((await carteraVencida(db, programId, HOY)).vencidos).toHaveLength(0);
  });

  it("el programa es frontera: la cartera de uno no incluye los deals del otro", async () => {
    const [otro] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "q", nombre: "Q" }).returning();
    await deal("ganado_parcial", "400", { fechaLimitePago: "2026-10-01", cohortId: null, valorVendidoUsd: "1500.00" }, otro.id);
    await deal("ganado_parcial", "100", { fechaLimitePago: "2026-10-01" });
    const r = await carteraVencida(db, programId, HOY);
    expect(r.vencidos).toHaveLength(1);
  });

  // Bug que caza: con la cohorte elegida, la cartera sumaba el saldo del deal entero y tomaba el inicio más temprano de
  // todas sus líneas. Un deal con Virtual C3 y Virtual C4 aparecía en C4 debiendo también lo de C3 y vencido desde el
  // inicio de C3 (525 fase 2b: la regla de dinero por línea de `lineasDelFiltro`).
  it("filtrada por un ciclo, un deal C3+C4 debe solo lo de su línea de ese ciclo y vence con el inicio de ese SKU", async () => {
    const [c3, c4] = await insertarCiclosDePrueba(db, [
      { programId, codigo: "C3", metaCupos: 10, fechaInicioClases: "2026-10-12", fechaInicioVentas: "2026-07-01", fechaCierreVentas: "2026-07-31" },
      { programId, codigo: "C4", metaCupos: 10, fechaInicioClases: "2026-10-18", fechaInicioVentas: "2026-08-01", fechaCierreVentas: "2026-08-31" },
    ]);
    const [skuC3, skuC4] = [await skuVirtualDePrueba(db, c3.id), await skuVirtualDePrueba(db, c4.id)];
    const d = await deal("ganado_parcial", "0", { cohortId: c3.id });
    const [lineaC3, lineaC4] = await db.insert(dealLineas).values([
      { dealId: d.id, programId, skuId: skuC3.id, precioListaUsd: "1000", valorVendidoUsd: "1000" },
      { dealId: d.id, programId, skuId: skuC4.id, precioListaUsd: "1000", valorVendidoUsd: "1000" },
    ]).returning();
    await abonoDePrueba(db, [
      { dealId: d.id, programId, fecha: "2026-10-01", monto: "700", lineaId: lineaC3.id },
      { dealId: d.id, programId, fecha: "2026-10-01", monto: "400", lineaId: lineaC4.id },
    ]);

    const enC4 = await carteraVencida(db, programId, HOY, c4.id);
    expect(enC4.vencidos).toHaveLength(1);
    expect(enC4.vencidos[0]).toMatchObject({ dealId: d.id, saldo: 600, fechaLimite: "2026-10-18", diasDeAtraso: 2 });
    const enC3 = await carteraVencida(db, programId, HOY, c3.id);
    expect(enC3.vencidos[0]).toMatchObject({ saldo: 300, fechaLimite: "2026-10-12" });
    // Sin filtro, el deal entero: las dos líneas y el inicio más temprano.
    const todo = await carteraVencida(db, programId, HOY);
    expect(todo.vencidos.find((v) => v.dealId === d.id)).toMatchObject({ saldo: 900, fechaLimite: "2026-10-12" });
  });

  // Bug que caza: solo el reemplazo de SKU reajustaba la fecha pactada. Agregar un SKU que arranca antes dejaba una
  // fecha posterior al inicio nuevo del deal, y la cartera, que le da prioridad, lo daba al día (Codex, 525 fase 2b).
  it("agregar un SKU que arranca antes baja la fecha pactada a su inicio, y la cartera vence con ella", async () => {
    const [c3, c4] = await insertarCiclosDePrueba(db, [
      { programId, codigo: "C3", metaCupos: 10, fechaInicioClases: "2026-10-12", fechaInicioVentas: "2026-07-01", fechaCierreVentas: "2026-07-31" },
      { programId, codigo: "C4", metaCupos: 10, fechaInicioClases: "2026-10-25", fechaInicioVentas: "2026-08-01", fechaCierreVentas: "2026-08-31" },
    ]);
    const [skuC3, skuC4] = [await skuVirtualDePrueba(db, c3.id), await skuVirtualDePrueba(db, c4.id)];
    const d = await deal("ganado_parcial", "0", { cohortId: c4.id, fechaLimitePago: "2026-10-22" });
    const [lineaC4] = await db.insert(dealLineas).values(
      { dealId: d.id, programId, skuId: skuC4.id, precioListaUsd: "1000", valorVendidoUsd: "1000" },
    ).returning();
    await abonoDePrueba(db, { dealId: d.id, programId, fecha: "2026-10-01", monto: "400", lineaId: lineaC4.id });
    expect((await carteraVencida(db, programId, HOY)).vencidos).toHaveLength(0);

    await asignarLinea(db, { deal: d, skuId: skuC3.id, actorId: closer, etiqueta: "Lead" });

    const [persistida] = await db.select({ fecha: deals.fechaLimitePago }).from(deals).where(eq(deals.id, d.id));
    expect(persistida.fecha).toBe("2026-10-12");
    const rastro = await db.select().from(changeLog)
      .where(and(eq(changeLog.registroId, d.id), eq(changeLog.campo, "fechaLimitePago")));
    expect(rastro).toMatchObject([{ valorAnterior: "2026-10-22", valorNuevo: "2026-10-12", userId: closer }]);
    const r = await carteraVencida(db, programId, HOY);
    expect(r.vencidos.find((v) => v.dealId === d.id)).toMatchObject({ fechaLimite: "2026-10-12", diasDeAtraso: 8 });
  });

  it("ordena por lo más atrasado primero", async () => {
    const reciente = await deal("ganado_parcial", "100", { fechaLimitePago: "2026-10-18" });
    const viejo = await deal("ganado_parcial", "100", { fechaLimitePago: "2026-09-01" });
    const r = await carteraVencida(db, programId, HOY);
    expect(r.vencidos.map((v) => v.dealId)).toEqual([viejo.id, reciente.id]);
  });
});

// Por cobrar hoy (577): toda la cartera, de la que la vencida es un filtro.
describe("cartera completa", () => {
  async function ciclo2() {
    const [c2] = await insertarCiclosDePrueba(db, {
      programId, codigo: "C2", metaCupos: 10, fechaInicioClases: "2026-11-15", fechaInicioVentas: "2026-10-11", fechaCierreVentas: "2026-10-31",
    });
    return c2;
  }

  // Falla si algún saldo se pierde o se cuenta en dos tramos, o si lo vencido de Students deja de ser la parte vencida de la cartera.
  it("los tramos suman el saldo total y lo vencido es la parte vencida de la cartera", async () => {
    const c2 = await ciclo2();
    await deal("ganado_parcial", "400", { fechaLimitePago: HOY, cohortId: c2.id });
    await deal("ganado_parcial", "500", { fechaLimitePago: "2026-10-17" });
    await deal("ganado_parcial", "700", { fechaLimitePago: "2026-10-10" });
    await deal("ganado_parcial", "100", { fechaLimitePago: "2026-09-10" });
    const { conSaldo } = await cartera(db, { programId }, HOY);
    const porTramo = new Map<TramoPorCobrar, number>();
    for (const d of conSaldo) porTramo.set(tramoPorCobrar(d.diasDeAtraso), (porTramo.get(tramoPorCobrar(d.diasDeAtraso)) ?? 0) + d.saldo);
    expect(Object.fromEntries(porTramo)).toEqual({ al_dia: 600, vencido_1_a_7: 500, vencido_8_a_30: 300, vencido_mas_de_30: 900 });
    expect([...porTramo.values()].reduce((a, b) => a + b, 0)).toBe(conSaldo.reduce((a, d) => a + d.saldo, 0));
    const vencidas = (await carteraVencida(db, programId, HOY)).vencidos.map((d) => d.dealId).sort();
    expect(vencidas).toEqual(conSaldo.filter((d) => d.diasDeAtraso !== null && d.diasDeAtraso >= 1).map((d) => d.dealId).sort());
    expect(tramoPorCobrar(null)).toBe("sin_fecha");
  });

  // Falla si un deal sin total vendido suma cero en un tramo, o si un anulado o perdido entra a la foto.
  it("un saldo no calculable va aparte y los anulados y perdidos no entran", async () => {
    await deal("ganado_parcial", "400", { fechaLimitePago: "2026-10-10" });
    await deal("ganado_parcial", "0", { fechaLimitePago: "2026-10-10" });
    await deal("ganado_parcial", "0", { fechaLimitePago: "2026-10-10", anuladoEn: new Date(), anuladoPor: closer, motivoAnulacion: "error" });
    await deal("cierre_perdido", "400", { fechaLimitePago: "2026-10-10" });
    const r = await cartera(db, { programId }, HOY);
    expect(r.conSaldo).toHaveLength(1);
    expect(r.conSaldo[0].saldo).toBe(600);
    expect(r.sinSaldoCalculable).toBe(1);
  });

  // Falla si, con un SKU elegido, el saldo de un deal de dos líneas suma la otra línea.
  it("con un SKU elegido el saldo es solo el de su línea", async () => {
    const [c3, c4] = await insertarCiclosDePrueba(db, [
      { programId, codigo: "C3", metaCupos: 10, fechaInicioClases: "2026-10-12", fechaInicioVentas: "2026-07-01", fechaCierreVentas: "2026-07-31" },
      { programId, codigo: "C4", metaCupos: 10, fechaInicioClases: "2026-10-18", fechaInicioVentas: "2026-08-01", fechaCierreVentas: "2026-08-31" },
    ]);
    const [skuC3, skuC4] = [await skuVirtualDePrueba(db, c3.id), await skuVirtualDePrueba(db, c4.id)];
    const d = await deal("ganado_parcial", "0", { cohortId: c3.id });
    const [lineaC3, lineaC4] = await db.insert(dealLineas).values([
      { dealId: d.id, programId, skuId: skuC3.id, precioListaUsd: "1000", valorVendidoUsd: "1000" },
      { dealId: d.id, programId, skuId: skuC4.id, precioListaUsd: "1000", valorVendidoUsd: "1000" },
    ]).returning();
    await abonoDePrueba(db, [
      { dealId: d.id, programId, fecha: "2026-10-01", monto: "700", lineaId: lineaC3.id },
      { dealId: d.id, programId, fecha: "2026-10-01", monto: "400", lineaId: lineaC4.id },
    ]);
    expect((await cartera(db, { programId, skuId: skuC4.id }, HOY)).conSaldo[0]).toMatchObject({ saldo: 600, fechaLimite: "2026-10-18" });
    expect((await cartera(db, { programId, skuId: skuC3.id }, HOY)).conSaldo[0]).toMatchObject({ saldo: 300, fechaLimite: "2026-10-12" });
    expect((await cartera(db, { programId }, HOY)).conSaldo[0]).toMatchObject({ saldo: 900, fechaLimite: "2026-10-12" });
  });

  // Falla si el closer elegido deja de ser el dueño del deal.
  it("con closer elegido solo trae los deals de ese dueño", async () => {
    const [otro] = await db.insert(users).values({ email: "jose@retiagrowth.com", rol: "closer", closerId: "Jose" }).returning();
    const suyo = await deal("ganado_parcial", "400", { fechaLimitePago: "2026-10-10" });
    await deal("ganado_parcial", "400", { fechaLimitePago: "2026-10-10", ownerUserId: otro.id });
    expect((await cartera(db, { programId, claveCloser: closer }, HOY)).conSaldo.map((d) => d.dealId)).toEqual([suyo.id]);
  });

  // Falla si, con cohorte elegida, un deal cuya única línea es de otro ciclo se reporta como saldo roto, o si uno con
  // abonos en otra moneda deja de contarse.
  it("con filtro, sin línea del filtro no es saldo no calculable; con moneda distinta sí", async () => {
    const [c3, c4] = await insertarCiclosDePrueba(db, [
      { programId, codigo: "C3", metaCupos: 10, fechaInicioClases: "2026-10-12", fechaInicioVentas: "2026-07-01", fechaCierreVentas: "2026-07-31" },
      { programId, codigo: "C4", metaCupos: 10, fechaInicioClases: "2026-10-18", fechaInicioVentas: "2026-08-01", fechaCierreVentas: "2026-08-31" },
    ]);
    const skuC4 = await skuVirtualDePrueba(db, c4.id);
    const ajeno = await deal("ganado_parcial", "0", { cohortId: c3.id });
    await db.insert(dealLineas).values({ dealId: ajeno.id, programId, skuId: skuC4.id, precioListaUsd: "1000", valorVendidoUsd: "1000" });
    expect((await cartera(db, { programId, cohorteId: c3.id }, HOY)).sinSaldoCalculable).toBe(0);

    const enCop = await deal("ganado_parcial", "400");
    await abonoDePrueba(db, { dealId: enCop.id, programId, fecha: "2026-10-02", monto: "400000", moneda: "COP" });
    expect((await cartera(db, { programId, cohorteId: cohortId }, HOY)).sinSaldoCalculable).toBe(1);
  });

  // Falla si un borde de tramo cae en el tramo vecino.
  it("los bordes de los tramos de Por cobrar hoy", () => {
    expect([0, 1, 7, 8, 30, 31].map(tramoPorCobrar)).toEqual([
      "al_dia", "vencido_1_a_7", "vencido_1_a_7", "vencido_8_a_30", "vencido_8_a_30", "vencido_mas_de_30",
    ]);
  });

  // Falla si la lista, su resumen y su tramo discrepan, o si los tramos no suman el total sin filtro.
  it("vistaDeLista de Por cobrar hoy: un tramo coincide en filas, subtotal y desglose, y los tramos suman el total", async () => {
    await deal("ganado_parcial", "500", { fechaLimitePago: "2026-10-17" });
    await deal("ganado_parcial", "700", { fechaLimitePago: "2026-10-10" });
    await deal("ganado_parcial", "100", { fechaLimitePago: "2026-09-10" });
    const leer = async (tramo?: string) => (await vistaDeLista({ programId, metrica: "por_cobrar_hoy", busqueda: {}, hoy: HOY, pagina: 1, tramo }, db))!;
    const todo = await leer();
    const partes = await Promise.all(["al_dia", "vencido_1_a_7", "vencido_8_a_30", "vencido_mas_de_30", "sin_fecha"].map(async (t) => (await leer(t)).lista));
    expect(partes.reduce((a, l) => a + l.subtotal.cantidad, 0)).toBe(todo.lista.subtotal.cantidad);
    expect(partes.reduce((a, l) => a + (l.subtotal.caja[0]?.total ?? 0), 0)).toBe(todo.lista.subtotal.caja[0].total);
    const vencido8 = partes[2];
    expect(vencido8.filas.map((f) => f.monto)).toEqual([300]);
    expect(vencido8.subtotal).toEqual({ cantidad: 1, caja: [{ moneda: "USD", total: 300 }] });
    expect(desglosesDelResumen(vencido8.grupos, nombreDeEtapa).porAntiguedad).toMatchObject([{ etiqueta: "Vencido 8 a 30 días", cantidad: 1 }]);
    expect(urlDeLista({ slug: "p", metrica: "por_cobrar_hoy", periodo: todo.periodo, origen: "/p/p/hub", tramo: "vencido_8_a_30" })).toContain("tramo=vencido_8_a_30");
  });
});
