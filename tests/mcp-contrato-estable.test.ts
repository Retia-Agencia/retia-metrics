import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { mcpLlamadas, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { HERRAMIENTAS } from "@/lib/mcp/herramientas";
import { emitirTokenPersonal } from "@/lib/mcp/token";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

const estado = vi.hoisted(() => ({ db: null as Db | null, bitacoraFalla: false }));
vi.mock("@/lib/db", () => ({ get db() { return estado.db; } }));
vi.mock("@/lib/mcp/bitacora", async (original) => {
  const real = await original<typeof import("@/lib/mcp/bitacora")>();
  return {
    ...real,
    registrarLlamada: (...argumentos: Parameters<typeof real.registrarLlamada>) =>
      estado.bitacoraFalla ? Promise.reject(new Error("bitácora caída")) : real.registrarLlamada(...argumentos),
  };
});

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programaId: string;
let tokenLectura: { id: string; valor: string };
let tokenEscritura: { id: string; valor: string };

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
  estado.db = db;
});

beforeEach(async () => {
  estado.bitacoraFalla = false;
  await vaciar();
  const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "estable-a", nombre: "Estable A" }).returning();
  programaId = programa.id;
  const [gerente] = await db.insert(users).values({ email: "gerente-estable@retia.test", nombre: "Gerente", rol: "gerente" }).returning();
  tokenLectura = await emitirTokenPersonal(db, { userId: gerente.id, actorId: gerente.id, nombre: "Lectura", scope: "lectura" });
  tokenEscritura = await emitirTokenPersonal(db, { userId: gerente.id, actorId: gerente.id, nombre: "Escritura", scope: "escritura" });
});

afterAll(async () => {
  estado.db = null;
  await cerrar();
});

interface RespuestaRpc {
  result?: { isError?: boolean; content?: { text: string }[]; tools?: { name: string; outputSchema?: unknown }[] };
  error?: unknown;
}

async function rpc(metodo: string, params: Record<string, unknown>, token = tokenLectura.valor): Promise<RespuestaRpc> {
  const { POST } = await import("@/app/api/mcp/route");
  const respuesta = await POST(new Request("https://crm.retia.test/api/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: metodo, params }),
  }));
  const texto = await respuesta.text();
  const linea = texto.startsWith("event:") ? texto.split("\n").find((l) => l.startsWith("data: "))?.slice(6) : texto;
  return JSON.parse(linea ?? "{}") as RespuestaRpc;
}

function cerrados(esquema: unknown, ruta = "$"): string[] {
  if (Array.isArray(esquema)) return esquema.flatMap((x, i) => cerrados(x, `${ruta}[${i}]`));
  if (esquema === null || typeof esquema !== "object") return [];
  return Object.entries(esquema).flatMap(([clave, valor]) =>
    clave === "additionalProperties" && valor === false ? [ruta] : cerrados(valor, `${ruta}.${clave}`));
}

const filas = () => db.select().from(mcpLlamadas).where(eq(mcpLlamadas.tokenId, tokenLectura.id));

describe("contrato estable con los clientes conectados (ticket 529)", () => {
  it("ningún esquema de salida publicado en tools/list cierra las propiedades, a ningún nivel", async () => {
    const lista = (await rpc("tools/list", {})).result?.tools ?? [];
    const conSalida = lista.filter((herramienta) => herramienta.outputSchema);
    expect(conSalida.length).toBeGreaterThan(10);
    for (const herramienta of conSalida) {
      expect(cerrados(herramienta.outputSchema), herramienta.name).toEqual([]);
    }
  });

  it("el servidor sigue rechazando un campo no declarado: responde el error interno", async () => {
    const herramienta = HERRAMIENTAS.find((h) => h.nombre === "programas_visibles")! as unknown as { ejecutar: (c: unknown, e: unknown) => Promise<{ estructurado: Record<string, unknown> }> };
    const original = herramienta.ejecutar;
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});
    herramienta.ejecutar = async (contexto, entrada) => {
      const salida = await original(contexto, entrada);
      return { ...salida, estructurado: { ...salida.estructurado, campo_no_declarado: 1 } };
    };
    try {
      const respuesta = await rpc("tools/call", { name: "programas_visibles", arguments: {} });
      expect(respuesta.result?.isError).toBe(true);
      expect(respuesta.result?.content?.[0].text).toBe("Error interno.");
      expect((await filas())[0]).toMatchObject({ resultado: "error", codigoError: "INTERNO" });
    } finally {
      herramienta.ejecutar = original;
      consola.mockRestore();
    }
  });

  it("un INSERT de la bitácora que falla no cambia la respuesta de una llamada que sí corrió", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});
    estado.bitacoraFalla = true;
    try {
      const respuesta = await rpc("tools/call", { name: "programas_visibles", arguments: {} });
      expect(respuesta.result?.isError).not.toBe(true);
      expect(consola).toHaveBeenCalledWith("[mcp: no se pudo anotar la llamada]", expect.any(Error));
      expect(await filas()).toHaveLength(0);
    } finally {
      consola.mockRestore();
    }
  });

  it("un lote de 51 responde «divídelo en tandas», en mover_etapa y en asignar_proxima_cohorte", async () => {
    const id = "00000000-0000-4000-8000-000000000000";
    const mover = await rpc("tools/call", {
      name: "preparar_accion",
      arguments: {
        programa: "estable-a",
        accion: "mover_etapa",
        argumentos: { movimientos: Array.from({ length: 51 }, () => ({ deal_id: id, a: "calificado" })) },
      },
    }, tokenEscritura.valor);
    expect(JSON.stringify(mover)).toContain("Máximo 50 por llamada: divídelo en tandas.");
    const asignar = await rpc("tools/call", {
      name: "preparar_accion",
      arguments: {
        programa: "estable-a",
        accion: "asignar_proxima_cohorte",
        argumentos: { deal_ids: Array.from({ length: 51 }, () => id), id_de_la_cohorte: id },
      },
    }, tokenEscritura.valor);
    expect(JSON.stringify(asignar)).toContain("Máximo 50 por llamada: divídelo en tandas.");
  });

  it("program_id queda anotado cuando la herramienta resolvió un programa y nulo cuando no", async () => {
    await rpc("tools/call", { name: "resumen_del_hub", arguments: { programa: "estable-a", periodo: "2026-10" } });
    await rpc("tools/call", { name: "programas_visibles", arguments: {} });
    const registro = await filas();
    expect(registro.find((f) => f.herramienta === "resumen_del_hub")?.programId).toBe(programaId);
    expect(registro.find((f) => f.herramienta === "programas_visibles")?.programId).toBeNull();
  });
});
