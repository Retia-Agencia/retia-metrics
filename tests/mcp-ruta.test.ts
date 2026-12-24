import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import {
  mcpLlamadas,
  miembrosPrograma,
  programs,
  usuariosProgramasAlcance,
  users,
} from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { emitirTokenPersonal, revocarToken } from "@/lib/mcp/token";
import { purgarLlamadasAntiguas } from "@/lib/mcp/bitacora";
import { programasVisiblesMcp } from "@/lib/mcp/herramientas/programas";
import { ETAPAS } from "@/lib/deals/etapas";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

const estado = vi.hoisted(() => ({ db: null as Db | null, fallarProgramas: false, programaSinNombre: false }));
vi.mock("@/lib/db", () => ({ get db() { return estado.db; } }));
vi.mock("@/lib/auth/alcance", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/auth/alcance")>();
  return {
    ...real,
    programasVisibles: (...args: Parameters<typeof real.programasVisibles>) => {
      if (estado.fallarProgramas) throw new Error("secreto-del-driver-no-debe-salir");
      if (estado.programaSinNombre) return [{ nombre: 42, slug: "valor-que-no-debe-guardarse" }] as unknown as Awaited<ReturnType<typeof real.programasVisibles>>;
      return real.programasVisibles(...args);
    },
  };
});

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programaA: string;
let programaB: string;
let closerId: string;
let gerenteId: string;
let developerId: string;
let tokenCloser: { id: string; valor: string };
let tokenGerente: { id: string; valor: string };
let tokenDeveloper: { id: string; valor: string };

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
  estado.db = db;
});

beforeEach(async () => {
  await vaciar();
  estado.fallarProgramas = false;
  estado.programaSinNombre = false;
  const [a, b] = await db.insert(programs).values([
    { ...PROGRAMA_DE_PRUEBA, slug: "visible-a", nombre: "Visible A" },
    { ...PROGRAMA_DE_PRUEBA, slug: "ajeno-b", nombre: "Ajeno B" },
  ]).returning();
  programaA = a.id;
  programaB = b.id;
  const [closer, gerente, developer] = await db.insert(users).values([
    { email: "closer-mcp@retia.test", nombre: "Closer", rol: "closer", closerId: "Closer MCP" },
    { email: "gerente-mcp@retia.test", nombre: "Gerente", rol: "gerente" },
    { email: "developer-mcp@retia.test", nombre: "Developer", rol: "developer" },
  ]).returning();
  closerId = closer.id;
  gerenteId = gerente.id;
  developerId = developer.id;
  await db.insert(miembrosPrograma).values({ userId: closerId, programId: programaA });
  await db.insert(usuariosProgramasAlcance).values({ userId: gerenteId, programId: programaB });
  tokenCloser = await emitirTokenPersonal(db, {
    userId: closerId, actorId: closerId, nombre: "Closer", scope: "lectura",
  });
  tokenGerente = await emitirTokenPersonal(db, {
    userId: gerenteId, actorId: gerenteId, nombre: "Gerente", scope: "lectura",
  });
  tokenDeveloper = await emitirTokenPersonal(db, {
    userId: developerId, actorId: developerId, nombre: "Developer", scope: "lectura",
  });
});

afterAll(async () => {
  estado.db = null;
  await cerrar();
});

function peticion(metodo: string, params: Record<string, unknown> | undefined, token?: string) {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
  if (token) headers.authorization = `Bearer ${token}`;
  return new Request("https://crm.retia.test/api/mcp", {
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id: crypto.randomUUID(), method: metodo, params }),
  });
}

async function post(metodo: string, params: Record<string, unknown> | undefined, token?: string) {
  const { POST } = await import("@/app/api/mcp/route");
  return POST(peticion(metodo, params, token));
}

async function json(response: Response): Promise<Record<string, unknown>> {
  const texto = await response.text();
  if (texto.startsWith("event:")) {
    const linea = texto.split("\n").find((parte) => parte.startsWith("data: "));
    return JSON.parse(linea?.slice(6) ?? "{}") as Record<string, unknown>;
  }
  return JSON.parse(texto) as Record<string, unknown>;
}

async function llamar(token: string, args: Record<string, unknown> = {}) {
  return json(await post("tools/call", { name: "programas_visibles", arguments: args }, token));
}

async function llamarHerramienta(token: string, nombre: string, args: Record<string, unknown> = {}) {
  return json(await post("tools/call", { name: nombre, arguments: args }, token));
}

function estructurado(respuesta: Record<string, unknown>) {
  return (respuesta.result as { structuredContent?: { programas?: unknown[] } })?.structuredContent?.programas;
}

function contenidoEstructurado(respuesta: Record<string, unknown>) {
  return (respuesta.result as { structuredContent?: Record<string, unknown> })?.structuredContent;
}

describe("ruta MCP real", () => {
  it("atiende initialize, tools/list y programas_visibles con un token válido", async () => {
    const inicial = await json(await post("initialize", {
      protocolVersion: "2025-06-18", capabilities: {},
      clientInfo: { name: "vitest", version: "1" },
    }, tokenCloser.valor));
    expect(inicial.result).toBeTruthy();
    // Guía de uso para el cliente: nombra cada herramienta que el servidor registra para este rol.
    const instrucciones = (inicial.result as { instructions?: string }).instructions ?? "";
    for (const nombre of ["programas_visibles", "resumen_del_hub", "consultar_metrica", "buscar", "opciones_de_filtros", "buscar_leads", "cartera_vencida"]) {
      expect(instrucciones).toContain(nombre);
    }
    const listado = await json(await post("tools/list", {}, tokenCloser.valor));
    const herramientas = (listado.result as { tools: { name: string; outputSchema?: unknown }[] }).tools;
    expect(herramientas.map((t) => t.name))
      .toEqual([
        "programas_visibles",
        "capacidades",
        "consultar_metrica",
        "definiciones_de_metricas",
        "buscar",
        "buscar_leads",
        "ficha_de_lead",
        "ficha_de_deal",
        "tablero_de_deals",
        "opciones_de_filtros",
        "bandeja",
        "cartera_vencida",
        "students",
        "horas_disponibles",
        "estado_de_integraciones",
        "mis_cifras",
        "comision_por_linea",
      ]);
    expect(herramientas.every((herramienta) => herramienta.outputSchema !== undefined)).toBe(true);
    const respuesta = await llamar(tokenCloser.valor);
    expect(estructurado(respuesta)).toEqual([
      { nombre: "Visible A", slug: "visible-a" },
    ]);
    const salida = contenidoEstructurado(respuesta);
    expect(programasVisiblesMcp.salida.safeParse(salida).success).toBe(true);
    expect(JSON.stringify(salida)).not.toMatch(/"(?:programId|id|activo)"\s*:/);
  });

  it("el esquema de salida publicado en tools/list solo describe: sin required, enum, const, restricciones ni propiedades cerradas, todo tipo admite null y los enum quedan en la descripción", async () => {
    const MAPAS = ["properties", "patternProperties", "$defs", "definitions"];
    const HIJOS = ["items", "prefixItems", "additionalItems", "unevaluatedItems", "unevaluatedProperties", "additionalProperties", "not", "if", "then", "else", "anyOf", "oneOf", "allOf"];
    const PROHIBIDAS = [
      "required", "enum", "const", "pattern", "format", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum",
      "minLength", "maxLength", "minItems", "maxItems", "uniqueItems", "multipleOf",
    ];
    const esObjeto = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === "object" && !Array.isArray(x);
    // Las llaves de properties y similares son nombres de campo: solo se recorren sus valores como esquemas.
    // La raíz objeto conserva type "object" a propósito (el SDK envolvería la salida si no) y la envoltura `{result}` de
    // una salida que no es objeto trae su propio `required`: ambas son del SDK, no del esquema publicado.
    const violaciones = (nodo: unknown, ruta = "$"): string[] => {
      if (Array.isArray(nodo)) return nodo.flatMap((x, i) => violaciones(x, `${ruta}[${i}]`));
      if (!esObjeto(nodo)) return [];
      const aqui: string[] = [];
      const raiz = ruta === "$";
      for (const palabra of PROHIBIDAS) if (palabra in nodo && !(raiz && palabra === "required" && "result" in (nodo.properties as object))) aqui.push(`${ruta}: ${palabra}`);
      for (const cierre of ["additionalProperties", "items", "additionalItems", "unevaluatedItems", "unevaluatedProperties"]) {
        if (nodo[cierre] === false) aqui.push(`${ruta}: ${cierre}:false`);
      }
      if ("type" in nodo && !(raiz && nodo.type === "object")) {
        const tipos = Array.isArray(nodo.type) ? nodo.type : [nodo.type];
        if (!tipos.includes("null")) aqui.push(`${ruta}: type sin null`);
      }
      for (const clave of MAPAS) {
        const mapa = nodo[clave];
        if (esObjeto(mapa)) for (const [nombre, hijo] of Object.entries(mapa)) aqui.push(...violaciones(hijo, `${ruta}.${clave}.${nombre}`));
      }
      for (const clave of HIJOS) if (clave in nodo) aqui.push(...violaciones(nodo[clave], `${ruta}.${clave}`));
      return aqui;
    };
    const listado = await json(await post("tools/list", {}, tokenCloser.valor));
    const herramientas = (listado.result as { tools: { name: string; outputSchema?: unknown }[] }).tools;
    expect(herramientas.length).toBeGreaterThan(10);
    for (const herramienta of herramientas) {
      expect(violaciones(herramienta.outputSchema), herramienta.name).toEqual([]);
    }
    // La tupla real `partes` de resumen_del_hub no cierra los elementos extra (zod emite items:false en las tuplas).
    const resumen = await json(await post("tools/list", {}, tokenGerente.valor));
    const delHub = (resumen.result as { tools: { name: string; outputSchema?: unknown }[] }).tools
      .find((herramienta) => herramienta.name === "resumen_del_hub");
    const texto = JSON.stringify(delHub?.outputSchema);
    expect(texto).toContain('"partes":{');
    expect(texto).toContain("prefixItems");
    expect(texto).not.toMatch(/"(?:items|additionalItems|unevaluatedItems|unevaluatedProperties)":false/);
    // Un enum conocido (las etapas del deal) conserva sus valores en la descripción del esquema publicado.
    const tablero = herramientas.find((herramienta) => herramienta.name === "tablero_de_deals");
    expect(JSON.stringify(tablero?.outputSchema)).toContain(`Valores conocidos: ${ETAPAS.join(", ")}.`);
  });

  it("sin token, falso, revocado o de usuario inactivo responde 401 vacío con challenge", async () => {
    const falso = `retia_mcp_${"a".repeat(43)}`;
    const revocado = await emitirTokenPersonal(db, {
      userId: closerId, actorId: closerId, nombre: "Revocado", scope: "lectura",
    });
    await revocarToken(db, { tokenId: revocado.id, actorId: closerId });
    const inactivo = await emitirTokenPersonal(db, {
      userId: gerenteId, actorId: gerenteId, nombre: "Inactivo", scope: "lectura",
    });
    await db.update(users).set({ activo: false }).where(eq(users.id, gerenteId));

    for (const token of [undefined, falso, revocado.valor, inactivo.valor]) {
      const respuesta = await post("tools/list", {}, token);
      expect(respuesta.status).toBe(401);
      expect(await respuesta.text()).toBe("");
      expect(respuesta.headers.get("www-authenticate"))
        .toContain("/.well-known/oauth-protected-resource/api/mcp");
    }
  });

  it("respeta el alcance del closer, del gerente limitado y del developer suplantado", async () => {
    expect(estructurado(await llamar(tokenCloser.valor))).toEqual([
      { nombre: "Visible A", slug: "visible-a" },
    ]);
    expect(JSON.stringify(await llamar(tokenCloser.valor))).not.toContain("ajeno-b");
    expect(estructurado(await llamar(tokenGerente.valor))).toEqual([
      { nombre: "Ajeno B", slug: "ajeno-b" },
    ]);
    expect(estructurado(await llamar(tokenDeveloper.valor, { vista: `usuario:${closerId}` })))
      .toEqual([{ nombre: "Visible A", slug: "visible-a" }]);
  });

  it("conserva la vista propia del tablero y permite suplantar en esa herramienta", async () => {
    const tablero = contenidoEstructurado(await llamarHerramienta(tokenCloser.valor, "tablero_de_deals", {
      programa: "visible-a", vista: "todo",
    })) as { filtros: { vista: string } };
    expect(tablero.filtros.vista).toBe("todo");

    const suplantado = contenidoEstructurado(await llamarHerramienta(tokenDeveloper.valor, "tablero_de_deals", {
      programa: "visible-a", vista: `usuario:${closerId}`,
    })) as { programa: { slug: string }; filtros: { vista: string } };
    expect(suplantado.programa.slug).toBe("visible-a");
    expect(suplantado.filtros.vista).toBe("todo");
  });

  it("rechaza vista de un no-developer como error de herramienta", async () => {
    const respuesta = await llamar(tokenCloser.valor, { vista: "gerente" });
    const resultado = respuesta.result as { isError: boolean; content: { text: string }[] };
    expect(resultado.isError).toBe(true);
    expect(resultado.content[0].text).toBe("No puedes ver como otra persona.");
  });

  it("devuelve isError para una combinación de filtros que no tiene lista", async () => {
    const respuesta = await json(await post("tools/call", {
      name: "consultar_metrica",
      arguments: { programa: "ajeno-b", metrica: "caja", periodo: "hoy", pago: "completo" },
    }, tokenGerente.valor));
    const resultado = respuesta.result as { isError: boolean; content: { text: string }[] };

    expect(resultado.isError).toBe(true);
    expect(resultado.content[0].text).toContain("no admite pago");
  });

  it("audita cada llamada sin argumentos de texto libre y registra a quién se suplantó", async () => {
    await llamar(tokenDeveloper.valor, { vista: `usuario:${closerId}` });
    const filas = await db.select().from(mcpLlamadas).where(eq(mcpLlamadas.tokenId, tokenDeveloper.id));
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({
      userId: developerId, userIdVista: closerId, herramienta: "programas_visibles", resultado: "ok",
    });
    expect(JSON.stringify(filas)).not.toContain(`usuario:${closerId}`);
  });

  it("la llamada 301 recibe el tope, no ejecuta y queda auditada", async () => {
    await db.insert(mcpLlamadas).values(Array.from({ length: 300 }, () => ({
      tokenId: tokenCloser.id,
      userId: closerId,
      herramienta: "programas_visibles",
      resultado: "ok" as const,
    })));
    estado.fallarProgramas = true;
    const respuesta = await llamar(tokenCloser.valor);
    const resultado = respuesta.result as { isError: boolean; content: { text: string }[] };
    expect(resultado.isError).toBe(true);
    expect(resultado.content[0].text).toMatch(/^Muchas consultas seguidas: espera \d+ segundos\.$/);
    const filas = await db.select().from(mcpLlamadas).where(eq(mcpLlamadas.tokenId, tokenCloser.id));
    expect(filas).toHaveLength(301);
    expect(filas.at(-1)?.resultado).toBe("tope");
  });

  it("un error interno no filtra su detalle", async () => {
    estado.fallarProgramas = true;
    const respuesta = await llamar(tokenCloser.valor);
    const resultado = respuesta.result as { isError: boolean; content: { text: string }[] };
    expect(resultado.content[0].text).toMatch(/^Error interno del CRM; no se cambió nada\. Vuelve a intentar/);
    expect(JSON.stringify(respuesta)).not.toContain("secreto-del-driver-no-debe-salir");
  });

  // falla si una salida que rompe su esquema vuelve a quedar solo como INTERNO, sin decir qué campo falló.
  it("una salida que no cumple su esquema guarda la ruta del campo, sin su valor, en la bitácora", async () => {
    estado.programaSinNombre = true;
    const respuesta = await llamar(tokenCloser.valor);
    expect((respuesta.result as { content: { text: string }[] }).content[0].text).toContain("Error interno");
    const [fila] = await db.select().from(mcpLlamadas).where(eq(mcpLlamadas.tokenId, tokenCloser.id));
    expect(fila.codigoError).toBe("INTERNO:salida_invalida:programas[].nombre");
  });

  it("petición forjada: un closer pide un deal de un programa ajeno y queda denegado y auditado", async () => {
    const respuesta = await json(await post("tools/call", {
      name: "ficha_de_deal",
      arguments: { programa: "ajeno-b", id: crypto.randomUUID() },
    }, tokenCloser.valor));
    const resultado = respuesta.result as { isError: boolean; content: { text: string }[] };
    expect(resultado.isError).toBe(true);
    expect(resultado.content[0].text).toMatch(/^No existe ese programa\. /);
    const filas = await db.select().from(mcpLlamadas).where(eq(mcpLlamadas.tokenId, tokenCloser.id));
    expect(filas.at(-1)).toMatchObject({ herramienta: "ficha_de_deal", resultado: "denegado" });
  });

  it("un programa ajeno y uno que no existe responden igual, y solo nombran los programas que esa persona ve", async () => {
    const texto = async (programa: string) => {
      const respuesta = await json(await post("tools/call", {
        name: "ficha_de_deal",
        arguments: { programa, id: crypto.randomUUID() },
      }, tokenCloser.valor));
      return (respuesta.result as { content: { text: string }[] }).content[0].text;
    };
    const ajeno = await texto("ajeno-b");
    expect(ajeno).toBe(await texto("no-existe-xyz"));
    expect(ajeno).toContain("Visible A (visible-a)");
    expect(ajeno).not.toMatch(/ajeno/i);
  });

  it("un nombre parcial no resuelve a otro programa", async () => {
    for (const programa of ["Visible", "a", " "]) {
      const respuesta = await json(await post("tools/call", {
        name: "ficha_de_deal",
        arguments: { programa, id: crypto.randomUUID() },
      }, tokenCloser.valor));
      expect((respuesta.result as { content: { text: string }[] }).content[0].text).toMatch(/^No existe ese programa\. /);
    }
  });

  it("el programa se pide por nombre, sin importar mayúsculas ni tildes, y la bitácora atribuye el programa resuelto", async () => {
    const respuesta = await json(await post("tools/call", {
      name: "ficha_de_deal",
      arguments: { programa: "VISIBLE á", id: crypto.randomUUID() },
    }, tokenCloser.valor));
    const texto = (respuesta.result as { content: { text: string }[] }).content[0].text;
    expect(texto).not.toMatch(/^No existe ese programa/);
    const filas = await db.select().from(mcpLlamadas).where(eq(mcpLlamadas.tokenId, tokenCloser.id));
    expect(filas.at(-1)).toMatchObject({ herramienta: "ficha_de_deal", programId: programaA });
  });

  it("rechaza entradas con texto desmedido sin ejecutar la herramienta", async () => {
    const respuesta = await json(await post("tools/call", {
      name: "buscar_leads",
      arguments: { programa: "x".repeat(500), q: "ab" },
    }, tokenCloser.valor));
    expect(respuesta.error ?? (respuesta.result as { isError?: boolean }).isError).toBeTruthy();
  });

  it("publica ambas variantes de metadata sin sesión", async () => {
    const principal = await import("@/app/.well-known/oauth-protected-resource/route");
    const sufijo = await import("@/app/.well-known/oauth-protected-resource/api/mcp/route");
    for (const [ruta, GET] of [
      ["/.well-known/oauth-protected-resource", principal.GET],
      ["/.well-known/oauth-protected-resource/api/mcp", sufijo.GET],
    ] as const) {
      const respuesta = GET(new Request(`https://crm.retia.test${ruta}`));
      expect(respuesta.status).toBe(200);
      expect(await respuesta.json()).toMatchObject({
        resource: "http://localhost:3000/api/mcp",
        authorization_servers: ["http://localhost:3000"],
        scopes_supported: ["lectura", "escritura"],
      });
    }
  });

  it("purga solo llamadas anteriores a la retención", async () => {
    const ahora = new Date("2026-11-08T12:00:00.000Z");
    await db.insert(mcpLlamadas).values([
      { tokenId: tokenCloser.id, userId: closerId, herramienta: "vieja", resultado: "ok", creadoEn: new Date("2026-08-01T12:00:00.000Z") },
      { tokenId: tokenCloser.id, userId: closerId, herramienta: "reciente", resultado: "ok", creadoEn: new Date("2026-11-01T12:00:00.000Z") },
    ]);
    expect(await purgarLlamadasAntiguas(db, 90, ahora)).toBe(1);
    expect((await db.select().from(mcpLlamadas)).map((fila) => fila.herramienta)).toEqual(["reciente"]);
  });
});
