import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import { mcpLlamadas, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { emitirTokenPersonal } from "@/lib/mcp/token";
import { datosDelInforme } from "@/scripts/informe-mcp";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

const estado = vi.hoisted(() => ({ db: null as Db | null }));
vi.mock("@/lib/db", () => ({ get db() { return estado.db; } }));

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
  estado.db = db;
});

beforeEach(async () => {
  await vaciar();
});

afterAll(async () => {
  estado.db = null;
  await cerrar();
});

function peticion(token: string) {
  return new Request("https://crm.retia.test/api/mcp", {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: crypto.randomUUID(),
      method: "tools/call",
      params: { name: "programas_visibles", arguments: {} },
    }),
  });
}

async function sembrar() {
  const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "medicion", nombre: "Medición" }).returning();
  const [usuario] = await db.insert(users).values({ email: "medicion-mcp@retia.test", nombre: "Medición MCP", rol: "developer" }).returning();
  const token = await emitirTokenPersonal(db, { userId: usuario.id, actorId: usuario.id, nombre: "Medición", scope: "lectura" });
  return { token, programaId: programa.id };
}

describe("medición de llamadas MCP", () => {
  it("guarda bytes y consultas, y el informe ignora filas históricas nulas", async () => {
    await db.insert(programs).values({
      ...PROGRAMA_DE_PRUEBA,
      slug: "medicion",
      nombre: "Medición",
    });
    const [usuario] = await db.insert(users).values({
      email: "medicion-mcp@retia.test",
      nombre: "Medición MCP",
      rol: "developer",
    }).returning();
    const token = await emitirTokenPersonal(db, {
      userId: usuario.id,
      actorId: usuario.id,
      nombre: "Medición",
      scope: "lectura",
    });
    await db.insert(mcpLlamadas).values({
      tokenId: token.id,
      userId: usuario.id,
      herramienta: "historica",
      resultado: "ok",
    });

    const { POST } = await import("@/app/api/mcp/route");
    const respuesta = await POST(peticion(token.valor));
    expect(respuesta.status).toBe(200);
    expect(await respuesta.text()).toContain("programas");

    const [medida] = await db.select().from(mcpLlamadas)
      .where(eq(mcpLlamadas.herramienta, "programas_visibles"));
    expect(medida.bytesRespuesta).toBeGreaterThan(0);
    expect(medida.consultas).toBeGreaterThanOrEqual(1);

    const informe = await datosDelInforme(
      db,
      new Date("2020-01-01T00:00:00.000Z"),
      new Date("2030-01-01T00:00:00.000Z"),
    );
    expect(informe.porHerramienta).toEqual(expect.arrayContaining([
      expect.objectContaining({ herramienta: "historica", bytesP50: null, consultasPromedio: null }),
      expect.objectContaining({ herramienta: "programas_visibles" }),
    ]));
  });

  it("un INSERT de la bitácora que falla no cambia la respuesta ni tumba la llamada", async () => {
    const { token } = await sembrar();
    await db.execute(sql`ALTER TABLE mcp_llamadas ADD CONSTRAINT falla CHECK (false) NOT VALID`);
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { POST } = await import("@/app/api/mcp/route");
      const respuesta = await POST(peticion(token.valor));
      const cuerpo = await respuesta.text();
      expect(respuesta.status).toBe(200);
      expect(cuerpo).toContain("programas");
      expect(cuerpo).not.toContain("isError");
      expect(consola).toHaveBeenCalled();
    } finally {
      consola.mockRestore();
      await db.execute(sql`ALTER TABLE mcp_llamadas DROP CONSTRAINT falla`);
    }
    expect(await db.select().from(mcpLlamadas).where(eq(mcpLlamadas.tokenId, token.id))).toHaveLength(0);
  });

  it("program_id queda anotado si la herramienta resolvió un programa y nulo si no", async () => {
    const { token, programaId } = await sembrar();
    const { POST } = await import("@/app/api/mcp/route");
    const llamar = (name: string, args: Record<string, unknown>) => POST(new Request("https://crm.retia.test/api/mcp", {
      method: "POST",
      headers: { authorization: `Bearer ${token.valor}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    })).then((r) => r.text());
    await llamar("resumen_del_hub", { programa: "medicion", periodo: "2026-10" });
    await llamar("programas_visibles", {});
    const filas = await db.select().from(mcpLlamadas).where(eq(mcpLlamadas.tokenId, token.id));
    expect(filas.find((f) => f.herramienta === "resumen_del_hub")?.programId).toBe(programaId);
    expect(filas.find((f) => f.herramienta === "programas_visibles")?.programId).toBeNull();
  });
});
