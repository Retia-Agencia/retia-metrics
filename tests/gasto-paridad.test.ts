import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cuentasPublicitarias, deals, dealEtapaHistorial, gastoPauta, leads, pautaObjetos, programs, sources, submissions, tasasCambio } from "@/lib/db/schema";
import { medir } from "@/lib/db/medidor";
import type { Db } from "@/lib/db/tipos";
import { coberturaDeGasto, coberturaDeGastoDeRangos } from "@/lib/pauta/cobertura-de-gasto";
import { EVENTO_AGENDA_META } from "@/lib/pauta/meta-api";
import { gastoConvertido, gastoConvertidoDeRangos } from "@/lib/queries/hechos/gasto";
import { cargarRoasDePauta } from "@/lib/queries/roas-de-pauta";
import { costoPorAgendaDeVentana, costoPorAgendaDeVentanas, type PedidoDeCostoPorAgenda } from "@/lib/semaforo/costo-por-agenda";
import { tasasDelRango, tasasDeRangos } from "@/lib/trm/consultar";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { abrirSolicitud } from "./helpers/memoria-por-solicitud";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { duenoDePrueba } from "./helpers/dueno-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";

// La memoria por solicitud ACTIVA, como en un render: así se prueba que lo leído por conjunto queda recordado. Cada
// lectura "sola" abre su propia solicitud (`abrirSolicitud`), o la paridad compararía la memoria contra sí misma.
vi.mock("@/lib/db/por-solicitud", async (importActual) =>
  (await import("./helpers/memoria-por-solicitud")).moduloConMemoria(importActual));

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;

beforeAll(async () => ({ db, cerrar, vaciar } = await crearBaseReutilizable()));
beforeEach(async () => {
  abrirSolicitud();
  await vaciar();
});
afterAll(async () => cerrar());

describe("paridad del gasto", () => {
  it("ROAS y semáforo comparten conversión y el costo expone la ventana incompleta", async () => {
    const [programa] = await db.insert(programs).values({
      ...PROGRAMA_DE_PRUEBA, slug: "gasto-paridad", nombre: "Paridad",
    }).returning();
    const [fuente] = await db.insert(sources).values({ programId: programa.id, nombre: "Formulario" }).returning();
    const [lead] = await db.insert(leads).values({
      fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA,
      programId: programa.id, emailNormalizado: "paridad@test.co", nombre: "Paridad",
    }).returning();
    const [envio] = await db.insert(submissions).values({
      sourceId: fuente.id, leadId: lead.id, token: "paridad", esParcial: false,
      fechaEnvio: new Date("2026-10-02T10:00:00-05:00"), utmSource: "facebook", utmMedium: "cpc",
    }).returning();
    const [deal] = await db.insert(deals).values({
      programId: programa.id, leadId: lead.id, submissionOrigenId: envio.id,
      ownerUserId: await duenoDePrueba(db, programa.id),
      etapa: "ganado_completo", valorVendidoUsd: "300",
    }).returning();
    await db.insert(dealEtapaHistorial).values({
      dealId: deal.id, a: "ganado_completo", fecha: new Date("2026-10-02T12:00:00-05:00"),
    });
    await db.insert(tasasCambio).values({
      vigenteDesde: "2026-10-02", vigenteHasta: "2026-10-02", pesosPorDolar: "4000", fuente: "prueba",
    });
    await db.insert(gastoPauta).values([
      { programId: programa.id, fecha: "2026-10-02", monto: "400000", moneda: "COP", origen: "manual", area: "paid", agendasMeta: 2 },
      { programId: programa.id, fecha: "2026-10-02", monto: "25", moneda: "USD", origen: "manual", area: "paid", agendasMeta: 1 },
    ]);

    const [roas, semaforo, incompleto] = await Promise.all([
      cargarRoasDePauta(db, programa.id, { desde: "2026-10-02", hasta: "2026-10-02" }, "2026-10-02"),
      costoPorAgendaDeVentana(db, { programId: programa.id, desde: "2026-10-02", hasta: "2026-10-02" }),
      costoPorAgendaDeVentana(db, { programId: programa.id, desde: "2026-10-01", hasta: "2026-10-02" }),
    ]);

    expect(semaforo.gastoTotal / 4000).toBe(roas.total.gastoUsd);
    expect(incompleto.costo).toBeNull();
    expect(incompleto.costoCobertura.faltan).toBeGreaterThan(0);
  });
});

/**
 * 438: el gasto de todas las columnas de la tabla de Pauta se lee por conjunto. Dos programas con rangos que se
 * solapan (total y semanas), uno sin datos, un tercero que no se pide, gasto que no es paid y días sin TRM: cada
 * pedido debe dar lo mismo leído en el conjunto que leído solo.
 */
describe("gasto por conjunto", () => {
  async function sembrar() {
    const [a, b, ajeno, vacio] = await db.insert(programs).values([
      { ...PROGRAMA_DE_PRUEBA, slug: "conjunto-a", nombre: "A" },
      { ...PROGRAMA_DE_PRUEBA, slug: "conjunto-b", nombre: "B" },
      { ...PROGRAMA_DE_PRUEBA, slug: "conjunto-ajeno", nombre: "Ajeno" },
      { ...PROGRAMA_DE_PRUEBA, slug: "conjunto-vacio", nombre: "Vacío" },
    ]).returning();
    const [cuenta] = await db.insert(cuentasPublicitarias).values({
      programId: a.id, idMeta: "cuenta-a", nombre: "Cuenta A", moneda: "COP", zonaHoraria: "America/Bogota",
    }).returning();
    const [anuncio] = await db.insert(pautaObjetos).values({
      programId: a.id, cuentaId: cuenta.id, idMeta: "anuncio-a", nivel: "anuncio", padreIdMeta: "conjunto-a", nombre: "Anuncio A", estado: "ACTIVE",
    }).returning();
    // Una publicación anterior a todo y un hueco sin TRM el 13 y el 14 de octubre.
    await db.insert(tasasCambio).values([
      { vigenteDesde: "2026-09-25", vigenteHasta: "2026-09-30", pesosPorDolar: "3900", fuente: "prueba" },
      { vigenteDesde: "2026-10-01", vigenteHasta: "2026-10-05", pesosPorDolar: "4000", fuente: "prueba" },
      { vigenteDesde: "2026-10-06", vigenteHasta: "2026-10-12", pesosPorDolar: "4100", fuente: "prueba" },
      { vigenteDesde: "2026-10-15", vigenteHasta: "2026-10-31", pesosPorDolar: "4200", fuente: "prueba" },
    ]);
    const manual = (programId: string, fecha: string, monto: string, moneda: "COP" | "USD", area: "paid" | "organico" = "paid") =>
      ({ programId, fecha, monto, moneda, origen: "manual" as const, area });
    await db.insert(gastoPauta).values([
      manual(a.id, "2026-10-02", "400000", "COP"),
      manual(a.id, "2026-10-02", "25", "USD"),
      manual(a.id, "2026-10-13", "50000", "COP"),
      manual(a.id, "2026-10-14", "80000", "COP", "organico"),
      { programId: a.id, fecha: "2026-10-07", monto: "205000", moneda: "COP", origen: "meta_api" as const, pautaObjetoId: anuncio.id },
      manual(b.id, "2026-10-05", "50", "USD"),
      manual(b.id, "2026-10-20", "126000", "COP"),
      manual(ajeno.id, "2026-09-28", "10", "USD"),
      manual(ajeno.id, "2026-10-02", "999999", "COP"),
    ]);
    // 1-oct-2026 es jueves: el total de A y sus tres semanas, B con dos rangos solapados, y el programa sin datos.
    return [
      { programId: a.id, rango: { desde: "2026-10-01", hasta: "2026-10-15" } },
      { programId: a.id, rango: { desde: "2026-10-01", hasta: "2026-10-04" } },
      { programId: a.id, rango: { desde: "2026-10-05", hasta: "2026-10-11" } },
      { programId: a.id, rango: { desde: "2026-10-12", hasta: "2026-10-15" } },
      { programId: b.id, rango: { desde: "2026-10-04", hasta: "2026-10-25" } },
      { programId: b.id, rango: { desde: "2026-10-18", hasta: "2026-10-25" } },
      { programId: vacio.id, rango: { desde: "2026-10-01", hasta: "2026-10-31" } },
    ];
  }

  it("el gasto convertido de cada pedido es el mismo leído por conjunto que solo", async () => {
    // Falla si gastoConvertidoDeRangos reparte mal los crudos: un pedido toma filas de otro programa o de otro rango del
    // mismo programa, y la tabla de Pauta o el ROAS muestran un gasto que no es el de esa columna.
    const pedidos = await sembrar();
    const conjunto = await gastoConvertidoDeRangos(db, pedidos);
    const sueltos = [];
    for (const pedido of pedidos) {
      abrirSolicitud();
      sueltos.push(await gastoConvertido(db, pedido.programId, pedido.rango));
    }
    expect(conjunto).toEqual(sueltos);
    // El ancla: ni el programa ajeno ni el gasto orgánico entran; el día sin TRM queda en 0 y se informa.
    expect(conjunto.map((vista) => vista.totalUsd)).toEqual([175, 125, 50, 0, 80, 30, 0]);
    expect(conjunto[0].diasSinTrm).toEqual(["2026-10-13"]);
  });

  it("la cobertura de cada pedido es la misma leída por conjunto que sola", async () => {
    // Falla si coberturaDeGastoDeRangos cruza programas en los extremos o en los días con fila: el costo por agenda y
    // la inversión dirían "cubierto" o "sin gasto" sobre días que ese programa no tiene.
    const pedidos = await sembrar();
    const conjunto = await coberturaDeGastoDeRangos(db, pedidos);
    const sueltas = [];
    for (const pedido of pedidos) {
      abrirSolicitud();
      sueltas.push(await coberturaDeGasto(db, pedido.programId, pedido.rango));
    }
    expect(conjunto).toEqual(sueltas);
    expect(conjunto[0]).toMatchObject({ primerDia: "2026-10-02", ultimoDia: "2026-10-13" });
    expect(conjunto[0].diasSinFila).toHaveLength(12);
    expect(conjunto[6]).toMatchObject({ primerDia: null, ultimoDia: null });
  });

  it("la TRM de cada rango es la misma leída por conjunto que sola", async () => {
    // Falla si tasasDeRangos calcula un rango con publicaciones de la unión que no le tocan: un día sin TRM saldría
    // con la tasa de otro tramo y la inversión se convertiría con un valor que no estaba vigente.
    const rangos = [...(await sembrar()).map((pedido) => pedido.rango), { desde: "2026-09-28", hasta: "2026-10-02" }, { desde: "2026-10-13", hasta: "2026-10-14" }];
    const conjunto = await tasasDeRangos(db, rangos);
    const sueltas = [];
    for (const rango of rangos) {
      abrirSolicitud();
      sueltas.push(await tasasDelRango(db, rango.desde, rango.hasta));
    }
    expect(conjunto).toEqual(sueltas);
    expect(conjunto[0].faltantes).toEqual(["2026-10-13", "2026-10-14"]);
    expect(conjunto.at(-1)).toMatchObject({ faltantes: ["2026-10-13", "2026-10-14"], etiqueta: null });
  });
});

/**
 * 438: el costo por agenda de todas las columnas y programas se lee por conjunto. Dos programas con ventanas que se
 * solapan (total y semanas), uno sin gasto, un tercero que no se pide, gasto que no es paid, un día sin TRM, campañas de
 * agenda y de lanzamiento y un corte por campaña: cada pedido debe dar lo mismo leído en el conjunto que leído solo.
 */
describe("costo por agenda por conjunto", () => {
  async function sembrarCostos(): Promise<Array<PedidoDeCostoPorAgenda & { agendasCrm: number }>> {
    const [a, b, ajeno, vacio] = await db.insert(programs).values([
      { ...PROGRAMA_DE_PRUEBA, slug: "costo-a", nombre: "A" },
      { ...PROGRAMA_DE_PRUEBA, slug: "costo-b", nombre: "B" },
      { ...PROGRAMA_DE_PRUEBA, slug: "costo-ajeno", nombre: "Ajeno" },
      { ...PROGRAMA_DE_PRUEBA, slug: "costo-vacio", nombre: "Vacío" },
    ]).returning();
    // Campaña, conjunto y anuncio: el gasto cuelga del anuncio y el costo lo agrupa por su campaña.
    const anuncio = async (programId: string, clave: string, proposito: "agenda" | "lanzamiento", eventoOptimizacion: string | null = null) => {
      const [cuenta] = await db.insert(cuentasPublicitarias).values({
        programId, idMeta: `cuenta-${clave}`, nombre: `Cuenta ${clave}`, moneda: "COP", zonaHoraria: "America/Bogota",
      }).returning();
      const objeto = { programId, cuentaId: cuenta.id, estado: "ACTIVE" };
      await db.insert(pautaObjetos).values([
        { ...objeto, idMeta: `camp-${clave}`, nivel: "campana", nombre: `Campaña ${clave}`, proposito },
        { ...objeto, idMeta: `set-${clave}`, nivel: "conjunto", padreIdMeta: `camp-${clave}`, nombre: `Set ${clave}`, eventoOptimizacion },
      ]);
      const [ad] = await db.insert(pautaObjetos).values({
        ...objeto, idMeta: `ad-${clave}`, nivel: "anuncio", padreIdMeta: `set-${clave}`, nombre: `Ad ${clave}`,
      }).returning();
      return ad.id;
    };
    const agendaA = await anuncio(a.id, "agenda-a", "agenda");
    const lanzamientoA = await anuncio(a.id, "lanzamiento-a", "lanzamiento");
    // B nunca reporta agendas de Meta, pero su conjunto optimiza para agenda: mide agendas, así que da 0 y no nulo.
    const agendaB = await anuncio(b.id, "agenda-b", "agenda", EVENTO_AGENDA_META);
    const agendaAjeno = await anuncio(ajeno.id, "agenda-ajeno", "agenda");
    // Un hueco sin TRM el 13 y el 14 de octubre.
    await db.insert(tasasCambio).values([
      { vigenteDesde: "2026-10-01", vigenteHasta: "2026-10-05", pesosPorDolar: "4000", fuente: "prueba" },
      { vigenteDesde: "2026-10-06", vigenteHasta: "2026-10-12", pesosPorDolar: "4100", fuente: "prueba" },
      { vigenteDesde: "2026-10-15", vigenteHasta: "2026-10-31", pesosPorDolar: "4200", fuente: "prueba" },
    ]);
    const meta = (programId: string, pautaObjetoId: string, fecha: string, monto: string, moneda: "COP" | "USD", metricas = {}) =>
      ({ programId, pautaObjetoId, fecha, monto, moneda, origen: "meta_api" as const, ...metricas });
    const manual = (programId: string, fecha: string, monto: string, moneda: "COP" | "USD", area: "paid" | "organico" | "referidos") =>
      ({ programId, fecha, monto, moneda, origen: "manual" as const, area });
    await db.insert(gastoPauta).values([
      meta(a.id, agendaA, "2026-10-02", "300000", "COP", { agendasMeta: 2 }),
      meta(a.id, lanzamientoA, "2026-10-02", "20", "USD", { registrosMeta: 5 }),
      meta(a.id, agendaA, "2026-10-07", "30", "USD", { agendasMeta: 1 }),
      meta(a.id, agendaA, "2026-10-13", "10", "USD", { agendasMeta: 0 }),
      manual(a.id, "2026-10-13", "50000", "COP", "paid"),
      manual(a.id, "2026-10-14", "80000", "COP", "organico"),
      meta(b.id, agendaB, "2026-10-05", "50", "USD"),
      meta(b.id, agendaB, "2026-10-20", "126000", "COP"),
      manual(b.id, "2026-10-20", "1000", "COP", "referidos"),
      meta(ajeno.id, agendaAjeno, "2026-10-02", "999999", "COP", { agendasMeta: 7 }),
      manual(ajeno.id, "2026-10-07", "10", "USD", "paid"),
    ]);
    // 1-oct-2026 es jueves: el total de A y sus tres semanas, B con dos ventanas solapadas, el programa sin gasto y un
    // corte por la campaña de agenda de A. Las agendas las trae quien pinta la celda, como en la tabla de Pauta.
    return [
      { programId: a.id, desde: "2026-10-01", hasta: "2026-10-15", agendasCrm: 4 },
      { programId: a.id, desde: "2026-10-01", hasta: "2026-10-04", agendasCrm: 1 },
      { programId: a.id, desde: "2026-10-05", hasta: "2026-10-11", agendasCrm: 2 },
      { programId: a.id, desde: "2026-10-12", hasta: "2026-10-15", agendasCrm: 1 },
      { programId: b.id, desde: "2026-10-04", hasta: "2026-10-25", agendasCrm: 2 },
      { programId: b.id, desde: "2026-10-18", hasta: "2026-10-25", agendasCrm: 0 },
      { programId: vacio.id, desde: "2026-10-01", hasta: "2026-10-31", agendasCrm: 0 },
      { programId: a.id, desde: "2026-10-01", hasta: "2026-10-15", corte: { nivel: "campana", id: "camp-agenda-a" }, agendasCrm: 3 },
    ];
  }

  it("el costo de cada pedido es el mismo leído por conjunto que solo", async () => {
    // Falla si costoPorAgendaDeVentanas reparte mal el gasto, el árbol, la TRM o la cobertura entre pedidos: una columna
    // de la tabla de Pauta tomaría gasto de otro programa o de otra semana y su costo por agenda no sería el de esa ventana.
    const pedidos = await sembrarCostos();
    const conjunto = await costoPorAgendaDeVentanas(db, pedidos);
    const sueltos = [];
    for (const pedido of pedidos) {
      abrirSolicitud();
      sueltos.push(await costoPorAgendaDeVentana(db, pedido));
    }
    expect(conjunto).toEqual(sueltos);
    // El ancla: ni el programa ajeno ni el gasto orgánico entran; la fila en USD del día sin TRM no suma y se avisa.
    expect(conjunto[0]).toMatchObject({ gasto: 473000, gastoTotal: 553000, agendasMeta: 3, lanzamiento: { gasto: 80000, registrosMeta: 5 } });
    expect(conjunto[0].notas).toEqual([{ tipo: "problema", texto: "Sin TRM del 2026-10-13: 1 filas en USD no se sumaron." }]);
    expect(conjunto[4]).toMatchObject({ gasto: 326000, gastoTotal: 326000, agendasMeta: 0 });
    expect(conjunto[6]).toMatchObject({ gasto: 0, gastoTotal: 0, agendasMeta: null, agendasCrm: 0 });
    expect(conjunto[7]).toMatchObject({ gasto: 423000, gastoTotal: 423000 });
  });

  it("deja cada lectura en la memoria: una columna pedida sola después no vuelve a la base", async () => {
    // Falla si costoPorAgendaDeVentanas recuerda el gasto, el árbol, si el programa mide agendas, la cobertura o la TRM
    // con una clave distinta de la de su versión de uno: quien pida una columna suelta después volvería a leer la base.
    const pedidos = await sembrarCostos();
    const conjunto = await costoPorAgendaDeVentanas(db, pedidos);
    const { valor, costo } = await medir("/hub", () => costoPorAgendaDeVentana(db, pedidos[4]));
    expect(costo.consultas).toBe(0);
    expect(valor).toEqual(conjunto[4]);
  });
});
