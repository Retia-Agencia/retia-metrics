import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { abonos, calls, dealEtapaHistorial, dealLineas, deals, leads, programs, reglasComision, skus, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { escaleraDeLaVista } from "@/lib/hub-programa/resumen-del-programa";
import { ventasDelRangoConValor } from "@/lib/queries/dashboard";
import { parametroDeCohortes } from "@/lib/queries/cohorte-del-hub";
import type { FiltroDeCohorte } from "@/lib/queries/deal-en-ciclo";
import type { FiltrosDeSku } from "@/lib/queries/filtros-de-sku";
import { resumenDeMetrica, type Metrica } from "@/lib/queries/metricas-con-filas";
import { armarVistaDelDashboard } from "@/lib/queries/vista-dashboard";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { ASIGNADA_ANTES_DE_LA_VENTA } from "./helpers/catalogo-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let skuVirtual: string;
let skuUnoAUno: string;
let ownerUserId: string;
let c3: string;

const HOY = "2026-11-20";
const RANGO = { desde: "2026-11-01", hasta: HOY };

beforeAll(async () => ({ db, cerrar, vaciar } = await crearBaseReutilizable()));
afterAll(async () => cerrar());

beforeEach(async () => {
  await vaciar();
  const [programa, ajeno] = await db.insert(programs).values([
    { ...PROGRAMA_DE_PRUEBA, slug: "sku-hub", nombre: "SKU Hub" },
    { ...PROGRAMA_DE_PRUEBA, slug: "sku-hub-ajeno", nombre: "SKU Hub ajeno" },
  ]).returning();
  programId = programa.id;
  [ownerUserId] = (await db.insert(users).values({ email: "sku-hub@retia.test", rol: "closer", closerId: "SKU Hub" }).returning()).map((fila) => fila.id);
  const [cohorte, cohorteAjena] = await insertarCiclosDePrueba(db, [
    { programId, codigo: "C3", metaCupos: 10, fechaInicioVentas: "2026-11-01", fechaCierreVentas: "2026-11-30", fechaInicioClases: "2026-12-01" },
    { programId: ajeno.id, codigo: "C3", metaCupos: 10, fechaInicioVentas: "2026-11-01", fechaCierreVentas: "2026-11-30", fechaInicioClases: "2026-12-01" },
  ]);
  c3 = cohorte.id;
  const filas = await db.insert(skus).values([
    { programId, nombre: "Virtual C3", slug: "virtual-c3", cohortId: cohorte.id, codigo: "VIRTUAL-C3", precioListaUsd: "200", cuentaComoCupo: true },
    { programId, nombre: "Uno a uno C3", slug: "uno-a-uno-c3", cohortId: cohorte.id, codigo: "UNO-C3", precioListaUsd: "100", cuentaComoCupo: true },
    { programId: ajeno.id, nombre: "Solo ajeno", slug: "solo-ajeno", cohortId: cohorteAjena.id, codigo: "AJENO-C3", precioListaUsd: "100" },
  ]).returning();
  skuVirtual = filas[0].id;
  skuUnoAUno = filas[1].id;

  const crearVenta = async (numero: number, lineas: Array<{ skuId: string; valor: string }>, total: string) => {
    const [lead] = await db.insert(leads).values({ programId, emailNormalizado: `sku-${numero}@retia.test`, entrada: "crm" }).returning();
    const [deal] = await db.insert(deals).values({ programId, leadId: lead.id, cohortId: cohorte.id, ownerUserId, etapa: "ganado_parcial", valorVendidoUsd: total }).returning();
    await db.insert(dealEtapaHistorial).values({ dealId: deal.id, a: "ganado_parcial", fecha: new Date(`2026-11-0${numero + 4}T10:00:00-05:00`) });
    await db.insert(dealLineas).values(lineas.map((linea) => ({ dealId: deal.id, programId, skuId: linea.skuId, precioListaUsd: linea.valor, valorVendidoUsd: linea.valor, asignadaEn: ASIGNADA_ANTES_DE_LA_VENTA })));
  };
  await crearVenta(1, [{ skuId: skuVirtual, valor: "200" }, { skuId: skuUnoAUno, valor: "100" }], "300");
  await crearVenta(2, [{ skuId: skuVirtual, valor: "200" }], "200");
}, 60_000);

const alcance = (filtros = {}) => ({ programId, rango: RANGO, ...filtros });
const vista = (filtros = {}) => armarVistaDelDashboard({
  programId, hoy: HOY, preset: "custom", periodo: { preset: "custom", a: RANGO },
  filtroDeCohorte: { parametro: "todas" }, filtrosDeSku: filtros,
}, db);

describe("filtros de SKU del Hub", () => {
  it("cuenta una vez el deal con dos líneas y aparece bajo cada nombre y cada SKU", async () => {
    expect(await ventasDelRangoConValor(alcance(), db)).toHaveLength(2);
    expect(await ventasDelRangoConValor(alcance({ nombreDeSku: "virtual-c3" }), db)).toHaveLength(2);
    expect(await ventasDelRangoConValor(alcance({ nombreDeSku: "uno-a-uno-c3" }), db)).toHaveLength(1);
    expect(await ventasDelRangoConValor(alcance({ skuId: skuVirtual }), db)).toHaveLength(2);
    expect(await ventasDelRangoConValor(alcance({ skuId: skuUnoAUno }), db)).toHaveLength(1);
  });

  it("mantiene coherentes las cifras filtradas del Hub con los deals que casan", async () => {
    const [virtual, uno] = await Promise.all([vista({ nombreDeSku: "virtual-c3" }), vista({ skuId: skuUnoAUno })]);
    expect({ ventas: virtual.embudo.cierres, skus: virtual.dinero.lineas, vendido: virtual.dinero.vendido, recaudado: virtual.dinero.recaudado, porCobrar: virtual.dinero.porCobrar })
      .toEqual({ ventas: 2, skus: 2, vendido: 400, recaudado: 0, porCobrar: 400 });
    expect({ ventas: uno.embudo.cierres, skus: uno.dinero.lineas, vendido: uno.dinero.vendido, recaudado: uno.dinero.recaudado, porCobrar: uno.dinero.porCobrar })
      .toEqual({ ventas: 1, skus: 1, vendido: 100, recaudado: 0, porCobrar: 100 });
  });

  it("sin filtro de SKU: 2 ventas (deals) y 3 SKUs vendidos; el dinero suma las líneas", async () => {
    const todas = await vista();
    expect({ ventas: todas.embudo.cierres, skus: todas.dinero.lineas, vendido: todas.dinero.vendido, porCobrar: todas.dinero.porCobrar })
      .toEqual({ ventas: 2, skus: 3, vendido: 500, porCobrar: 500 });
  });

  // Falla si una lectura del Hub recibe el programa o la cohorte sin el resto del filtro: su cifra sale de todos los SKUs
  // mientras las de al lado, y la lista que abre, son de uno (ADR 0155).
  describe("un solo filtro de cohorte y SKU para cada cifra y su lista", () => {
    let c4: string;
    let dealDeC3YC4: string;

    beforeEach(async () => {
      const [cicloC4, cicloC5] = await insertarCiclosDePrueba(db, [
        { programId, codigo: "C4", metaCupos: 10, fechaInicioVentas: "2026-12-01", fechaCierreVentas: "2026-12-30", fechaInicioClases: "2027-01-10" },
        { programId, codigo: "C5", metaCupos: 10, fechaInicioVentas: "2027-01-11", fechaCierreVentas: "2027-01-30", fechaInicioClases: "2027-02-10" },
      ]);
      c4 = cicloC4.id;
      const [virtualC4, virtualC5] = await db.insert(skus).values([
        { programId, nombre: "Virtual C4", slug: "virtual-c4", cohortId: c4, codigo: "VIRTUAL-C4", precioListaUsd: "1000", cuentaComoCupo: true },
        { programId, nombre: "Virtual C5", slug: "virtual-c5", cohortId: cicloC5.id, codigo: "VIRTUAL-C5", precioListaUsd: "1000", cuentaComoCupo: true },
      ]).returning();
      const crear = async (email: string, etapa: "ganado_parcial" | "atendido", lineas: Array<{ skuId: string; lista: string; valor: string }>) => {
        const [lead] = await db.insert(leads).values({ programId, emailNormalizado: email, entrada: "crm" }).returning();
        const [deal] = await db.insert(deals).values({ programId, leadId: lead.id, ownerUserId, etapa, createdAt: new Date("2026-11-09T10:00:00-05:00") }).returning();
        await db.insert(dealEtapaHistorial).values({ dealId: deal.id, a: etapa, fecha: new Date("2026-11-10T11:00:00-05:00") });
        await db.insert(dealLineas).values(lineas.map((linea) => ({
          dealId: deal.id, programId, skuId: linea.skuId, precioListaUsd: linea.lista, valorVendidoUsd: linea.valor, asignadaEn: ASIGNADA_ANTES_DE_LA_VENTA,
        })));
        return deal.id;
      };
      // Una venta con una línea de cada ciclo y dos deals atendidos, uno de C4 y otro del uno a uno de C3.
      dealDeC3YC4 = await crear("c3-y-c4@retia.test", "ganado_parcial", [
        { skuId: skuVirtual, lista: "200", valor: "200" }, { skuId: virtualC4.id, lista: "1000", valor: "800" },
      ]);
      // Una venta de un ciclo que ningún caso pide: distingue «varias cohortes» de «sin filtro».
      await crear("c5@retia.test", "ganado_parcial", [{ skuId: virtualC5.id, lista: "1000", valor: "1000" }]);
      for (const dealId of [
        await crear("atendido-c4@retia.test", "atendido", [{ skuId: virtualC4.id, lista: "1000", valor: "1000" }]),
        await crear("atendido-uno@retia.test", "atendido", [{ skuId: skuUnoAUno, lista: "100", valor: "100" }]),
      ]) {
        await db.insert(calls).values({ programId, dealId, fechaAgenda: new Date("2026-11-10T10:00:00-05:00"), resultado: "show" });
      }
    });

    it.each([
      ["sin filtro", () => ({}), { citas: 2, sinGrain: 2, abiertos: 2, ventas: 4, escalera: 6 }],
      ["por cohorte", () => ({ cohorteId: c4 }), { citas: 1, sinGrain: 1, abiertos: 1, ventas: 1, escalera: 2 }],
      // Falla si varias cohortes se cruzan en vez de sumarse, o si la venta que está en las dos cuenta dos veces.
      ["por varias cohortes", () => ({ cohorteId: [c3, c4] }), { citas: 2, sinGrain: 2, abiertos: 2, ventas: 3, escalera: 5 }],
      ["por nombre de SKU", () => ({ nombreDeSku: "uno-a-uno-c3" }), { citas: 1, sinGrain: 1, abiertos: 1, ventas: 1, escalera: 2 }],
      ["por SKU", () => ({ skuId: skuVirtual }), { citas: 0, sinGrain: 0, abiertos: 0, ventas: 3, escalera: 3 }],
    ] as const)("%s", async (_caso, filtroDelCaso, esperado) => {
      const filtro: FiltrosDeSku & { cohorteId?: FiltroDeCohorte } = filtroDelCaso();
      const { cohorteId, ...filtrosDeSku } = filtro;
      const ahora = new Date(`${HOY}T12:00:00-05:00`);
      const pantalla = await armarVistaDelDashboard({
        programId, hoy: HOY, ahora, preset: "custom", periodo: { preset: "custom", a: RANGO }, filtroDeCohorte: { parametro: parametroDeCohortes(cohorteId) ?? undefined }, filtrosDeSku,
      }, db);
      const escalera = await escaleraDeLaVista(db, { programa: { id: programId, slug: "sku-hub" }, vista: pantalla, hoy: HOY, origen: "/hub", conEquipo: false });
      expect({
        citas: pantalla.embudo.agendas,
        sinGrain: pantalla.banderas.sinGrain.cantidad,
        abiertos: pantalla.embudoEtapas.abiertos.filter((fila) => fila.etapa === "atendido").reduce((suma, fila) => suma + fila.deals, 0),
        ventas: pantalla.embudo.cierres,
        escalera: escalera.principal.total,
      }).toEqual(esperado);

      const enLista = async (metrica: Metrica, etapa?: "atendido") =>
        (await resumenDeMetrica(metrica, { programId, rango: RANGO, hoy: HOY, ahora, etapa, ...filtro }, db))[0].subtotal.cantidad;
      expect({
        citas: await enLista("agendas"),
        sinGrain: await enLista("atendidos_sin_grain"),
        abiertos: await enLista("etapa_abiertos", "atendido"),
        ventas: await enLista("cierres"),
        escalera: await enLista("escalera"),
      }).toEqual(esperado);
    });

    // Falla si la comisión o el descuento vuelven a sumar el deal entero bajo un filtro: C4 cargaría la comisión de C3.
    it("la comisión y el descuento de una cohorte salen solo de sus líneas", async () => {
      await db.insert(reglasComision).values({ programId, userId: ownerUserId, vigenteDesde: "2026-01-01", porcentaje: "10" });
      const lineas = await db.select().from(dealLineas).where(eq(dealLineas.dealId, dealDeC3YC4));
      await db.insert(abonos).values(lineas.map((linea) => ({
        programId, dealId: dealDeC3YC4, lineaId: linea.id, fecha: "2026-11-12", monto: linea.skuId === skuVirtual ? "200" : "500", moneda: "USD",
      })));
      const pantalla = await armarVistaDelDashboard({
        programId, hoy: HOY, preset: "custom", periodo: { preset: "custom", a: RANGO }, filtroDeCohorte: { parametro: c4 },
      }, db);
      expect(pantalla.comision).toMatchObject({ totalUsd: 50 });
      expect(pantalla.descuento).toEqual({ promedioPct: 0.2, promedioUsd: 200, ventas: 1 });
    });
  });

  it("un slug que solo existe en otro programa no casa ningún deal", async () => {
    expect(await ventasDelRangoConValor(alcance({ nombreDeSku: "solo-ajeno" }), db)).toEqual([]);
  });
});
