import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { changeLog, deals, leads, miembrosPrograma, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { emitirTokenPersonal } from "@/lib/mcp/token";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

const estado = vi.hoisted(() => ({ db: null as Db | null }));
vi.mock("@/lib/db", () => ({ get db() { return estado.db; } }));

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let otroProgramId: string;
let closerA: string;
let closerB: string;
let customerSuccess: string;
let customerSuccessAjeno: string;
let gerente: string;
const tokens = new Map<string, string>();

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
  estado.db = db;
});
afterAll(async () => {
  estado.db = null;
  await cerrar();
});

beforeEach(async () => {
  await vaciar();
  tokens.clear();
  const [programa, otro] = await db.insert(programs).values([
    { ...PROGRAMA_DE_PRUEBA, slug: "onboarding-mcp", nombre: "Onboarding MCP" },
    { ...PROGRAMA_DE_PRUEBA, slug: "onboarding-otro", nombre: "Onboarding otro" },
  ]).returning();
  programId = programa.id;
  otroProgramId = otro.id;
  const usuarios = await db.insert(users).values([
    { email: "ob-a@retia.test", nombre: "Closer A", rol: "closer", closerId: "A" },
    { email: "ob-b@retia.test", nombre: "Closer B", rol: "closer", closerId: "B" },
    { email: "ob-cs@retia.test", nombre: "CS", rol: "customer_success" },
    { email: "ob-cs-ajeno@retia.test", nombre: "CS ajeno", rol: "customer_success" },
    { email: "ob-gerente@retia.test", nombre: "Gerencia", rol: "gerente" },
  ]).returning();
  [closerA, closerB, customerSuccess, customerSuccessAjeno, gerente] = usuarios.map((usuario) => usuario.id);
  await db.insert(miembrosPrograma).values([
    { userId: closerA, programId },
    { userId: closerB, programId },
    { userId: customerSuccess, programId },
    { userId: customerSuccessAjeno, programId: otroProgramId },
  ]);
  for (const [clave, id] of Object.entries({ closerA, closerB, customerSuccess, customerSuccessAjeno, gerente })) {
    tokens.set(clave, (await emitirTokenPersonal(db, { userId: id, actorId: id, nombre: clave, scope: "escritura" })).valor);
  }
});

async function nuevoDeal(etapa: typeof deals.$inferInsert.etapa, extra: Partial<typeof deals.$inferInsert> = {}) {
  const [lead] = await db.insert(leads).values({
    programId,
    fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA,
    emailNormalizado: `${crypto.randomUUID()}@retia.test`,
  }).returning();
  return (await db.insert(deals).values({ programId, leadId: lead.id, ownerUserId: closerA, etapa, ...extra }).returning())[0];
}

async function post(params: Record<string, unknown>, quien: string) {
  const { POST } = await import("@/app/api/mcp/route");
  const respuesta = await POST(new Request("https://crm.retia.test/api/mcp", {
    method: "POST",
    headers: { authorization: `Bearer ${tokens.get(quien)}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: crypto.randomUUID(), method: "tools/call", params }),
  }));
  const bruto = await respuesta.text();
  const linea = bruto.startsWith("event:") ? bruto.split("\n").find((parte) => parte.startsWith("data: "))?.slice(6) ?? "{}" : bruto;
  return JSON.parse(linea) as Record<string, unknown>;
}

const contenido = (r: Record<string, unknown>) => (r.result as { structuredContent?: Record<string, unknown> } | undefined)?.structuredContent;
const textoDe = (r: Record<string, unknown>) => ((r.result as { content?: { text: string }[] } | undefined)?.content?.[0]?.text) ?? JSON.stringify(r);

async function preparar(quien: string, accion: string, dealId: string, extra: Record<string, unknown> = {}) {
  return contenido(await post({ name: "preparar_accion", arguments: { programa: "onboarding-mcp", accion, argumentos: { deal_id: dealId, ...extra } } }, quien))!;
}

async function aplicar(quien: string, accion: string, dealId: string, extra: Record<string, unknown> = {}) {
  const previa = await preparar(quien, accion, dealId, extra);
  expect(previa.filas).toEqual([expect.objectContaining({ se_puede_aplicar: true })]);
  return contenido(await post({ name: "confirmar_cambio", arguments: { id: previa.id } }, quien))!;
}

const leerDeal = async (id: string) => (await db.select().from(deals).where(eq(deals.id, id)))[0];

describe("onboarding y cortesía por MCP", () => {
  it("Customer Success marca y desmarca el onboarding del estudiante de un closer, con rastro mcp", async () => {
    // Bug: la reja de dueño del centro (ADR 0119 punto 8) le oculta al CS todo deal ajeno y lo deja sin su única acción.
    const estudiante = await nuevoDeal("ganado_parcial");
    expect(((await post({ name: "capacidades", arguments: {} }, "customerSuccess")).result as { structuredContent: { acciones: { clave: string }[] } })
      .structuredContent.acciones.map((accion) => accion.clave)).toEqual(["marcar_onboarded", "desmarcar_onboarded"]);

    await aplicar("customerSuccess", "marcar_onboarded", estudiante.id);
    expect((await leerDeal(estudiante.id)).onboardedAt).toBeInstanceOf(Date);
    const filas = await db.select().from(changeLog).where(and(eq(changeLog.registroId, estudiante.id), eq(changeLog.campo, "onboardedAt")));
    expect(filas.map((fila) => ({ origen: fila.origen, userId: fila.userId }))).toEqual([{ origen: "mcp", userId: customerSuccess }]);

    await aplicar("customerSuccess", "desmarcar_onboarded", estudiante.id);
    expect((await leerDeal(estudiante.id)).onboardedAt).toBeNull();
  });

  it("el onboarding respeta el programa y el dueño: CS de otro programa y closer ajeno no lo marcan", async () => {
    const estudiante = await nuevoDeal("ganado_parcial");
    const sinEstudiante = await nuevoDeal("contactado");

    expect(textoDe(await post({ name: "preparar_accion", arguments: { programa: "onboarding-mcp", accion: "marcar_onboarded", argumentos: { deal_id: estudiante.id } } }, "customerSuccessAjeno")))
      .toContain("No existe ese programa");
    const ajeno = await preparar("closerB", "marcar_onboarded", estudiante.id);
    expect(ajeno.filas).toEqual([expect.objectContaining({ se_puede_aplicar: false, razon: expect.stringContaining("dueño") })]);
    const noEstudiante = await preparar("customerSuccess", "marcar_onboarded", sinEstudiante.id);
    expect(noEstudiante.filas).toEqual([expect.objectContaining({ se_puede_aplicar: false, razon: "Ese deal no está entre los estudiantes del programa: solo aparece ahí un deal con venta." })]);
    expect((await leerDeal(estudiante.id)).onboardedAt).toBeNull();
  });

  // Falla si un closer marca cortesías, o si la acción no devuelve el evento que la deshace: el deal quedaría vendido en cero sin salida desde el asistente.
  it("marcar_cortesia es solo de quien administra: gerencia la aplica y la deshace, y el closer no la ve", async () => {
    const [cohorte] = await insertarCiclosDePrueba(db, {
      programId, codigo: "C1", metaCupos: 10, fechaInicioClases: "2027-01-01", fechaInicioVentas: "2026-01-01", fechaCierreVentas: "2026-12-31",
    });
    const deal = await nuevoDeal("atendido", { valorVendidoUsd: "500", cohortId: cohorte.id });

    expect(textoDe(await post({ name: "preparar_accion", arguments: { programa: "onboarding-mcp", accion: "marcar_cortesia", argumentos: { deal_id: deal.id } } }, "closerA")))
      .toContain("No puedes usar esa acción");
    const { filas: [{ evento_id }] } = await aplicar("gerente", "marcar_cortesia", deal.id) as { filas: { evento_id: string }[] };
    expect(await leerDeal(deal.id)).toMatchObject({ cortesia: true, etapa: "ganado_completo" });
    const filas = await db.select().from(changeLog).where(and(eq(changeLog.registroId, deal.id), eq(changeLog.campo, "cortesia")));
    expect(filas.map((fila) => fila.origen)).toEqual(["mcp"]);
    await aplicar("gerente", "deshacer_evento", deal.id, { evento_id });
    expect(await leerDeal(deal.id)).toMatchObject({ cortesia: false, etapa: "atendido" });
  });
});
