/** El backfill necesita PGlite porque reconstruye llamadas y su rastro en transacciones reales. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asc, eq } from "drizzle-orm";
import { calls, changeLog, deals, leads, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { crearConRastro, editarConRastro } from "@/lib/crm/rastro";
import { partirReagendasHistoricas } from "@/lib/calendly/partir-reagendas-historicas";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let actorId: string;

beforeAll(async () => ({ db, cerrar, vaciar } = await crearBaseReutilizable()));
afterAll(async () => cerrar());
beforeEach(async () => {
  await vaciar();
  const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "relleno-reagenda", nombre: "Relleno" }).returning();
  const [actor] = await db.insert(users).values({ email: "actor-relleno@retia.co", nombre: "Actor", rol: "developer" }).returning();
  programId = programa.id;
  actorId = actor.id;
});

const cambio = (callId: string, campo: string, valorAnterior: string | null, valorNuevo: string, detectadoEn: Date) => ({
  tabla: "calls", registroId: callId, campo, valorAnterior, valorNuevo, detectadoEn, origen: "app" as const, userId: null,
});

describe("partirReagendasHistoricas", () => {
  it("reconstruye dos eventos con la cadena de created_at y solo copia identidad", async () => {
    // Falla si una cita consumida desaparece, si se mueve su nacimiento o si hereda datos de resultado de C.
    const original = new Date("2026-11-20T14:00:00Z");
    const primero = new Date("2026-11-23T18:00:00Z");
    const segundo = new Date("2026-11-25T18:00:00Z");
    const [actual] = await db.insert(calls).values({
      programId, emailLead: "ana@correo.co", fechaAgenda: new Date("2026-11-28T15:00:00Z"),
      resultado: "agendada", origen: "calendly", huellaFila: "calendly:C", createdAt: original,
      linkCalendly: "https://calendly.com/c", linkGrain: "https://grain.com/c",
      fechaLlamada: new Date("2026-11-28T16:00:00Z"), confirmacion: "confirmada",
      confirmacionEn: new Date("2026-11-27T15:00:00Z"), fechaSeguimiento: new Date("2026-12-01T15:00:00Z"),
      notas: "Solo pertenecen a C",
    }).returning();
    await db.insert(changeLog).values([
      cambio(actual.id, "huellaFila", "calendly:A", "calendly:B", primero),
      cambio(actual.id, "fechaAgenda", "2026-11-20T15:00:00.000Z", "2026-11-24T15:00:00.000Z", primero),
      cambio(actual.id, "resultado", "no_show", "cancelada", primero),
      cambio(actual.id, "huellaFila", "calendly:B", "calendly:C", segundo),
      cambio(actual.id, "fechaAgenda", "2026-11-24T15:00:00.000Z", "2026-11-28T15:00:00.000Z", segundo),
      cambio(actual.id, "resultado", "cancelada", "agendada", segundo),
    ]);

    const ensayo = await partirReagendasHistoricas(db, { aplicar: false });
    expect(ensayo).toMatchObject({ filasACrear: 2, filasCreadas: 0, callsQueCambianCreatedAt: 1, origenesDelRastro: ["app"] });
    const aplicado = await partirReagendasHistoricas(db, { aplicar: true, actorId });
    expect(aplicado).toMatchObject({ filasCreadas: 2, errores: [] });
    const filas = await db.select().from(calls).orderBy(asc(calls.createdAt));
    expect(filas).toHaveLength(3);
    expect(filas[0]).toMatchObject({ huellaFila: "calendly:A", fechaAgenda: new Date("2026-11-20T15:00:00.000Z"), resultado: "no_show", createdAt: original });
    expect(filas[1]).toMatchObject({ huellaFila: "calendly:B", fechaAgenda: new Date("2026-11-24T15:00:00.000Z"), resultado: "cancelada", createdAt: primero });
    for (const historica of filas.slice(0, 2)) {
      expect(historica).toMatchObject({
        linkCalendly: null, linkGrain: null, fechaLlamada: null, confirmacion: null,
        confirmacionEn: null, fechaSeguimiento: null, motivoId: null, notas: null,
        anuladoEn: null, anuladoPor: null, motivoAnulacion: null,
      });
    }
    expect(filas[2]).toMatchObject({ id: actual.id, huellaFila: "calendly:C", createdAt: segundo });
    const segundaAplicacion = await partirReagendasHistoricas(db, { aplicar: true, actorId });
    expect(segundaAplicacion).toMatchObject({ filasACrear: 0, filasCreadas: 0, eventosOmitidosExistentes: 2, callsQueCambianCreatedAt: 0 });
  });

  it("reconstruye como CRM la cita anterior que no tenía huella", async () => {
    // Falla si una huella anterior nula convierte el placeholder CRM en una cita de Calendly.
    const evento = new Date("2026-11-25T18:00:00Z");
    const [lead] = await db.insert(leads).values({ programId, emailNormalizado: "crm@correo.co", entrada: "crm" }).returning();
    const [deal] = await db.insert(deals).values({ programId, leadId: lead.id, etapa: "registrado" }).returning();
    const [actual] = await db.insert(calls).values({
      programId, dealId: deal.id, emailLead: "crm@correo.co", fechaAgenda: new Date("2026-11-28T15:00:00Z"),
      resultado: "agendada", origen: "calendly", huellaFila: "calendly:C", createdAt: new Date("2026-11-20T14:00:00Z"),
    }).returning();
    await db.insert(changeLog).values([
      cambio(actual.id, "huellaFila", null, "calendly:C", evento),
      cambio(actual.id, "fechaAgenda", "2026-11-22T15:00:00.000Z", "2026-11-28T15:00:00.000Z", evento),
    ]);
    await partirReagendasHistoricas(db, { aplicar: true, actorId });
    const [historica] = await db.select().from(calls).where(eq(calls.origen, "crm"));
    expect(historica).toMatchObject({ huellaFila: null, fechaAgenda: new Date("2026-11-22T15:00:00.000Z"), resultado: "reagendada" });
  });

  it("ignora el rastro de creación de Calendly y cuenta solo la mudanza real", async () => {
    // Falla si crearConRastro con actor sistema se interpreta como una reagenda null → Calendly.
    const callId = await crearConRastro(
      { db, tabla: calls, nombreTabla: "calls", actorId: null, etiqueta: "creada@correo.co" },
      { programId, emailLead: "creada@correo.co", fechaAgenda: new Date("2026-11-20T15:00:00Z"), resultado: "agendada", origen: "calendly", huellaFila: "calendly:A" },
    );
    await db.update(changeLog).set({ detectadoEn: new Date("2026-11-19T12:00:00Z") }).where(eq(changeLog.registroId, callId));
    await editarConRastro(
      { db, tabla: calls, nombreTabla: "calls", actorId: null, etiqueta: "creada@correo.co" },
      callId,
      { huellaFila: "calendly:B", fechaAgenda: new Date("2026-11-25T15:00:00Z") },
    );
    const reporte = await partirReagendasHistoricas(db, { aplicar: false });
    expect(reporte).toMatchObject({ eventosDetectados: 1, filasACrear: 1 });
  });

  it("omite por completo una C anulada y la cuenta", async () => {
    // Falla si una llamada anulada vuelve a entrar en métricas a través de una fila histórica vigente.
    const evento = new Date("2026-11-25T18:00:00Z");
    const [actual] = await db.insert(calls).values({
      programId, emailLead: "anulada@correo.co", fechaAgenda: new Date("2026-11-28T15:00:00Z"), resultado: "agendada", origen: "calendly", huellaFila: "calendly:C",
      anuladoEn: new Date("2026-11-30T15:00:00Z"), anuladoPor: actorId, motivoAnulacion: "Captura equivocada",
    }).returning();
    await db.insert(changeLog).values([
      cambio(actual.id, "huellaFila", "calendly:B", "calendly:C", evento),
      cambio(actual.id, "fechaAgenda", "2026-11-24T15:00:00.000Z", "2026-11-28T15:00:00.000Z", evento),
    ]);
    const reporte = await partirReagendasHistoricas(db, { aplicar: false });
    expect(reporte).toMatchObject({ callsOmitidasAnuladas: 1, filasACrear: 0 });
  });

  it("omite una huella histórica que ya existe, incluso anulada", async () => {
    // Falla si el ensayo promete una inserción que chocará con calls_huella_idx al aplicar.
    await db.insert(calls).values({
      programId, origen: "calendly", huellaFila: "calendly:VIEJA", resultado: "agendada",
      anuladoEn: new Date("2026-11-20T15:00:00Z"), anuladoPor: actorId, motivoAnulacion: "Duplicada",
    });
    const evento = new Date("2026-11-25T18:00:00Z");
    const [actual] = await db.insert(calls).values({ programId, fechaAgenda: new Date("2026-11-28T15:00:00Z"), resultado: "agendada", origen: "calendly", huellaFila: "calendly:NUEVA" }).returning();
    await db.insert(changeLog).values([
      cambio(actual.id, "huellaFila", "calendly:VIEJA", "calendly:NUEVA", evento),
      cambio(actual.id, "fechaAgenda", "2026-11-20T15:00:00.000Z", "2026-11-28T15:00:00.000Z", evento),
    ]);
    expect(await partirReagendasHistoricas(db, { aplicar: false })).toMatchObject({ eventosOmitidosPorHuella: 1, filasACrear: 0 });
    expect(await partirReagendasHistoricas(db, { aplicar: true, actorId })).toMatchObject({ eventosOmitidosPorHuella: 1, filasCreadas: 0, errores: [] });
  });

  it("revierte solo la llamada que falla y continúa con la siguiente", async () => {
    // Falla si un resultado histórico inválido aborta el relleno completo o deja media llamada escrita.
    const evento = new Date("2026-11-25T18:00:00Z");
    const ids: string[] = [];
    for (const [n, anterior] of [["mala", "resultado_invalido"], ["buena", "agendada"]] as const) {
      const [actual] = await db.insert(calls).values({ programId, emailLead: `${n}@correo.co`, fechaAgenda: new Date("2026-11-28T15:00:00Z"), resultado: "agendada", origen: "calendly", huellaFila: `calendly:${n}:NUEVA` }).returning();
      ids.push(actual.id);
      await db.insert(changeLog).values([
        cambio(actual.id, "huellaFila", `calendly:${n}:VIEJA`, `calendly:${n}:NUEVA`, evento),
        cambio(actual.id, "fechaAgenda", "2026-11-20T15:00:00.000Z", "2026-11-28T15:00:00.000Z", evento),
        cambio(actual.id, "resultado", anterior, "agendada", evento),
      ]);
    }
    const reporte = await partirReagendasHistoricas(db, { aplicar: true, actorId });
    expect(reporte.filasCreadas).toBe(1);
    expect(reporte.errores).toEqual([{ callId: ids[0], mensaje: expect.any(String) }]);
    expect(await db.select().from(calls).where(eq(calls.huellaFila, "calendly:mala:VIEJA"))).toHaveLength(0);
    expect(await db.select().from(calls).where(eq(calls.huellaFila, "calendly:buena:VIEJA"))).toHaveLength(1);
  });
});
