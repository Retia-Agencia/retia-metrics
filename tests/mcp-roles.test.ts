import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { creadores, leads, miembrosPrograma, mcpTokens, oauthCodigos, programs, sources, tiposPieza, usuariosProgramasAlcance, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { Rol } from "@/lib/auth/roles";
import { consumirCodigoYEmitirParOauth } from "@/lib/oauth/emision";
import { ejecutarHerramienta, herramientasPara, HERRAMIENTAS } from "@/lib/mcp/herramientas";
import { contenidoDeMediaMcp } from "@/lib/mcp/herramientas/media";
import { revocarConexionOauthAdministrada, revocarConexionOauthPropia } from "@/lib/oauth/conexiones";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { piezaEnRedes } from "./helpers/pieza-en-redes";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";

const estado = vi.hoisted(() => ({ db: null as Db | null }));
vi.mock("@/lib/db", () => ({ get db() { return estado.db; } }));

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programaA: string;
let programaB: string;

type Actor = { id: string; rol: Rol; token: string; limitado: boolean };
let actores: Actor[];


/** Un usuario con su par OAuth, como lo deja el flujo de conexión. */
async function emitirActor(email: string, rol: Rol, limitado: boolean, indice: number, scope: "lectura" | "escritura" = "lectura"): Promise<Actor & { userId: string }> {
  const [usuario] = await db.insert(users).values({ email, rol }).returning();
  const [codigo] = await db.insert(oauthCodigos).values({
    hash: `codigo-${indice}`,
    userId: usuario.id,
    clientId: "https://cliente.example/oauth.json",
    redirectUri: "http://localhost/callback",
    codeChallenge: "a".repeat(43),
    scope,
    resource: "http://localhost:3000/api/mcp",
    venceEn: new Date(Date.now() + 60_000),
  }).returning();
  const par = (await consumirCodigoYEmitirParOauth(db, { userId: usuario.id, clientId: "https://cliente.example/oauth.json", resource: "http://localhost:3000/api/mcp", scope, codigoId: codigo.id }))!;
  return { id: usuario.id, userId: usuario.id, rol, token: par.accessToken, limitado };
}

// Los tests de lectura (herramientas por rol, forja, alcance) no escriben: los actores se siembran una vez.
// Los que sí escriben crean su propio usuario, para no cambiar el rol de un actor compartido.
beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
  estado.db = db;
  await vaciar();
  process.env.AUTH_URL = "http://localhost:3000";
  const [a, b] = await db.insert(programs).values([
    { ...PROGRAMA_DE_PRUEBA, slug: "visible-a", nombre: "Visible A" },
    { ...PROGRAMA_DE_PRUEBA, slug: "fuera-b", nombre: "Fuera B" },
  ]).returning();
  programaA = a.id;
  programaB = b.id;
  const datos: Array<{ email: string; rol: Rol; limitado: boolean; membresia?: boolean }> = [
    { email: "gerente-global@retia.test", rol: "gerente", limitado: false },
    { email: "gerente-limitado@retia.test", rol: "gerente", limitado: true },
    { email: "closer-visible@retia.test", rol: "closer", limitado: true, membresia: true },
    { email: "closer-sin-programa@retia.test", rol: "closer", limitado: true },
    { email: "pauta@retia.test", rol: "paid_trafficker", limitado: true },
    { email: "students@retia.test", rol: "customer_success", limitado: true, membresia: true },
    { email: "media@retia.test", rol: "media", limitado: true },
    { email: "consulta@retia.test", rol: "consulta", limitado: true },
  ];
  actores = [];
  for (const [indice, dato] of datos.entries()) {
    const actor = await emitirActor(dato.email, dato.rol, dato.limitado, indice);
    if (dato.membresia) await db.insert(miembrosPrograma).values({ userId: actor.id, programId: programaA });
    if (dato.limitado && !dato.membresia) await db.insert(usuariosProgramasAlcance).values({ userId: actor.id, programId: programaA });
    actores.push(actor);
  }
});

afterAll(async () => { estado.db = null; delete process.env.AUTH_URL; await cerrar(); });

function peticion(metodo: string, params: Record<string, unknown>, token: string) {
  return new Request("http://localhost:3000/api/mcp", { method: "POST", headers: {
    authorization: `Bearer ${token}`,
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  }, body: JSON.stringify({ jsonrpc: "2.0", id: crypto.randomUUID(), method: metodo, params }) });
}

async function post(metodo: string, params: Record<string, unknown>, token: string) {
  const { POST } = await import("@/app/api/mcp/route");
  return POST(peticion(metodo, params, token));
}

async function json(response: Response): Promise<Record<string, unknown>> {
  const texto = await response.text();
  const linea = texto.split("\n").find((parte) => parte.startsWith("data: "));
  return JSON.parse(linea?.slice(6) ?? texto) as Record<string, unknown>;
}

function contexto(actor: Actor) {
  return {
    db,
    tokenId: "test",
    escritura: false,
    rol: actor.rol,
    session: { expires: new Date(Date.now() + 60_000).toISOString(), user: { id: actor.id, rol: actor.rol, operaComoCloser: false, soloLectura: false, closerId: null, alcanceLimitado: actor.limitado } },
  };
}

function argumentos(nombre: string, programa: string): Record<string, unknown> {
  if (nombre === "consultar_metrica") return { programa, metrica: "ventas" };
  if (nombre === "ficha_de_lead" || nombre === "ficha_de_deal") return { programa, id: crypto.randomUUID() };
  return { programa };
}

describe("MCP por rol y alcance", () => {
  // Falla si la conexión solo se revisa al emitirla: quien conectó su IA como closer seguiría leyendo el CRM como editor.
  it("el token de quien pasó a editor deja de servir", async () => {
    const persona = await emitirActor("paso-a-editor@retia.test", "closer", true, 200);
    expect((await post("tools/list", {}, persona.token)).status).toBe(200);
    await db.update(users).set({ rol: "editor" }).where(eq(users.id, persona.id));
    expect((await post("tools/list", {}, persona.token)).status).toBe(403);
  });

  // Falla si la marca de solo lectura solo cuenta al conectar: un token de escritura anterior seguiría cambiando el CRM (ADR 0167).
  it("un token de escritura deja de escribir en la llamada siguiente a la marca de solo lectura", async () => {
    const persona = await emitirActor("paso-a-solo-lectura@retia.test", "gerente", false, 201, "escritura");
    const [lead] = await db.insert(leads).values({ programId: programaA, emailNormalizado: "sin-cambios@correo.test", nombre: "Antes", fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA }).returning();
    const previa = await json(await post("tools/call", { name: "preparar_accion", arguments: { programa: "visible-a", accion: "corregir_persona", argumentos: { persona_id: lead.id, nombre: "Después" } } }, persona.token));
    const { id: vistaPrevia, filas } = (previa.result as { structuredContent: { id: string; filas: unknown[] } }).structuredContent;
    expect(filas).toEqual([expect.objectContaining({ se_puede_aplicar: true })]);
    const nombres = async () => ((await json(await post("tools/list", {}, persona.token))).result as { tools: Array<{ name: string }> }).tools.map((tool) => tool.name);
    expect(await nombres()).toEqual(expect.arrayContaining(["preparar_accion", "confirmar_cambio"]));
    await db.update(users).set({ soloLectura: true }).where(eq(users.id, persona.id));
    const despues = await nombres();
    expect(despues).toContain("tablero_de_deals");
    expect(despues).not.toContain("preparar_accion");
    expect(despues).not.toContain("confirmar_cambio");
    // La herramienta ya no existe para esa cuenta: una vista previa preparada antes de la marca tampoco se aplica.
    const forjada = await json(await post("tools/call", { name: "confirmar_cambio", arguments: { id: vistaPrevia } }, persona.token));
    expect("error" in forjada || (forjada.result as { isError?: boolean }).isError).toBe(true);
    expect((await db.select().from(leads).where(eq(leads.id, lead.id)))[0].nombre).toBe("Antes");
  });

  // Falla si `consulta` recibe Inbox, Students, comisiones, pauta o cifras del Hub, o pierde una lectura de sus tres pantallas.
  it("consulta solo recibe las lecturas de Leads, Deals y Calls", () => {
    const actor = actores.find((item) => item.rol === "consulta")!;
    expect(herramientasPara({ ...contexto(actor), escritura: true }).map((tool) => tool.nombre).sort()).toEqual([
      "buscar", "buscar_leads", "capacidades", "definiciones_de_metricas", "ficha_de_deal", "ficha_de_lead", "opciones_de_filtros", "programas_visibles", "tablero_de_deals",
    ]);
  });

  it("tools/list de cada actor sale del mismo registro que el servidor", async () => {
    for (const actor of actores) {
      const respuesta = await json(await post("tools/list", {}, actor.token));
      const recibidas = ((respuesta.result as { tools: Array<{ name: string }> }).tools).map((tool) => tool.name).sort();
      const esperadas = herramientasPara(contexto(actor)).map((tool) => tool.nombre).sort();
      expect(recibidas, `${actor.rol}:${actor.limitado ? "limitado" : "global"}`).toEqual(esperadas);
    }
  });

  it("Media solo recibe sus programas, sus capacidades, sus definiciones de SQL y su contenido", () => {
    const actor = actores.find((item) => item.rol === "media")!;
    expect(herramientasPara(contexto(actor)).map((tool) => tool.nombre))
      .toEqual(["programas_visibles", "capacidades", "definiciones_de_metricas", "contenido_de_media"]);
  });

  // Falla si un rol sin ninguna acción recibe preparar_accion y confirmar_cambio: la primera respondería «Acciones disponibles: ninguna».
  it("las herramientas de escribir solo llegan a quien tiene alguna acción", () => {
    const nombresConEscritura = (rol: string) => herramientasPara({ ...contexto(actores.find((item) => item.rol === rol)!), escritura: true }).map((tool) => tool.nombre);
    expect(nombresConEscritura("media")).not.toContain("preparar_accion");
    expect(nombresConEscritura("media")).not.toContain("confirmar_cambio");
    expect(nombresConEscritura("gerente")).toEqual(expect.arrayContaining(["preparar_accion", "confirmar_cambio"]));
  });

  // Falla si la herramienta pierde el filtro de programa (quien no tiene alcance limitado ve creadores de todos los programas), o si
  // una pieza en dos redes sale dos veces o con el link de una red en la otra.
  it("contenido_de_media trae solo los creadores y piezas del programa pedido", async () => {
    const [deA, deB] = await db.insert(creadores).values([
      { nombre: "Creadora A", slug: "creadora-a", programId: programaA },
      { nombre: "Creadora B", slug: "creadora-b", programId: programaB },
    ]).returning();
    const [tipo] = await db.insert(tiposPieza).values({ nombre: "Reel de prueba", parteUtm: "reel_de_prueba", clase: "se_edita" }).returning();
    await db.insert(sources).values({ programId: programaA, nombre: "Principal", tipo: "webhook", proveedor: "typeform", activo: true, principal: true, urlPublica: "https://form.typeform.com/to/prueba" });
    for (const [i, creador] of [deA, deB].entries()) await piezaEnRedes(db, {
      codigo: `pieza-mcp-${i}`, nombre: `Pieza ${creador.nombre}`, creadorId: creador.id, programId: creador.programId,
      tipoId: tipo.id, fechaPublicacion: "2026-11-05",
    }, ["instagram", "tiktok"]);
    const gerente = actores.find((item) => item.rol === "gerente" && !item.limitado)!;
    const { estructurado } = await ejecutarHerramienta(contenidoDeMediaMcp, contexto(gerente), { programa: "visible-a", pagina: 1, tamano_de_pagina: 15 });
    const salida = contenidoDeMediaMcp.salida.parse(estructurado) as { piezas: Array<{ nombre: string; redes: Array<{ red: string; link_de_seguimiento: string | null }> }>; creadores: Array<{ nombre: string }> };
    expect(salida.piezas.map((pieza) => pieza.nombre)).toEqual(["Pieza Creadora A"]);
    expect(salida.piezas[0].redes.map(({ red, link_de_seguimiento }) => [red, new URL(link_de_seguimiento!).searchParams.get("utm_source")])).toEqual([["instagram", "instagram"], ["tiktok", "tiktok"]]);
    expect(salida.creadores.map((creador) => creador.nombre)).toEqual(["Creadora A"]);
    // Un creador de otro programa no filtra a «todo» en silencio: falla, y sus opciones no lo nombran.
    const ajeno = ejecutarHerramienta(contenidoDeMediaMcp, contexto(gerente), { programa: "visible-a", creador: "Creadora B", pagina: 1, tamano_de_pagina: 15 });
    await expect(ajeno).rejects.toMatchObject({ status: 422, message: expect.stringMatching(/Opciones: Creadora A: \S+\.$/) });
    const porNombre = await ejecutarHerramienta(contenidoDeMediaMcp, contexto(gerente), { programa: "visible-a", creador: "creadóra a", tipo: "reel de prueba", pagina: 1, tamano_de_pagina: 15 });
    expect(porNombre.estructurado.total).toBe(1);
    // Una página pasada del final no devuelve la página 1 con otro número: vuelve vacía y dice cuál es la última.
    const pasada = await ejecutarHerramienta(contenidoDeMediaMcp, contexto(gerente), { programa: "visible-a", pagina: 99, tamano_de_pagina: 15 });
    expect(pasada.estructurado).toMatchObject({ pagina: 99, piezas: [], hay_otra_pagina: false });
    expect(pasada.texto).toContain("No hay página 99");
  });

  it("paid trafficker y Customer Success no reciben búsqueda global ni tablero de deals", () => {
    for (const rol of ["paid_trafficker", "customer_success"] as const) {
      const actor = actores.find((item) => item.rol === rol)!;
      const nombres = herramientasPara(contexto(actor)).map((tool) => tool.nombre);
      expect(nombres).not.toContain("buscar");
      expect(nombres).not.toContain("tablero_de_deals");
    }
  });

  it("rechaza cada herramienta forjada que no corresponde a cada actor", async () => {
    for (const actor of actores) {
      const permitidas = new Set(herramientasPara(contexto(actor)).map((tool) => tool.nombre));
      for (const herramienta of HERRAMIENTAS.filter((item) => !permitidas.has(item.nombre))) {
        const respuesta = await json(await post("tools/call", { name: herramienta.nombre, arguments: {} }, actor.token));
        const denegada = respuesta.error ?? ((respuesta.result as { isError?: boolean } | undefined)?.isError ? respuesta.result : undefined);
        expect(denegada, `${actor.rol}:${herramienta.nombre}`).toBeDefined();
      }
    }
  });

  it("un programa fuera del alcance se ve igual que uno inexistente", async () => {
    for (const actor of actores.filter((item) => item.limitado)) {
      const herramientas = herramientasPara(contexto(actor)).filter((tool) => tool.nombre !== "programas_visibles");
      for (const herramienta of herramientas) {
        const fuera = await json(await post("tools/call", { name: herramienta.nombre, arguments: argumentos(herramienta.nombre, "fuera-b") }, actor.token));
        const inexistente = await json(await post("tools/call", { name: herramienta.nombre, arguments: argumentos(herramienta.nombre, "no-existe") }, actor.token));
        expect(fuera.result, `${actor.rol}:${herramienta.nombre}`).toEqual(inexistente.result);
      }
    }
  });

  it("no permite desconectar una conexion propia enviando el id de otra persona", async () => {
    const [primero, segundo] = actores;
    const [tokenSegundo] = await db.select({ id: mcpTokens.id }).from(mcpTokens).where(eq(mcpTokens.userId, segundo.id));
    await expect(revocarConexionOauthPropia(db, { tokenId: tokenSegundo.id, userId: primero.id })).rejects.toMatchObject({ status: 403 });
    expect((await db.select().from(mcpTokens).where(eq(mcpTokens.id, tokenSegundo.id)))[0].revocadoEn).toBeNull();
  });

  it("la administracion no puede revocar fuera del alcance", async () => {
    const actor = actores.find((item) => item.rol === "gerente" && item.limitado)!;
    const fuera = await emitirActor("closer-fuera@retia.test", "closer", true, 100);
    await db.insert(miembrosPrograma).values({ userId: fuera.userId, programId: programaB });
    const [tokenFuera] = await db.select({ id: mcpTokens.id }).from(mcpTokens).where(eq(mcpTokens.userId, fuera.userId));
    await expect(revocarConexionOauthAdministrada(db, { tokenId: tokenFuera.id, actor: { id: actor.id, rol: actor.rol } })).rejects.toMatchObject({ status: 403 });
  });
});
