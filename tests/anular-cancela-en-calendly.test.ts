/** Anular una cita o un deal y su reserva de Calendly (ADR 0096 punto 6b, ticket 546). Base: llamadas, deal, notas y rastro. */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { calls, changeLog, dealActividades, deals, leads, miembrosPrograma, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { registrarLlamadaDeCalendly } from "@/lib/calendly/colgar-llamada";
import { aplicarEventoDeCalendly } from "@/lib/calendly/eventos-de-cita";
import { anularLlamadaMcp } from "@/lib/mcp/acciones/anular-llamada";
import { anularDealMcp } from "@/lib/mcp/acciones/anular-deal";
import type { AccionMcp, AplicacionAccionMcp } from "@/lib/mcp/acciones/tipos";
import { sembrarIntegracion } from "./helpers/integracion-de-prueba";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";

const FUTURA = new Date("2099-11-13T15:00:00Z");
const PASADA = new Date("2020-11-13T15:00:00Z");
const EVENTO = "https://api.calendly.com/scheduled_events/EVENTO";
const json = (status: number, cuerpo: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => cuerpo });

/** Calendly de mentira: encuentra la cita por el correo y responde la cancelación con `estadoCancelacion`. */
function calendlyFalso(estadoCancelacion: number) {
  return vi.fn(async (url: string) => {
    if (url.endsWith("/users/me")) return json(200, { resource: { current_organization: "https://api.calendly.com/organizations/O" } });
    if (url.includes("/scheduled_events?") && url.includes("invitee_email")) {
      return json(200, { collection: [{ uri: EVENTO, start_time: FUTURA.toISOString(), event_memberships: [{ user_email: "closer@calendly.test" }] }], pagination: {} });
    }
    if (url.includes("/scheduled_events?")) return json(200, { collection: [], pagination: {} });
    if (url.includes("/invitees")) return json(200, { collection: [{ uri: `${EVENTO}/invitees/CITA`, status: "active" }], pagination: {} });
    if (url.endsWith("/cancellation")) return json(estadoCancelacion, {});
    throw new Error(`URL inesperada: ${url}`);
  });
}

const cancelaciones = (fetch: ReturnType<typeof calendlyFalso>) => fetch.mock.calls.filter(([url]) => String(url).endsWith("/cancellation"));

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let closerId: string;
let otroCloserId: string;
let dealId: string;

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});
afterAll(async () => cerrar());
afterEach(() => vi.unstubAllGlobals());
beforeEach(async () => {
  await vaciar();
  const [p] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "anular-546", nombre: "Anular 546" }).returning();
  programId = p.id;
  await sembrarIntegracion(db, programId, "calendly", { token: "token", claveFirma: "firma" });
  const [closer, otro] = await db.insert(users).values([
    { email: "closer@retia.test", nombre: "Closer", rol: "closer" },
    { email: "otro@retia.test", nombre: "Otro", rol: "closer" },
  ]).returning();
  closerId = closer.id;
  otroCloserId = otro.id;
  await db.insert(miembrosPrograma).values([
    { programId, userId: closerId, calendlyEmail: "closer@calendly.test" },
    { programId, userId: otroCloserId, calendlyEmail: "otro@calendly.test" },
  ]);
  const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: "persona@example.com" }).returning();
  const [deal] = await db.insert(deals).values({ programId, leadId: lead.id, ownerUserId: closerId, etapa: "agendado" }).returning();
  dealId = deal.id;
});

async function cita(fechaAgenda: Date) {
  const [fila] = await db.insert(calls).values({
    dealId, programId, closerUserId: closerId, emailLead: "persona@example.com", origen: "calendly",
    resultado: "agendada", fechaAgenda, huellaFila: "calendly:CITA",
  }).returning();
  return fila;
}

const actor = () => ({ tipo: "usuario" as const, userId: closerId, rol: "closer" as const, operaComoCloser: false });

/** Prepara y aplica la acción como lo hace confirmar_cambio, y corre su paso diferido. */
async function anular(accion: "anular_llamada" | "anular_deal", callId: string, cancelar?: boolean) {
  const mcp = (accion === "anular_llamada" ? anularLlamadaMcp : anularDealMcp) as unknown as AccionMcp;
  const argumentos = mcp.argumentos.parse({
    deal_id: dealId,
    motivo: "Se registró por error",
    ...(accion === "anular_llamada" ? { llamada_id: callId } : {}),
    ...(cancelar === undefined ? {} : { cancelar_en_calendly: cancelar }),
  });
  const [objetivo] = mcp.objetivos(argumentos);
  const revision = await mcp.revisar(db, actor(), objetivo);
  const aplicado = await mcp.aplicar(db, actor(), objetivo, { origen: "mcp", anotarReserva: () => {} }) as AplicacionAccionMcp;
  const diferido = aplicado.diferido ? await aplicado.diferido(db) : null;
  return { revision, diferido };
}

describe("el webhook de una cita anulada", () => {
  // Falla si el aviso repetido de Calendly (creada o cancelada) edita la cita anulada, crea otra, cambia el dueño o mueve el deal.
  it("repetir la creada o la cancelada no crea ni cambia nada", async () => {
    const anulada = await cita(FUTURA);
    await db.update(calls).set({ anuladoEn: new Date(), anuladoPor: closerId, motivoAnulacion: "Error" }).where(eq(calls.id, anulada.id));
    await db.update(deals).set({ etapa: "potencial" }).where(eq(deals.id, dealId));
    const antes = { llamadas: await db.select().from(calls), deal: await db.select().from(deals), rastro: await db.select().from(changeLog) };

    const creada = await registrarLlamadaDeCalendly(db, programId, {
      uuidInvitado: "CITA", inicio: FUTURA, correoInvitado: "persona@example.com", correoHost: "otro@calendly.test",
      linkCalendly: "https://meet.google.com/otro",
    });
    const cancelada = await aplicarEventoDeCalendly(db, programId, { tipo: "cancelada", uuidInvitado: "CITA", reagendada: false, claveEvento: "repetido" });

    expect(creada).toEqual({ tipo: "repetida", callId: anulada.id });
    expect(cancelada).toEqual({ tipo: "desconocida", uuidInvitado: "CITA" });
    expect(await db.select().from(calls)).toEqual(antes.llamadas);
    expect(await db.select().from(deals)).toEqual(antes.deal);
    expect(await db.select().from(changeLog)).toEqual(antes.rastro);
  });
});

describe("anular y la reserva de Calendly", () => {
  // Falla si anular con «sí» deja viva la reserva futura, si con «no» la cancela igual, si una cita pasada llama a Calendly, o
  // si la vista previa no dice qué reserva cancela; en la cita suelta y al anular su deal.
  it.each([
    ["anular_llamada", undefined, FUTURA, 1],
    ["anular_llamada", false, FUTURA, 0],
    ["anular_llamada", true, PASADA, 0],
    ["anular_deal", undefined, FUTURA, 1],
    ["anular_deal", false, FUTURA, 0],
    ["anular_deal", true, PASADA, 0],
  ] as const)("%s con cancelar=%s y la cita en %s cancela %i reservas", async (accion, cancelar, fecha, esperadas) => {
    const fetch = calendlyFalso(201);
    vi.stubGlobal("fetch", fetch);
    const llamada = await cita(fecha);

    const { revision, diferido } = await anular(accion, llamada.id, cancelar);

    expect(cancelaciones(fetch)).toHaveLength(esperadas);
    if (fecha === PASADA) expect(fetch).not.toHaveBeenCalled();
    expect(revision.efectoExterno).toBe(esperadas > 0);
    if (esperadas > 0) {
      expect(revision.queHaceAfuera).toContain("13 nov 2099");
      expect(revision.queHaceAfuera).toContain("correo de cancelación");
      expect(diferido).toEqual({ pendiente: false });
    }
    if (cancelar === false) expect(revision.aviso).toContain("No cancela la reserva del 13 nov 2099");
    const [guardada] = await db.select().from(calls).where(eq(calls.id, llamada.id));
    expect(guardada.anuladoEn).not.toBeNull();
    expect(guardada.huellaFila).toBe("calendly:CITA");
  });

  // Falla si un error de Calendly revierte la anulación o la deja sin la nota de reintentar en el deal.
  it("si Calendly falla, la cita queda anulada y el deal tiene la nota para reintentar", async () => {
    vi.stubGlobal("fetch", calendlyFalso(500));
    const llamada = await cita(FUTURA);

    const { diferido } = await anular("anular_llamada", llamada.id);

    expect(diferido).toEqual({ pendiente: true });
    expect((await db.select().from(calls).where(eq(calls.id, llamada.id)))[0].anuladoEn).not.toBeNull();
    const notas = await db.select().from(dealActividades).where(eq(dealActividades.dealId, dealId));
    expect(notas.map((nota) => nota.nota)).toContainEqual(expect.stringContaining("Reintenta"));
  });
});
