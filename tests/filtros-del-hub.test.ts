import { ASIGNADA_ANTES_DE_LA_VENTA, abonoDePrueba, skuVirtualDePrueba } from "./helpers/catalogo-de-prueba";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { dealLineas, deals, dealEtapaHistorial, leads, programs, users } from "@/lib/db/schema";
import { medir } from "@/lib/db/medidor";
import type { Db } from "@/lib/db/tipos";
import {
  armarVistaDelDashboard,
  resolverContextoDeVista,
  resolverContextosDeVista,
  type ContextoDeVista,
  type EntradaDeVista,
} from "@/lib/queries/vista-dashboard";
import { listaDeMetrica, resumenDeMetrica } from "@/lib/queries/metricas-con-filas";
import type { ProgramaVisible } from "@/lib/auth/alcance";
import { filtrosDeTodos } from "@/lib/hub-todos/filtros";
import { cohorteDeLaUrl } from "@/lib/queries/cohorte-del-hub";
import { urlDeLista, vistaDeLista } from "@/lib/queries/vista-metrica";
import { parsearPeriodoUrl, type PeriodoResuelto } from "@/lib/periodo";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { duenoDePrueba } from "./helpers/dueno-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

/**
 * Ticket 377 — los filtros del Hub: Cohorte y Periodo cada uno por su lado.
 * La cohorte filtra por `deals.cohort_id` en SQL, en todos los hechos; el periodo, cada hecho por su ancla.
 */

// La memoria por solicitud se enciende solo en el test de memoria (438): el resto del archivo lee directo, como siempre
// sobre PGlite. En producción la decide `cache` de React; aquí, este interruptor.
const memoria = vi.hoisted(() => ({ encendida: false, mapa: new Map<string, Promise<unknown>>() }));
vi.mock("@/lib/db/por-solicitud", async (importActual) => {
  const real = await importActual<typeof import("@/lib/db/por-solicitud")>();
  return {
    ...real,
    ...real.crearUnaVezPorSolicitud({
      esLaBaseDeLaApp: () => memoria.encendida,
      obtenerMemoria: () => memoria.mapa,
    }),
  };
});

let db: Db;
let cerrar: () => Promise<void>;
let programaA: string;
let otroPrograma: string;
let c1: string;
let c2: string;
let cAjena: string;

const HOY = "2026-09-15";
const SEPTIEMBRE = { desde: "2026-09-01", hasta: "2026-09-30" };
const periodoDe = (rango = SEPTIEMBRE): PeriodoResuelto => ({ preset: "custom", a: rango, b: null });

// Todo el archivo LEE (vistas, listas y resúmenes del Hub no escriben): se siembra una vez en `beforeAll`.
// La cohorte activa se deduce de su ventana y del día de hoy (ADR 0137 punto 5): el reloj fijo (solo `Date`)
// vale desde la siembra, porque `created_at` de los deals lo pone la base con ese reloj.
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-09-15T17:00:00.000Z"));
  ({ db, cerrar } = await crearBaseReutilizable());
  await sembrar();
}, 60_000);
afterAll(async () => {
  vi.useRealTimers();
  await cerrar();
});

async function vender(programId: string, cohortId: string, email: string, dia: string, ownerUserId?: string) {
  const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: new Date(`${dia}T08:00:00-05:00`), programId, emailNormalizado: email }).returning();
  const [deal] = await db.insert(deals).values({
    programId, leadId: lead.id, cohortId, etapa: "ganado_parcial", valorVendidoUsd: "100", ownerUserId: ownerUserId ?? await duenoDePrueba(db, programId),
  }).returning();
  await db.insert(dealEtapaHistorial).values({ dealId: deal.id, a: "ganado_parcial", fecha: new Date(`${dia}T10:00:00-05:00`) });
  await abonoDePrueba(db, { programId, dealId: deal.id, fecha: dia, monto: "50", moneda: "USD" });
  return deal.id;
}

async function sembrar() {
  const [a] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "programa-a", nombre: "Programa A" }).returning();
  const [b] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "otro", nombre: "Otro" }).returning();
  programaA = a.id;
  otroPrograma = b.id;
  const base = { metaCupos: 50 };
  const filas = await insertarCiclosDePrueba(db, [
    { ...base, programId: programaA, codigo: "C2", fechaInicioClases: "2026-10-01", fechaInicioVentas: "2026-09-01", fechaCierreVentas: "2026-09-30" },
    { ...base, programId: programaA, codigo: "C1", fechaInicioClases: "2026-09-01", fechaInicioVentas: "2026-08-03", fechaCierreVentas: "2026-08-31" },
    { ...base, programId: otroPrograma, codigo: "AJENA", fechaInicioClases: "2026-10-05", fechaInicioVentas: "2026-07-01", fechaCierreVentas: "2026-09-30" },
  ]);
  c2 = filas.find((c) => c.codigo === "C2")!.id;
  c1 = filas.find((c) => c.codigo === "C1")!.id;
  cAjena = filas.find((c) => c.codigo === "AJENA")!.id;
  // C2: dos ventas en septiembre y una anterior al inicio de ventas (20-ago). C1: una venta en septiembre.
  await vender(programaA, c2, "c2a@x.co", "2026-09-10");
  await vender(programaA, c2, "c2b@x.co", "2026-09-12");
  await vender(programaA, c2, "c2antes@x.co", "2026-08-20");
  await vender(programaA, c1, "c1a@x.co", "2026-09-05");
  await vender(programaA, c1, "c1b@x.co", "2026-08-10");
  await vender(programaA, c1, "c1c@x.co", "2026-08-11");
  await vender(otroPrograma, cAjena, "ajeno@x.co", "2026-09-06");
}

const vistaCon = (parametro: string | undefined, periodo = periodoDe()) =>
  armarVistaDelDashboard({
    programId: programaA, hoy: HOY, preset: "hoy",
    periodo: { preset: "custom", a: periodo.a },
    filtroDeCohorte: { parametro },
  }, db);

describe("Cohorte y Periodo se cruzan con Y", () => {
  it("con C2 y septiembre, Vendido cuenta las ventas de C2 de ese mes; con C1 solo las suyas", async () => {
    const deC2 = await vistaCon(c2);
    expect(deC2.embudo.cierres).toBe(2);
    expect(deC2.caja).toEqual([{ moneda: "USD", total: 100 }]);
    const deC1 = await vistaCon(c1);
    expect(deC1.embudo.cierres).toBe(1);
    expect(deC1.caja).toEqual([{ moneda: "USD", total: 50 }]);
    // Sin filtro de cohorte (Hoy, Mi espacio): las tres ventas de septiembre.
    const sinFiltro = await armarVistaDelDashboard({ programId: programaA, hoy: HOY, preset: "hoy", periodo: { preset: "custom", a: SEPTIEMBRE } }, db);
    expect(sinFiltro.embudo.cierres).toBe(3);
    // La cifra que arma el Hub y la lista de esa cifra cuentan lo mismo.
    const [lista] = await listaDeMetrica("cierres", { programId: programaA, rango: SEPTIEMBRE, hoy: HOY, cohorteId: c2 }, 1, db);
    expect(lista.filas.length).toBe(deC2.embudo.cierres);
  });

  it.each(["cierres", "caja", "contratado", "deals_creados"] as const)("la cifra de %s y su lista dan lo mismo, en todas sus páginas", async (metrica) => {
    for (const cohorteId of [c2, c1]) {
      const filtros = { programId: programaA, rango: SEPTIEMBRE, hoy: HOY, cohorteId };
      const [resumen] = await resumenDeMetrica(metrica, filtros, db);
      const [pagina1] = await listaDeMetrica(metrica, filtros, 1, db);
      expect(pagina1.filas.length).toBe(resumen.subtotal.cantidad);
    }
    const [deC2] = await resumenDeMetrica(metrica, { programId: programaA, rango: SEPTIEMBRE, hoy: HOY, cohorteId: c2 }, db);
    const [deC1] = await resumenDeMetrica(metrica, { programId: programaA, rango: SEPTIEMBRE, hoy: HOY, cohorteId: c1 }, db);
    const [todas] = await resumenDeMetrica(metrica, { programId: programaA, rango: SEPTIEMBRE, hoy: HOY }, db);
    // Las cohortes se reparten el programa, sin que ninguna venta cuente en las dos.
    expect(deC2.subtotal.cantidad + deC1.subtotal.cantidad).toBe(todas.subtotal.cantidad);
  });

  it("un cruce que no se toca queda vacío, no inventa ventas de otra cohorte", async () => {
    const octubre = { desde: "2026-10-01", hasta: "2026-10-31" };
    const vista = await vistaCon(c2, periodoDe(octubre));
    expect(vista.embudo.cierres).toBe(0);
    expect(vista.caja).toEqual([{ moneda: "USD", total: 0 }]);
  });
});

describe("Todas + Desde el inicio es la historia del programa", () => {
  it("suma todas las ventas del programa y nunca las de otro", async () => {
    const vista = await armarVistaDelDashboard({
      programId: programaA, hoy: HOY, preset: "hoy",
      periodo: parsearPeriodoUrl({ periodo: "desde_el_inicio" }),
      filtroDeCohorte: { parametro: "todas" },
    }, db);
    expect(vista.filtroDeCohorte.elegida).toBeNull();
    expect(vista.periodo.preset).toBe("desde_el_inicio");
    // Lo más temprano del programa A: el inicio de ventas de C1 (3-ago), no el 1-jul del programa ajeno.
    expect(vista.periodo.a).toEqual({ desde: "2026-08-03", hasta: HOY });
    expect(vista.embudo.cierres).toBe(6);
    expect(vista.filtroDeCohorte.ventas).toHaveLength(6);
  });
});

describe("Comparar con la cohorte anterior compara dos cohortes, no dos fechas", () => {
  it("B se consulta con las ventas de la cohorte anterior, no con las de la elegida en otras fechas", async () => {
    const vista = await armarVistaDelDashboard({
      programId: programaA, hoy: HOY, preset: "hoy",
      periodo: parsearPeriodoUrl({ periodo: "desde_el_inicio", comparar: "cohorte" }),
      filtroDeCohorte: { parametro: c2 },
    }, db);
    // A: C2 desde su primera venta (20-ago) hasta hoy. B: la ventana de C1 al mismo hábil, con las ventas de C1.
    expect(vista.periodo.a.desde).toBe("2026-08-20");
    expect(vista.periodo.b?.desde).toBe("2026-08-03");
    expect(vista.filtroDeCohorte.cohorteIdDeB).toBe(c1);
    expect(vista.embudo.cierres).toBe(3);
    expect(vista.anterior?.embudo.cierres).toBe(2);
    expect(vista.anterior?.caja).toEqual([{ moneda: "USD", total: 100 }]);
  });
  // Falla si sin cohorte pedida B queda filtrada por la anterior: compararía todo el programa contra una sola cohorte.
  it("sin cohorte pedida, la anterior solo pone las fechas de B", async () => {
    const vista = await armarVistaDelDashboard({
      programId: programaA, hoy: HOY, preset: "hoy",
      periodo: parsearPeriodoUrl({ periodo: "desde_el_inicio", comparar: "cohorte" }),
      filtroDeCohorte: {},
    }, db);
    expect(vista.periodo.b?.desde).toBe("2026-08-03");
    expect(vista.filtroDeCohorte.cohorteIdDeB).toBeNull();
  });
  // Falla si con varias cohortes las fechas salen de una sola (se cortaría la vida de la más vieja) o si se inventa UNA anterior.
  it("con varias cohortes, Desde el inicio arranca en la más vieja y no hay cohorte anterior", async () => {
    const vista = await armarVistaDelDashboard({
      programId: programaA, hoy: HOY, preset: "hoy",
      periodo: parsearPeriodoUrl({ periodo: "desde_el_inicio", comparar: "cohorte" }),
      filtroDeCohorte: { parametro: `${c2},${c1}` },
    }, db);
    expect(vista.periodo.a.desde).toBe("2026-08-03");
    expect(vista.periodo.b).toBeNull();
    expect(vista.embudo.cierres).toBe(6);
    expect(vista.filtroDeCohorte).toMatchObject({ codigo: "C1 + C2", elegida: { codigo: "C2" } });
  });
  it("una comparación por rango conserva la cohorte del filtro", async () => {
    const vista = await armarVistaDelDashboard({
      programId: programaA, hoy: HOY, preset: "hoy",
      periodo: parsearPeriodoUrl({ periodo: "este_mes", comparar: "2026-08-01_2026-08-31" }),
      filtroDeCohorte: { parametro: c2 },
    }, db);
    expect(vista.filtroDeCohorte.cohorteIdDeB).toBe(c2);
    expect(vista.anterior?.embudo.cierres).toBe(1);
  });
});

describe("enlaces viejos y fronteras", () => {
  it.each([
    [{ periodo: "cohorte_actual" }, "C2"],
    [{ rango: "cohorte" }, "C2"],
    [{ periodo: "cohorte_anterior" }, "C1"],
  ])("el enlace %j abre con la cohorte que pedía y Desde el inicio", async (url, codigo) => {
    const vista = await armarVistaDelDashboard({
      programId: programaA, hoy: HOY, preset: "hoy",
      periodo: parsearPeriodoUrl(url),
      filtroDeCohorte: {},
    }, db);
    expect(vista.filtroDeCohorte.codigo).toBe(codigo);
    expect(vista.periodo.preset).toBe("desde_el_inicio");
  });

  // Falla si el Hub vuelve a abrir filtrado por la cohorte activa: el 9-dic escondió 3 de las 8 citas del día porque sus
  // deals eran de la cohorte anterior (ADR 0155).
  it("sin cohorte pedida no filtra: la activa solo pone las fechas y los objetivos", async () => {
    const vista = await vistaCon(undefined);
    expect(vista.embudo.cierres).toBe(3);
    expect(vista.filtroDeCohorte).toMatchObject({ cohorteId: null, codigo: null, elegida: { codigo: "C2" } });
    expect(vista.filtroDeCohorte.opciones.map((o) => [o.codigo, o.activa])).toEqual(expect.arrayContaining([["C2", true], ["C1", false]]));
  });

  it("una cohorte de otro programa se ignora: el programa es frontera", async () => {
    const vista = await vistaCon(cAjena);
    expect(vista.filtroDeCohorte.cohorteId).toBeNull();
    expect(vista.filtroDeCohorte.opciones.map((o) => o.id)).not.toContain(cAjena);
    expect(vista.embudo.cierres).toBe(3);
  });

  // Falla si el Hub de todos exige a cada programa TODAS las cohortes pedidas, o le pasa a uno la cohorte de otro.
  it("en el Hub de todos, cada programa filtra por las suyas de las pedidas y sale solo el que no tiene ninguna", async () => {
    const programas = [{ id: programaA, slug: "programa-a", nombre: "Programa A" }, { id: otroPrograma, slug: "otro", nombre: "Otro" }] as ProgramaVisible[];
    const filtros = await filtrosDeTodos(db, programas, { cohorte: "C1,AJENA,C2,no-existe" }, { aplica: true });
    expect(new Set(filtros.cohortePorPrograma.get(programaA)!.split(","))).toEqual(new Set([c1, c2]));
    expect(filtros.cohortePorPrograma.get(otroPrograma)).toBe(cAjena);
    const soloDeA = await filtrosDeTodos(db, programas, { cohorte: "C1" }, { aplica: true });
    expect(soloDeA.cohortePorPrograma.get(programaA)).toBe(c1);
    expect(soloDeA.excluidos.map((programa) => programa.id)).toEqual([otroPrograma]);
  });

  it("en una lista, una cohorte ajena no filtra y una propia sí", async () => {
    const base = { programId: programaA, metrica: "cierres" as const, hoy: HOY, pagina: 1, busqueda: { periodo: "custom", a_desde: SEPTIEMBRE.desde, a_hasta: SEPTIEMBRE.hasta, sin_b: "1" } };
    expect((await vistaDeLista({ ...base, cohorteId: cAjena }, db))!.lista.subtotal.cantidad).toBe(3);
    expect((await vistaDeLista({ ...base, cohorteId: c1 }, db))!.lista.subtotal.cantidad).toBe(1);
  });

  it("la URL de una lista lleva la cohorte, y solo valores válidos entran por el borde", () => {
    const periodo = periodoDe();
    const href = urlDeLista({ slug: "programa-a", metrica: "cierres", periodo, origen: "/p/programa-a/hub", cohorteId: c2 });
    expect(new URL(href, "http://x").searchParams.get("cohorte")).toBe(c2);
    expect(new URL(urlDeLista({ slug: "programa-a", metrica: "cierres", periodo, origen: "/p/programa-a/hub" }), "http://x").searchParams.has("cohorte")).toBe(false);
    expect(cohorteDeLaUrl(c2)).toBe(c2);
    // Varias viajan separadas por coma y lo que no es un id se cae sin llevarse a las demás.
    const deVarias = urlDeLista({ slug: "programa-a", metrica: "cierres", periodo, origen: "/p/programa-a/hub", cohorteId: [c1, c2] });
    expect(cohorteDeLaUrl(new URL(deVarias, "http://x").searchParams.get("cohorte"))).toBe(`${c1},${c2}`);
    expect(cohorteDeLaUrl(`${c1},no-es-uuid,${c2}`)).toBe(`${c1},${c2}`);
    expect(cohorteDeLaUrl("todas")).toBe("todas");
    expect(cohorteDeLaUrl("no-es-uuid")).toBeUndefined();
    expect(cohorteDeLaUrl(["todas", "todas"])).toBeUndefined();
  });
});

describe("los contextos de varios programas se resuelven juntos (438)", () => {
  let entradas: EntradaDeVista[];
  let a1: string;
  let b1: string;

  // Tres programas propios, aparte de la siembra de arriba: uno sin cohortes, uno con activa, anterior y una por
  // definir (sin inicio de clases), y uno con activa. Un deal multi SKU, uno anulado y una venta de hoy.
  beforeAll(async () => {
    const [sinCohortes, ciclos, activa] = await db.insert(programs).values([
      { ...PROGRAMA_DE_PRUEBA, slug: "conjunto-sin-cohortes", nombre: "Sin cohortes" },
      { ...PROGRAMA_DE_PRUEBA, slug: "conjunto-ciclos", nombre: "Ciclos" },
      { ...PROGRAMA_DE_PRUEBA, slug: "conjunto-activa", nombre: "Activa" },
    ]).returning();
    const filas = await insertarCiclosDePrueba(db, [
      { programId: ciclos.id, codigo: "A1", metaCupos: 10, fechaInicioClases: "2026-08-01", fechaInicioVentas: "2026-07-01", fechaCierreVentas: "2026-07-31" },
      { programId: ciclos.id, codigo: "A2", metaCupos: 10, fechaInicioClases: "2026-10-01", fechaInicioVentas: "2026-08-01", fechaCierreVentas: "2026-09-30" },
      // Por definir: sin inicio de clases nunca es la anterior, aunque tenga ventana.
      { programId: ciclos.id, codigo: "A3", metaCupos: 10, fechaInicioVentas: "2026-11-01", fechaCierreVentas: "2026-11-30" },
      { programId: activa.id, codigo: "B1", metaCupos: 10, fechaInicioClases: "2026-10-05", fechaInicioVentas: "2026-09-01", fechaCierreVentas: "2026-09-30" },
    ]);
    const id = (codigo: string) => filas.find((c) => c.codigo === codigo)!.id;
    a1 = id("A1");
    const a2 = id("A2");
    b1 = id("B1");
    const [skuA1, skuA2, skuB1] = await Promise.all([a1, a2, b1].map((cohorte) => skuVirtualDePrueba(db, cohorte)));
    const [ana] = await db.insert(users).values({ email: "ana-conjunto@retia.test", rol: "closer", closerId: "Ana conjunto" }).returning();

    let secuencia = 0;
    const venta = async (programId: string, cohortId: string | null, dia: string, skuIds: string[], extra: Partial<typeof deals.$inferInsert> = {}) => {
      const [lead] = await db.insert(leads).values({ programId, fechaPrimeraAplicacion: new Date(`${dia}T08:00:00-05:00`), emailNormalizado: `conjunto-${++secuencia}@x.co` }).returning();
      const [deal] = await db.insert(deals).values({
        programId, leadId: lead.id, cohortId, etapa: "ganado_parcial", valorVendidoUsd: "100", ownerUserId: await duenoDePrueba(db, programId), ...extra,
      }).returning();
      await db.insert(dealEtapaHistorial).values({ dealId: deal.id, a: "ganado_parcial", fecha: new Date(`${dia}T10:00:00-05:00`) });
      if (skuIds.length > 0) {
        await db.insert(dealLineas).values(skuIds.map((skuId) => ({ dealId: deal.id, programId, skuId, precioListaUsd: "100", valorVendidoUsd: "100", asignadaEn: ASIGNADA_ANTES_DE_LA_VENTA })));
      }
    };
    // El primer envío del programa sin cohortes es anterior a su primera venta: "Desde el inicio" arranca en él.
    await db.insert(leads).values({ programId: sinCohortes.id, fechaPrimeraAplicacion: new Date("2026-06-10T08:00:00-05:00"), emailNormalizado: "conjunto-envio@x.co" });
    await venta(sinCohortes.id, null, "2026-07-10", []);
    // Multi SKU: cohorte derivada A1 y una línea de A2, así que es venta de las dos.
    await venta(ciclos.id, a1, "2026-08-20", [skuA1.id, skuA2.id]);
    await venta(ciclos.id, a2, "2026-09-10", [skuA2.id], { ownerUserId: ana.id });
    const dueno = await duenoDePrueba(db, ciclos.id);
    await venta(ciclos.id, a2, "2026-09-11", [skuA2.id], { anuladoEn: new Date(), anuladoPor: dueno, motivoAnulacion: "error" });
    await venta(activa.id, b1, "2026-09-05", [skuB1.id]);
    await venta(activa.id, b1, HOY, [skuB1.id]);

    entradas = [
      { programId: sinCohortes.id, hoy: HOY, preset: "hoy", periodo: parsearPeriodoUrl({ periodo: "desde_el_inicio" }), filtroDeCohorte: { parametro: "todas" } },
      {
        programId: ciclos.id, hoy: HOY, preset: "hoy", claveCloser: ana.id,
        periodo: parsearPeriodoUrl({ periodo: "desde_el_inicio", comparar: "cohorte" }), filtroDeCohorte: { parametro: a2 },
      },
      // Sin filtro de cohorte y con otro `hoy`: la activa se lee con el suyo.
      { programId: activa.id, hoy: "2026-09-14", preset: "hoy", periodo: { preset: "este_mes" } },
      // Una cohorte de OTRO programa: se ignora y rige la activa de este.
      { programId: activa.id, hoy: HOY, preset: "hoy", periodo: { preset: "este_mes" }, filtroDeCohorte: { parametro: a2 } },
    ];
  }, 60_000);

  /** Todo menos `closers` (perezoso), con las ventas en un orden fijo: la consulta no ordena y el orden no es contrato. */
  const comparable = (contexto: ContextoDeVista) => ({
    ...contexto,
    closers: undefined,
    filtroDeCohorte: { ...contexto.filtroDeCohorte, ventas: [...contexto.filtroDeCohorte.ventas].sort((a, b) => a.dealId.localeCompare(b.dealId)) },
  });

  // Falla si el reparto en memoria de una lectura por conjunto no da lo mismo que su versión de uno: una venta cae en
  // otro pedido o programa, el deal multi SKU se pierde de una cohorte, cuenta el anulado, la activa se lee con otro
  // `hoy`, la anterior sale de otra fila o la cohorte ajena se cuela.
  it("cada contexto es el que resuelve su programa solo", async () => {
    const juntos = await resolverContextosDeVista(entradas, db);
    const solos = await Promise.all(entradas.map((entrada) => resolverContextoDeVista(entrada, db)));
    expect(juntos.map(comparable)).toEqual(solos.map(comparable));

    // La siembra distingue cada caso: si no, la paridad compararía dos vacíos.
    const [sinCohortes, ciclos, activaAyer, conAjena] = juntos;
    expect({
      inicioSinCohortes: sinCohortes.periodo.a.desde,
      ventasDelFiltro: ciclos.filtroDeCohorte.ventas.length,
      vendidos: ciclos.cohorte?.vendidos,
      delCloser: ciclos.cohorte?.vendidosDelCloser,
      cohorteDeB: ciclos.filtroDeCohorte.cohorteIdDeB,
      vendidosAyer: activaAyer.cohorte?.vendidos,
      elegidaConAjena: conAjena.filtroDeCohorte.elegida?.id,
      vendidosHoy: conAjena.cohorte?.vendidos,
    }).toEqual({
      inicioSinCohortes: "2026-06-10",
      ventasDelFiltro: 2,
      vendidos: 2,
      delCloser: 1,
      cohorteDeB: a1,
      vendidosAyer: 1,
      elegidaConAjena: b1,
      vendidosHoy: 2,
    });
  });

  // Falla si una hoja por conjunto recuerda su lectura con otra clave que su versión de uno: la página de un programa
  // (o el MCP) en la misma solicitud volvería a leer lo que el Hub de todos ya leyó.
  it("tras resolverlos juntos, ningún programa suelto vuelve a la base", async () => {
    memoria.mapa = new Map();
    memoria.encendida = true;
    try {
      await resolverContextosDeVista(entradas, db);
      const { costo } = await medir("/hub", () => Promise.all(entradas.map((entrada) => resolverContextoDeVista(entrada, db))));
      expect(costo.consultas).toBe(0);
    } finally {
      memoria.encendida = false;
    }
  });
});
