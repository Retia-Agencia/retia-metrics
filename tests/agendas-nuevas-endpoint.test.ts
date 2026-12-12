import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { calls, changeLog, deals, leads, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";

/**
 * `POST /api/agendas-nuevas` (ticket 553) por su puerta pública: qué llamadas avisa y qué texto lleva cada una.
 */

const holder: { db: Db | null } = { db: null };
vi.mock("@/lib/db", () => ({ get db() { return holder.db; } }));
vi.mock("@/lib/auth/guards", () => ({
  respuestaDeError(error: { status?: number; message?: string }) {
    return Response.json({ error: error.message ?? "Error interno." }, { status: error.status ?? 500 });
  },
}));

import { POST } from "@/app/api/agendas-nuevas/route";

const SECRETO = "secreto-553";
const anterior = process.env.SEMAFORO_SECRETO;
const AHORA = new Date("2026-12-10T15:00:00-05:00");
const haceMinutos = (m: number) => new Date(AHORA.getTime() - m * 60_000);
const enHoras = (h: number) => new Date(AHORA.getTime() + h * 3_600_000);

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let ana: string;
let secuencia = 0;

beforeAll(async () => ({ db, cerrar, vaciar } = await crearBaseReutilizable()));

beforeEach(async () => {
  await vaciar();
  holder.db = db;
  process.env.SEMAFORO_SECRETO = SECRETO;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
  const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, nombre: "Tactical Investor", slug: "tactical" }).returning();
  programId = programa.id;
  [{ id: ana }] = await db.insert(users).values({ email: "ana@retia.test", nombre: "Ana Pérez", rol: "closer", closerId: "Ana" }).returning();
});

afterEach(() => {
  holder.db = null;
  vi.useRealTimers();
  if (anterior === undefined) delete process.env.SEMAFORO_SECRETO;
  else process.env.SEMAFORO_SECRETO = anterior;
});

afterAll(async () => cerrar());

async function dealDeAna(): Promise<string> {
  const [lead] = await db.insert(leads).values({
    fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: `lead-${++secuencia}@retia.test`,
    nombre: "Camila Prueba", telefono: "573001112233",
  }).returning();
  const [d] = await db.insert(deals).values({ programId, leadId: lead.id, ownerUserId: ana, etapa: "agendado" }).returning();
  return d.id;
}

async function dealDeBeto(beto: string): Promise<string> {
  const [lead] = await db.insert(leads).values({
    fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: `lead-${++secuencia}@retia.test`, nombre: "Diego Prueba",
  }).returning();
  const [d] = await db.insert(deals).values({ programId, leadId: lead.id, ownerUserId: beto, etapa: "agendado" }).returning();
  return d.id;
}

/** Una cita de Calendly que entró hace `minutos`, por defecto con deal y para dentro de dos horas. */
async function agenda(
  opciones: Partial<typeof calls.$inferInsert> & { minutos?: number; sinDeal?: boolean } = {},
): Promise<string> {
  const { minutos = 5, sinDeal = false, ...resto } = opciones;
  const [llamada] = await db.insert(calls).values({
    programId,
    dealId: sinDeal ? null : await dealDeAna(),
    origen: "calendly",
    resultado: "agendada",
    fechaAgenda: enHoras(2),
    createdAt: haceMinutos(minutos),
    ...resto,
  }).returning();
  return llamada.id;
}

function pedir(conSecreto = true, cuerpo: object = {}): Promise<Response> {
  return POST(new Request("https://crm.retia.test/api/agendas-nuevas", {
    method: "POST",
    headers: { ...(conSecreto ? { "x-semaforo-secreto": SECRETO } : {}), "content-type": "application/json" },
    body: JSON.stringify(cuerpo),
  }));
}

describe("aviso de agenda nueva", () => {
  it("con closerId solo avisa las llamadas de ese closer, por la llamada o por el dueño del deal (falla si un closer recibe las llamadas de otro)", async () => {
    const [{ id: beto }] = await db.insert(users).values({ email: "beto@retia.test", nombre: "Beto Rojas", rol: "closer", closerId: "Beto" }).returning();
    const porLlamada = await agenda({ closerUserId: beto });
    const porDeal = await agenda({ dealId: await dealDeBeto(beto) });
    await agenda();
    await agenda({ sinDeal: true });

    const { avisos } = await (await pedir(true, { closerId: beto })).json();
    expect(avisos.map((a: { llamadaId: string }) => a.llamadaId).sort()).toEqual([porLlamada, porDeal].sort());
    expect((await (await pedir()).json()).avisos).toHaveLength(4);
    expect((await pedir(true, { closerId: "no-es-uuid" })).status).toBe(400);
  });

  it("sin el secreto responde 401 sin cuerpo (falla si el endpoint queda abierto: nombre y celular sin sesión)", async () => {
    const respuesta = await pedir(false);
    expect(respuesta.status).toBe(401);
    expect(await respuesta.text()).toBe("");
  });

  it("avisa la agenda fresca con su texto y calla vieja, cancelada, anulada, pasada, creada por una persona o rellenada tarde (falla si el closer recibe un aviso que no es de una reserva de ahora)", async () => {
    const fresca = await agenda({ minutos: 5 });
    await agenda({ minutos: 45 });
    await agenda({ resultado: "cancelada" });
    await agenda({ anuladoEn: haceMinutos(1), anuladoPor: ana });
    await agenda({ fechaAgenda: haceMinutos(10) });
    // Entró hace 5 minutos pero Calendly la reservó hace dos horas: es un relleno tardío, no una reserva de ahora.
    await agenda({ raw: { reservadaEn: new Date(AHORA.getTime() - 2 * 3_600_000).toISOString() } });
    const deLaApp = await agenda();
    await db.insert(changeLog).values({ tabla: "calls", registroId: deLaApp, campo: "fechaAgenda", valorNuevo: "x", origen: "app", userId: ana });

    const { avisos } = await (await pedir()).json();
    expect(avisos.map((a: { llamadaId: string }) => a.llamadaId)).toEqual([fresca]);
    const renglones = avisos[0].texto.split("\n");
    expect(renglones.slice(0, 6)).toEqual([
      "🔥 *Agenda nueva · Tactical Investor*",
      "Camila Prueba",
      "📱 +573001112233",
      "🗓️ Cita: 10 dic 2026, 17:00",
      "Closer: Ana Pérez",
      "Acaba de agendar: llama ya.",
    ]);
    expect(renglones[6]).toMatch(/^https:\/\/crm\.retia\.test\/p\/tactical\/deals\/[0-9a-f-]{36}$/);
    expect(renglones).toHaveLength(7);
  });

  it("una reagenda lleva su propio título (falla si se anuncia como agenda nueva y el closer no sabe que ya hubo una cita)", async () => {
    const dealId = await dealDeAna();
    await agenda({ dealId, minutos: 90, resultado: "reagendada", fechaAgenda: haceMinutos(60), raw: { reservadaEn: haceMinutos(90).toISOString() } });
    const nueva = await agenda({ dealId, minutos: 2 });

    const { avisos } = await (await pedir()).json();
    expect(avisos).toHaveLength(1);
    expect(avisos[0].llamadaId).toBe(nueva);
    expect(avisos[0].texto.split("\n")[0]).toBe("🔁 *Reagendó · Tactical Investor*");
    expect(avisos[0].texto).toContain("Acaba de reagendar: llama ya.");
  });

  it("una llamada suelta se avisa con el nombre y el celular de raw, sin enlace ni closer (falla si se pierde porque no tiene deal)", async () => {
    await agenda({ sinDeal: true, raw: { nombre: "Daniela Suelta", telefono: "+57 300" } });

    const { avisos } = await (await pedir()).json();
    expect(avisos).toHaveLength(1);
    expect(avisos[0].texto).toBe([
      "🔥 *Agenda nueva · Tactical Investor*",
      "Daniela Suelta",
      "📱 +57 300",
      "🗓️ Cita: 10 dic 2026, 17:00",
      "Closer: Sin closer",
      "Acaba de agendar: llama ya.",
    ].join("\n"));
  });
});
