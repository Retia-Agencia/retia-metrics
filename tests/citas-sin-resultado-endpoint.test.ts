import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { calls, deals, leads, miembrosPrograma, programs, users, usuariosWhatsapp } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";

/** Los avisos de citas sin resultado (ticket 587) por su puerta pública: qué cita avisa, a quién y qué cuenta gerencia. */

const holder: { db: Db | null } = { db: null };
vi.mock("@/lib/db", () => ({ get db() { return holder.db; } }));
vi.mock("@/lib/auth/guards", () => ({
  respuestaDeError(error: { status?: number; message?: string }) {
    return Response.json({ error: error.message ?? "Error interno." }, { status: error.status ?? 500 });
  },
}));

import { POST as avisar } from "@/app/api/citas-sin-resultado/route";
import { POST as resumir } from "@/app/api/citas-sin-resultado/resumen/route";

const SECRETO = "secreto-587";
const anterior = process.env.SEMAFORO_SECRETO;
const AHORA = new Date("2026-12-28T15:00:00-05:00"); // lunes; el día hábil anterior es el viernes 25
const haceHoras = (h: number) => new Date(AHORA.getTime() - h * 3_600_000);

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let ana: string;
let secuencia = 0;

beforeAll(async () => ({ db, cerrar, vaciar } = await crearBaseReutilizable()));

beforeEach(async () => {
  await vaciar();
  secuencia = 0;
  holder.db = db;
  process.env.SEMAFORO_SECRETO = SECRETO;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
  const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, nombre: "Tactical", slug: "tactical" }).returning();
  programId = programa.id;
  [{ id: ana }] = await db.insert(users).values({ email: "ana@retia.test", nombre: "Ana Pérez", rol: "closer", closerId: "Ana" }).returning();
  await db.insert(miembrosPrograma).values({ userId: ana, programId });
  await db.insert(usuariosWhatsapp).values({ userId: ana, telefono: "573001112233" });
});

afterEach(() => {
  holder.db = null;
  vi.useRealTimers();
  if (anterior === undefined) delete process.env.SEMAFORO_SECRETO;
  else process.env.SEMAFORO_SECRETO = anterior;
});

afterAll(async () => cerrar());

/** Una cita que empezó hace `horas`, en un deal de Ana salvo que se diga otra cosa. */
async function cita(
  horas: number,
  opciones: { etapa?: "agendado" | "cierre_perdido"; dueno?: string; llamada?: Partial<typeof calls.$inferInsert> } = {},
): Promise<string> {
  const [lead] = await db.insert(leads).values({
    fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: `lead-${++secuencia}@retia.test`,
    nombre: `Persona ${secuencia}`,
  }).returning();
  const [deal] = await db.insert(deals).values({
    programId, leadId: lead.id, ownerUserId: opciones.dueno ?? ana, etapa: opciones.etapa ?? "agendado",
  }).returning();
  const [llamada] = await db.insert(calls).values({
    programId, dealId: deal.id, resultado: "agendada", fechaAgenda: haceHoras(horas), ...opciones.llamada,
  }).returning();
  return llamada.id;
}

function pedir(ruta: typeof avisar, conSecreto = true): Promise<Response> {
  return ruta(new Request("https://crm.retia.test/api/citas-sin-resultado", {
    method: "POST",
    headers: conSecreto ? { "x-semaforo-secreto": SECRETO } : {},
  }));
}

describe("citas sin resultado", () => {
  it("sin el secreto ninguna de las dos responde (falla si quedan abiertas: nombres de leads sin sesión)", async () => {
    for (const ruta of [avisar, resumir]) {
      const respuesta = await pedir(ruta, false);
      expect(respuesta.status).toBe(401);
      expect(await respuesta.text()).toBe("");
    }
  });

  it("avisa solo la cita recién terminada y por marcar, a su closer (falla si llega antes de terminar, de citas viejas, de cerradas o a quien no vende)", async () => {
    const [{ id: cs }] = await db.insert(users).values({ email: "cs@retia.test", nombre: "Sol Ruiz", rol: "customer_success" }).returning();
    await db.insert(usuariosWhatsapp).values({ userId: cs, telefono: "573009998877" });
    const recien = await cita(1.2);
    await cita(0.5); // aún no termina
    await cita(1.6); // terminó hace más de 30 minutos
    await cita(1.2, { etapa: "cierre_perdido" });
    await cita(1.2, { llamada: { resultado: "show" } });
    await cita(1.2, { llamada: { anuladoEn: haceHoras(0.1), anuladoPor: ana } });
    await cita(1.2, { dueno: cs });

    const { avisos } = await (await pedir(avisar)).json();
    expect(avisos.map((a: { llamadaId: string; telefono: string }) => [a.llamadaId, a.telefono])).toEqual([[recien, "573001112233"]]);
    expect(avisos[0].texto).toMatch(/Persona 1\n.*28 dic 2026, 13:48\nMarca el resultado aquí: https:\/\/crm\.retia\.test\/p\/tactical\/deals\//);
  });

  it("el resumen cuenta las de más de 24 horas y destaca las que cumplieron el día desde el corte anterior (falla si gerencia ve de más, de menos o no sabe cuáles son nuevas)", async () => {
    await cita(240); // vieja: cuenta, no se destaca
    await cita(48); // cumplió el día desde el viernes
    await cita(3); // terminada hoy: todavía no
    await cita(28 * 24); // 30 de noviembre: el resumen cuenta desde el 1 de diciembre

    const { dia, texto } = await (await pedir(resumir)).json();
    expect(dia).toBe("2026-12-28");
    expect(texto).toContain("Total desde el 1 dic 2026: 2");
    expect(texto).toContain("*Tactical*: 2\n• Ana Pérez: 2\nVer: https://crm.retia.test/p/tactical/inbox");
    expect(texto).toContain("desde el último corte: 1*\n• Persona 2 · Ana Pérez");
    expect(texto).not.toContain("Persona 1");
  });

  it("sin pendientes o en fin de semana no hay mensaje (falla si gerencia recibe un resumen vacío o un sábado)", async () => {
    expect((await (await pedir(resumir)).json()).texto).toBeNull();
    await cita(240);
    vi.setSystemTime(new Date("2026-12-27T15:00:00-05:00"));
    expect((await (await pedir(resumir)).json()).texto).toBeNull();
  });
});
