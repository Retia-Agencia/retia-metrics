import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { ACCIONES } from "@/lib/mcp/acciones";
import { changeLog, deals, leads, miembrosPrograma, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { ContextoMcp } from "@/lib/mcp/herramientas";
import { emitirTokenPersonal } from "@/lib/mcp/token";
import { editarDeal } from "@/lib/deals/editar-deal";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";

const estado = vi.hoisted(() => ({ db: null as Db | null }));
vi.mock("@/lib/db", () => ({ get db() { return estado.db; } }));

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let closerA: string;
let closerB: string;
let gerenteId: string;
let tokenA: string;
let tokenB: string;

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
  const [programa] = await db.insert(programs).values({
    ...PROGRAMA_DE_PRUEBA,
    slug: "alcance-acciones",
    nombre: "Alcance acciones",
  }).returning();
  programId = programa.id;
  const [a, b, gerente] = await db.insert(users).values([
    { email: "alcance-a@retia.test", nombre: "Closer A", rol: "closer", closerId: "A" },
    { email: "alcance-b@retia.test", nombre: "Closer B", rol: "closer", closerId: "B" },
    { email: "alcance-gerencia@retia.test", nombre: "Gerencia", rol: "gerente" },
  ]).returning();
  closerA = a.id;
  closerB = b.id;
  gerenteId = gerente.id;
  await db.insert(miembrosPrograma).values([
    { userId: closerA, programId },
    { userId: closerB, programId },
  ]);
  tokenA = (await emitirTokenPersonal(db, { userId: closerA, actorId: closerA, nombre: "A", scope: "escritura" })).valor;
  tokenB = (await emitirTokenPersonal(db, { userId: closerB, actorId: closerB, nombre: "B", scope: "escritura" })).valor;
});

async function nuevoDeal(ownerUserId = closerA) {
  const [lead] = await db.insert(leads).values({
    programId,
    fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA,
    emailNormalizado: `${crypto.randomUUID()}@retia.test`,
  }).returning();
  return (await db.insert(deals).values({
    programId,
    leadId: lead.id,
    ownerUserId,
    etapa: "contactado",
  }).returning())[0];
}

function request(params: Record<string, unknown>, token: string) {
  return new Request("https://crm.retia.test/api/mcp", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: crypto.randomUUID(), method: "tools/call", params }),
  });
}

async function post(params: Record<string, unknown>, token: string) {
  const { POST } = await import("@/app/api/mcp/route");
  const respuesta = await POST(request(params, token));
  const texto = await respuesta.text();
  const dato = texto.startsWith("event:")
    ? texto.split("\n").find((parte) => parte.startsWith("data: "))?.slice(6) ?? "{}"
    : texto;
  return JSON.parse(dato) as Record<string, unknown>;
}

function contenido(respuesta: Record<string, unknown>) {
  return (respuesta.result as { structuredContent?: Record<string, unknown> } | undefined)?.structuredContent;
}

function reemplazarDeal(valor: unknown, dealId: string): unknown {
  if (valor === "00000000-0000-4000-8000-000000000000") return dealId;
  if (Array.isArray(valor)) return valor.map((item) => reemplazarDeal(item, dealId));
  if (valor && typeof valor === "object") {
    return Object.fromEntries(Object.entries(valor).map(([clave, item]) => [clave, reemplazarDeal(item, dealId)]));
  }
  return valor;
}

describe("alcance central de acciones MCP", () => {
  it("oculta a un closer el deal de otro en toda acción cuyo objetivo es un deal", async () => {
    const deal = await nuevoDeal();
    const contexto = {
      db,
      session: { user: { id: closerB, rol: "closer", operaComoCloser: false } },
      rol: "closer",
      tokenId: "00000000-0000-4000-8000-000000000099",
      escritura: true,
    } as unknown as ContextoMcp;
    const acciones = ACCIONES.filter((accion) => !accion.ubicar && accion.puede(contexto));
    for (const accion of acciones) {
      const serializado = JSON.stringify(accion.ejemplo);
      if (!serializado.includes("00000000-0000-4000-8000-000000000000")) {
        throw new Error(`El ejemplo de ${accion.clave} no usa el placeholder de deal.`);
      }
      const antes = (await db.select().from(deals).where(eq(deals.id, deal.id)))[0];
      const cambiosAntes = await db.select().from(changeLog).where(eq(changeLog.registroId, deal.id));
      const previa = contenido(await post({
        name: "preparar_accion",
        arguments: {
          programa: "alcance-acciones",
          accion: accion.clave,
          argumentos: reemplazarDeal(accion.ejemplo, deal.id),
        },
      }, tokenB))!;
      const filas = previa.filas as Array<{ se_puede_aplicar: boolean; razon: string }>;
      expect(filas.length, accion.clave).toBeGreaterThan(0);
      expect(filas.every((fila) =>
        !fila.se_puede_aplicar && fila.razon === (accion.objetivoAusente ?? "No existe ese deal")
      ), accion.clave).toBe(true);
      const despues = (await db.select().from(deals).where(eq(deals.id, deal.id)))[0];
      const cambiosDespues = await db.select().from(changeLog).where(eq(changeLog.registroId, deal.id));
      expect({ etapa: despues.etapa, ownerUserId: despues.ownerUserId }, accion.clave)
        .toEqual({ etapa: antes.etapa, ownerUserId: antes.ownerUserId });
      expect(cambiosDespues, accion.clave).toHaveLength(cambiosAntes.length);
    }
  });

  it("rechaza al confirmar si el dueño cambió después de preparar", async () => {
    const deal = await nuevoDeal();
    const previa = contenido(await post({
      name: "preparar_accion",
      arguments: {
        programa: "alcance-acciones",
        accion: "registrar_actividad",
        argumentos: { deal_id: deal.id, tipo: "nota", nota: "Nota de prueba" },
      },
    }, tokenA))!;
    expect(previa.filas).toEqual([expect.objectContaining({ se_puede_aplicar: true })]);
    await editarDeal(
      db,
      { userId: gerenteId, rol: "gerente", operaComoCloser: false },
      { dealId: deal.id, ownerUserId: closerB },
    );
    const resultado = contenido(await post({
      name: "confirmar_cambio",
      arguments: { id: previa.id },
    }, tokenA))!;
    expect(resultado.filas).toEqual([
      expect.objectContaining({ estado: "rechazada", razon: "No existe ese deal" }),
    ]);
    expect((await db.select().from(deals).where(eq(deals.id, deal.id)))[0]).toMatchObject({
      etapa: "contactado",
      ownerUserId: closerB,
    });
  });
});

describe("puerta por alcance de las acciones MCP (ADR 0149)", () => {
  // Lista CERRADA. `puerta: "alcance"` rebaja la reja del programa de «lo opera» (membresía para quien
  // entra por «Opera como closer») a «lo ve»: solo el onboarding, que el customer success abre por su
  // rol, la tiene. Ampliarla exige un ADR que enmiende el 0149; no basta con agregar la clave aquí.
  const PUERTA_POR_ALCANCE = ["desmarcar_onboarded", "marcar_onboarded"];

  // Falla si una acción nueva declara `puerta: "alcance"` sin ADR: un paid trafficker con la capacidad y
  // sin membresía podría prepararla y confirmarla en cualquier programa de su alcance de pauta.
  it("solo el onboarding declara la puerta por alcance", () => {
    const declaran = ACCIONES.filter((accion) => accion.puerta === "alcance").map((accion) => accion.clave).sort();
    expect(declaran).toEqual(PUERTA_POR_ALCANCE);
  });
});
