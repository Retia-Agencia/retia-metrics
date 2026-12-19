import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { changeLog, deals, leads, miembrosPrograma, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { emitirTokenPersonal } from "@/lib/mcp/token";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

/**
 * Ticket 546: `corregir_persona` y `deshacer_correccion_de_persona` por la puerta pública del MCP (`preparar_accion` y
 * `confirmar_cambio`). Las reglas de la corrección tienen su dueño en `corregir-persona.test.ts`.
 */

const estado = vi.hoisted(() => ({ db: null as Db | null }));
vi.mock("@/lib/db", () => ({ get db() { return estado.db; } }));

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let token: string;
let gerenteId: string;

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
  const [p] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "corregir", nombre: "Corregir" }).returning();
  const [gerente] = await db.insert(users).values({ email: "gerente@retia.test", nombre: "Gerente", rol: "gerente" }).returning();
  gerenteId = gerente.id;
  await db.insert(miembrosPrograma).values({ userId: gerente.id, programId: p.id });
  token = (await emitirTokenPersonal(db, { userId: gerente.id, actorId: gerente.id, nombre: "G", scope: "escritura" })).valor;
});

async function post(params: Record<string, unknown>) {
  const { POST } = await import("@/app/api/mcp/route");
  const respuesta = await POST(new Request("https://crm.retia.test/api/mcp", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: crypto.randomUUID(), method: "tools/call", params }),
  }));
  const bruto = await respuesta.text();
  const linea = bruto.startsWith("event:") ? bruto.split("\n").find((parte) => parte.startsWith("data: "))?.slice(6) ?? "{}" : bruto;
  return JSON.parse(linea) as Record<string, unknown>;
}
const contenido = (r: Record<string, unknown>) => (r.result as { structuredContent?: Record<string, unknown> } | undefined)?.structuredContent;
type Fila = { se_puede_aplicar: boolean; razon: string | null; estado?: string; evento_id?: string | null };

async function prepararYConfirmar(accion: string, argumentos: Record<string, unknown>) {
  const previa = contenido(await post({ name: "preparar_accion", arguments: { programa: "corregir", accion, argumentos } }));
  if (!previa) throw new Error(`preparar_accion falló: ${accion}`);
  expect((previa.filas as Fila[])[0]).toMatchObject({ se_puede_aplicar: true });
  const resultado = contenido(await post({ name: "confirmar_cambio", arguments: { id: previa.id } }))!;
  return { fila: (resultado.filas as Fila[])[0], comoDeshacer: resultado.como_deshacer as string | null };
}

describe("corregir_persona por el MCP", () => {
  // Bug que atrapa: sin rastro de origen `mcp` no se mide el uso (medida de uso del ticket), y sin una sola operacion_id
  // ni evento_id la corrección no se puede deshacer entera.
  it("deja el rastro con origen mcp y una sola operación, devuelve el evento y se deshace con él", async () => {
    const [p] = await db.select().from(programs);
    const [lead] = await db.insert(leads).values({ programId: p.id, fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, emailNormalizado: "registro@example.com", nombre: "Registro" }).returning();
    await db.insert(deals).values({ programId: p.id, leadId: lead.id, ownerUserId: gerenteId, etapa: "registrado" });

    const { fila, comoDeshacer } = await prepararYConfirmar("corregir_persona", { persona_id: lead.id, nombre: "Compra", correo: "compra@example.com" });
    expect(fila).toMatchObject({ estado: "aplicada" });
    expect(comoDeshacer).toContain("deshacer_correccion_de_persona");
    const rastro = await db.select().from(changeLog).where(eq(changeLog.operacionId, fila.evento_id!));
    expect(rastro.length).toBeGreaterThan(2);
    expect(new Set(rastro.map((f) => f.origen))).toEqual(new Set(["mcp"]));

    const deshecho = await prepararYConfirmar("deshacer_correccion_de_persona", { persona_id: lead.id, evento_id: fila.evento_id });
    expect(deshecho.fila).toMatchObject({ estado: "aplicada" });
    expect((await db.select().from(leads).where(eq(leads.id, lead.id)))[0]).toMatchObject({ nombre: "Registro", emailNormalizado: "registro@example.com" });
  });
});
