import { abonoDePrueba } from "./helpers/catalogo-de-prueba";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import {
  calls,
  dealLineas,
  dealEtapaHistorial,
  deals,
  leads,
  programs,
  sources,
  submissions,
  skus,
  users,
} from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import * as agenda from "@/lib/queries/hechos/agenda";
import * as cita from "@/lib/queries/hechos/cita";
import * as envio from "@/lib/queries/hechos/envio";
import * as venta from "@/lib/queries/hechos/venta";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

const RANGO = { desde: "2026-09-01", hasta: "2026-09-30" };

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let otroProgramId: string;
let ownerId: string;

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => {
  await vaciar();
  const programas = await db.insert(programs).values([
    { ...PROGRAMA_DE_PRUEBA, slug: "hechos", nombre: "Hechos" },
    { ...PROGRAMA_DE_PRUEBA, slug: "hechos-otro", nombre: "Otro" },
  ]).returning();
  [programId, otroProgramId] = programas.map((programa) => programa.id);
  ownerId = await db.insert(users).values({ email: "hechos@retia.test", rol: "closer" })
    .returning().then(([usuario]) => usuario.id);

  const fuentes = await db.insert(sources).values([
    { programId, nombre: "Formulario A" },
    { programId: otroProgramId, nombre: "Formulario B" },
  ]).returning();

  const crearOrigen = async (
    programa: string,
    fuente: string,
    indice: number,
    utm: [string | null, string | null, string | null],
  ) => {
    const lead = await db.insert(leads).values({
      fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA,
      programId: programa,
      emailNormalizado: `hecho-${programa}-${indice}@test.co`,
    }).returning().then(([fila]) => fila);
    const [source, medium, campaign] = utm;
    const submission = await db.insert(submissions).values({
      leadId: lead.id,
      sourceId: fuente,
      token: `token-${programa}-${indice}`,
      fechaEnvio: new Date(`2026-09-${10 + indice}T10:00:00-05:00`),
      utmSource: source,
      utmMedium: medium,
      utmCampaign: campaign,
    }).returning().then(([fila]) => fila);
    return { lead, submission };
  };

  const uno = await crearOrigen(programId, fuentes[0].id, 1, ["facebook rosario", "cpc", "campana-a"]);
  const dos = await crearOrigen(programId, fuentes[0].id, 2, [null, null, null]);
  await crearOrigen(otroProgramId, fuentes[1].id, 3, ["facebook", "cpc", "ajena"]);
  await db.insert(submissions).values({
    leadId: uno.lead.id,
    sourceId: fuentes[0].id,
    token: "parcial",
    esParcial: true,
    fechaEnvio: new Date("2026-09-13T10:00:00-05:00"),
  });

  const filasDeal = await db.insert(deals).values([
    {
      leadId: uno.lead.id,
      programId,
      submissionOrigenId: uno.submission.id,
      ownerUserId: ownerId,
      etapa: "ganado_parcial",
    },
    {
      leadId: dos.lead.id,
      programId,
      submissionOrigenId: dos.submission.id,
      ownerUserId: ownerId,
      etapa: "ganado_parcial",
    },
  ]).returning();
  const ajeno = await db.select().from(leads).where((await import("drizzle-orm")).eq(leads.programId, otroProgramId)).then((filas) => filas[0]);
  const envioAjeno = await db.select().from(submissions).where((await import("drizzle-orm")).eq(submissions.leadId, ajeno.id)).then((filas) => filas[0]);
  const dealAjeno = await db.insert(deals).values({
    leadId: ajeno.id,
    programId: otroProgramId,
    submissionOrigenId: envioAjeno.id,
    ownerUserId: ownerId,
    etapa: "ganado_parcial",
  }).returning().then(([fila]) => fila);

  await db.insert(dealEtapaHistorial).values([
    { dealId: filasDeal[0].id, de: "compromiso_verbal", a: "ganado_parcial", fecha: new Date("2026-09-15T10:00:00-05:00") },
    { dealId: filasDeal[1].id, de: "compromiso_verbal", a: "ganado_parcial", fecha: new Date("2026-09-16T10:00:00-05:00") },
    { dealId: dealAjeno.id, de: "compromiso_verbal", a: "ganado_parcial", fecha: new Date("2026-09-15T10:00:00-05:00") },
  ]);

  await db.insert(calls).values([
    { dealId: filasDeal[0].id, programId, fechaAgenda: new Date("2026-09-17T10:00:00-05:00"), resultado: "show", createdAt: new Date("2026-09-10T23:30:00-05:00") },
    { dealId: filasDeal[1].id, programId, fechaAgenda: new Date("2026-09-18T10:00:00-05:00"), resultado: "agendada", createdAt: new Date("2026-09-11T10:00:00-05:00") },
    { dealId: filasDeal[0].id, programId, fechaAgenda: new Date("2026-09-19T10:00:00-05:00"), resultado: "show", createdAt: new Date("2026-09-12T10:00:00-05:00"), anuladoEn: new Date(), anuladoPor: ownerId, motivoAnulacion: "error" },
    { dealId: dealAjeno.id, programId: otroProgramId, fechaAgenda: new Date("2026-09-17T10:00:00-05:00"), resultado: "show", createdAt: new Date("2026-09-10T10:00:00-05:00") },
  ]);

  await abonoDePrueba(db, [
    { dealId: filasDeal[0].id, programId, fecha: "2026-09-20", monto: "100", moneda: "USD" },
    { dealId: filasDeal[1].id, programId, fecha: "2026-09-21", monto: "200", moneda: "USD" },
    { dealId: filasDeal[0].id, programId, fecha: "2026-09-22", monto: "999", moneda: "USD", anuladoEn: new Date(), anuladoPor: ownerId, motivoAnulacion: "error" },
    { dealId: dealAjeno.id, programId: otroProgramId, fecha: "2026-09-20", monto: "999", moneda: "USD" },
  ]);
}, 60_000);

afterAll(async () => cerrar());

describe("capa de hechos", () => {
  it("envio: agrupar y listar comparten universo, filtros, orden y pagina", async () => {
    const grupos = await envio.agrupar(db, {
      universo: "completos_y_parciales",
      programId,
      rango: RANGO,
      agruparPor: ["dia", "area", "canal"],
      orden: { campo: "dia", sentido: "desc" },
    });
    const p1 = await envio.listar(db, { universo: "completos_y_parciales", programId, rango: RANGO, pagina: { numero: 1, tamano: 1 }, orden: { campo: "dia", sentido: "asc" } });
    const p2 = await envio.listar(db, { universo: "completos_y_parciales", programId, rango: RANGO, pagina: { numero: 2, tamano: 1 }, orden: { campo: "dia", sentido: "asc" } });
    expect(grupos.reduce((n, fila) => n + fila.envios, 0)).toBe(p1.total);
    expect([...p1.filas, ...p2.filas]).toHaveLength(2);
    expect(p1.filas[0].dia < p2.filas[0].dia).toBe(true);
    const pagados = await envio.listar(db, { universo: "completos_y_parciales", programId, rango: RANGO, filtros: { area: ["paid"] }, pagina: { limite: 10, offset: 0 } });
    expect(pagados.total).toBe(1);
    const sinCampana = await envio.listar(db, { universo: "completos_y_parciales", programId, rango: RANGO, filtros: { campana: [null] }, pagina: { limite: 10, offset: 0 } });
    // 2 y no 1 desde el 429: el parcial de `uno` nunca se completó, así que cuenta como envío (sin campaña).
    expect(sinCampana.total).toBe(2);
  });

  it("agenda y cita cuadran con sus listas y excluyen anuladas y otros programas", async () => {
    const agendas = await agenda.agrupar(db, { programId, rango: RANGO, agruparPor: ["dia", "area", "dueno"] });
    const listaAgendas = await agenda.listar(db, { programId, rango: RANGO, pagina: { limite: 10, offset: 0 } });
    expect(agendas.reduce((n, fila) => n + fila.agendas, 0)).toBe(listaAgendas.total);
    expect(listaAgendas.total).toBe(2);

    const agendasPaidPorHora = await agenda.agrupar(db, {
      programId,
      rango: RANGO,
      agruparPor: ["hora", "area"],
      filtros: { area: ["paid"] },
      orden: { campo: "hora", sentido: "asc" },
    });
    const listaPaid = await agenda.listar(db, {
      programId,
      rango: RANGO,
      filtros: { area: ["paid"] },
      pagina: { limite: 10, offset: 0 },
      orden: { campo: "horaMinuto", sentido: "asc" },
    });
    expect(agendasPaidPorHora).toEqual([{ hora: "23", area: "paid", agendas: 1 }]);
    expect(listaPaid.filas.map((fila) => fila.horaMinuto)).toEqual(["23:30"]);
    expect(agendasPaidPorHora.reduce((n, fila) => n + fila.agendas, 0)).toBe(listaPaid.filas.length);

    const citas = await cita.agrupar(db, { programId, rango: RANGO, agruparPor: ["dia", "ocurrio", "canal"] });
    const listaCitas = await cita.listar(db, { programId, rango: RANGO, pagina: { numero: 1, tamano: 10 } });
    expect(citas.reduce((n, fila) => n + fila.citas, 0)).toBe(listaCitas.total);
    expect(citas.reduce((n, fila) => n + fila.shows, 0)).toBe(1);
  });

  it("venta agrega lo mismo que sus filas subyacentes", async () => {
    const ventas = await venta.agrupar(db, { programId, rango: RANGO, agruparPor: ["dia", "area", "dueno"] });
    const listaVentas = await venta.listar(db, { programId, rango: RANGO, pagina: { limite: 10, offset: 0 } });
    expect(ventas.reduce((n, fila) => n + fila.ventas, 0)).toBe(listaVentas.total);
    expect(listaVentas.total).toBe(2);
  });

  // Atrapa ADR 0147: filtrar por la columna cohort_id omitía ventas con una línea vigente del ciclo pedido.
  it("filtrar ventas por cohorte incluye el deal con una línea de SKU de ese ciclo aunque su cohorte derivada sea otra (ADR 0147)", async () => {
    const cohortes = await insertarCiclosDePrueba(db, [
      { programId, codigo: "C3", metaCupos: 10 },
      { programId, codigo: "C4", metaCupos: 10 },
    ]);
    const [skuC4] = await db.insert(skus).values({
      programId, cohortId: cohortes[1].id, nombre: "Virtual", slug: "virtual",
      codigo: "hechos_virtual_c4", precioListaUsd: "100", cuentaComoCupo: true,
    }).returning();
    const [deal] = await db.select().from(deals).where(eq(deals.programId, programId)).limit(1);
    await db.update(deals).set({ cohortId: cohortes[0].id }).where(eq(deals.id, deal.id));
    await db.insert(dealLineas).values({
      dealId: deal.id, programId, skuId: skuC4.id, precioListaUsd: "100", valorVendidoUsd: "100",
    });

    const filtradas = await venta.agrupar<"dia" | "cohorte">(db, {
      programId, rango: RANGO, agruparPor: ["dia"], filtros: { cohorte: [cohortes[1].id] },
    });
    expect(filtradas.reduce((total, fila) => total + fila.ventas, 0)).toBe(1);
    // 525 fase 1. Falla si agrupar por cohorte vuelve a la derivada: la venta solo salía en C3 y la fila C4 no la contaba,
    // aunque filtrar C4 sí. Agrupada, abre en cada ciclo de su deal, como cuenta el filtro de cada uno.
    const porCohorte = await venta.agrupar<"cohorte">(db, { programId, rango: RANGO, agruparPor: ["cohorte"] });
    const ventasDe = (id: string) => porCohorte.find((fila) => fila.cohorte === id)?.ventas ?? 0;
    expect([ventasDe(cohortes[0].id), ventasDe(cohortes[1].id)]).toEqual([1, 1]);
  });

  // Falla si, al agrupar varios programas por cohorte, un programa sin filtro suelta el filtro de cohorte de otro: el
  // programa filtrado a C4 abría también la fila C3 de su deal C3+C4 (revisión de Codex del PR #222, 525 fase 1).
  it("agendas de varios programas por cohorte: el programa filtrado a C4 solo abre C4 aunque el otro no filtre", async () => {
    const cohortes = await insertarCiclosDePrueba(db, [
      { programId, codigo: "C3", metaCupos: 10 },
      { programId, codigo: "C4", metaCupos: 10 },
      { programId: otroProgramId, codigo: "B1", metaCupos: 10 },
    ]);
    const [skuC4] = await db.insert(skus).values({
      programId, cohortId: cohortes[1].id, nombre: "Virtual", slug: "virtual",
      codigo: "hechos_virtual_c4_agendas", precioListaUsd: "100", cuentaComoCupo: true,
    }).returning();
    const [deal] = await db.select().from(calls).where(eq(calls.programId, programId))
      .orderBy(calls.createdAt).limit(1);
    await db.update(deals).set({ cohortId: cohortes[0].id }).where(eq(deals.id, deal.dealId!));
    await db.insert(dealLineas).values({
      dealId: deal.dealId!, programId, skuId: skuC4.id, precioListaUsd: "100", valorVendidoUsd: "100",
    });
    await db.update(deals).set({ cohortId: cohortes[2].id }).where(eq(deals.programId, otroProgramId));

    const [deA, deB] = await agenda.agruparDeProgramas<"cohorte">(db, {
      agruparPor: ["cohorte"],
      programas: [
        { programId, rango: RANGO, filtros: { cohorte: [cohortes[1].id] } },
        { programId: otroProgramId, rango: RANGO },
      ],
    });
    expect(deA).toEqual([{ cohorte: cohortes[1].id, agendas: 1 }]);
    // El programa sin filtro abre todos sus ciclos, igual que agrupado solo (B1 y el de la línea de su abono de prueba).
    const porCohorte = <F extends { cohorte: string | null }>(filas: F[]) =>
      [...filas].sort((a, b) => String(a.cohorte).localeCompare(String(b.cohorte)));
    const soloB = await agenda.agrupar<"cohorte">(db, { programId: otroProgramId, rango: RANGO, agruparPor: ["cohorte"] });
    expect(porCohorte(deB)).toEqual(porCohorte(soloB));
    expect(deB.some((fila) => fila.cohorte === cohortes[2].id)).toBe(true);
  });

  /**
   * Las lecturas por conjunto (438): un tercer programa con datos que nadie pide, uno vacío que sí se pide, y una venta
   * anulada de A en la misma cohorte que su venta vigente.
   */
  async function sembrarPorConjunto() {
    const [{ id: fuenteA }] = await db.select({ id: sources.id }).from(sources).where(eq(sources.programId, programId));
    // Una venta vigente de A, elegida antes de sembrar la anulada.
    const [vigenteA] = await db.select().from(deals).where(eq(deals.programId, programId)).limit(1);
    const [tercero, vacio] = (await db.insert(programs).values([
      { ...PROGRAMA_DE_PRUEBA, slug: "hechos-tercero", nombre: "Tercero" },
      { ...PROGRAMA_DE_PRUEBA, slug: "hechos-vacio", nombre: "Vacío" },
    ]).returning()).map((programa) => programa.id);
    const [{ id: fuenteTercero }] = await db.insert(sources).values({ programId: tercero, nombre: "Formulario C" }).returning();
    const sembrarVenta = async (programa: string, fuente: string, token: string, anulada: boolean) => {
      const [lead] = await db.insert(leads).values({
        fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programa, emailNormalizado: `${token}@test.co`,
      }).returning();
      const [origen] = await db.insert(submissions).values({
        leadId: lead.id, sourceId: fuente, token, fechaEnvio: new Date("2026-09-14T10:00:00-05:00"), utmSource: "facebook", utmMedium: "cpc",
      }).returning();
      const [deal] = await db.insert(deals).values({
        leadId: lead.id, programId: programa, submissionOrigenId: origen.id, ownerUserId: ownerId, etapa: "ganado_parcial",
        ...(anulada ? { anuladoEn: new Date(), anuladoPor: ownerId, motivoAnulacion: "Duplicado" } : {}),
      }).returning();
      await db.insert(dealEtapaHistorial).values({ dealId: deal.id, de: "compromiso_verbal", a: "ganado_parcial", fecha: new Date("2026-09-15T10:00:00-05:00") });
      return deal;
    };
    await sembrarVenta(tercero, fuenteTercero, "tercero", false);
    const anulada = await sembrarVenta(programId, fuenteA, "anulada", true);
    const [cohorteA, cohorteB] = (await insertarCiclosDePrueba(db, [
      { programId, codigo: "A1", metaCupos: 10 },
      { programId: otroProgramId, codigo: "B1", metaCupos: 10 },
    ])).map((cohorte) => cohorte.id);
    for (const id of [vigenteA.id, anulada.id]) await db.update(deals).set({ cohortId: cohorteA }).where(eq(deals.id, id));
    await db.update(deals).set({ cohortId: cohorteB }).where(eq(deals.programId, otroProgramId));
    return { vacio, cohorteA, cohorteB };
  }

  it("la lista de ventas por conjunto, recorrida por páginas, trae de cada programa lo mismo que su lista sola (falla si la lista por conjunto cruza programas, pierde el rango o la cohorte de uno, cuenta una venta anulada o pagina por programa)", async () => {
    const { vacio, cohorteA, cohorteB } = await sembrarPorConjunto();
    const programas = [
      { programId, rango: RANGO, filtros: { cohorte: [cohorteA] } },
      { programId: otroProgramId, rango: { desde: "2026-09-14", hasta: "2026-09-30" }, filtros: { cohorte: [cohorteB] } },
      { programId: vacio, rango: RANGO },
    ];
    const orden = { campo: "dia", sentido: "asc" } as const;
    const enTanda: venta.FilaVentaDePrograma[] = [];
    for (let offset = 0; ; offset += 1) {
      const pagina = await venta.listarDeProgramas<"dia" | "cohorte">(db, { programas, orden, pagina: { limite: 1, offset } });
      enTanda.push(...pagina.filas);
      if (pagina.filas.length === 0 || enTanda.length >= pagina.total) break;
    }
    const porDeal = <F extends { dealId: string }>(filas: F[]) => [...filas].sort((a, b) => a.dealId.localeCompare(b.dealId));
    const solas: venta.FilaVentaDePrograma[][] = [];
    for (const programa of programas) {
      const sola = await venta.listar<"dia" | "cohorte">(db, { ...programa, orden, pagina: { limite: 100, offset: 0 } });
      solas.push(porDeal(sola.filas.map((fila) => ({ ...fila, programId: programa.programId }))));
    }

    expect(programas.map((programa) => porDeal(enTanda.filter((fila) => fila.programId === programa.programId)))).toEqual(solas);
    expect(solas.map((filas) => filas.length)).toEqual([1, 1, 0]);
  });

  it("los envíos agrupados por conjunto son los de cada programa agrupado solo (falla si la lectura por conjunto cruza programas o pierde el rango o los filtros de uno)", async () => {
    const { vacio } = await sembrarPorConjunto();
    const comun = { agruparPor: ["dia", "area"] as Array<"dia" | "area">, universo: "completos_y_parciales" as const };
    const programas = [
      { programId, rango: { desde: "2026-09-01", hasta: "2026-09-12" }, filtros: { area: ["paid"] } },
      { programId: otroProgramId, rango: RANGO },
      { programId: vacio, rango: RANGO },
    ];
    // El orden de las filas de un group by no es contrato: se comparan por día y área.
    const ordenadas = <F extends { dia: string | null; area: string | null }>(filas: F[]) =>
      [...filas].sort((a, b) => `${a.dia}${a.area}`.localeCompare(`${b.dia}${b.area}`));
    const enTanda = await envio.agruparDeProgramas<"dia" | "area">(db, { ...comun, programas });
    const solas: Array<Array<{ dia: string | null; area: string | null; envios: number }>> = [];
    for (const programa of programas) solas.push(ordenadas(await envio.agrupar<"dia" | "area">(db, { ...comun, ...programa })));

    expect(enTanda.map(ordenadas)).toEqual(solas);
    expect(solas.map((filas) => filas.reduce((n, fila) => n + fila.envios, 0))).toEqual([1, 1, 0]);
  });

  it("rechaza dimensiones desconocidas y alcances sin programa en tipos", () => {
    if (false) {
      // @ts-expect-error Una dimension fuera de la lista blanca no compila.
      void envio.agrupar(db, { universo: "completos_y_parciales", programId, rango: RANGO, agruparPor: ["inventada"] });
      // @ts-expect-error Una llave de filtro fuera de la lista blanca no compila.
      void envio.listar(db, { universo: "completos_y_parciales", programId, rango: RANGO, filtros: { inventada: ["x"] }, pagina: { limite: 1, offset: 0 } });
      // @ts-expect-error El programa es frontera obligatoria, no un filtro opcional.
      void venta.listar(db, { rango: RANGO, pagina: { limite: 1, offset: 0 } });
    }
    expect(true).toBe(true);
  });
});
