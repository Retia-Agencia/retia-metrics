import { abonoDePrueba } from "./helpers/catalogo-de-prueba";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { avisosEstudianteNuevo, calls, dealEtapaHistorial, deals, eventosMeta, integraciones, leads, motivos, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { corregirResultado, marcarShow } from "@/lib/deals/llamadas";
import { moverEtapa } from "@/lib/deals/mover-etapa";
import { momentoDelEvento } from "@/lib/meta-capi/disparo";
import { fechaDeInstanteEnBogota, medianocheDeBogota } from "@/lib/format";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

let db: Db;
let vaciar: () => Promise<void>;
let cerrar: () => Promise<void>;
let secuencia = 0;

beforeAll(async () => ({ db, vaciar, cerrar } = await crearBaseReutilizable()));
beforeEach(async () => { await vaciar(); });
afterAll(async () => cerrar());

async function nuevo(input: { encendido: boolean; cortesia?: boolean; valor?: string | null; etapa?: "contactado" | "agendado" }) {
  secuencia += 1;
  const [programa] = await db.insert(programs).values({
    ...PROGRAMA_DE_PRUEBA, slug: `capi-${secuencia}`, nombre: `CAPI ${secuencia}`,
  }).returning();
  await db.insert(integraciones).values({
    programId: programa.id, tipo: "meta_capi", secretos: { token: `token-${secuencia}` },
    config: { datasetId: `${secuencia}`, encendido: input.encendido },
  });
  const [dueno] = await db.insert(users).values({ email: `dueno-${secuencia}@retia.co`, rol: "closer" }).returning();
  const [cohorte] = await insertarCiclosDePrueba(db, {
    programId: programa.id, codigo: `C${secuencia}`, metaCupos: 10,
    fechaInicioVentas: "2026-10-01", fechaInicioClases: "2026-12-01",
    fechaCierreVentas: "2026-11-30",
  });
  const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programa.id, emailNormalizado: `p${secuencia}@retia.co` }).returning();
  const [deal] = await db.insert(deals).values({
    programId: programa.id, leadId: lead.id, cortesia: input.cortesia ?? false,
    valorVendidoUsd: input.valor === undefined ? "1000" : input.valor, etapa: input.etapa ?? "contactado", ownerUserId: dueno.id,
    cohortId: cohorte.id, fechaLimitePago: "2026-11-20",
  }).returning();
  return { ...deal, duenoId: dueno.id };
}

async function abonarYAvanzar(deal: typeof deals.$inferSelect, monto: string, a: "ganado_parcial" | "ganado_completo") {
  await abonoDePrueba(db, { dealId: deal.id, programId: deal.programId, fecha: "2026-10-20", monto });
  await moverEtapa(db, { dealId: deal.id, a, actor: { tipo: "sistema" } });
}

describe("disparo de Purchase", () => {
  it("Abonado y luego Completo deja una sola fila; Completo directo también", async () => {
    const parcial = await nuevo({ encendido: true });
    await abonarYAvanzar(parcial, "300", "ganado_parcial");
    await abonoDePrueba(db, { dealId: parcial.id, programId: parcial.programId, fecha: "2026-10-20", monto: "700" });
    await moverEtapa(db, { dealId: parcial.id, a: "ganado_completo", actor: { tipo: "sistema" } });
    expect(await db.select().from(eventosMeta)).toHaveLength(1);

    const completo = await nuevo({ encendido: true });
    await abonarYAvanzar(completo, "1000", "ganado_completo");
    const filas = await db.select().from(eventosMeta);
    expect(filas).toHaveLength(2);
    expect(filas.map((fila) => fila.eventId)).toEqual(expect.arrayContaining([parcial.id, completo.id]));
  });

  // Falla si una venta de antes de que existieran los avisos, que no tiene fila que frene el suyo, se anuncia como nueva al
  // completarse o al volver a Ganado.
  it.each([
    ["pasa de Abonado a Completo", []],
    ["vuelve a Ganado después de salir", [{ de: "contactado", a: "ganado_parcial" }, { de: "ganado_parcial", a: "contactado" }]],
  ] as const)("una venta vieja que %s no se anuncia otra vez", async (_caso, historial) => {
    const deal = await nuevo({ encendido: true });
    if (historial.length > 0) await db.insert(dealEtapaHistorial).values(historial.map((fila) => ({ dealId: deal.id, ...fila })));
    else await db.update(deals).set({ etapa: "ganado_parcial" }).where(eq(deals.id, deal.id));
    await abonarYAvanzar(deal, "1000", "ganado_completo");
    expect(await db.select().from(eventosMeta)).toHaveLength(0);
    expect(await db.select().from(avisosEstudianteNuevo)).toHaveLength(0);
  });

  it.each([
    [{ encendido: true, cortesia: true }, "cortesia"],
    [{ encendido: false }, "programa_apagado"],
  ] as const)("registra la omisión %s", async (input, razon) => {
    const deal = await nuevo(input);
    await abonarYAvanzar(deal, "1000", "ganado_completo");
    expect((await db.select().from(eventosMeta))[0]).toMatchObject({ estado: "omitido", razon });
  });

  // Falla si una cortesía marcada por error deja su Purchase omitido para siempre y la venta real de después nunca le
  // llega a Meta, o si sale buscando el clic solo hasta el día de la cortesía (ticket 552, punto 4).
  it("la venta real de un deal al que se le quitó la cortesía vuelve a la bandeja", async () => {
    const deal = await nuevo({ encendido: true, cortesia: true, valor: "0" });
    await moverEtapa(db, { dealId: deal.id, a: "ganado_completo", actor: { tipo: "sistema" } });
    const [omitida] = await db.select().from(eventosMeta);
    expect(omitida).toMatchObject({ estado: "omitido", razon: "cortesia" });
    // El clic se busca hasta que se encoló el evento: con la fecha de la cortesía se perdería el de la venta real.
    await db.update(eventosMeta).set({ createdAt: new Date("2026-10-01T15:00:00Z") }).where(eq(eventosMeta.id, omitida.id));
    await db.update(deals).set({ cortesia: false, valorVendidoUsd: "1000", etapa: "contactado" }).where(eq(deals.id, deal.id));

    await abonarYAvanzar({ ...deal, cortesia: false, valorVendidoUsd: "1000" }, "300", "ganado_parcial");

    const filas = await db.select().from(eventosMeta);
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ evento: "purchase", estado: "pendiente", razon: null, valor: "1000.00" });
    expect(filas[0].createdAt.getTime()).toBeGreaterThan(new Date("2026-10-01T15:00:00Z").getTime());
  });

  // Falla si una venta deshecha (su Purchase quedó omitido al enviar) y vendida de verdad más de 7 días después nunca le llega
  // a Meta: el historial frena encolar otra fila y la vieja tiene una fecha que Meta ya no acepta (554).
  it("la venta real de un deal cuya venta se deshizo vuelve a la bandeja con la fecha nueva", async () => {
    const deal = await nuevo({ encendido: true });
    await abonarYAvanzar(deal, "300", "ganado_parcial");
    const vieja = new Date(Date.now() - 9 * DIA);
    await db.update(eventosMeta).set({ estado: "omitido", razon: "venta_deshecha", eventTime: vieja, createdAt: vieja });
    await db.update(deals).set({ etapa: "atendido" }).where(eq(deals.id, deal.id));

    await moverEtapa(db, { dealId: deal.id, a: "ganado_parcial", actor: { tipo: "sistema" } });

    const filas = await db.select().from(eventosMeta);
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ evento: "purchase", estado: "pendiente", razon: null });
    expect(filas[0].eventTime.getTime()).toBeGreaterThan(vieja.getTime());
    expect(filas[0].createdAt.getTime()).toBeGreaterThan(vieja.getTime());
  });
});

const DIA = 24 * 60 * 60 * 1000;

describe("momento real del evento", () => {
  const ahora = new Date("2026-10-20T15:00:00Z");
  // Falla si Meta recibe un evento del futuro, sin fecha o de mas de 7 dias (lo rechaza y el reintento se pierde).
  it.each([
    ["sin dato", null, ahora],
    ["en el futuro", new Date(ahora.getTime() + 1000), ahora],
    ["de hace mas de 6 dias", new Date(ahora.getTime() - 6 * DIA - 1000), ahora],
    ["de hace 6 dias exactos", new Date(ahora.getTime() - 6 * DIA), new Date(ahora.getTime() - 6 * DIA)],
    ["de ayer", new Date(ahora.getTime() - DIA), new Date(ahora.getTime() - DIA)],
  ])("%s", (_caso, ocurrioEn, esperado) => {
    expect(momentoDelEvento(ocurrioEn, ahora)).toEqual(esperado);
  });
});

async function llamadaAgendada(deal: Awaited<ReturnType<typeof nuevo>>, fechaAgenda: Date) {
  const [llamada] = await db.insert(calls).values({
    dealId: deal.id, programId: deal.programId, closerUserId: deal.duenoId, fechaAgenda, resultado: "agendada",
  }).returning();
  return llamada;
}
const comoDueno = (deal: Awaited<ReturnType<typeof nuevo>>) => ({ userId: deal.duenoId, rol: "closer" as const, operaComoCloser: false });

describe("disparo de Atendido y fecha real", () => {
  // Falla si Meta recibe la fecha en que el closer registro la llamada y no la de la llamada, o si Atendido se manda
  // como una venta (con valor) o mas de una vez por deal.
  it("la primera asistencia deja un solo evento, con la fecha de la llamada y sin valor", async () => {
    const deal = await nuevo({ encendido: true, etapa: "agendado" });
    const fecha = new Date(Date.now() - 2 * DIA);
    const llamada = await llamadaAgendada(deal, fecha);
    await marcarShow(db, comoDueno(deal), { callId: llamada.id });
    const filas = await db.select().from(eventosMeta);
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ evento: "atendido", estado: "pendiente", valor: null, eventId: deal.id });
    expect(filas[0].eventTime).toEqual(fecha);
  });

  // Falla si un deal que ya habia sido Atendido (el historial lo dice) se anuncia de nuevo al volver a Atendido.
  it("un deal que ya paso por Atendido no se anuncia otra vez", async () => {
    const deal = await nuevo({ encendido: true, etapa: "agendado" });
    await db.insert(dealEtapaHistorial).values({ dealId: deal.id, de: "agendado", a: "atendido" });
    await marcarShow(db, comoDueno(deal), { callId: (await llamadaAgendada(deal, new Date(Date.now() - DIA))).id });
    expect(await db.select().from(eventosMeta)).toHaveLength(0);
  });

  // Falla si la asistencia real de un deal cuyo Atendido se deshizo (omitido al enviar) nunca le llega a Meta (554).
  it("la asistencia real después de una deshecha vuelve a la bandeja", async () => {
    const deal = await nuevo({ encendido: true, etapa: "agendado" });
    await db.insert(dealEtapaHistorial).values({ dealId: deal.id, de: "agendado", a: "atendido" });
    const vieja = new Date(Date.now() - 9 * DIA);
    await db.insert(eventosMeta).values({
      programId: deal.programId, dealId: deal.id, evento: "atendido", eventId: deal.id, eventTime: vieja,
      estado: "omitido", razon: "atendido_deshecho", createdAt: vieja,
    });
    await marcarShow(db, comoDueno(deal), { callId: (await llamadaAgendada(deal, new Date(Date.now() - DIA))).id });
    expect((await db.select().from(eventosMeta))[0]).toMatchObject({ evento: "atendido", estado: "pendiente", razon: null });
  });

  // Falla si la asistencia que vuelve por E14 (Atendido con Re-agenda, el no show se corrige a show) deja el Atendido omitido
  // para siempre (554).
  it("la asistencia que vuelve sobre Atendido reencola el evento omitido", async () => {
    const deal = await nuevo({ encendido: true, etapa: "agendado" });
    const llamada = await llamadaAgendada(deal, new Date(Date.now() - DIA));
    await marcarShow(db, comoDueno(deal), { callId: llamada.id });
    const [motivo] = await db.insert(motivos).values({ nombre: "No asistió", tipo: "reagenda" }).returning();
    await corregirResultado(db, comoDueno(deal), { callId: llamada.id, resultado: "no_show", motivo: "No se conectó", motivoReagendaId: motivo.id });
    await db.update(eventosMeta).set({ estado: "omitido", razon: "atendido_deshecho" });

    await corregirResultado(db, comoDueno(deal), { callId: llamada.id, resultado: "show", motivo: "Sí se conectó" });

    expect((await db.select().from(eventosMeta))[0]).toMatchObject({ evento: "atendido", estado: "pendiente", razon: null });
  });

  // Falla si una cortesia o un programa apagado mandan Atendido, o si un deal sin valor lo pierde (el valor es solo de la venta).
  it.each([
    [{ encendido: true, cortesia: true }, "omitido", "cortesia"],
    [{ encendido: false }, "omitido", "programa_apagado"],
    [{ encendido: true, valor: null }, "pendiente", null],
  ] as const)("Atendido con %j queda %s", async (input, estado, razon) => {
    const deal = await nuevo({ ...input, etapa: "agendado" });
    await marcarShow(db, comoDueno(deal), { callId: (await llamadaAgendada(deal, new Date(Date.now() - DIA))).id });
    expect((await db.select().from(eventosMeta))[0]).toMatchObject({ evento: "atendido", estado, razon });
  });

  // Falla si el Purchase se fecha el dia en que el closer lo registro y no el del primer abono (Meta optimiza con la fecha equivocada).
  it("el Purchase toma como fecha el final del dia del primer abono", async () => {
    const deal = await nuevo({ encendido: true });
    const dia = fechaDeInstanteEnBogota(new Date(Date.now() - 2 * DIA));
    await abonoDePrueba(db, { dealId: deal.id, programId: deal.programId, fecha: dia, monto: "400" });
    await abonoDePrueba(db, { dealId: deal.id, programId: deal.programId, fecha: fechaDeInstanteEnBogota(new Date(Date.now() - DIA)), monto: "600" });
    await moverEtapa(db, { dealId: deal.id, a: "ganado_completo", actor: { tipo: "sistema" } });
    const [fila] = await db.select().from(eventosMeta);
    expect(fila.eventTime).toEqual(new Date(medianocheDeBogota(dia).getTime() + DIA - 1000));
  });
});
