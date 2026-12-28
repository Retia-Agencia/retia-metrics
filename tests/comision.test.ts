/** La comisión de un closer (ADR 0165): qué paga, a quién, en qué mes y con qué regla, y quién puede cambiar esa regla. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { fijarReglaDeComision } from "@/lib/comision/fijar-regla";
import { comisionDe, fijoCausado } from "@/lib/comision/regla";
import { abonos, changeLog, deals, devoluciones, leads, miembrosPrograma, programs, reglasComision, skus, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { comisionDeUnDeal, comisionesPorCloser, sumarComisiones } from "@/lib/queries/comision";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { abonoDePrueba, lineaConCupoDePrueba, skuVirtualDePrueba } from "./helpers/catalogo-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let cohortId: string;
let gerente: string;
let ana: string;
let beto: string;

const OCTUBRE = { desde: "2026-10-01", hasta: "2026-10-31" };
const NOVIEMBRE = { desde: "2026-11-01", hasta: "2026-11-30" };

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});
afterAll(async () => cerrar());

beforeEach(async () => {
  await vaciar();
  [{ id: programId }] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "comision", nombre: "Comisión" }).returning();
  [{ id: cohortId }] = await insertarCiclosDePrueba(db, { programId, codigo: "C1", metaCupos: 10 });
  [{ id: gerente }, { id: ana }, { id: beto }] = await db.insert(users).values([
    { email: "gerente@comision.test", rol: "gerente" },
    { email: "ana@comision.test", rol: "closer", closerId: "Ana" },
    { email: "beto@comision.test", rol: "closer", closerId: "Beto" },
  ]).returning();
  await db.insert(miembrosPrograma).values([{ userId: ana, programId }, { userId: beto, programId }]);
}, 60_000);

const regla = (userId: string, valores: Partial<typeof reglasComision.$inferInsert> = {}) =>
  db.insert(reglasComision).values({ programId, userId, vigenteDesde: "2026-01-01", porcentaje: "10", ...valores });

let secuencia = 0;
async function venta({ dueno = ana as string | null, etapa = "ganado_parcial" as typeof deals.$inferInsert.etapa, valor = "1000" } = {}) {
  const [lead] = await db.insert(leads).values({
    fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: `lead-${++secuencia}@comision.test`,
  }).returning();
  const [deal] = await db.insert(deals).values({
    leadId: lead.id, programId, cohortId, etapa, ownerUserId: dueno, valorVendidoUsd: valor,
    // La única venta vigente sin dueño que admite la base es la migrada de la hoja (ADR 0122).
    huellaMigracion: dueno === null ? `hoja:${secuencia}` : null,
  }).returning();
  return deal.id;
}

const pagar = async (dealId: string, fecha: string, monto: string, moneda = "USD") =>
  (await abonoDePrueba(db, { dealId, programId, fecha, monto, moneda, registradoPorUserId: beto }))[0];

const devolver = (abono: typeof abonos.$inferSelect, fecha: string, monto: string) =>
  db.insert(devoluciones).values({ dealId: abono.dealId, lineaId: abono.lineaId, programId, fecha, monto, motivo: "Se retiró", comprobanteUrl: "https://example.com/devolucion", registradoPorUserId: gerente });

const comisiones = (rango: { desde: string; hasta: string }, filtro = {}) => comisionesPorCloser({ programId, rango, ...filtro }, db);
const deAna = async (rango: { desde: string; hasta: string }, filtro = {}) => (await comisiones(rango, filtro)).find((fila) => fila.userId === ana);

describe("qué paga y en qué mes", () => {
  // Falla si la comisión vuelve a salir de lo vendido, si una cuota de una venta vieja no paga, o si va a quien registró el pago.
  it("cada cuota paga al dueño del deal en el mes en que entra, aunque la venta sea de otro mes", async () => {
    await regla(ana);
    const dealId = await venta({ valor: "1000" });
    await pagar(dealId, "2026-10-20", "300");
    await pagar(dealId, "2026-11-05", "200");

    expect(await comisiones(OCTUBRE)).toMatchObject([{ userId: ana, variableUsd: 30, totalUsd: 30 }]);
    expect(await comisiones(NOVIEMBRE)).toMatchObject([
      { userId: ana, totalUsd: 20, deals: [{ dealId, comisionUsd: 20, lineas: [{ recaudado: 200, porcentaje: 10, comisionUsd: 20 }] }] },
    ]);
    expect(await comisionDeUnDeal(db, dealId)).toBe(50);
  });

  // Falla si una devolución reescribe el mes ya liquidado, o si perder el deal borra lo que pagó.
  it("una devolución resta en su mes y no toca el del pago, con el deal en Cierre perdido", async () => {
    await regla(ana);
    const dealId = await venta({ etapa: "cierre_perdido" });
    const abono = await pagar(dealId, "2026-10-20", "300");
    await devolver(abono, "2026-11-10", "300");

    expect(await deAna(OCTUBRE)).toMatchObject({ totalUsd: 30 });
    expect(await deAna(NOVIEMBRE)).toMatchObject({ totalUsd: -30 });
    expect(await comisionDeUnDeal(db, dealId)).toBe(0);
  });

  // Falla si un abono con fecha futura ya cuenta como comisión del deal: esa plata todavía no ha entrado.
  it("la comisión de un deal llega hasta hoy", async () => {
    await regla(ana);
    const dealId = await venta();
    await pagar(dealId, "2026-11-05", "300");
    await pagar(dealId, "2099-01-10", "200");
    expect(await comisionDeUnDeal(db, dealId)).toBe(30);
  });

  // Falla si paga lo que nadie ha pagado, lo anulado, o un SKU marcado como que no paga comisión.
  it("ni la venta sin pagos, ni el abono anulado, ni el SKU que no paga suman comisión", async () => {
    await regla(ana);
    const sinPagos = await venta();
    await lineaConCupoDePrueba(db, sinPagos);
    const anulado = await pagar(await venta(), "2026-11-05", "400");
    await db.update(abonos).set({ anuladoEn: new Date(), anuladoPor: gerente, motivoAnulacion: "error" }).where(eq(abonos.id, anulado.id));
    expect(await comisiones(NOVIEMBRE)).toEqual([]);

    await pagar(await venta(), "2026-11-06", "500");
    await db.update(skus).set({ pagaComision: false }).where(eq(skus.programId, programId));
    expect(await deAna(NOVIEMBRE)).toMatchObject({ totalUsd: 0, deals: [{ comisionUsd: 0, lineas: [{ motivo: "sku_no_paga" }] }] });
  });

  // Falla si pesos, ventas sin dueño o un closer sin regla se vuelven un cero o entran al total de alguien.
  it("lo que no se puede calcular sale aparte y nunca es 0", async () => {
    await pagar(await venta({ dueno: beto }), "2026-11-05", "400");
    await pagar(await venta({ dueno: null }), "2026-11-05", "250");
    await regla(ana);
    await pagar(await venta(), "2026-11-05", "900000", "COP");

    const filas = await comisiones(NOVIEMBRE);
    expect(filas).toMatchObject([
      { userId: ana, totalUsd: null, lineasEnOtraMoneda: 1, deals: [{ lineas: [{ motivo: "otra_moneda", comisionUsd: null }] }] },
      { userId: beto, totalUsd: null, sinReglaUsd: 400 },
      { userId: null, closerId: null, totalUsd: null, sinDuenoUsd: 250 },
    ]);
    expect(sumarComisiones(filas)).toMatchObject({ totalUsd: null, sinReglaUsd: 400, sinDuenoUsd: 250, lineasEnOtraMoneda: 1 });
  });

  // Falla si el redondeo depende del punto flotante o si una devolución total no resta justo lo que pagó su abono.
  it("redondea a centavos y es simétrica", () => {
    expect(comisionDe(797, 10.04)).toBe(80.02);
    expect(comisionDe(1500, 6.67)).toBe(100.05);
    expect(comisionDe(0.5, 1)).toBe(0.01);
    expect(comisionDe(-0.5, 1)).toBe(-0.01);
  });
});

describe("la regla del closer", () => {
  // Falla si cambiar el porcentaje reescribe los meses anteriores, o si un periodo que cruza el cambio usa uno solo.
  it("cambiarla desde un mes no mueve el anterior", async () => {
    await regla(ana);
    await regla(ana, { vigenteDesde: "2026-11-01", porcentaje: "20" });
    const dealId = await venta();
    await pagar(dealId, "2026-10-31", "100");
    await pagar(dealId, "2026-11-01", "100");

    expect(await deAna(OCTUBRE)).toMatchObject({ totalUsd: 10 });
    expect(await deAna(NOVIEMBRE)).toMatchObject({ totalUsd: 20 });
    const juntos = await deAna({ desde: OCTUBRE.desde, hasta: NOVIEMBRE.hasta });
    expect(juntos).toMatchObject({ totalUsd: 30 });
    expect(juntos!.deals[0].lineas.map((linea) => [linea.porcentaje, linea.recaudado])).toEqual([[10, 100], [20, 100]]);
  });

  // Falla si el fijo exige ventas, se prorratea, se cobra dos veces o se cuenta bajo un filtro que no puede repartirlo.
  it("el fijo va completo una vez por mes, con o sin ventas, y no bajo un filtro de cohorte", async () => {
    await regla(ana, { porcentaje: null, fijoMensual: "500", fijoMoneda: "USD" });
    await pagar(await venta(), "2026-11-05", "300");

    expect(await deAna(OCTUBRE)).toMatchObject({ variableUsd: 0, fijoUsd: 500, totalUsd: 500, deals: [] });
    expect(await deAna(NOVIEMBRE)).toMatchObject({ variableUsd: 0, fijoUsd: 500, totalUsd: 500 });
    expect(await deAna({ desde: "2026-10-01", hasta: "2026-11-15" })).toMatchObject({ fijoUsd: 1000 });
    expect(await deAna({ desde: "2026-11-02", hasta: "2026-11-30" })).toMatchObject({ fijoUsd: 0 });
    expect(await deAna(NOVIEMBRE, { cohorteId: cohortId })).toMatchObject({ fijoUsd: 0, totalUsd: 0 });
  });

  // Falla si un fijo en pesos entra al total en dólares.
  it("un fijo en pesos queda al lado del total", async () => {
    await regla(ana, { fijoMensual: "1000000", fijoMoneda: "COP" });
    await pagar(await venta(), "2026-11-05", "300");
    expect(await deAna(NOVIEMBRE)).toMatchObject({ variableUsd: 30, fijoUsd: 0, fijoCop: 1_000_000, totalUsd: 30 });
  });

  it("el fijo de un mes es el de la regla de ese mes", () => {
    const base = { id: "r", userId: "u", porcentaje: null, fijoMoneda: "USD" as const };
    const reglas = [{ ...base, vigenteDesde: "2026-10-01", fijoMensual: 100 }, { ...base, vigenteDesde: "2026-12-01", fijoMensual: 250 }];
    expect(fijoCausado(reglas, { desde: "0001-01-01", hasta: "2026-12-31" })).toEqual({ USD: 450, COP: 0 });
  });
});

describe("fijar la regla", () => {
  const pedido = (cambios = {}) => ({
    programId, userId: ana, desdeMes: "2099-01", porcentaje: 12 as number | null, fijoMensual: null as number | null,
    fijoMoneda: null as "USD" | "COP" | null, confirmaMesesCerrados: false, ...cambios,
  });
  const comoGerente = () => ({ id: gerente, rol: "gerente" as const });

  // Falla si un closer se cambia la comisión, si un mes ya liquidado cambia sin confirmarlo o si se le fija a quien no es del equipo.
  it("solo administración, con confirmación para un mes cerrado y para gente del programa", async () => {
    await expect(fijarReglaDeComision(db, { id: ana, rol: "closer" }, pedido())).rejects.toMatchObject({ status: 403 });
    await expect(fijarReglaDeComision(db, comoGerente(), pedido({ desdeMes: "2026-01" }))).rejects.toMatchObject({ status: 422, campo: "confirmaMesesCerrados" });
    const [ajeno] = await db.insert(users).values({ email: "ajeno@comision.test", rol: "closer", closerId: "Ajeno" }).returning();
    await expect(fijarReglaDeComision(db, comoGerente(), pedido({ userId: ajeno.id }))).rejects.toMatchObject({ status: 422 });
    expect(await db.select().from(reglasComision)).toEqual([]);

    await fijarReglaDeComision(db, comoGerente(), pedido({ desdeMes: "2026-01", confirmaMesesCerrados: true }));
    expect(await db.select().from(reglasComision)).toMatchObject([{ userId: ana, vigenteDesde: "2026-01-01", porcentaje: "12.00", creadoPor: gerente }]);
  });

  // Falla si corregir un mes crea una segunda regla, si pisa las anteriores o si el cambio no deja rastro de quién lo hizo.
  it("el mismo mes corrige con rastro, otro mes agrega y la misma regla se rechaza", async () => {
    const { id } = await fijarReglaDeComision(db, comoGerente(), pedido());
    await fijarReglaDeComision(db, comoGerente(), pedido({ porcentaje: null, fijoMensual: 700, fijoMoneda: "USD" }));
    await fijarReglaDeComision(db, comoGerente(), pedido({ desdeMes: "2099-02" }));
    await expect(fijarReglaDeComision(db, comoGerente(), pedido({ desdeMes: "2099-03" }))).rejects.toMatchObject({ status: 409 });

    const filas = await db.select().from(reglasComision).orderBy(reglasComision.vigenteDesde);
    expect(filas).toMatchObject([
      { id, vigenteDesde: "2099-01-01", porcentaje: null, fijoMensual: "700.00", fijoMoneda: "USD" },
      { vigenteDesde: "2099-02-01", porcentaje: "12.00", fijoMensual: null },
    ]);
    const rastro = await db.select().from(changeLog).where(and(eq(changeLog.registroId, id), eq(changeLog.campo, "porcentaje")));
    expect(rastro).toContainEqual(expect.objectContaining({ tabla: "reglas_comision", valorAnterior: "12.00", valorNuevo: null, userId: gerente }));
  });
});

// Falla si dos SKUs del mismo ciclo se confunden bajo el filtro: la comisión de uno cargaría la del otro (ADR 0155).
it("con un SKU elegido solo cuentan sus líneas", async () => {
  await regla(ana);
  const virtual = await skuVirtualDePrueba(db, cohortId);
  await pagar(await venta(), "2026-11-05", "300");
  const [otro] = await db.insert(skus).values({ programId, nombre: "Otro", slug: "otro", cohortId, codigo: "otro_c1", precioListaUsd: "50" }).returning();
  expect(await deAna(NOVIEMBRE, { skuId: virtual.id })).toMatchObject({ totalUsd: 30 });
  expect(await comisiones(NOVIEMBRE, { skuId: otro.id })).toEqual([]);
});
