import { afterAll, beforeAll, beforeEach, describe, expect, expectTypeOf, it, afterEach, vi } from "vitest";
import { cohorts, dealEtapaHistorial, dealLineas, deals, leads, programs, skus } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { PropsVamosALlegar } from "@/components/metas/vamos-a-llegar";
import { leerVamosALlegar, celdaDeMeta } from "@/lib/queries/vamos-a-llegar";
import { leerDesglosePorSku } from "@/lib/metas/desglose-por-sku";
import { listaDeMetrica } from "@/lib/queries/metricas-con-filas";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { duenoDePrueba } from "./helpers/dueno-de-prueba";
import { ASIGNADA_ANTES_DE_LA_VENTA, abonoDePrueba, lineaConCupoDePrueba, skuVirtualDePrueba } from "./helpers/catalogo-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

// La cohorte activa se deduce de su ventana y del día de hoy (ADR 0137 punto 5): el test fija
// un día dentro de las ventanas que siembra, en vez de marcar la cohorte activa a mano.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-20T17:00:00.000Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

/**
 * Ticket 371: "¿Vamos a llegar?" — mes y cohorte × cupos y USD, sin leer ningun filtro.
 */

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let cohortId: string;
let n = 0;

const CIERRE = "2026-11-04"; // ultimo dia habil de la ventana de la cohorte (12-oct a 4-nov)

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});
afterAll(async () => {
  await cerrar();
});

beforeEach(async () => {
  await vaciar();
  const [p] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "p371", nombre: "P371" }).returning();
  programId = p.id;
  const [c] = await insertarCiclosDePrueba(db, {
    programId, codigo: "C3", metaCupos: 20,
    fechaInicioClases: "2026-12-01", fechaInicioVentas: "2026-10-12", fechaCierreVentas: CIERRE, });
  cohortId = c.id;
  // ADR 0151: la meta de cupos del ciclo es la de su SKU con cupo.
  await skuVirtualDePrueba(db, cohortId);
});

async function venta(dia: string, valorVendidoUsd = "900") {
  const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: `l${++n}@t371.test` }).returning();
  const [deal] = await db.insert(deals).values({ programId, leadId: lead.id, cohortId, etapa: "ganado_parcial", valorVendidoUsd, ownerUserId: await duenoDePrueba(db, programId) }).returning();
  await lineaConCupoDePrueba(db, deal.id);
  await db.insert(dealEtapaHistorial).values({ dealId: deal.id, a: "ganado_parcial", fecha: new Date(`${dia}T11:00:00-05:00`) });
}

describe("371: las cuatro combinaciones", () => {
  it("meta USD de la cohorte = meta de cupos x precio; llevamos USD = Vendido de la cohorte", async () => {
    for (let i = 0; i < 16; i++) await venta("2026-10-14", "900");
    const datos = await leerVamosALlegar(programId, CIERRE, db);
    const { cupos, usd } = datos.cohorte!.cuadrante;
    expect(cupos.meta).toBe(20);
    expect(usd.meta).toBe(20 * 1000);
    expect(cupos.llevamos).toBe(16);
    expect(usd.llevamos).toBe(16 * 900);
    expect(usd.faltan).toBe(20000 - 14400);
  });

  it("el ultimo dia habil, por dia habil que queda es el faltante entero (borde del 352)", async () => {
    for (let i = 0; i < 16; i++) await venta("2026-10-14", "900");
    const { cupos, usd } = (await leerVamosALlegar(programId, CIERRE, db)).cohorte!.cuadrante;
    expect(cupos.porDiaHabil).toBe(4);
    expect(usd.porDiaHabil).toBe(5600);
  });

  it("las ventas de hoy no bajan el por dia habil de hoy (meta de apertura)", async () => {
    for (let i = 0; i < 16; i++) await venta("2026-10-14", "900");
    for (let i = 0; i < 3; i++) await venta(CIERRE, "900");
    const { cupos } = (await leerVamosALlegar(programId, CIERRE, db)).cohorte!.cuadrante;
    expect(cupos.llevamos).toBe(19);
    expect(cupos.porDiaHabil).toBe(4);
  });

  it("el mes lleva solo las ventas del mes; la cohorte lleva todas (DA-2)", async () => {
    await venta("2026-10-14");
    await venta("2026-11-03");
    const datos = await leerVamosALlegar(programId, CIERRE, db);
    expect(datos.mes.cuadrante.cupos.llevamos).toBe(1);
    expect(datos.cohorte!.cuadrante.cupos.llevamos).toBe(2);
  });

  // Falla si el USD de un objetivo suma el deal entero: el puesto de octubre y el de la otra cohorte contarían su plata
  // en los dos objetivos y los dos avances saldrían inflados (ADR 0159).
  it("un deal con puestos de dos meses y dos cohortes pone en cada objetivo solo la plata de sus puestos", async () => {
    const [c4] = await insertarCiclosDePrueba(db, { programId, codigo: "C4", metaCupos: 10, fechaInicioVentas: "2026-11-10", fechaCierreVentas: "2026-11-30" });
    const [skuC3, skuC4] = [await skuVirtualDePrueba(db, cohortId), await skuVirtualDePrueba(db, c4.id)];
    const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: `l${++n}@t371.test` }).returning();
    const [deal] = await db.insert(deals).values({ programId, leadId: lead.id, cohortId, etapa: "ganado_parcial", valorVendidoUsd: "2400", ownerUserId: await duenoDePrueba(db, programId) }).returning();
    await db.insert(dealEtapaHistorial).values({ dealId: deal.id, a: "ganado_parcial", fecha: new Date("2026-10-14T11:00:00-05:00") });
    for (const [skuId, dia, valor] of [[skuC3.id, "2026-10-14", "900"], [skuC3.id, "2026-11-03", "800"], [skuC4.id, "2026-11-03", "700"]] as const) {
      const [linea] = await db.insert(dealLineas).values({ dealId: deal.id, programId, skuId, precioListaUsd: "1000", valorVendidoUsd: valor }).returning();
      await abonoDePrueba(db, { programId, dealId: deal.id, lineaId: linea.id, fecha: dia, monto: "100", moneda: "USD" });
    }
    const datos = await leerVamosALlegar(programId, CIERRE, db);
    expect([datos.cohorte!.cuadrante.cupos.llevamos, datos.cohorte!.cuadrante.usd.llevamos]).toEqual([2, 900 + 800]);
    expect([datos.mes.cuadrante.cupos.llevamos, datos.mes.cuadrante.usd.llevamos]).toEqual([2, 800 + 700]);
  });

  it("sin cohorte activa la cohorte es nula; el mes sigue con la meta de 146", async () => {
    // Cerró el 2-nov (ADR 0137 punto 5): el 4-nov ya no está activa, pero su ventana sí toca el mes.
    await db.update(cohorts).set({ fechaCierreVentas: "2026-11-02" });
    const datos = await leerVamosALlegar(programId, CIERRE, db);
    expect(datos.cohorte).toBeNull();
    // El mes sigue tomando la meta de toda cohorte cuya ventana toque el mes (146), este o no activa.
    expect(datos.mes.sinMeta).toBe(false);
    expect(datos.mes.cuadrante.cupos.meta).toBeGreaterThan(0);
  });
});

describe("371: sin meta no hay porcentaje", () => {
  it("meta cero o nula da celda vacia, nunca 0 %", () => {
    for (const meta of [null, 0]) {
      const c = celdaDeMeta({ llevamos: 3, meta, esperado: null, antesDeHoy: 0, hoy: CIERRE, cierre: CIERRE });
      expect(c.pct).toBeNull();
      expect(c.faltan).toBeNull();
      expect(c.porDiaHabil).toBeNull();
    }
  });

  it("el color sale del umbral: rojo si la alerta esta disparada, ambar bajo el aceptable, verde si no", () => {
    const base = { llevamos: 5, meta: 20, esperado: 10, antesDeHoy: 5, hoy: CIERRE, cierre: CIERRE };
    expect(celdaDeMeta({ ...base, umbral: { aceptable: 80, disparada: true } }).tono).toBe("peligro");
    expect(celdaDeMeta({ ...base, umbral: { aceptable: 80, disparada: false } }).tono).toBe("atencion");
    expect(celdaDeMeta({ ...base, llevamos: 9, umbral: { aceptable: 80, disparada: false } }).tono).toBe("ok");
    expect(celdaDeMeta(base).tono).toBe("neutro");
  });
});

describe("371: el bloque no admite filtros", () => {
  it("la lectura recibe solo programa y hoy", () => {
    expectTypeOf(leerVamosALlegar).parameters.toEqualTypeOf<[string, string, Db?]>();
  });

  it("pasarle un periodo, una cohorte o un closer al componente no compila", () => {
    const base: PropsVamosALlegar = {
      programa: { id: "p", slug: "s", nombre: "N" }, hoy: CIERRE, origen: "/hub", conListas: true, configurar: null,
    };
    // @ts-expect-error el bloque no admite periodo
    const conPeriodo: PropsVamosALlegar = { ...base, periodo: { preset: "mes" } };
    // @ts-expect-error ni cohorte
    const conCohorte: PropsVamosALlegar = { ...base, cohorteId: "c" };
    // @ts-expect-error ni closer
    const conCloser: PropsVamosALlegar = { ...base, claveCloser: "mani" };
    expect([conPeriodo, conCohorte, conCloser]).toHaveLength(3);
  });
});

/**
 * 525 fase 4b (ADR 0151 punto 4): el Hub muestra el avance de cada SKU con cupo del ciclo que vende y el total; el
 * ritmo y la proyección de cada SKU usan su propia ventana. Ciclo C4 del 2 al 30 de nov; Virtual vende hasta el 15
 * (meta 40), Presencial hasta el 30 (meta 20) y el 1:1 no cuenta como cupo. Hoy es el martes 10 de nov.
 */
describe("525: desglose por SKU de «¿Vamos a llegar?»", () => {
  const HOY = "2026-11-10";

  async function sembrarCicloConDosSkus() {
    const [p] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "p525", nombre: "P525" }).returning();
    const [ciclo] = await insertarCiclosDePrueba(db, {
      programId: p.id, codigo: "C4", metaCupos: 999, fechaInicioVentas: "2026-11-02", fechaCierreVentas: "2026-11-30",
    });
    const sku = (slug: string, nombre: string, extra: Partial<typeof skus.$inferInsert>) => ({
      programId: p.id, cohortId: ciclo.id, nombre, slug, codigo: `p525_${slug}`, precioListaUsd: "1000", ...extra,
    });
    const [virtual, presencial, unoAUno] = await db.insert(skus).values([
      sku("virtual", "Virtual", { cuentaComoCupo: true, metaCupos: 40, fechaInicioVentas: "2026-11-02", fechaCierreVentas: "2026-11-15" }),
      sku("presencial", "Presencial", { cuentaComoCupo: true, metaCupos: 20, fechaInicioVentas: "2026-11-02", fechaCierreVentas: "2026-11-30" }),
      sku("uno_a_uno", "1:1", { cuentaComoCupo: false }),
    ]).returning();
    const ventaDe = async (skuId: string, dia: string) => {
      const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: p.id, emailNormalizado: `l${++n}@t525.test` }).returning();
      const [deal] = await db.insert(deals).values({ programId: p.id, leadId: lead.id, cohortId: ciclo.id, etapa: "ganado_parcial", valorVendidoUsd: "1000", ownerUserId: await duenoDePrueba(db, p.id) }).returning();
      await db.insert(dealLineas).values({ dealId: deal.id, programId: p.id, skuId, precioListaUsd: "1000", valorVendidoUsd: "1000", asignadaEn: ASIGNADA_ANTES_DE_LA_VENTA });
      await db.insert(dealEtapaHistorial).values({ dealId: deal.id, a: "ganado_parcial", fecha: new Date(`${dia}T11:00:00-05:00`) });
    };
    await ventaDe(virtual.id, "2026-11-03");
    await ventaDe(virtual.id, "2026-11-04");
    await ventaDe(presencial.id, "2026-11-05");
    await ventaDe(unoAUno.id, "2026-11-05");
    return { programId: p.id, cicloId: ciclo.id, presencialId: presencial.id };
  }

  // Falla si el desglose lee la meta de otro lado que la suma del ciclo (el espejo de `cohorts.meta_cupos`, 999), si
  // un SKU mide su esperado, su por día hábil o su proyección con la ventana de la cohorte (del 2 al 30) en vez de la
  // suya, o si el ritmo cuenta ventas de otro SKU.
  it("Virtual 40 y Presencial 20 suman la meta del total, y cada uno avanza con su propia ventana", async () => {
    const { programId: id, cicloId } = await sembrarCicloConDosSkus();
    const [desglose, datos] = await Promise.all([leerDesglosePorSku(cicloId, HOY, db), leerVamosALlegar(id, HOY, db)]);
    const [virtual, presencial] = desglose!.filas;
    expect(virtual.cupos.meta).toBe(40);
    expect(presencial.cupos.meta).toBe(20);
    expect(virtual.cupos.meta! + presencial.cupos.meta!).toBe(datos.cohorte!.cuadrante.cupos.meta);
    expect(virtual.cupos.llevamos + presencial.cupos.llevamos).toBe(datos.cohorte!.cuadrante.cupos.llevamos);
    // Esperado a hoy: 7 de los 10 hábiles de Virtual (2 al 15) y 7 de los 21 de Presencial (2 al 30).
    expect(virtual.cupos.esperado).toBeCloseTo(40 * 7 / 10);
    expect(presencial.cupos.esperado).toBeCloseTo(20 * 7 / 21);
    // Por día hábil: lo que falta al abrir hoy entre los hábiles que quedan de SU ventana, contando hoy (4 y 15).
    expect(virtual.cupos.porDiaHabil).toBeCloseTo(38 / 4);
    expect(presencial.cupos.porDiaHabil).toBeCloseTo(19 / 15);
    // Ritmo: sus ventas desde que abrió su venta (7 hábiles); proyección: + ritmo × hábiles de mañana a su cierre (3 y 14).
    expect(virtual.cupos.proyeccion).toBeCloseTo(2 + (2 / 7) * 3);
    expect(presencial.cupos.proyeccion).toBeCloseTo(1 + (1 / 7) * 14);
  });

  // Falla si la lista de un SKU cruza la cohorte y el nombre del SKU por separado en vez de sobre la misma línea: un deal
  // con Virtual C3 y Presencial C4 salía al abrir «Virtual C4», y su total pasaba el Llevamos.
  it("un deal con líneas en dos ciclos no sale en la lista del SKU del otro ciclo, y su total es el Llevamos del SKU", async () => {
    const { programId: id, cicloId, presencialId } = await sembrarCicloConDosSkus();
    const [c3] = await insertarCiclosDePrueba(db, { programId: id, codigo: "C3", metaCupos: 10 });
    const [virtualC3] = await db.insert(skus).values({
      programId: id, cohortId: c3.id, nombre: "Virtual", slug: "virtual", codigo: "p525_virtual_c3", precioListaUsd: "1000", cuentaComoCupo: true,
    }).returning();
    const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: id, emailNormalizado: `l${++n}@t525.test` }).returning();
    const [dosCiclos] = await db.insert(deals).values({ programId: id, leadId: lead.id, cohortId: cicloId, etapa: "ganado_parcial", valorVendidoUsd: "2000", ownerUserId: await duenoDePrueba(db, id) }).returning();
    await db.insert(dealLineas).values([
      { dealId: dosCiclos.id, programId: id, skuId: virtualC3.id, precioListaUsd: "1000", valorVendidoUsd: "1000", asignadaEn: ASIGNADA_ANTES_DE_LA_VENTA },
      { dealId: dosCiclos.id, programId: id, skuId: presencialId, precioListaUsd: "1000", valorVendidoUsd: "1000", asignadaEn: ASIGNADA_ANTES_DE_LA_VENTA },
    ]);
    await db.insert(dealEtapaHistorial).values({ dealId: dosCiclos.id, a: "ganado_parcial", fecha: new Date("2026-11-06T11:00:00-05:00") });
    const desglose = await leerDesglosePorSku(cicloId, HOY, db);
    const virtualC4 = desglose!.filas.find((fila) => fila.sku.slug === "virtual")!;
    const [lista] = await listaDeMetrica("skus_vendidos", {
      programId: id, rango: { desde: "2026-11-02", hasta: HOY }, cohorteId: cicloId, nombreDeSku: "virtual", soloCupo: true, hoy: HOY,
    }, 1, db);
    expect(lista.filas.map((fila) => fila.dealId)).not.toContain(dosCiclos.id);
    expect(lista.subtotal.cantidad).toBe(virtualC4.cupos.llevamos);
  });

  // Falla si el desglose lista todos los SKUs del ciclo y no solo los que cuentan como cupo (`skusConCupoDelCiclo`).
  it("un 1:1 sin cupo no aparece en el desglose y su venta no ocupa ningún cupo", async () => {
    const { cicloId } = await sembrarCicloConDosSkus();
    const desglose = await leerDesglosePorSku(cicloId, HOY, db);
    expect(desglose!.filas.map((fila) => fila.sku.nombre)).toEqual(["Virtual", "Presencial"]);
    expect(desglose!.filas.reduce((total, fila) => total + fila.cupos.llevamos, 0)).toBe(3);
  });

  // Falla si la condición de «2 o más» cuenta todos los SKUs del ciclo: con un SKU con cupo y un 1:1 el desglose
  // repetiría el total, y la pantalla de hoy (un solo SKU con cupo por ciclo) cambiaría.
  it("un ciclo con un solo SKU con cupo no tiene desglose", async () => {
    await db.insert(skus).values({
      programId, cohortId, nombre: "1:1", slug: "uno_a_uno", codigo: "p371_uno_a_uno", precioListaUsd: "500", cuentaComoCupo: false,
    });
    await venta("2026-10-14");
    expect(await leerDesglosePorSku(cohortId, CIERRE, db)).toBeNull();
  });
});
