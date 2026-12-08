import { abonoDePrueba, skuVirtualDePrueba } from "./helpers/catalogo-de-prueba";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { cohorts, dealLineas, deals, leads, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { EtapaDeal } from "@/lib/deals/etapas";
import { carteraVencida } from "@/lib/queries/cartera";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";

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
  const [c] = await db
    .insert(cohorts)
    .values({ programId, codigo: "C1", metaCupos: 10, fechaInicioClases: "2026-10-15", fechaInicioVentas: "2026-09-01", fechaCierreVentas: "2026-10-10" })
    .returning();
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
    await deal("ganado_parcial", "400", { fechaLimitePago: HOY });
    await deal("ganado_parcial", "400", { fechaLimitePago: "2026-10-30" });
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
    const [c3, c4] = await db.insert(cohorts).values([
      { programId, codigo: "C3", metaCupos: 10, fechaInicioClases: "2026-10-12", fechaInicioVentas: "2026-08-01", fechaCierreVentas: "2026-08-31" },
      { programId, codigo: "C4", metaCupos: 10, fechaInicioClases: "2026-10-18", fechaInicioVentas: "2026-09-01", fechaCierreVentas: "2026-09-30" },
    ]).returning();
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

  it("ordena por lo más atrasado primero", async () => {
    const reciente = await deal("ganado_parcial", "100", { fechaLimitePago: "2026-10-18" });
    const viejo = await deal("ganado_parcial", "100", { fechaLimitePago: "2026-09-01" });
    const r = await carteraVencida(db, programId, HOY);
    expect(r.vencidos.map((v) => v.dealId)).toEqual([viejo.id, reciente.id]);
  });
});
