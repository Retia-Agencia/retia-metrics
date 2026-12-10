import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { changeLog, dealEtapaHistorial, deals, leads, miembrosPrograma, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { eventosDeshacibles } from "@/lib/deshacer/deshacer";
import { incluyendoAnulados } from "@/lib/queries/vigente";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";

/**
 * Ticket 140 — crear un deal a mano. Se prueba por la server action real, invocada a mano
 * como la invoca un atacante (AGENTS.md: "un contrato que nadie mordio es una creencia"):
 *
 *  1. Sobre un lead sin deal abierto, el deal nace en la etapa de entrada, por el motor,
 *     con su fila de historial y su rastro en `change_log`.
 *  2. Sobre un lead con deal abierto, el rechazo trae el id del existente y la base no se
 *     mueve.
 *  3. Forjada contra un programa sin membresia, responde 404 y no escribe nada.
 */

const auth = vi.fn();
vi.mock("@/lib/auth", () => ({ auth }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

let db: Db;
vi.mock("@/lib/db", () => ({
  get db() {
    return db;
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

let cerrar: () => Promise<void>;

let vaciar: () => Promise<void>;
let programaA: string;
let programaB: string;
let closerA: string;
let gerente: string;
let developer: string;
let leadN = 0;

const sesion = (id: string, rol: string, closerId: string | null) => ({ user: { id, email: `${id}@x.co`, rol, closerId } });
const acciones = () => import("@/app/(app)/p/[programa]/deals/acciones");

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => {
  await vaciar();
  auth.mockReset();
  const [a] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "a", nombre: "A" }).returning();
  programaA = a.id;
  const [b] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "b", nombre: "B" }).returning();
  programaB = b.id;
  const [c] = await db.insert(users).values({ email: "maru@retiagrowth.com", rol: "closer", closerId: "Maru" }).returning();
  closerA = c.id;
  const [g] = await db.insert(users).values({ email: "gerente@retiagrowth.com", rol: "gerente" }).returning();
  gerente = g.id;
  const [d] = await db.insert(users).values({ email: "dev@retiagrowth.com", rol: "developer", closerId: "Dev" }).returning();
  developer = d.id;
  // Maru vende solo en A. El developer no tiene ninguna membresia: no se le restringe nada.
  await db.insert(miembrosPrograma).values({ userId: closerA, programId: programaA, activo: true });
}, 60_000);

afterAll(async () => {
  await cerrar();
});

async function nuevoLead(programId: string) {
  const [l] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: `lead${++leadN}@correo.co`, nombre: `Lead ${leadN}` }).returning();
  return l.id;
}

async function dealsDe(leadId: string) {
  return db.select().from(deals).where(and(eq(deals.leadId, leadId), incluyendoAnulados(deals)));
}

/** Una foto de todo lo que una escritura podria mover. */
async function foto() {
  const [d, l, h, c] = await Promise.all([
    db.select({ id: deals.id }).from(deals).where(incluyendoAnulados(deals)),
    db.select({ id: leads.id }).from(leads),
    db.select({ id: dealEtapaHistorial.id }).from(dealEtapaHistorial),
    db.select({ id: changeLog.id }).from(changeLog),
  ]);
  return { deals: d.length, leads: l.length, historial: h.length, changeLog: c.length };
}

describe("crear un deal sobre un lead sin deal abierto", () => {
  it("nace en En gestión (ADR 0071 punto 6), con el closer de dueño, su historial y su rastro", async () => {
    const leadId = await nuevoLead(programaA);
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));

    const r = await (await acciones()).crearDeal({ programId: programaA, lead: { tipo: "existente", leadId } });

    expect(r).toMatchObject({ ok: true, leadCreado: false });
    const dealId = (r as { dealId: string }).dealId;
    const [d] = await dealsDe(leadId);
    expect(d).toMatchObject({ id: dealId, etapa: "en_gestion", ownerUserId: closerA, creadoPor: closerA, programId: programaA });
    expect(d.ownerNovedadEn).toBeNull();

    const historial = await db.select().from(dealEtapaHistorial).where(eq(dealEtapaHistorial.dealId, dealId));
    expect(historial).toEqual([expect.objectContaining({ de: null, a: "en_gestion", userId: closerA })]);

    const rastro = await db
      .select()
      .from(changeLog)
      .where(and(eq(changeLog.tabla, "deals"), eq(changeLog.registroId, dealId)));
    expect(rastro.length).toBeGreaterThan(0);
    expect(rastro.every((f) => f.userId === closerA)).toBe(true);
  });

  it("el actor sale de la sesion: un `userId` u `ownerUserId` en el cuerpo se ignora", async () => {
    const leadId = await nuevoLead(programaA);
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));

    const r = await (await acciones()).crearDeal({
      programId: programaA,
      lead: { tipo: "existente", leadId },
      userId: gerente,
      ownerUserId: gerente,
      etapa: "ganado_parcial",
    } as never);

    expect(r).toMatchObject({ ok: true });
    const [d] = await dealsDe(leadId);
    expect(d.ownerUserId).toBe(closerA);
    expect(d.etapa).toBe("en_gestion");
  });

  // ADR 0071 punto 6: "con quien lo crea como dueño", y `abrirDeal` lo aplica a toda persona.
  // Con un gerente choca con el ADR 0003 (administra, no vende): duda abierta del ticket 140.
  it("un gerente lo crea y queda de dueño, como lo decide el motor", async () => {
    const leadId = await nuevoLead(programaB);
    auth.mockResolvedValue(sesion(gerente, "gerente", null));

    const r = await (await acciones()).crearDeal({ programId: programaB, lead: { tipo: "existente", leadId } });

    expect(r).toMatchObject({ ok: true });
    const [d] = await dealsDe(leadId);
    expect(d.ownerUserId).toBe(gerente);
    expect(d.creadoPor).toBe(gerente);
  });

  it("el developer crea en un programa donde no tiene membresia, y queda de dueño", async () => {
    const leadId = await nuevoLead(programaB);
    auth.mockResolvedValue(sesion(developer, "developer", "Dev"));

    const r = await (await acciones()).crearDeal({ programId: programaB, lead: { tipo: "existente", leadId } });

    expect(r).toMatchObject({ ok: true });
    const [d] = await dealsDe(leadId);
    expect(d.ownerUserId).toBe(developer);
  });

  it("con un lead nuevo, lo crea primero con el alta manual (entrada crm) y abre el deal sobre él", async () => {
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));

    const r = await (await acciones()).crearDeal({
      programId: programaA,
      lead: { tipo: "nuevo", correo: "  Nuevo@Correo.co ", nombre: "Nuevo", telefono: "" },
    });

    expect(r).toMatchObject({ ok: true, leadCreado: true });
    const [l] = await db.select().from(leads).where(eq(leads.emailNormalizado, "nuevo@correo.co"));
    expect(l).toMatchObject({ programId: programaA, entrada: "crm", nombre: "Nuevo" });
    const [d] = await dealsDe(l.id);
    expect(d).toMatchObject({ etapa: "en_gestion", ownerUserId: closerA });
  });

  it("un closer sin closer_id crea el lead y el deal con su users.id", async () => {
    await db.update(users).set({ closerId: null }).where(eq(users.id, closerA));
    auth.mockResolvedValue(sesion(closerA, "closer", null));

    const r = await (await acciones()).crearDeal({
      programId: programaA,
      lead: { tipo: "nuevo", correo: "sin-codigo@correo.co" },
    });

    expect(r).toMatchObject({ ok: true, leadCreado: true });
    const [lead] = await db.select().from(leads).where(eq(leads.emailNormalizado, "sin-codigo@correo.co"));
    expect((await dealsDe(lead.id))[0]).toMatchObject({ ownerUserId: closerA, creadoPor: closerA });
  });

  it("reaplicar tras un Cierre Perdido abre un deal nuevo: el cerrado no ocupa el cupo", async () => {
    const leadId = await nuevoLead(programaA);
    await db.insert(deals).values({ leadId, programId: programaA, etapa: "cierre_perdido" });
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));

    const r = await (await acciones()).crearDeal({ programId: programaA, lead: { tipo: "existente", leadId }, parecidosVistos: [leadId] });

    expect(r).toMatchObject({ ok: true });
    expect(await dealsDe(leadId)).toHaveLength(2);
  });
});

describe("sobre un lead que ya tuvo un deal (ADR 0158)", () => {
  // Falla si se vuelve a abrir sin avisar un segundo deal de una persona que otro closer ya vendió, si el aviso compara al
  // lead consigo mismo, o si el rastro del aviso queda fuera del evento de creación y el alta ya no se deshace anulando.
  it("avisa de quién es sin escribir nada, y al confirmar crea el deal con el aviso en su evento de creación", async () => {
    const leadId = await nuevoLead(programaA);
    const [otra] = await db.insert(users).values({ email: "otra@retiagrowth.com", nombre: "Otra Closer", rol: "closer" }).returning();
    await db.insert(deals).values({ leadId, programId: programaA, etapa: "ganado_completo", ownerUserId: otra.id });
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));
    const antes = await foto();

    const aviso = await (await acciones()).crearDeal({ programId: programaA, lead: { tipo: "existente", leadId } });

    expect(aviso).toMatchObject({ ok: false, status: 409 });
    const { parecidos } = aviso as { parecidos: { leadId: string; deal: string }[] };
    expect(parecidos).toEqual([expect.objectContaining({ leadId, deal: expect.stringContaining("Otra Closer") })]);
    expect(await foto()).toEqual(antes);

    const r = await (await acciones()).crearDeal({
      programId: programaA, lead: { tipo: "existente", leadId }, parecidosVistos: parecidos.map((p) => p.leadId),
    });

    expect(r).toMatchObject({ ok: true });
    const dealId = (r as { dealId: string }).dealId;
    const eventos = await eventosDeshacibles(db, { userId: closerA, rol: "closer", operaComoCloser: false }, dealId);
    const conAviso = eventos.filter((evento) => evento.resumen.some((campo) => campo.campo === "parecidos"));
    expect(conAviso).toEqual([expect.objectContaining({ esCreacion: true, puedeDeshacer: true })]);
  });
});

describe("sobre un lead con deal abierto", () => {
  it("el rechazo enlaza al deal existente y la base no se mueve", async () => {
    const leadId = await nuevoLead(programaA);
    const [abierto] = await db
      .insert(deals)
      .values({ leadId, programId: programaA, etapa: "agendado", ownerUserId: closerA })
      .returning();
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));
    const antes = await foto();

    const r = await (await acciones()).crearDeal({ programId: programaA, lead: { tipo: "existente", leadId } });

    expect(r).toMatchObject({ ok: false, status: 409, dealExistenteId: abierto.id });
    expect((r as { error: string }).error).toMatch(/ya tiene un deal abierto/);
    expect(await foto()).toEqual(antes);
  });

  // Bug (9-dic): ofrecía «Abrir deal» hacia uno de otro dueño, que responde 404.
  it("si el deal abierto es de otro dueño dice de quién es y en qué etapa, y no ofrece el enlace", async () => {
    const leadId = await nuevoLead(programaA);
    await db.insert(deals).values({ leadId, programId: programaA, etapa: "agendado", ownerUserId: developer });
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));

    const r = await (await acciones()).crearDeal({ programId: programaA, lead: { tipo: "existente", leadId } });

    expect(r).toMatchObject({ ok: false, status: 409, error: expect.stringMatching(/otro dueño \(de dev@retiagrowth\.com, en Agendado\)/) });
    expect(r).not.toHaveProperty("dealExistenteId");
  });

  it("tambien si el lead llega por correo en el alta manual: el dedup lo encuentra y enlaza su deal", async () => {
    const leadId = await nuevoLead(programaA);
    const [abierto] = await db.insert(deals).values({ leadId, programId: programaA, etapa: "en_gestion" }).returning();
    const [l] = await db.select().from(leads).where(eq(leads.id, leadId));
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));
    const antes = await foto();

    const r = await (await acciones()).crearDeal({ programId: programaA, lead: { tipo: "nuevo", correo: l.emailNormalizado } });

    expect(r).toMatchObject({ ok: false, dealExistenteId: abierto.id });
    expect(await foto()).toEqual(antes);
  });

  it("un deal anulado no ocupa el cupo (ADR 0038): se crea el correcto", async () => {
    const leadId = await nuevoLead(programaA);
    await db.insert(deals).values({
      leadId,
      programId: programaA,
      etapa: "en_gestion",
      anuladoEn: new Date(),
      anuladoPor: closerA,
      motivoAnulacion: "lead equivocado",
    });
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));

    const r = await (await acciones()).crearDeal({ programId: programaA, lead: { tipo: "existente", leadId } });

    expect(r).toMatchObject({ ok: true });
  });
});

describe("forjada contra un programa sin membresia", () => {
  it("con un lead existente del programa ajeno responde 404 y no escribe", async () => {
    const leadId = await nuevoLead(programaB);
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));
    const antes = await foto();

    const r = await (await acciones()).crearDeal({ programId: programaB, lead: { tipo: "existente", leadId } });

    expect(r).toMatchObject({ ok: false, status: 404 });
    expect(await foto()).toEqual(antes);
  });

  it("con un lead nuevo tampoco crea el lead", async () => {
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));
    const antes = await foto();

    const r = await (await acciones()).crearDeal({ programId: programaB, lead: { tipo: "nuevo", correo: "colado@correo.co" } });

    expect(r).toMatchObject({ ok: false, status: 404 });
    expect(await foto()).toEqual(antes);
  });

  it("mezclar el programa propio con un lead del ajeno tambien es 404: el programa es frontera", async () => {
    const leadAjeno = await nuevoLead(programaB);
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));
    const antes = await foto();

    const r = await (await acciones()).crearDeal({ programId: programaA, lead: { tipo: "existente", leadId: leadAjeno } });

    expect(r).toMatchObject({ ok: false, status: 404 });
    expect(await foto()).toEqual(antes);
  });

  it("sin sesion no entra", async () => {
    const leadId = await nuevoLead(programaA);
    auth.mockResolvedValue(null);
    const antes = await foto();

    const r = await (await acciones()).crearDeal({ programId: programaA, lead: { tipo: "existente", leadId } });

    expect(r).toMatchObject({ ok: false, status: 401 });
    expect(await foto()).toEqual(antes);
  });

  it("un gerente no crea leads (ADR 0003): 403 y nada escrito", async () => {
    auth.mockResolvedValue(sesion(gerente, "gerente", null));
    const antes = await foto();

    const r = await (await acciones()).crearDeal({ programId: programaA, lead: { tipo: "nuevo", correo: "x@correo.co" } });

    expect(r).toMatchObject({ ok: false, status: 403 });
    expect(await foto()).toEqual(antes);
  });
});

describe("«Opera como closer» sin administrar (ADR 0149)", () => {
  const conCapacidad = (id: string, rol: string) => ({ user: { ...sesion(id, rol, null).user, operaComoCloser: true } });

  // Falla si crear un deal vuelve a pedir el rol closer (el customer success con la capacidad no podía
  // registrar su venta por WhatsApp) o si la capacidad sola deja crear deals sin membresía: un paid
  // trafficker ve por su alcance de pauta todos los programas y quedaría de dueño donde no vende.
  it("un customer success con capacidad y membresía crea el deal y queda de dueño; un paid trafficker con capacidad y sin membresía, no", async () => {
    const [cs] = await db.insert(users).values({ email: "cs@retiagrowth.com", rol: "customer_success", operaComoCloser: true }).returning();
    await db.insert(miembrosPrograma).values({ userId: cs.id, programId: programaA, activo: true });
    const leadCs = await nuevoLead(programaA);
    auth.mockResolvedValue(conCapacidad(cs.id, "customer_success"));

    expect(await (await acciones()).crearDeal({ programId: programaA, lead: { tipo: "existente", leadId: leadCs } })).toMatchObject({ ok: true });
    expect(await dealsDe(leadCs)).toEqual([expect.objectContaining({ ownerUserId: cs.id })]);

    const [pauta] = await db.insert(users).values({ email: "pauta@retiagrowth.com", rol: "paid_trafficker", operaComoCloser: true }).returning();
    const leadPauta = await nuevoLead(programaA);
    auth.mockResolvedValue(conCapacidad(pauta.id, "paid_trafficker"));
    const antes = await foto();

    expect(await (await acciones()).crearDeal({ programId: programaA, lead: { tipo: "existente", leadId: leadPauta } })).toMatchObject({ ok: false, status: 403 });
    expect(await foto()).toEqual(antes);
  });
});
