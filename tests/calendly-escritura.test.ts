/** Escritura contra Calendly: evento a agendar, API de reserva y horarios, asignación de evento personal y de membresía. Es base porque asigna y deja change_log. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sembrarIntegracion } from "./helpers/integracion-de-prueba";
import { eq } from "drizzle-orm";
import { changeLog, deals, leads, miembrosPrograma, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import {
  cancelarCita,
  eventoParaAgendar,
  horarioDelEvento,
  horasDisponibles,
  reservarCita,
  eventosDelUsuario,
} from "@/lib/calendly/escritura";
import { asignarEventoDeMembresia, autoAsignarEventoPersonal } from "@/lib/catalogo/usuarios";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";

const json = (status: number, cuerpo: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => cuerpo,
});

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let dealId: string;
let ownerId: string;
let membresiaId: string;

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});
afterAll(async () => cerrar());

beforeEach(async () => {
  await vaciar();
  const [programa] = await db.insert(programs).values({
    ...PROGRAMA_DE_PRUEBA,
    slug: "p-280",
    nombre: "P 280",
    calendlyUrl: "https://calendly.com/retia/round-robin",
  }).returning();
  programId = programa.id;
  await sembrarIntegracion(db, programId, "calendly", { token: "token-280", claveFirma: "firma-280" });
  const [owner] = await db.insert(users).values({ email: "owner@retia.co", nombre: "Nico", rol: "closer" }).returning();
  ownerId = owner.id;
  const [m] = await db.insert(miembrosPrograma).values({
    programId,
    userId: ownerId,
    calendlyEmail: "nico@calendly.co",
    calendlyEventType: "https://api.calendly.com/event_types/PERSONAL",
  }).returning();
  membresiaId = m.id;
  const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: "ana@correo.co", nombre: "Ana" }).returning();
  const [deal] = await db.insert(deals).values({ programId, leadId: lead.id, ownerUserId: ownerId, etapa: "potencial" }).returning();
  dealId = deal.id;
});

describe("eventoParaAgendar", () => {
  it("usa el round robin guardado en setteo y lleva el código del deal", async () => {
    // El round robin ya está resuelto en `programs.calendly_event_type` (ADR 0098, 289):
    // `eventoParaAgendar` ya no lo busca por la API en cada reserva.
    await db.update(programs).set({ calendlyEventType: "https://api.calendly.com/event_types/RR" }).where(eq(programs.id, programId));
    const evento = await eventoParaAgendar(db, dealId);
    expect(evento).toMatchObject({
      eventTypeUri: "https://api.calendly.com/event_types/RR",
      conLocation: false,
      etiqueta: "Round robin del programa: Calendly asigna el closer",
    });
    expect(evento.tracking.codigoDeTracking).toBe(dealId.replaceAll("-", ""));
  });

  it("rechaza setteo sin round robin guardado", async () => {
    const error = await eventoParaAgendar(db, dealId).catch((e) => e);
    expect(error).toBeInstanceOf(ErrorDeApp);
    expect(error).toMatchObject({ status: 422, message: expect.stringContaining("Programa › Integraciones") });
  });

  it("usa el evento personal del dueño fuera de setteo", async () => {
    await db.update(deals).set({ etapa: "agendado" }).where(eq(deals.id, dealId));
    await expect(eventoParaAgendar(db, dealId)).resolves.toMatchObject({
      eventTypeUri: "https://api.calendly.com/event_types/PERSONAL",
      conLocation: true,
      tracking: { codigoDeTracking: null },
      etiqueta: "Agenda de Nico",
    });
  });

  // Falla si quien intenta agendar recibe un paso que no puede dar: el evento no se puede elegir sin cuenta, y sin dueño o
  // fuera del equipo no hay nada que elegir en Mi espacio.
  it.each([
    ["sin evento personal", async () => { await db.update(miembrosPrograma).set({ calendlyEventType: null }).where(eq(miembrosPrograma.id, membresiaId)); }, /^A Nico le falta elegir su evento personal .*Mi espacio › Info.*elige el evento personal.*regístrala a mano/],
    ["sin cuenta vinculada", async () => { await db.update(miembrosPrograma).set({ calendlyEventType: null, calendlyEmail: null }).where(eq(miembrosPrograma.id, membresiaId)); }, /^Nico no tiene su cuenta .*elige la cuenta y luego el evento personal/],
    ["fuera del equipo", async () => { await db.update(miembrosPrograma).set({ activo: false }).where(eq(miembrosPrograma.id, membresiaId)); }, /^Nico no está en el equipo de P 280.*Programa › Equipo/],
    ["sin dueño", async () => { await db.update(deals).set({ ownerUserId: null }).where(eq(deals.id, dealId)); }, /^El deal no tiene dueño/],
  ])("%s dice qué falta y qué hacer", async (_caso, preparar, mensaje) => {
    await db.update(deals).set({ etapa: "agendado" }).where(eq(deals.id, dealId));
    await preparar();
    await expect(eventoParaAgendar(db, dealId)).rejects.toMatchObject({ status: 422, message: expect.stringMatching(mensaje) });
  });
});

describe("API de escritura", () => {
  it("lee reglas por día que ya están en hora de Bogotá", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(200, { collection: [{ availability_rule: {
      timezone: "America/Bogota",
      rules: [{ type: "wday", wday: "thursday", intervals: [{ from: "18:30", to: "22:00" }] }],
    } }] }));
    await expect(horarioDelEvento("token", "evento", fetchImpl)).resolves.toEqual({
      dias: [{ wday: "thursday", intervalos: [{ desde: "18:30", hasta: "22:00" }] }],
      esRoundRobin: false,
    });
  });

  it("lee el horario semanal y convierte sus horas a Bogotá", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(200, { collection: [{ availability_rule: {
      timezone: "UTC",
      rules: [
        { type: "wday", wday: "monday", intervals: [{ from: "19:00", to: "22:00" }] },
        { type: "date", date: "2026-10-26", intervals: [{ from: "20:00", to: "21:00" }] },
      ],
    } }] }));

    await expect(horarioDelEvento("token", "evento", fetchImpl)).resolves.toEqual({
      dias: [{ wday: "monday", intervalos: [{ desde: "14:00", hasta: "17:00" }] }],
      esRoundRobin: false,
    });
    expect(fetchImpl.mock.calls[0][0]).toContain("event_type_availability_schedules?event_type=evento");
  });

  it("devuelve round robin sin enumerar hosts y null ante vacío o error", async () => {
    const roundRobin = vi.fn().mockResolvedValue(json(200, { collection: [
      { availability_rule: { timezone: "America/Bogota", rules: [] } },
      { availability_rule: { timezone: "America/Bogota", rules: [] } },
    ] }));
    await expect(horarioDelEvento("token", "evento", roundRobin)).resolves.toEqual({ dias: [], esRoundRobin: true });
    await expect(horarioDelEvento("token", "evento", vi.fn().mockResolvedValue(json(200, { collection: [] })))).resolves.toBeNull();
    await expect(horarioDelEvento("token", "evento", vi.fn().mockRejectedValue(new Error("sin red")))).resolves.toBeNull();
  });

  it("filtra horas disponibles", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(200, { collection: [
      { status: "available", start_time: "2026-10-20T14:00:00Z" },
      { status: "unavailable", start_time: "2026-10-20T15:00:00Z" },
    ] }));
    const desde = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const horas = await horasDisponibles("token", "evento", desde, new Date(desde.getTime() + 7 * 24 * 60 * 60 * 1000), fetchImpl);
    expect(horas.map((h) => h.toISOString())).toEqual(["2026-10-20T14:00:00.000Z"]);
  });

  // falla si el rechazo de parámetros de Calendly vuelve a subir en inglés, sin decir qué revisar ni dónde.
  it("traduce el rechazo de parámetros de Calendly a qué revisar", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(400, { title: "Invalid Argument", message: "The supplied parameters are invalid." }));
    const desde = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const error = await horasDisponibles("token", "evento", desde, new Date(desde.getTime() + 60_000), fetchImpl).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ErrorDeApp);
    expect((error as ErrorDeApp).message).not.toContain("supplied parameters");
    expect((error as ErrorDeApp).message).toContain("round robin");
  });

  // falla si un 401/403 de Calendly vuelve a subir su texto en inglés sin decir quién debe arreglar la conexión.
  it("traduce la falta de permiso de Calendly y dice quién lo arregla", async () => {
    for (const estado of [401, 403]) {
      const fetchImpl = vi.fn().mockResolvedValue(json(estado, { title: "Permission Denied", message: "You do not have permission to access this resource." }));
      const desde = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const error = await horasDisponibles("token", "evento", desde, new Date(desde.getTime() + 60_000), fetchImpl).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ErrorDeApp);
      expect((error as ErrorDeApp).message).not.toContain("You do not have");
      expect((error as ErrorDeApp).message).toContain("administra Calendly");
    }
  });

  it("pide horas desde el futuro y en menos de 7 días, como exige Calendly", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(200, { collection: [] }));
    const antes = Date.now();
    await horasDisponibles("token", "evento", new Date(antes - 60_000), new Date(antes + 7 * 24 * 60 * 60 * 1000), fetchImpl);
    const url = new URL(fetchImpl.mock.calls[0][0]);
    const inicio = new Date(url.searchParams.get("start_time")!).getTime();
    const fin = new Date(url.searchParams.get("end_time")!).getTime();
    expect(inicio).toBeGreaterThan(antes);
    expect(fin - inicio).toBeLessThan(7 * 24 * 60 * 60 * 1000);
  });

  it("reserva con las seis llaves de tracking y lee el evento", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(json(201, { resource: { uri: "https://api.calendly.com/invitees/INV", event: "https://api.calendly.com/scheduled_events/EV" } }))
      .mockResolvedValueOnce(json(200, { resource: {
        uri: "https://api.calendly.com/scheduled_events/EV",
        start_time: "2026-10-20T14:00:00Z",
        event_memberships: [{ user_email: "Host@Calendly.co" }],
        location: { join_url: "https://meet.google.com/abc" },
      } }));
    const cita = await reservarCita("token", {
      eventTypeUri: "https://api.calendly.com/event_types/E",
      startTime: new Date("2026-10-20T14:00:00Z"),
      invitado: { nombre: "Ana", correo: "ana@correo.co" },
      conLocation: true,
      tracking: { codigoDeTracking: "codigo" },
    }, fetchImpl);
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body.tracking).toEqual({ utm_source: "crm", utm_medium: "agenda", utm_campaign: null, utm_content: "codigo", utm_term: null, salesforce_uuid: null });
    expect(cita).toMatchObject({ uuidInvitado: "INV", uriEvento: "https://api.calendly.com/scheduled_events/EV", hostEmail: "host@calendly.co", joinUrl: "https://meet.google.com/abc" });
  });

  it("avisa que Calendly aceptó la reserva aunque falle la lectura del evento, y no avisa si la rechaza", async () => {
    // Falla si el aviso llega solo cuando todo sale bien: con el GET caído la persona vería un error genérico y
    // volvería a agendar una cita que ya existe (ticket 530). Y falla si avisa ante un rechazo: diría que reservó.
    const datos = {
      eventTypeUri: "https://api.calendly.com/event_types/E",
      startTime: new Date("2026-10-20T14:00:00Z"),
      invitado: { nombre: "Ana", correo: "ana@correo.co" },
      conLocation: false,
      tracking: { codigoDeTracking: null },
    };
    const aceptada = vi.fn();
    const conGetCaido = vi.fn()
      .mockResolvedValueOnce(json(201, { resource: { uri: "https://api.calendly.com/invitees/INV", event: "https://api.calendly.com/scheduled_events/EV" } }))
      .mockResolvedValueOnce(json(500, { message: "Internal error" }));
    await expect(reservarCita("token", { ...datos, alAceptar: aceptada }, conGetCaido)).rejects.toThrow("Internal error");
    // Primero sin el invitado (al 2xx) y luego con él, leído del cuerpo antes de pedir el evento.
    expect(aceptada.mock.calls).toEqual([[null], ["INV"]]);

    const rechazada = vi.fn();
    const conHoraOcupada = vi.fn().mockResolvedValueOnce(json(400, { message: "The selected time is not available" }));
    await expect(reservarCita("token", { ...datos, alAceptar: rechazada }, conHoraOcupada)).rejects.toThrow("not available");
    expect(rechazada).not.toHaveBeenCalled();
  });

  it("pone un tope de espera a cada llamada y lo vuelve un error claro", async () => {
    // Falla si no se manda `signal` (Calendly colgado deja la transacción abierta hasta un minuto) o si el
    // vencimiento sale como un error crudo en vez de uno de la app.
    const datos = {
      eventTypeUri: "https://api.calendly.com/event_types/E",
      startTime: new Date("2026-10-20T14:00:00Z"),
      invitado: { nombre: "Ana", correo: "ana@correo.co" },
      conLocation: false,
      tracking: { codigoDeTracking: null },
    };
    const colgado = vi.fn().mockRejectedValue(new DOMException("timeout", "TimeoutError"));
    await expect(reservarCita("token", datos, colgado)).rejects.toMatchObject({ status: 504 });
    const senal = (colgado.mock.calls[0][1] as { signal?: AbortSignal }).signal;
    expect(senal).toBeInstanceOf(AbortSignal);
    expect(senal?.aborted).toBe(false);
  });

  it.each([
    [403, "Event is already canceled", "ya_cancelada"],
    [400, "Event in the past", "pasada"],
    [201, "", "cancelada"],
  ])("clasifica la cancelación %s", async (status, message, esperado) => {
    await expect(cancelarCita("token", "https://api.calendly.com/scheduled_events/EV", "Cancelada", vi.fn().mockResolvedValue(json(status as number, { message })))).resolves.toBe(esperado);
  });
});

describe("eventosDelUsuario", () => {
  it("ofrece solo eventos individuales: un round robin no es la agenda del closer", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(json(200, { resource: { current_organization: "https://api.calendly.com/organizations/O" } }))
      .mockResolvedValueOnce(json(200, { collection: [{ user: { uri: "https://api.calendly.com/users/U" } }], pagination: {} }))
      .mockResolvedValueOnce(json(200, { collection: [
        { uri: "https://api.calendly.com/event_types/SOLO", name: "30 minutos", active: true, pooling_type: null },
        { uri: "https://api.calendly.com/event_types/RR", name: "Postulación", active: true, pooling_type: "round_robin" },
      ], pagination: {} }));
    await expect(eventosDelUsuario("token", "nico@calendly.co", fetchImpl)).resolves.toEqual([
      { uri: "https://api.calendly.com/event_types/SOLO", nombre: "30 minutos", schedulingUrl: null },
    ]);
  });
});

describe("autoAsignarEventoPersonal", () => {
  const eventos = (lista: unknown[]) => vi.fn()
    .mockResolvedValueOnce(json(200, { resource: { current_organization: "https://api.calendly.com/organizations/O" } }))
    .mockResolvedValueOnce(json(200, { collection: [{ user: { uri: "https://api.calendly.com/users/U" } }], pagination: {} }))
    .mockResolvedValueOnce(json(200, { collection: lista, pagination: {} }));
  const individual = (id: string, url: string) => ({ uri: `https://api.calendly.com/event_types/${id}`, name: id, active: true, pooling_type: null, scheduling_url: url });

  beforeEach(async () => {
    await db.update(miembrosPrograma).set({ calendlyEventType: null }).where(eq(miembrosPrograma.id, membresiaId));
  });

  it("asigna el único individual, sin contar el evento del formulario del programa, y deja rastro", async () => {
    const fetchImpl = eventos([individual("FORM", "https://calendly.com/retia/round-robin"), individual("MIO", "https://calendly.com/nico/30min")]);
    await expect(autoAsignarEventoPersonal(db, ownerId, membresiaId, { fetch: fetchImpl })).resolves.toBe("asignado");
    const [m] = await db.select().from(miembrosPrograma).where(eq(miembrosPrograma.id, membresiaId));
    expect(m.calendlyEventType).toBe("https://api.calendly.com/event_types/MIO");
    const rastros = await db.select().from(changeLog).where(eq(changeLog.registroId, membresiaId));
    expect(rastros.some((r) => r.campo === "calendlyEventType" && r.valorNuevo === m.calendlyEventType)).toBe(true);
  });

  it("no adivina con dos candidatos", async () => {
    const fetchImpl = eventos([individual("A", "https://calendly.com/nico/a"), individual("B", "https://calendly.com/nico/b")]);
    await expect(autoAsignarEventoPersonal(db, ownerId, membresiaId, { fetch: fetchImpl })).resolves.toBe("sin_cambio");
    const [m] = await db.select().from(miembrosPrograma).where(eq(miembrosPrograma.id, membresiaId));
    expect(m.calendlyEventType).toBeNull();
  });

  it("no pisa un evento ya escogido", async () => {
    await db.update(miembrosPrograma).set({ calendlyEventType: "https://api.calendly.com/event_types/ELEGIDO" }).where(eq(miembrosPrograma.id, membresiaId));
    const fetchImpl = vi.fn();
    await expect(autoAsignarEventoPersonal(db, ownerId, membresiaId, { fetch: fetchImpl })).resolves.toBe("sin_cambio");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("asignarEventoDeMembresia", () => {
  it("valida pertenencia y deja change_log", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(json(200, { resource: { current_organization: "https://api.calendly.com/organizations/O" } }))
      .mockResolvedValueOnce(json(200, { collection: [{ user: { uri: "https://api.calendly.com/users/U" } }], pagination: {} }))
      .mockResolvedValueOnce(json(200, { collection: [{ uri: "https://api.calendly.com/event_types/NUEVO", name: "30 minutos", active: true }], pagination: {} }));
    await asignarEventoDeMembresia(db, ownerId, { membresiaId, calendlyEventType: "https://api.calendly.com/event_types/NUEVO" }, { fetch: fetchImpl });
    const [m] = await db.select().from(miembrosPrograma).where(eq(miembrosPrograma.id, membresiaId));
    const rastros = await db.select().from(changeLog).where(eq(changeLog.registroId, membresiaId));
    expect(m.calendlyEventType).toBe("https://api.calendly.com/event_types/NUEVO");
    expect(rastros.some((r) => r.campo === "calendlyEventType")).toBe(true);
  });

  it("impide que otro closer cambie la membresía", async () => {
    const [otro] = await db.insert(users).values({ email: "otro@retia.co", rol: "closer" }).returning();
    await expect(asignarEventoDeMembresia(db, otro.id, { membresiaId, calendlyEventType: null })).rejects.toThrow("Solo puedes cambiar tu propio evento");
  });
});
