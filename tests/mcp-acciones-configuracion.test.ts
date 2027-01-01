import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { changeLog, miembrosPrograma, objetivos, programs, umbralesAlerta, users, usuariosProgramasAlcance } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { emitirTokenPersonal } from "@/lib/mcp/token";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

const estado = vi.hoisted(() => ({ db: null as Db | null }));
vi.mock("@/lib/db", () => ({ get db() { return estado.db; } }));

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let otroProgramId: string;
let cohorteId: string;
let cohorteNuevaId: string;
let cohorteAjenaId: string;
let gerenteId: string;
const tokens = {} as Record<"gerente" | "developer" | "closer" | "paid", string>;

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
  const [programa, otro] = await db.insert(programs).values([
    { ...PROGRAMA_DE_PRUEBA, slug: "config-a", nombre: "Config A" },
    { ...PROGRAMA_DE_PRUEBA, slug: "config-b", nombre: "Config B" },
  ]).returning();
  programId = programa.id;
  otroProgramId = otro.id;
  const [gerente, developer, closer, paid] = await db.insert(users).values([
    { email: "gerente-config@retia.test", nombre: "Gerente", rol: "gerente" },
    { email: "developer-config@retia.test", nombre: "Developer", rol: "developer" },
    { email: "closer-config@retia.test", nombre: "Closer", rol: "closer", closerId: "closer-config" },
    { email: "paid-config@retia.test", nombre: "Paid", rol: "paid_trafficker" },
  ]).returning();
  gerenteId = gerente.id;
  await db.insert(miembrosPrograma).values([
    { userId: closer.id, programId },
    { userId: paid.id, programId },
  ]);
  const emitir = async (usuario: { id: string }, nombre: string) =>
    (await emitirTokenPersonal(db, { userId: usuario.id, actorId: usuario.id, nombre, scope: "escritura" })).valor;
  tokens.gerente = await emitir(gerente, "Gerente");
  tokens.developer = await emitir(developer, "Developer");
  tokens.closer = await emitir(closer, "Closer");
  tokens.paid = await emitir(paid, "Paid");

  // Las ventanas de venta de un mismo programa no pueden solaparse (restricción de exclusión): una por cohorte.
  [cohorteId, cohorteNuevaId] = (await insertarCiclosDePrueba(db, [
    { programId, codigo: "C1", metaCupos: 10, fechaInicioVentas: "2026-01-01", fechaCierreVentas: "2026-06-30" },
    { programId, codigo: "C2", metaCupos: 10, fechaInicioVentas: "2026-07-01", fechaCierreVentas: "2026-12-31" },
  ])).map((fila) => fila.id);
  cohorteAjenaId = (await insertarCiclosDePrueba(db, { programId: otroProgramId, codigo: "C1", metaCupos: 10, fechaInicioVentas: "2026-01-01", fechaCierreVentas: "2026-12-31" }))[0].id;
});

async function post(params: Record<string, unknown>, token: string) {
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
const texto = (r: Record<string, unknown>) => ((r.result as { content?: { text: string }[] } | undefined)?.content?.[0]?.text) ?? JSON.stringify(r);
type Fila = {
  se_puede_aplicar: boolean; razon: string | null; estado?: string; aviso?: string;
  antes: Record<string, unknown> | null; despues: Record<string, unknown> | null;
  creados: { tipo: string; id: string }[];
};

async function preparar(accion: string, argumentos: Record<string, unknown>, token = tokens.gerente, programa = "config-a") {
  return post({ name: "preparar_accion", arguments: { programa, accion, argumentos } }, token);
}
async function confirmar(id: string, token = tokens.gerente) {
  return post({ name: "confirmar_cambio", arguments: { id } }, token);
}
async function filaDePrevia(accion: string, argumentos: Record<string, unknown>, token = tokens.gerente, programa = "config-a") {
  return (contenido(await preparar(accion, argumentos, token, programa))!.filas as Fila[])[0];
}
async function aplicar(accion: string, argumentos: Record<string, unknown>, token = tokens.gerente) {
  const previa = contenido(await preparar(accion, argumentos, token))!;
  expect((previa.filas as Fila[])[0]).toMatchObject({ se_puede_aplicar: true });
  return (contenido(await confirmar(previa.id as string, token))!.filas as Fila[])[0];
}
async function rastroDe(tabla: string) {
  return db.select().from(changeLog).where(eq(changeLog.tabla, tabla));
}
async function claves(token: string) {
  const capacidades = contenido(await post({ name: "capacidades", arguments: {} }, token))!;
  return (capacidades.acciones as { clave: string }[]).map((accion) => accion.clave);
}

const ACCIONES_DE_CONFIGURACION = ["guardar_objetivo", "quitar_objetivo", "copiar_objetivos", "guardar_umbral"];
const costoPorAgenda = (meta: number, extra: Record<string, unknown> = {}) =>
  ({ cohorte_id: cohorteId, metrica: "costo_por_agenda", meta, aceptable: meta + 5000, ...extra });

describe("acciones MCP de objetivos y umbrales", () => {
  // Falla si el closer descubre estas acciones o si el centro deja pasar una petición forjada de quien su pantalla no deja.
  it("el closer no las descubre y una petición forjada se rechaza sin tocar la base", async () => {
    const descubiertas = await claves(tokens.closer);
    const rastroAntes = await db.select().from(changeLog);
    for (const clave of ACCIONES_DE_CONFIGURACION) expect(descubiertas).not.toContain(clave);
    const forjadas: [string, Record<string, unknown>][] = [
      ["guardar_objetivo", costoPorAgenda(20000)],
      ["quitar_objetivo", { cohorte_id: cohorteId, metrica: "costo_por_agenda" }],
      ["copiar_objetivos", { desde_cohorte_id: cohorteId, hacia_cohorte_id: cohorteNuevaId }],
      ["guardar_umbral", { programa_id: programId, metrica: "meta_mes", aceptable_porcentaje: 80, dias_seguidos: 5 }],
    ];
    for (const [accion, argumentos] of forjadas) {
      expect(texto(await preparar(accion, argumentos, tokens.closer)), accion).toContain("No puedes usar esa acción");
    }
    expect(await db.select().from(objetivos)).toHaveLength(0);
    expect(await db.select().from(umbralesAlerta)).toHaveLength(0);
    expect(await db.select().from(changeLog)).toEqual(rastroAntes);
  });

  // Falla si el paid trafficker vuelve a necesitar «Opera como closer» o membresía para lo que la pestaña Programa le deja (ADR 0119 punto 7),
  // o si la puerta de alcance le abre una métrica que no es de pauta o un programa fuera de su alcance.
  it("el paid trafficker edita objetivos de pauta en su alcance, sin operar como closer ni membresía", async () => {
    const [paid] = await db.select().from(users).where(eq(users.email, "paid-config@retia.test"));
    await db.delete(miembrosPrograma).where(eq(miembrosPrograma.userId, paid.id));
    await db.insert(usuariosProgramasAlcance).values({ userId: paid.id, programId });

    const descubiertas = await claves(tokens.paid);
    expect(descubiertas).toEqual(expect.arrayContaining(["guardar_objetivo", "quitar_objetivo"]));
    expect(descubiertas).not.toContain("copiar_objetivos");
    expect(descubiertas).not.toContain("guardar_umbral");

    await aplicar("guardar_objetivo", costoPorAgenda(20000), tokens.paid);
    const [fila] = await db.select().from(objetivos);
    expect(fila).toMatchObject({ cohortId: cohorteId, metrica: "costo_por_agenda", meta: "20000.00" });
    const rastro = await rastroDe("objetivos");
    expect(rastro.length).toBeGreaterThan(0);
    expect(rastro.every((c) => c.origen === "mcp" && c.userId === paid.id)).toBe(true);

    const noDePauta = { cohorte_id: cohorteId, metrica: "conversion_agenda_venta", meta: 30, aceptable: 20 };
    expect(await filaDePrevia("guardar_objetivo", noDePauta, tokens.paid)).toMatchObject({ se_puede_aplicar: false });
    expect(await filaDePrevia("guardar_objetivo", costoPorAgenda(1, { cohorte_id: cohorteAjenaId }), tokens.paid))
      .toMatchObject({ se_puede_aplicar: false, razon: "No existe esa cohorte en este programa." });
    expect(await db.select().from(objetivos)).toEqual([fila]);

    await aplicar("quitar_objetivo", { cohorte_id: cohorteId, metrica: "costo_por_agenda" }, tokens.paid);
    expect(await db.select().from(objetivos)).toHaveLength(0);
  });

  // Falla si el MCP pregunta el programa con los visibles (solo activos) y no con la puerta de la pestaña Programa, que deja
  // a administración configurar un programa inactivo (`programaDeLaFichaPorSlug`).
  it("administración guarda un objetivo en un programa inactivo y el paid trafficker no lo ve", async () => {
    await db.update(programs).set({ activo: false }).where(eq(programs.id, programId));
    const [paid] = await db.select().from(users).where(eq(users.email, "paid-config@retia.test"));
    await db.insert(usuariosProgramasAlcance).values({ userId: paid.id, programId });

    await aplicar("guardar_objetivo", costoPorAgenda(20000));
    expect(await db.select().from(objetivos)).toHaveLength(1);
    expect(texto(await preparar("guardar_objetivo", costoPorAgenda(1), tokens.paid))).toContain("No existe ese programa");
  });

  // Falla si la vista previa no dice valor actual → nuevo con su unidad, si guardar no devuelve el id de lo que crea, o si el rastro no dice mcp.
  it.each(["gerente", "developer"] as const)("%s guarda un objetivo: crea y devuelve su id, luego cambia mostrando antes y después, con rastro mcp", async (rol) => {
    expect(await claves(tokens[rol])).toEqual(expect.arrayContaining(ACCIONES_DE_CONFIGURACION));
    const alta = await filaDePrevia("guardar_objetivo", costoPorAgenda(20000), tokens[rol]);
    expect(alta).toMatchObject({ se_puede_aplicar: true, antes: null, despues: { metrica: "Costo por agenda", area: "Total", verde: expect.stringMatching(/^hasta .*COP$/) } });
    expect(await db.select().from(objetivos)).toHaveLength(0);

    const creada = await aplicar("guardar_objetivo", costoPorAgenda(20000), tokens[rol]);
    const [fila] = await db.select().from(objetivos);
    expect(fila).toMatchObject({ cohortId: cohorteId, metrica: "costo_por_agenda", meta: "20000.00", moneda: "COP" });
    expect(creada.creados).toEqual([{ tipo: "objetivo", id: fila.id }]);

    const cambio = await filaDePrevia("guardar_objetivo", costoPorAgenda(15000), tokens[rol]);
    expect(cambio).toMatchObject({ se_puede_aplicar: true, antes: { verde: expect.stringContaining("COP") }, despues: { verde: expect.stringContaining("COP") } });
    expect(cambio.antes!.verde).not.toBe(cambio.despues!.verde);
    const editada = await aplicar("guardar_objetivo", costoPorAgenda(15000), tokens[rol]);
    expect(editada.creados).toEqual([]);
    expect(await db.select().from(objetivos)).toHaveLength(1);

    const rastro = await rastroDe("objetivos");
    expect(rastro.length).toBeGreaterThan(0);
    expect(rastro.every((c) => c.origen === "mcp" && c.registroId === fila.id)).toBe(true);
  });

  // Falla si cambiar solo la meta borra el amarillo que el objetivo ya tenía, o si quitarlo no se lee antes de confirmar.
  it("guardar la meta sin amarillo conserva el que había, y con null lo quita y lo dice", async () => {
    await aplicar("guardar_objetivo", costoPorAgenda(20000));
    const soloMeta = { cohorte_id: cohorteId, metrica: "costo_por_agenda", meta: 15000 };
    await aplicar("guardar_objetivo", soloMeta);
    expect((await db.select().from(objetivos))[0]).toMatchObject({ meta: "15000.00", aceptable: "25000.00" });
    const sinAmarillo = { ...soloMeta, aceptable: null };
    expect(texto(await preparar("guardar_objetivo", sinAmarillo))).toContain("se quita el amarillo");
    await aplicar("guardar_objetivo", sinAmarillo);
    expect((await db.select().from(objetivos))[0].aceptable).toBeNull();
  });

  // Falla si la búsqueda usa el área cruda: en una métrica sin área, `paid` es el total y no un objetivo distinto.
  it("una métrica sin área se busca por su total aunque se pida un área", async () => {
    await aplicar("guardar_objetivo", costoPorAgenda(20000));
    const conArea = costoPorAgenda(18000, { area: "paid" });
    expect(await filaDePrevia("guardar_objetivo", conArea)).toMatchObject({ se_puede_aplicar: true, antes: { area: "Total" } });
    await aplicar("guardar_objetivo", conArea);
    expect(await db.select().from(objetivos)).toHaveLength(1);
    await aplicar("quitar_objetivo", { cohorte_id: cohorteId, metrica: "costo_por_agenda", area: "paid" });
    expect(await db.select().from(objetivos)).toHaveLength(0);
  });

  it("quitar avisa que no se deshace, borra con rastro mcp y rechaza lo que no existe", async () => {
    await aplicar("guardar_objetivo", costoPorAgenda(20000));
    const clave = { cohorte_id: cohorteId, metrica: "costo_por_agenda" };
    const previa = await filaDePrevia("quitar_objetivo", clave);
    expect(previa).toMatchObject({ se_puede_aplicar: true, despues: null, aviso: expect.stringContaining("no se puede deshacer") });
    await aplicar("quitar_objetivo", clave);
    expect(await db.select().from(objetivos)).toHaveLength(0);
    expect((await rastroDe("objetivos")).filter((c) => c.campo === "borrado").every((c) => c.origen === "mcp")).toBe(true);
    expect(await filaDePrevia("quitar_objetivo", clave)).toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("No hay un objetivo") });
  });

  // Falla si un lote de varias métricas de la misma cohorte se toma como un registro repetido, o si aplicar la primera
  // cambia la huella de la segunda y la deja sin aplicar.
  it("un lote guarda y quita varias métricas de la misma cohorte", async () => {
    const lote = [costoPorAgenda(20000), { cohorte_id: cohorteId, metrica: "roas", area: "paid", meta: 4 }];
    const guardar = contenido(await post({ name: "preparar_accion", arguments: { programa: "config-a", accion: "guardar_objetivo", lote } }, tokens.gerente))!;
    expect(guardar.texto_para_la_persona).toContain("Todas las filas:");
    expect((contenido(await confirmar(guardar.id as string))!.filas as Fila[]).map((fila) => fila.estado)).toEqual(["aplicada", "aplicada"]);
    expect(await db.select().from(objetivos).where(eq(objetivos.cohortId, cohorteId))).toHaveLength(2);

    const porClave = [{ cohorte_id: cohorteId, metrica: "costo_por_agenda" }, { cohorte_id: cohorteId, metrica: "roas", area: "paid" }];
    const quitar = contenido(await post({ name: "preparar_accion", arguments: { programa: "config-a", accion: "quitar_objetivo", lote: porClave } }, tokens.gerente))!;
    expect((contenido(await confirmar(quitar.id as string))!.filas as Fila[]).map((fila) => fila.estado)).toEqual(["aplicada", "aplicada"]);
    expect(await db.select().from(objetivos).where(eq(objetivos.cohortId, cohorteId))).toHaveLength(0);
  });

  // Falla si copiar de una cohorte a sí misma se explica como «el destino ya tiene objetivos».
  it("copiar objetivos con origen y destino iguales dice que son la misma cohorte", async () => {
    expect(await filaDePrevia("copiar_objetivos", { desde_cohorte_id: cohorteId, hacia_cohorte_id: cohorteId }))
      .toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("misma cohorte") });
  });

  // Falla si copiar deja pasar una cohorte de otro programa (el programa es frontera) o no devuelve los ids de lo que copió.
  it("copiar lista lo que copiaría, devuelve los ids creados y no cruza programas", async () => {
    await aplicar("guardar_objetivo", costoPorAgenda(20000));
    await aplicar("guardar_objetivo", { cohorte_id: cohorteId, metrica: "roas", area: "paid", meta: 4, aceptable: 3 });
    const previa = await filaDePrevia("copiar_objetivos", { desde_cohorte_id: cohorteId, hacia_cohorte_id: cohorteNuevaId });
    expect(previa).toMatchObject({ se_puede_aplicar: true, despues: { objetivos_que_se_crean: [expect.anything(), expect.anything()] } });
    const hecha = await aplicar("copiar_objetivos", { desde_cohorte_id: cohorteId, hacia_cohorte_id: cohorteNuevaId });
    const copiados = await db.select().from(objetivos).where(eq(objetivos.cohortId, cohorteNuevaId));
    expect(hecha.creados.map((c) => c.id).sort()).toEqual(copiados.map((c) => c.id).sort());
    expect(hecha.creados.every((c) => c.tipo === "objetivo")).toBe(true);
    expect(await filaDePrevia("copiar_objetivos", { desde_cohorte_id: cohorteId, hacia_cohorte_id: cohorteNuevaId }))
      .toMatchObject({ se_puede_aplicar: false, razon: "La cohorte de destino ya tiene objetivos." });

    const antes = await db.select().from(objetivos);
    expect(await filaDePrevia("copiar_objetivos", { desde_cohorte_id: cohorteAjenaId, hacia_cohorte_id: cohorteNuevaId }))
      .toMatchObject({ se_puede_aplicar: false, razon: "No existe esa cohorte en este programa." });
    // Falla si el resumen del rechazo nombra el código de una cohorte de otro programa (559, H-ACC-7).
    const ajena = (await filaDePrevia("copiar_objetivos", { desde_cohorte_id: cohorteAjenaId, hacia_cohorte_id: cohorteNuevaId })) as unknown as { detalle: { resumen: string } };
    expect(ajena.detalle.resumen).toContain("una cohorte que no es de este programa");
    expect(await filaDePrevia("guardar_objetivo", costoPorAgenda(1, { cohorte_id: cohorteAjenaId })))
      .toMatchObject({ se_puede_aplicar: false, razon: "No existe esa cohorte en este programa." });
    expect(await db.select().from(objetivos)).toEqual(antes);
  });

  it("guardar un umbral lo crea y luego lo cambia diciendo qué cambió, con rastro mcp, y el programa es frontera", async () => {
    const entrada = { programa_id: programId, metrica: "meta_mes", aceptable_porcentaje: 80, dias_seguidos: 5 };
    expect(await filaDePrevia("guardar_umbral", entrada)).toMatchObject({ se_puede_aplicar: true, antes: null, despues: { aceptable: "80% de cumplimiento", activo: true } });
    const creado = await aplicar("guardar_umbral", entrada);
    expect(creado.creados).toEqual([]);
    expect(await db.select().from(umbralesAlerta)).toHaveLength(1);

    const cambio = await filaDePrevia("guardar_umbral", { ...entrada, aceptable_porcentaje: 70, dias_seguidos: 3, activo: false });
    expect(cambio).toMatchObject({
      se_puede_aplicar: true,
      antes: { aceptable: "80% de cumplimiento", dias_seguidos: "5 días hábiles seguidos", activo: true },
      despues: { aceptable: "70% de cumplimiento", dias_seguidos: "3 días hábiles seguidos", activo: false },
    });
    await aplicar("guardar_umbral", { ...entrada, aceptable_porcentaje: 70, dias_seguidos: 3, activo: false });
    expect((await db.select().from(umbralesAlerta))[0]).toMatchObject({ aceptable: "70.00", diasSeguidos: 3, activo: false });
    const rastro = await rastroDe("umbrales_alerta");
    expect(rastro.length).toBeGreaterThan(1);
    expect(rastro.every((c) => c.origen === "mcp" && c.userId === gerenteId)).toBe(true);

    expect(await filaDePrevia("guardar_umbral", { ...entrada, programa_id: otroProgramId }))
      .toMatchObject({ se_puede_aplicar: false, razon: "No existe ese programa." });
    expect(await filaDePrevia("guardar_umbral", { ...entrada, aceptable_porcentaje: 150 }))
      .toMatchObject({ se_puede_aplicar: false });
    expect(await db.select().from(umbralesAlerta).where(and(eq(umbralesAlerta.programId, otroProgramId)))).toHaveLength(0);
  });

  // Falla si un alta concurrente del mismo objetivo se tapa al confirmar. La huella es por objetivo: otra métrica de la
  // cohorte no frena la confirmación (eso lo cubre el lote de varias métricas).
  it("confirmar falla si el mismo objetivo se creó desde la vista previa", async () => {
    const previa = contenido(await preparar("guardar_objetivo", costoPorAgenda(20000)))!;
    await db.insert(objetivos).values({ cohortId: cohorteId, metrica: "costo_por_agenda", meta: "100", area: null, moneda: "COP" });
    const confirmada = contenido(await confirmar(previa.id as string))!;
    expect((confirmada.filas as Fila[])[0].estado).toBe("rechazada");
    expect((await db.select().from(objetivos).where(eq(objetivos.metrica, "costo_por_agenda"))).map((fila) => Number(fila.meta))).toEqual([100]);
  });
});

const ACCIONES_DEL_PROGRAMA = ["editar_programa", "marcar_setter_por_defecto"];

describe("acciones MCP del programa y su setter por defecto (386, tanda 2)", () => {
  async function programa() {
    const [fila] = await db.select().from(programs).where(eq(programs.id, programId));
    return fila;
  }

  // Falla si closer o paid trafficker descubren estas acciones, o si el centro deja pasar una petición forjada de quien la pantalla no deja.
  it("el closer y el paid trafficker no las descubren y una petición forjada se rechaza sin tocar la base", async () => {
    const antes = await programa();
    const rastroAntes = await db.select().from(changeLog);
    for (const token of [tokens.closer, tokens.paid]) {
      const descubiertas = await claves(token);
      for (const clave of ACCIONES_DEL_PROGRAMA) expect(descubiertas).not.toContain(clave);
      expect(texto(await preparar("editar_programa", { programa_id: programId, nombre: "Otro nombre" }, token))).toContain("No puedes usar esa acción");
      expect(texto(await preparar("marcar_setter_por_defecto", { programa_id: programId, persona: null }, token))).toContain("No puedes usar esa acción");
    }
    expect(await programa()).toEqual(antes);
    expect(await db.select().from(changeLog)).toEqual(rastroAntes);
  });

  // Falla si el MCP deja cambiar el slug (las URLs guardadas dependen de él): ni como llave de la entrada ni colado por otra vía.
  it("un slug en la entrada se rechaza y el slug guardado no cambia", async () => {
    const antes = await programa();
    expect(texto(await preparar("editar_programa", { programa_id: programId, slug: "otro-slug", nombre: "Nuevo" }))).toMatch(/slug/i);
    expect((await programa()).slug).toBe("config-a");
    // Un cambio válido pasa el slug ACTUAL a `editarPrograma`: el guardado sigue igual.
    await aplicar("editar_programa", { programa_id: programId, nombre: "Config A renombrado" });
    expect(await programa()).toMatchObject({ slug: antes.slug, nombre: "Config A renombrado" });
  });

  // Falla si una edición parcial pisa lo que no vino (en especial una URL que `esquemaPrograma` convierte en null al faltar),
  // si la vista previa muestra campos que no cambian, o si el rastro no dice mcp.
  it("edita lo que viene, conserva el resto, muestra solo lo que cambia y deja rastro mcp", async () => {
    await db.update(programs).set({ webUrl: "https://web.retia.test", calendlyUrl: "https://calendly.com/retia/a", diasSinActividad: 4, muestraMinimaConversion: 25, cortePagoRapidoDias: 7, exigeCedula: true })
      .where(eq(programs.id, programId));
    const previa = await filaDePrevia("editar_programa", { programa_id: programId, dias_sin_actividad: 6, corte_pago_rapido_dias: null });
    expect(previa).toMatchObject({
      se_puede_aplicar: true,
      antes: { dias_sin_actividad: "4 días hábiles sin actividad", corte_pago_rapido_dias: "hasta 7 días hábiles tras la cita" },
      despues: { dias_sin_actividad: "6 días hábiles sin actividad", corte_pago_rapido_dias: "sin definir" },
    });
    expect(Object.keys(previa.antes!).sort()).toEqual(["corte_pago_rapido_dias", "dias_sin_actividad"]);
    expect((previa as unknown as { detalle: { resumen: string } }).detalle.resumen).toBe("cambiar: Estancado tras: 4 días hábiles sin actividad → 6 días hábiles sin actividad; Pago rápido: hasta 7 días hábiles tras la cita → sin definir");

    const aplicada = await aplicar("editar_programa", { programa_id: programId, dias_sin_actividad: 6, corte_pago_rapido_dias: null });
    expect(aplicada.creados).toEqual([]);
    expect(await programa()).toMatchObject({
      nombre: "Config A", slug: "config-a", webUrl: "https://web.retia.test", calendlyUrl: "https://calendly.com/retia/a",
      diasSinActividad: 6, muestraMinimaConversion: 25, cortePagoRapidoDias: null, exigeCedula: true,
    });
    const rastro = (await rastroDe("programs")).filter((c) => c.registroId === programId);
    expect(rastro.map((c) => c.campo).sort()).toEqual(["cortePagoRapidoDias", "diasSinActividad"].sort());
    expect(rastro.every((c) => c.origen === "mcp" && c.userId === gerenteId)).toBe(true);

    await aplicar("editar_programa", { programa_id: programId, exige_cedula: false });
    expect(await programa()).toMatchObject({ exigeCedula: false, diasSinActividad: 6 });

    expect(texto(await preparar("editar_programa", { programa_id: programId, dias_sin_actividad: 0 }))).toContain("al menos 1");
    expect(texto(await preparar("editar_programa", { programa_id: programId, nombre: "X" }, tokens.gerente, "config-b"))).toContain("No existe ese programa");
  });

  // Falla si el MCP no escribe la meta de leads del programa (ADR 0151 punto 5) por el mismo esquema que la pestaña Programa:
  // si acepta una negativa que la pantalla rechaza, si no deja quitarla (vacío = sin meta), si la vista previa habla con
  // nombres de campo o si el cambio no queda en change_log con origen mcp.
  it("edita la meta de leads por día con la validación de la pantalla y la deja quitar", async () => {
    await db.update(programs).set({ metaLeadsDia: 50 }).where(eq(programs.id, programId));
    expect(texto(await preparar("editar_programa", { programa_id: programId, meta_leads_dia: -1 }))).toContain("no puede ser negativa");

    const previa = await filaDePrevia("editar_programa", { programa_id: programId, meta_leads_dia: 80 });
    expect((previa as unknown as { detalle: { resumen: string } }).detalle.resumen)
      .toBe("cambiar: Meta de leads por día: 50 leads por día hábil → 80 leads por día hábil");
    await aplicar("editar_programa", { programa_id: programId, meta_leads_dia: 80 });
    expect((await programa()).metaLeadsDia).toBe(80);

    await aplicar("editar_programa", { programa_id: programId, meta_leads_dia: null });
    expect((await programa()).metaLeadsDia).toBeNull();
    const rastro = (await rastroDe("programs")).filter((c) => c.registroId === programId && c.campo === "metaLeadsDia");
    expect(rastro).toHaveLength(2);
    expect(rastro.map((c) => [c.valorAnterior, c.valorNuevo, c.origen])).toEqual(expect.arrayContaining([["50", "80", "mcp"], ["80", null, "mcp"]]));
  });

  // Falla si dos programas pueden quedar con el mismo identificador de Fluxi (un aviso no sabría de cuál es), por la acción o en la base.
  it("el identificador de Fluxi es de un solo programa", async () => {
    await aplicar("editar_programa", { programa_id: programId, identificador_fluxi: " regla-prueba " });
    expect((await programa()).fluxiRuleKey).toBe("regla-prueba");

    const [otro] = await db.select().from(programs).where(eq(programs.slug, "config-b"));
    expect(await filaDePrevia("editar_programa", { programa_id: otro.id, identificador_fluxi: "regla-prueba" }, tokens.gerente, "config-b"))
      .toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("ya es de otro programa") });
    await expect(db.update(programs).set({ fluxiRuleKey: "regla-prueba" }).where(eq(programs.id, otro.id))).rejects.toThrow();
  });

  // Falla si el MCP deja como setter por defecto a quien no tiene membresía activa en el programa, o si el rastro no dice mcp.
  it("el setter por defecto pide membresía, se elige por nombre, cambia al anterior y se quita con null", async () => {
    const [closer] = await db.select().from(users).where(eq(users.email, "closer-config@retia.test"));
    const [ajeno] = await db.insert(users).values({ email: "ajeno-config@retia.test", nombre: "Ajeno Sin Membresia", rol: "closer", closerId: "ajeno-config" }).returning();

    const sinMembresia = await filaDePrevia("marcar_setter_por_defecto", { programa_id: programId, persona: ajeno.id });
    expect(sinMembresia.se_puede_aplicar).toBe(false);
    expect(await db.select().from(miembrosPrograma).where(eq(miembrosPrograma.setterPorDefecto, true))).toHaveLength(0);

    expect(await filaDePrevia("marcar_setter_por_defecto", { programa_id: programId, persona: "Closer" }))
      .toMatchObject({ se_puede_aplicar: true, antes: { setter_por_defecto: null }, despues: { setter_por_defecto: { id: closer.id, nombre: "Closer" } } });
    const hecho = await aplicar("marcar_setter_por_defecto", { programa_id: programId, persona: "Closer" });
    expect(hecho.creados).toEqual([]);
    expect(await db.select().from(miembrosPrograma).where(eq(miembrosPrograma.setterPorDefecto, true))).toMatchObject([{ userId: closer.id, programId }]);
    expect(await filaDePrevia("marcar_setter_por_defecto", { programa_id: programId, persona: "Closer" }))
      .toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("no cambia nada") });

    await aplicar("marcar_setter_por_defecto", { programa_id: programId, persona: null });
    expect(await db.select().from(miembrosPrograma).where(eq(miembrosPrograma.setterPorDefecto, true))).toHaveLength(0);
    const rastro = await rastroDe("miembros_programa");
    expect(rastro).toHaveLength(2);
    expect(rastro.every((c) => c.origen === "mcp" && c.userId === gerenteId)).toBe(true);
  });

  // Falla si la vista previa toma por setter actual al marcado que ya no puede recibir leads (usuario desactivado): la ingesta
  // no le asigna nada (`setterPorDefectoDelPrograma`), así que el «antes» debe decir ninguno.
  it("un setter marcado con el usuario desactivado se muestra como ninguno en el antes", async () => {
    const [closer] = await db.select().from(users).where(eq(users.email, "closer-config@retia.test"));
    await db.update(miembrosPrograma).set({ setterPorDefecto: true }).where(eq(miembrosPrograma.userId, closer.id));
    await db.update(users).set({ activo: false }).where(eq(users.id, closer.id));
    const previa = await filaDePrevia("marcar_setter_por_defecto", { programa_id: programId, persona: null });
    expect(previa).toMatchObject({ antes: { setter_por_defecto: null } });
  });

  // Falla si un umbral rechazado vuelve a resumirse con números sueltos o a dar solo la primera de varias razones (559, H-ACC-3).
  it("un umbral rechazado se resume con etiquetas y da todas sus razones", async () => {
    const fila = (await filaDePrevia("guardar_umbral", { programa_id: programId, metrica: "meta_mes", aceptable_porcentaje: 150, dias_seguidos: 0 })) as unknown as { razon: string; detalle: { resumen: string } };
    expect(fila.detalle.resumen).toContain("150% de cumplimiento");
    expect(fila.detalle.resumen).toContain("0 días hábiles seguidos");
    expect(fila.razon).toContain("1 a 100");
    expect(fila.razon).toContain("Entre 1 y 30");
  });
});
