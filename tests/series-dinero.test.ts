import { ASIGNADA_ANTES_DE_LA_VENTA, abonoDePrueba, lineaConCupoDePrueba, skuVirtualDePrueba } from "./helpers/catalogo-de-prueba";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { dealLineas, deals, dealEtapaHistorial, leads, programs, skus, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { armarRitmoEsperado, leerRitmoEsperado, leerSeriesDeDinero } from "@/lib/queries/series-dinero";
import { dineroDelRango } from "@/lib/queries/dashboard";
import { armarVistaDelDashboard } from "@/lib/queries/vista-dashboard";
import { leerMetasDelMes } from "@/lib/queries/metas";
import { tramosDe, valoresPorTramo } from "@/lib/series-pasos";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let otroPrograma: string;
let cohortId: string;
let ana: string;
let beto: string;
let contador: number;
const hoy = "2026-10-05";
const rango = { desde: "2026-10-01", hasta: hoy };

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => {
  await vaciar();
  const programas = await db.insert(programs).values([
    { ...PROGRAMA_DE_PRUEBA, slug: "serie-a", nombre: "Serie A" },
    { ...PROGRAMA_DE_PRUEBA, slug: "serie-b", nombre: "Serie B" },
  ]).returning();
  [programId, otroPrograma] = programas.map((p) => p.id);
  const cuentas = await db.insert(users).values([
    { email: "ana@serie.test", rol: "closer", closerId: "Ana" },
    { email: "beto@serie.test", rol: "closer", closerId: "Beto" },
  ]).returning();
  [ana, beto] = cuentas.map((u) => u.id);
  const [cohorte] = await insertarCiclosDePrueba(db, {
    programId, codigo: "SERIE", metaCupos: 22,
    fechaInicioVentas: "2026-10-01", fechaCierreVentas: "2026-10-31",
    fechaInicioClases: "2026-11-01", });
  cohortId = cohorte.id;
  await skuVirtualDePrueba(db, cohortId, "100");
  contador = 0;
});
afterAll(async () => cerrar());

async function venta(args: {
  dia: string;
  valor?: string | null;
  programa?: string;
  owner?: string;
  anulada?: boolean;
  revertida?: boolean;
  completa?: boolean;
}) {
  const programa = args.programa ?? programId;
  const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programa, emailNormalizado: `lead-${++contador}@serie.test` }).returning();
  const [deal] = await db.insert(deals).values({
    programId: programa, leadId: lead.id, ownerUserId: args.owner ?? ana,
    cohortId: programa === programId ? cohortId : null,
    valorVendidoUsd: args.valor === undefined ? "100" : args.valor,
    etapa: args.revertida ? "contactado" : args.completa ? "ganado_completo" : "ganado_parcial",
    anuladoEn: args.anulada ? new Date("2026-10-05T12:00:00-05:00") : null,
    anuladoPor: args.anulada ? ana : null,
    motivoAnulacion: args.anulada ? "Error de registro" : null,
  }).returning();
  await db.insert(dealEtapaHistorial).values({
    dealId: deal.id, a: "ganado_parcial", fecha: new Date(`${args.dia}T23:30:00-05:00`),
  });
  if (args.revertida || args.completa) await db.insert(dealEtapaHistorial).values({
    dealId: deal.id, de: "ganado_parcial", a: args.revertida ? "contactado" : "ganado_completo",
    fecha: new Date("2026-10-05T12:00:00-05:00"),
  });
  return deal.id;
}

const pedir = (extra: Partial<Parameters<typeof leerSeriesDeDinero>[0]> = {}) =>
  leerSeriesDeDinero({ programId, a: { rango, cohorteId: null }, b: null, claveCloser: null, hoy, ...extra }, db);
const total = (mapa: Map<string, number>) => [...mapa.values()].reduce((n, v) => n + v, 0);

it("los días del periodo cuadran con las cifras; anulación, reversa y otro programa no se cuelan", async () => {
  const septiembre = await venta({ dia: "2026-09-30", valor: "80", completa: true });
  const octubre = await venta({ dia: "2026-10-02", valor: "120.35" });
  await lineaConCupoDePrueba(db, await venta({ dia: "2026-10-03" }));
  await venta({ dia: "2026-10-01", valor: "900", anulada: true });
  await venta({ dia: "2026-10-01", valor: "800", revertida: true });
  const ajena = await venta({ dia: "2026-10-02", valor: "700", programa: otroPrograma });
  await abonoDePrueba(db, [
    // El primer pago fecha la venta (ADR 0136): septiembre pagó el 30-sep (su venta) y el saldo llega en octubre.
    { programId, dealId: septiembre, registradoPorUserId: ana, fecha: "2026-09-30", moneda: "USD", monto: "55" },
    { programId, dealId: septiembre, registradoPorUserId: ana, fecha: "2026-10-03", moneda: "USD", monto: "25.15" },
    { programId, dealId: octubre, registradoPorUserId: ana, fecha: "2026-10-04", moneda: "COP", monto: "450000" },
    { programId, dealId: octubre, fecha: "2026-10-02", moneda: "USD", monto: "999", anuladoEn: new Date(), anuladoPor: ana, motivoAnulacion: "Error" },
    { programId: otroPrograma, dealId: ajena, fecha: "2026-10-02", moneda: "USD", monto: "700" },
  ]);
  const serie = await pedir();
  const vista = await armarVistaDelDashboard({ programId, hoy, preset: "custom", desde: rango.desde, hasta: rango.hasta }, db);
  const metas = await leerMetasDelMes(programId, "2026-10", hoy, db);
  expect(serie.programId).toBe(programId);
  // Unidad Cupos cuenta puestos vendidos (aquí uno por venta); la plata es la de esos cupos: sin un 1:1 en la siembra, cuadra con el Vendido del periodo.
  expect(total(serie.a.cuposPorDia)).toBe(vista.embudo.cierres);
  expect(total(serie.a.cuposPorDia)).toBe(metas.vendidos);
  expect(total(serie.a.usdPorDia)).toBe(vista.contratadoUsd);
  expect(total(serie.a.vendidoPorDia)).toBeCloseTo((await dineroDelRango({ programId, rango }, db)).vendido, 2);
  // `octubre` pasó a etapa el 02-oct pero su primer pago vigente (el del 02-oct está anulado) es del 04-oct: la venta cae ahí.
  expect(serie.a.cuposPorDia.get("2026-10-04")).toBe(1);
  expect([...serie.a.cajaPorMoneda].map(([moneda, dias]) => ({ moneda, total: total(dias) })).sort((x, y) => x.moneda.localeCompare(y.moneda)))
    .toEqual([...vista.caja].sort((x, y) => x.moneda.localeCompare(y.moneda)));
  expect(serie.monedas).toEqual(["COP", "USD"]);
  expect(serie.meta).toMatchObject({ cupos: 22, usd: 2200 });
});

// Falla si la serie ignora el canal: con un canal elegido dibujaría los cupos, el Vendido y la caja de todo el programa.
it("la serie por canal solo trae las ventas de ese canal", async () => {
  const dealId = await venta({ dia: "2026-10-02" });
  await abonoDePrueba(db, { programId, dealId, registradoPorUserId: ana, fecha: "2026-10-02", moneda: "USD", monto: "40" });
  const porCanal = async (canal: string | null) => {
    const { a } = await pedir({ canal });
    return [total(a.cuposPorDia), total(a.vendidoPorDia), total(a.cajaPorMoneda.get("USD") ?? new Map())];
  };
  expect(await porCanal("sin_envio_origen")).toEqual([1, 100, 40]);
  expect(await porCanal(null)).toEqual([0, 0, 0]);
});

// Falla si el Vendido del tooltip de «Cupos vendidos» suma un 1:1: no cuadraría con los cupos de la lista que abre el punto.
it("un 1:1 no suma cupos ni plata en la gráfica de Cupos vendidos", async () => {
  const dealId = await venta({ dia: "2026-10-02", valor: "600" });
  await lineaConCupoDePrueba(db, dealId);
  const [unoAUno] = await db.insert(skus).values({
    programId, cohortId, nombre: "Uno a uno", slug: "uno_a_uno", codigo: "serie_a_uno_a_uno", precioListaUsd: "500", cuentaComoCupo: false, comisionPorcentaje: "0",
  }).returning();
  await db.insert(dealLineas).values({ dealId, programId, skuId: unoAUno.id, precioListaUsd: "500", valorVendidoUsd: "500", asignadaEn: ASIGNADA_ANTES_DE_LA_VENTA });
  await abonoDePrueba(db, { programId, dealId, registradoPorUserId: ana, fecha: "2026-10-02", moneda: "USD", monto: "10" });
  const serie = await pedir();
  expect([total(serie.a.cuposPorDia), total(serie.a.usdPorDia)]).toEqual([1, 600]);
  // Falla si Vendido deja por fuera la línea sin cupo: la suma de sus días tiene que ser el Vendido de Dinero.
  expect(total(serie.a.vendidoPorDia)).toBe(1100);
  expect(total(serie.a.vendidoPorDia)).toBe((await dineroDelRango({ programId, rango }, db)).vendido);
});

it("ventas con caja: cada deal cuenta una vez, el día de su primer abono vigente del periodo", async () => {
  const dosAbonos = await venta({ dia: "2026-10-01" });
  const anulado = await venta({ dia: "2026-10-01" });
  await abonoDePrueba(db, [
    { programId, dealId: dosAbonos, registradoPorUserId: ana, fecha: "2026-10-02", moneda: "USD", monto: "10" },
    { programId, dealId: dosAbonos, registradoPorUserId: ana, fecha: "2026-10-04", moneda: "USD", monto: "10" },
    { programId, dealId: dosAbonos, registradoPorUserId: ana, fecha: "2026-09-20", moneda: "USD", monto: "10" },
    { programId, dealId: anulado, registradoPorUserId: ana, fecha: "2026-10-03", moneda: "USD", monto: "10", anuladoEn: new Date(), anuladoPor: ana, motivoAnulacion: "Error" },
  ]);
  const serie = await pedir();
  expect([...serie.a.ventasConAbonoPorDia]).toEqual([["2026-10-02", 1]]);
  // Acumulado y por paso no inventan una segunda venta por el segundo abono.
  const tramos = tramosDe(rango, "dia", hoy);
  expect(valoresPorTramo(serie.a.ventasConAbonoPorDia, tramos, "acum").at(-1)).toBe(1);
  expect(valoresPorTramo(serie.a.ventasConAbonoPorDia, tramos, "paso").reduce<number>((n, v) => n + (v ?? 0), 0)).toBe(1);
});

it("respeta el closer como las tarjetas: dueño en ventas y registrador en caja, sin repartir meta", async () => {
  const deAna = await venta({ dia: "2026-10-01", owner: ana, valor: "80" });
  const deBeto = await venta({ dia: "2026-10-02", owner: beto, valor: "140" });
  await abonoDePrueba(db, [
    { programId, dealId: deBeto, registradoPorUserId: ana, fecha: hoy, moneda: "USD", monto: "20" },
    { programId, dealId: deAna, registradoPorUserId: beto, fecha: hoy, moneda: "USD", monto: "30" },
    { programId, dealId: deBeto, closerId: " ANA ", fecha: hoy, moneda: "USD", monto: "5" },
  ]);
  const serie = await pedir({ claveCloser: ana });
  const vista = await armarVistaDelDashboard({ programId, hoy, preset: "mes", claveCloser: ana }, db);
  expect(total(serie.a.usdPorDia)).toBe(vista.contratadoUsd);
  expect(total(serie.a.cuposPorDia)).toBe(vista.embudo.cierres);
  expect(total(serie.a.cajaPorMoneda.get("USD")!)).toBe(25);
  expect(serie.meta.cupos).toBe(22);
});

it("la cohorte elegida filtra A y B con su propia cohorte, y su meta es cupos por precio", async () => {
  const [otra] = await insertarCiclosDePrueba(db, {
    programId, codigo: "ANTES", metaCupos: 10,
    fechaInicioVentas: "2026-08-01", fechaCierreVentas: "2026-08-31",
    fechaInicioClases: "2026-09-01", });
  await skuVirtualDePrueba(db, otra.id, "50");
  await lineaConCupoDePrueba(db, await venta({ dia: "2026-10-02", valor: "100" }));
  const deAntes = await venta({ dia: "2026-08-05", valor: "50" });
  await db.update(deals).set({ cohortId: otra.id }).where(eq(deals.id, deAntes));
  await lineaConCupoDePrueba(db, deAntes);
  const enB = { desde: "2026-08-01", hasta: "2026-08-31" };
  const serie = await pedir({ a: { rango, cohorteId: cohortId }, b: { rango: enB, cohorteId: otra.id } });
  expect(total(serie.a.cuposPorDia)).toBe(1);
  expect(total(serie.b!.cuposPorDia)).toBe(1);
  expect(serie.meta).toMatchObject({ etiqueta: "Meta de SERIE", cupos: 22, usd: 2200 });
  // Falla si con varias cohortes la línea de meta es la de una sola: las ventas de dos se medirían contra los cupos de una.
  const deLasDos = await pedir({ a: { rango: { desde: "2026-08-01", hasta: hoy }, cohorteId: [cohortId, otra.id] } });
  expect(total(deLasDos.a.cuposPorDia)).toBe(2);
  expect(deLasDos.meta).toMatchObject({ etiqueta: "Meta de ANTES + SERIE", cupos: 32, usd: 2700 });
  // Sin cohorte, la de A no se mezcla con la de B.
  const todas = await pedir({ a: { rango: enB, cohorteId: null } });
  expect(total(todas.a.cuposPorDia)).toBe(1);
});

it("no hay historia fija: un periodo de un año trae sus días y un mes sin ventana no inventa meta", async () => {
  // Una venta sin abono nace con su línea (modelo B1), como en el registro real.
  await lineaConCupoDePrueba(db, await venta({ dia: "2025-09-10", valor: "40" }));
  await lineaConCupoDePrueba(db, await venta({ dia: "2025-09-11", valor: "60" }));
  const serie = await pedir({ a: { rango: { desde: "2025-09-01", hasta: "2026-01-31" }, cohorteId: null } });
  expect(total(serie.a.cuposPorDia)).toBe(2);
  expect(total(serie.a.usdPorDia)).toBe(100);
  expect(serie.meta).toMatchObject({ cupos: null, usd: null });
});

describe("ritmo esperado", () => {
  const pedirRitmo = (extra: Partial<Parameters<typeof leerRitmoEsperado>[0]> = {}) =>
    leerRitmoEsperado({ programId, rango, cohorteId: null, claveCloser: null, hoy, ...extra }, db);

  // Falla si el último punto, con el periodo desde el inicio de ventas, no es lo esperado de Objetivos, con o sin cohorte.
  it("su último punto es el esperado de Objetivos, con cohorte y sin ella, en cupos y en USD", async () => {
    const metas = await leerMetasDelMes(programId, "2026-10", hoy, db);
    for (const cohorteId of [cohortId, null]) {
      const ritmo = await pedirRitmo({ cohorteId });
      expect(ritmo.cupos.porDia?.get(hoy)).toBeCloseTo(metas.esperado, 6);
      expect(ritmo.usd.porDia?.get(hoy)).toBeCloseTo(metas.esperado * 100, 6);
      expect(ritmo.cupos.porDia?.get("2026-10-01")).toBeCloseTo(1, 6);
      // No pasa de hoy: el periodo llega hasta fin de mes y después de hoy no hay punto.
      const largo = await pedirRitmo({ cohorteId, rango: { desde: "2026-10-01", hasta: "2026-10-31" } });
      expect(largo.cupos.porDia?.has(hoy)).toBe(true);
      expect(largo.cupos.porDia?.has("2026-10-06")).toBe(false);
    }
  });

  // Falla si un periodo de dos meses no suma la parte de cada mes, o si no empieza descontando lo esperado antes del inicio.
  it("un periodo de dos meses suma la parte de cada mes, descontando lo esperado antes de su inicio", async () => {
    const [noviembre] = await insertarCiclosDePrueba(db, {
      programId, codigo: "NOV", metaCupos: 20,
      fechaInicioVentas: "2026-11-01", fechaCierreVentas: "2026-11-30", fechaInicioClases: "2026-12-01",
    });
    await skuVirtualDePrueba(db, noviembre.id, "50");
    const hoyNov = "2026-11-10";
    const desde = "2026-10-15";
    const ritmo = await pedirRitmo({ rango: { desde, hasta: hoyNov }, hoy: hoyNov });
    const esperado = async (mes: string, al: string) => (await leerMetasDelMes(programId, mes, al, db)).esperado;
    const parteDeOctubre = (await esperado("2026-10", hoyNov)) - (await esperado("2026-10", "2026-10-14"));
    const parteDeNoviembre = await esperado("2026-11", hoyNov);
    expect(ritmo.cupos.porDia?.get(hoyNov)).toBeCloseTo(parteDeOctubre + parteDeNoviembre, 6);
    expect(ritmo.cupos.porDia?.get("2026-10-15")).toBeCloseTo(1, 6);
    expect(ritmo.usd.porDia?.get(hoyNov)).toBeCloseTo(parteDeOctubre * 100 + parteDeNoviembre * 50, 6);
  });

  // Falla si el ritmo se dibuja con un closer, un SKU, un canal o dos cohortes elegidos (la meta es del programa, ADR 0023).
  it("no hay ritmo con closer, SKU, canal o varias cohortes, y cada caso dice su razón", async () => {
    const [otra] = await insertarCiclosDePrueba(db, {
      programId, codigo: "OTRA", metaCupos: 10,
      fechaInicioVentas: "2026-08-01", fechaCierreVentas: "2026-08-31", fechaInicioClases: "2026-09-01",
    });
    expect(await pedirRitmo({ claveCloser: ana })).toMatchObject({ cupos: { porDia: null, razon: "closer_elegido" }, usd: { porDia: null, razon: "closer_elegido" } });
    expect(await pedirRitmo({ nombreDeSku: "programa_virtual" })).toMatchObject({ cupos: { porDia: null, razon: "sku_elegido" } });
    expect(await pedirRitmo({ skuId: cohortId })).toMatchObject({ cupos: { porDia: null, razon: "sku_elegido" } });
    // `null` es el canal «Sin UTM», no la falta de canal.
    expect(await pedirRitmo({ canal: null })).toMatchObject({ cupos: { porDia: null, razon: "canal_elegido" }, usd: { porDia: null, razon: "canal_elegido" } });
    expect(await pedirRitmo({ cohorteId: [cohortId, otra.id] })).toMatchObject({ cupos: { porDia: null, razon: "varias_cohortes" } });
    expect(await pedirRitmo({ rango: { desde: "2025-09-01", hasta: "2025-09-30" } })).toMatchObject({ cupos: { porDia: null, razon: "sin_ventana" } });
    expect(await pedirRitmo({ rango: { desde: "2026-10-06", hasta: "2026-10-31" } })).toMatchObject({ cupos: { porDia: null, razon: "periodo_futuro" } });
  });

  // Falla si una cohorte que aporta al ritmo y no tiene precio deja una línea en USD parcial: se vería como el ritmo entero.
  it("sin el precio de una cohorte que aporta no hay ritmo en USD, pero sí en cupos", () => {
    const sinPrecio = { id: "c", codigo: "C", metaCupos: 10, precioUsd: null, fechaInicioVentas: "2026-08-03", fechaCierreVentas: "2026-08-31" };
    const ritmo = armarRitmoEsperado({
      rango: { desde: "2026-08-01", hasta: "2026-08-31" }, hoy: "2026-08-31",
      cohortes: [sinPrecio], cohortesElegidas: ["c"], closerElegido: false, skuElegido: false, canalElegido: false,
    });
    expect(ritmo.usd).toMatchObject({ porDia: null, razon: "sin_precio" });
    expect(ritmo.cupos.porDia?.get("2026-08-31")).toBeCloseTo(10, 6);
  });
});
