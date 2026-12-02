import { createHmac } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { calls, deals, entregasWebhook, integraciones, leads, miembrosPrograma, notificacionesCalendly, programs, sobresCrudos, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { abrirDeal } from "@/lib/deals/mover-etapa";
import { agregarLlamada, reagendarLlamada } from "@/lib/deals/llamadas";
import { aplicarReglaDeDeal } from "@/lib/ingesta/regla-de-deals";
import { aplicarEventoDeCalendly } from "@/lib/calendly/eventos-de-cita";
import { entregasDePrograma, entregasHuerfanas } from "@/lib/queries/entregas-webhook";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { sembrarIntegracion } from "./helpers/integracion-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";

/**
 * El webhook de Calendly (ticket 096, A5) invocando la RUTA real con eventos firmados,
 * contra PGlite con todas las migraciones. Lo que protege:
 *  - sin firma buena la base no se mueve; con firma buena el evento NUNCA se pierde
 *    (sobre crudo + 200, aunque no se entienda);
 *  - Calendly reintenta: repetir un evento no duplica ni mueve dos veces;
 *  - una reagenda conserva la llamada anterior y crea otra, en los dos ordenes posibles;
 *  - el programa sale de la URL: un evento firmado para otro programa no toca este.
 */

const holder: { db: Db | null } = { db: null };
vi.mock("@/lib/db", () => ({
  get db() {
    return holder.db;
  },
}));

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let otroProgramId: string;
let leadId: string;
let dealId: string;
let maru: string;
const CLAVE = "clave-de-firma-tactical";
const CLAVE_OTRO = "clave-de-firma-otro";

function firmar(cuerpo: string, clave = CLAVE): string {
  const t = Math.floor(Date.now() / 1000);
  return `t=${t},v1=${createHmac("sha256", clave).update(`${t}.${cuerpo}`, "utf8").digest("hex")}`;
}

async function invocar(programa: string, cuerpo: string, firma: string | null): Promise<Response> {
  const { POST } = await import("@/app/api/webhooks/calendly/[programa]/route");
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (firma !== null) headers["Calendly-Webhook-Signature"] = firma;
  const req = new Request(`https://app.retia.co/api/webhooks/calendly/${programa}`, { method: "POST", headers, body: cuerpo });
  return POST(req, { params: Promise.resolve({ programa }) });
}

const uri = (uuid: string) => `https://api.calendly.com/scheduled_events/EV/invitees/${uuid}`;
let secuenciaEvento = 0;
const instanteEvento = () => new Date(Date.UTC(2026, 9, 6, 12, 0, secuenciaEvento++)).toISOString();

function creado(uuid: string, extra: { inicio?: string; viejo?: string; correo?: string; host?: string } = {}) {
  return {
    event: "invitee.created",
    created_at: instanteEvento(),
    payload: {
      uri: uri(uuid),
      email: extra.correo ?? "ana@correo.co",
      rescheduled: false,
      old_invitee: extra.viejo ? uri(extra.viejo) : null,
      scheduled_event: {
        start_time: extra.inicio ?? "2026-10-02T15:00:00.000000Z",
        event_memberships: [{ user_email: extra.host ?? "maru.tactical@calendly.co" }],
      },
    },
  };
}
const cancelado = (uuid: string, reagendada = false) => ({
  event: "invitee.canceled",
  created_at: instanteEvento(),
  payload: { uri: uri(uuid), rescheduled: reagendada },
});
const noShow = (uuid: string, retirado = false) => ({
  event: retirado ? "invitee_no_show.deleted" : "invitee_no_show.created",
  created_at: instanteEvento(),
  payload: { uri: uri(uuid) },
});

async function enviar(evento: unknown, programa = programId, clave = CLAVE): Promise<Response> {
  const cuerpo = JSON.stringify(evento);
  return invocar(programa, cuerpo, firmar(cuerpo, clave));
}

const llamadas = () => db.select().from(calls).where(eq(calls.programId, programId));
async function etapa() {
  const [d] = await db.select({ etapa: deals.etapa, pendiente: deals.pendiente, owner: deals.ownerUserId }).from(deals).where(eq(deals.id, dealId));
  return d;
}

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => {
  await vaciar();
  secuenciaEvento = 0;
  holder.db = db;
  const [p] = await db
    .insert(programs)
    .values({ ...PROGRAMA_DE_PRUEBA, slug: "tactical", nombre: "Tactical" })
    .returning();
  programId = p.id;
  const [o] = await db
    .insert(programs)
    .values({ ...PROGRAMA_DE_PRUEBA, slug: "otro", nombre: "Otro" })
    .returning();
  otroProgramId = o.id;
  await sembrarIntegracion(db, programId, "calendly", { token: "token", claveFirma: CLAVE });
  await sembrarIntegracion(db, otroProgramId, "calendly", { token: "token", claveFirma: CLAVE_OTRO });
  const [l] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: "ana@correo.co", nombre: "Ana" }).returning();
  leadId = l.id;
  dealId = await abrirDeal(db, { leadId, programId, etapa: "registrado", actor: { tipo: "sistema" } });
  const [m] = await db.insert(users).values({ email: "maru@retiagrowth.com", rol: "closer" }).returning();
  maru = m.id;
  await db.insert(miembrosPrograma).values({ userId: maru, programId, calendlyEmail: "maru.tactical@calendly.co" });
});

afterEach(async () => {
  holder.db = null;
});

afterAll(async () => {
  await cerrar();
});

describe("rechazos: la base no se mueve", () => {
  it("id mal formado o programa inexistente: 404 huerfana", async () => {
    const cuerpo = JSON.stringify(creado("A"));
    expect((await invocar("no-es-uuid", cuerpo, firmar(cuerpo))).status).toBe(404);
    expect((await invocar(crypto.randomUUID(), cuerpo, firmar(cuerpo))).status).toBe(404);
    expect(await llamadas()).toHaveLength(0);
    expect(await db.select().from(sobresCrudos)).toHaveLength(0);
    expect((await entregasHuerfanas(null, db)).entregas.map((e) => e.motivo)).toEqual(["fuente_no_encontrada", "fuente_no_encontrada"]);
  });

  it("programa sin clave (no conectado): 401 sin_secreto", async () => {
    await db.delete(integraciones).where(and(eq(integraciones.programId, programId), eq(integraciones.tipo, "calendly")));
    expect((await enviar(creado("A"))).status).toBe(401);
    const [e] = await db.select().from(entregasWebhook);
    expect(e.motivo).toBe("sin_secreto");
    expect(e.programId).toBe(programId);
  });

  it("sin firma, firma de otra clave: 401, sin sobre ni llamada", async () => {
    const cuerpo = JSON.stringify(creado("A"));
    expect((await invocar(programId, cuerpo, null)).status).toBe(401);
    expect((await invocar(programId, cuerpo, firmar(cuerpo, CLAVE_OTRO))).status).toBe(401);
    expect(await llamadas()).toHaveLength(0);
    expect(await db.select().from(sobresCrudos)).toHaveLength(0);
    const motivos = (await db.select().from(entregasWebhook)).map((e) => e.motivo).sort();
    expect(motivos).toEqual(["firma_ausente", "firma_invalida"]);
  });

  it("frontera: un evento firmado para OTRO programa no toca las citas de este", async () => {
    await enviar(creado("A"));
    const res = await enviar(cancelado("A"), otroProgramId, CLAVE_OTRO);
    expect(res.status).toBe(200);
    const [c] = await llamadas();
    expect(c.resultado).toBe("agendada");
    expect((await etapa()).etapa).toBe("agendado");
  });
});

describe("una cita nueva", () => {
  it("se cuelga del deal, lo lleva a Agendado, la host se queda el deal, y el sobre queda", async () => {
    const res = await enviar(creado("A"));
    expect(res.status).toBe(200);
    const [c] = await llamadas();
    expect(c.dealId).toBe(dealId);
    expect(c.fechaAgenda?.toISOString()).toBe("2026-10-02T15:00:00.000Z");
    expect(c.closerUserId).toBe(maru);
    expect(await etapa()).toEqual({ etapa: "agendado", owner: maru, pendiente: null });
    expect(await db.select().from(notificacionesCalendly)).toMatchObject([
      { userId: maru, programId, dealId, callId: c.id, tipo: "cita_nueva", leidaEn: null },
    ]);

    const [s] = await db.select().from(sobresCrudos);
    expect(s).toMatchObject({ origen: "calendly", sourceId: null, programId, error: null });
    const [e] = (await entregasDePrograma(programId, null, db)).entregas;
    expect(e).toMatchObject({ motivo: "procesado", codigoHttp: 200, fuenteNombre: "Calendly", reprocesable: false });
    expect((await entregasHuerfanas(null, db)).entregas).toHaveLength(0);
  });

  it("repetida (Calendly reintenta): una sola llamada", async () => {
    const entrega = creado("A");
    await enviar(entrega);
    await enviar(entrega);
    expect(await llamadas()).toHaveLength(1);
    expect(await db.select().from(notificacionesCalendly)).toHaveLength(1);
  });

  it("antes que el envio: queda suelta y el 052 la ADOPTA en vez de chocar", async () => {
    await enviar(creado("B", { correo: "nuevo@correo.co" }));
    const [suelta] = await llamadas();
    expect(suelta.dealId).toBeNull();

    // Llega el envio "Con Calendly" del lead nuevo, con la misma cita.
    const [nuevo] = await db
      .insert(leads)
      .values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: "nuevo@correo.co", nombre: "Nuevo", calificacion: "con_calendly" })
      .returning();
    await aplicarReglaDeDeal(
      db,
      { id: nuevo.id, programId, emailNormalizado: "nuevo@correo.co", hechos: { esParcial: false, agendo: true, leadQuality: null } },
      { estado: "vigente", inicio: new Date("2026-10-02T15:00:00.000Z"), uuidInvitado: "B", correoHost: null },
    );
    const todas = await llamadas();
    expect(todas).toHaveLength(1);
    const [dealNuevo] = await db.select().from(deals).where(eq(deals.leadId, nuevo.id));
    expect(todas[0].dealId).toBe(dealNuevo.id);
    expect(dealNuevo.etapa).toBe("agendado");
  });
});

describe("cancelacion y no-show", () => {
  it("cancelada: la llamada pasa a cancelada y el deal a Re-agenda; repetirla no hace nada", async () => {
    await enviar(creado("A"));
    await enviar(cancelado("A"));
    await enviar(cancelado("A"));
    const [c] = await llamadas();
    expect(c.resultado).toBe("cancelada");
    expect(await etapa()).toMatchObject({ etapa: "agendado", pendiente: "reagenda" });
    expect((await db.select().from(notificacionesCalendly)).map((n) => n.tipo)).toEqual([
      "cita_nueva",
      "cita_cancelada",
    ]);
  });

  it("la cancelacion de una cita que el CRM no conoce: 200 y nada inventado", async () => {
    expect((await enviar(cancelado("DESCONOCIDA"))).status).toBe(200);
    expect(await llamadas()).toHaveLength(0);
    expect((await etapa()).etapa).toBe("registrado");
  });

  it("no-show y su retiro: ida y vuelta de la llamada y del deal", async () => {
    await enviar(creado("A"));
    await enviar(noShow("A"));
    expect((await llamadas())[0].resultado).toBe("no_show");
    expect(await etapa()).toMatchObject({ etapa: "agendado", pendiente: "reagenda" });
    await enviar(noShow("A", true));
    expect((await llamadas())[0].resultado).toBe("agendada");
    expect((await etapa()).etapa).toBe("agendado");
    // Un segundo no-show tras corregir es un evento nuevo, no un retry silenciado.
    await enviar(noShow("A"));
    expect((await db.select().from(notificacionesCalendly)).map((n) => n.tipo)).toEqual([
      "cita_nueva",
      "cita_no_show",
      "cita_no_show_corregida",
      "cita_no_show",
    ]);
  });

  it("no retira el no-show viejo cuando el deal ya tiene una cita posterior", async () => {
    // Falla si borrar el no-show en Calendly revive una cita anterior y deja dos citas agendadas.
    await enviar(creado("A"));
    await enviar(noShow("A"));
    const [vieja] = await llamadas();
    await db.update(calls).set({ createdAt: new Date("2026-10-01T12:00:00Z") }).where(eq(calls.id, vieja.id));
    await enviar(creado("B", { inicio: "2026-10-05T16:00:00Z" }));
    const [posterior] = (await llamadas()).filter((call) => call.huellaFila === "calendly:B");
    await db.update(calls).set({ createdAt: new Date("2026-10-03T12:00:00Z") }).where(eq(calls.id, posterior.id));

    const efecto = await aplicarEventoDeCalendly(db, programId, {
      tipo: "no_show_retirado", uuidInvitado: "A", claveEvento: "no-show-retirado:A",
    });

    expect(efecto).toEqual({ tipo: "sin_cambio", motivo: "El deal ya tiene una cita vigente posterior." });
    expect((await llamadas()).find((call) => call.id === vieja.id)?.resultado).toBe("no_show");
  });

  it("un no-show no pisa una llamada que ya ocurrio", async () => {
    await enviar(creado("A"));
    await db.update(calls).set({ resultado: "show" }).where(eq(calls.programId, programId));
    await enviar(noShow("A"));
    expect((await llamadas())[0].resultado).toBe("show");
  });
});

describe("reagenda: conserva la cita anterior y crea otra", () => {
  async function verificar() {
    const todas = await llamadas();
    expect(todas).toHaveLength(2);
    expect(todas.find((call) => call.huellaFila === "calendly:VIEJA")).toMatchObject({
      dealId, resultado: "reagendada", fechaAgenda: new Date("2026-10-02T15:00:00.000Z"),
    });
    expect(todas.find((call) => call.huellaFila === "calendly:NUEVA")).toMatchObject({
      dealId, resultado: "agendada", fechaAgenda: new Date("2026-10-05T16:00:00.000Z"),
    });
    expect((await etapa()).etapa).toBe("agendado");
  }

  it("primero la cancelacion (rescheduled) y despues la cita nueva", async () => {
    // Falla si el orden cancelación → creación pierde la cita anterior o no crea la nueva.
    await enviar(creado("VIEJA"));
    await enviar(cancelado("VIEJA", true));
    expect((await etapa()).etapa).toBe("agendado");
    await enviar(creado("NUEVA", { viejo: "VIEJA", inicio: "2026-10-05T16:00:00Z" }));
    await verificar();
  });

  it("primero la cita nueva y despues la cancelacion; y repetir la nueva no duplica", async () => {
    // Falla si una reagenda nacida en Calendly copia las notas privadas de la cita anterior.
    await enviar(creado("VIEJA"));
    await db.update(calls).set({ notas: "Nota escrita por la closer" }).where(eq(calls.huellaFila, "calendly:VIEJA"));
    await enviar(creado("NUEVA", { viejo: "VIEJA", inicio: "2026-10-05T16:00:00Z" }));
    await enviar(cancelado("VIEJA", true));
    await enviar(creado("NUEVA", { viejo: "VIEJA", inicio: "2026-10-05T16:00:00Z" }));
    await verificar();
    expect((await llamadas()).find((call) => call.huellaFila === "calendly:NUEVA")?.notas).toBeNull();
  });

  it("parte también la sucesora CRM sin cambiarle la fecha", async () => {
    // Falla si adoptar la reagenda de Calendly mueve la fecha propia del placeholder CRM.
    await enviar(creado("VIEJA"));
    const [vieja] = await llamadas();
    const crm = await reagendarLlamada(
      db,
      { userId: maru, rol: "closer", operaComoCloser: false },
      { callId: vieja.id, fechaAgenda: new Date("2026-10-04T16:00:00Z") },
    );

    await enviar(creado("NUEVA", { viejo: "VIEJA", inicio: "2026-10-05T16:00:00Z" }));

    const todas = await llamadas();
    expect(todas).toHaveLength(3);
    expect(todas.find((call) => call.id === vieja.id)?.resultado).toBe("reagendada");
    expect(todas.find((call) => call.id === crm.callId)).toMatchObject({
      resultado: "reagendada",
      origen: "crm",
      huellaFila: null,
      fechaAgenda: new Date("2026-10-04T16:00:00Z"),
      closerUserId: maru,
    });
    expect(todas.find((call) => call.huellaFila === "calendly:NUEVA")).toMatchObject({
      resultado: "agendada", origen: "calendly", fechaAgenda: new Date("2026-10-05T16:00:00Z"),
    });
    expect(todas.filter((call) => call.resultado === "agendada" && call.anuladoEn == null)).toHaveLength(1);
  });

  it("conserva el no-show viejo y parte la sucesora CRM", async () => {
    // Falla si Calendly revive un no-show o consume el placeholder que creó la closer.
    await enviar(creado("VIEJA"));
    const [vieja] = await llamadas();
    await enviar(noShow("VIEJA"));
    const crm = await agregarLlamada(
      db,
      { userId: maru, rol: "closer", operaComoCloser: false },
      { dealId, fechaAgenda: new Date("2026-10-05T16:00:00Z") },
    );

    await enviar(creado("NUEVA", { viejo: "VIEJA", inicio: "2026-10-05T16:00:00Z" }));

    const todas = await llamadas();
    expect(todas).toHaveLength(3);
    expect(todas.find((call) => call.id === vieja.id)?.resultado).toBe("no_show");
    expect(todas.find((call) => call.id === crm.callId)).toMatchObject({
      resultado: "reagendada",
      origen: "crm",
      huellaFila: null,
      fechaAgenda: new Date("2026-10-05T16:00:00Z"),
    });
    expect(todas.find((call) => call.huellaFila === "calendly:NUEVA")).toMatchObject({
      resultado: "agendada", origen: "calendly", fechaAgenda: new Date("2026-10-05T16:00:00Z"),
    });
    expect(todas.filter((call) => call.resultado === "agendada" && call.anuladoEn == null)).toHaveLength(1);
  });

  it("conserva la cancelada y parte la sucesora CRM", async () => {
    // Falla si Calendly revive una cancelada o consume el placeholder que creó la closer.
    await enviar(creado("VIEJA"));
    const [vieja] = await llamadas();
    await enviar(cancelado("VIEJA"));
    const crm = await agregarLlamada(
      db,
      { userId: maru, rol: "closer", operaComoCloser: false },
      { dealId, fechaAgenda: new Date("2026-10-05T16:00:00Z") },
    );

    await enviar(creado("NUEVA", { viejo: "VIEJA", inicio: "2026-10-05T16:00:00Z" }));

    const todas = await llamadas();
    expect(todas).toHaveLength(3);
    expect(todas.find((call) => call.id === vieja.id)?.resultado).toBe("cancelada");
    expect(todas.find((call) => call.id === crm.callId)).toMatchObject({
      resultado: "reagendada",
      origen: "crm",
      huellaFila: null,
      fechaAgenda: new Date("2026-10-05T16:00:00Z"),
    });
    expect(todas.find((call) => call.huellaFila === "calendly:NUEVA")).toMatchObject({
      resultado: "agendada", origen: "calendly", fechaAgenda: new Date("2026-10-05T16:00:00Z"),
    });
    expect(todas.filter((call) => call.resultado === "agendada" && call.anuladoEn == null)).toHaveLength(1);
  });

  it("una reagenda con otra host asigna la nueva llamada a esa closer", async () => {
    // Falla si cambiar de host reescribe la responsable histórica en vez de asignar la cita nueva.
    const [andrea] = await db.insert(users).values({ email: "andrea@retiagrowth.com", rol: "closer" }).returning();
    await db.insert(miembrosPrograma).values({ userId: andrea.id, programId, calendlyEmail: "andrea@calendly.co" });
    await enviar(creado("VIEJA"));
    const [antes] = await llamadas();
    await enviar(creado("NUEVA", { viejo: "VIEJA", host: "andrea@calendly.co" }));
    const despues = await llamadas();
    expect(despues).toHaveLength(2);
    expect(despues.find((call) => call.id === antes.id)).toMatchObject({ closerUserId: maru, resultado: "reagendada" });
    expect(despues.find((call) => call.huellaFila === "calendly:NUEVA")).toMatchObject({ closerUserId: andrea.id, resultado: "agendada" });
  });

  it("si la vieja ya estaba cancelada, conserva ese resultado y el deal vuelve a Agendado", async () => {
    // Falla si una reagenda borra el resultado cancelada de la cita anterior.
    await enviar(creado("VIEJA"));
    await enviar(cancelado("VIEJA"));
    expect(await etapa()).toMatchObject({ etapa: "agendado", pendiente: "reagenda" });
    await enviar(creado("NUEVA", { viejo: "VIEJA", inicio: "2026-10-05T16:00:00Z" }));
    const todas = await llamadas();
    expect(todas).toHaveLength(2);
    expect(todas.find((call) => call.huellaFila === "calendly:VIEJA")?.resultado).toBe("cancelada");
    expect(todas.find((call) => call.huellaFila === "calendly:NUEVA")?.resultado).toBe("agendada");
    expect((await etapa()).etapa).toBe("agendado");
  });
});

describe("caja negra", () => {
  it("un cuerpo que no se entiende: 200, sobre con error, entrega contenido_invalido", async () => {
    const cuerpo = "{ roto";
    expect((await invocar(programId, cuerpo, firmar(cuerpo))).status).toBe(200);
    const [s] = await db.select().from(sobresCrudos).where(and(eq(sobresCrudos.programId, programId)));
    expect(s.error).toMatch(/JSON/);
    const [e] = await db.select().from(entregasWebhook);
    expect(e.motivo).toBe("contenido_invalido");
  });

  it("un evento que no se escucha: 200 procesado, nada escrito", async () => {
    expect((await enviar({ event: "routing_form_submission.created", payload: {} })).status).toBe(200);
    expect(await llamadas()).toHaveLength(0);
  });
});
