import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import {
  calls, changeLog, comprasPasarela, deals, integraciones, leadContactos, leads, miembrosPrograma,
  notificacionesCalendly, programs, sources, submissions, users,
} from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { emitirTokenPersonal } from "@/lib/mcp/token";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

/**
 * Tanda O2 del 386 (bandeja, personas y contactos): nueve acciones del MCP sobre las mismas funciones de lib que la
 * pantalla. Cada test forja la petición por la puerta pública (`preparar_accion` y `confirmar_cambio`) y nombra el bug
 * que atrapa. El detalle de cada regla de lib (separar envíos, dedup, reclamar) tiene su dueño en su propio archivo.
 */

const estado = vi.hoisted(() => ({ db: null as Db | null }));
vi.mock("@/lib/db", () => ({ get db() { return estado.db; } }));

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let otroProgramId: string;
let integracionId: string;
let closerA: string;
let closerB: string;
const tokens = {} as Record<"closerA" | "closerB" | "gerente", string>;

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
  const [a, b] = await db.insert(programs).values([
    { ...PROGRAMA_DE_PRUEBA, slug: "bandeja-a", nombre: "Bandeja A" },
    { ...PROGRAMA_DE_PRUEBA, slug: "bandeja-b", nombre: "Bandeja B" },
  ]).returning();
  programId = a.id;
  otroProgramId = b.id;
  const [ua, ub, gerente] = await db.insert(users).values([
    { email: "bandeja-a@retia.test", nombre: "Closer A", rol: "closer", closerId: "bandeja-a" },
    { email: "bandeja-b@retia.test", nombre: "Closer B", rol: "closer", closerId: "bandeja-b" },
    { email: "bandeja-gerente@retia.test", nombre: "Gerente", rol: "gerente" },
  ]).returning();
  closerA = ua.id;
  closerB = ub.id;
  await db.insert(miembrosPrograma).values([
    { userId: closerA, programId, calendlyEmail: "a@calendly.co" },
    { userId: closerB, programId, calendlyEmail: "b@calendly.co" },
  ]);
  const emitir = async (usuario: { id: string }, nombre: string) =>
    (await emitirTokenPersonal(db, { userId: usuario.id, actorId: usuario.id, nombre, scope: "escritura" })).valor;
  tokens.closerA = await emitir(ua, "A");
  tokens.closerB = await emitir(ub, "B");
  tokens.gerente = await emitir(gerente, "Gerente");
  integracionId = (await db.insert(integraciones).values({ programId, tipo: "typeform", secretos: { token: "x" } }).returning())[0].id;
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
type Fila = { se_puede_aplicar: boolean; razon: string | null; estado?: string; creados?: Array<{ tipo: string; id: string }>; detalle?: Record<string, unknown> };

async function preparar(accion: string, argumentos: Record<string, unknown>, token: string, programa = "bandeja-a") {
  const previa = contenido(await post({ name: "preparar_accion", arguments: { programa, accion, argumentos } }, token));
  if (!previa) throw new Error(`preparar_accion falló: ${accion}`);
  return { id: previa.id as string, fila: (previa.filas as Fila[])[0], paraLaPersona: previa.texto_para_la_persona as string };
}
async function confirmar(id: string, token: string) {
  const resultado = contenido(await post({ name: "confirmar_cambio", arguments: { id } }, token))!;
  return (resultado.filas as Fila[])[0];
}
async function acciones(token: string) {
  const capacidades = contenido(await post({ name: "capacidades", arguments: {} }, token))!;
  return (capacidades.acciones as { clave: string }[]).map((accion) => accion.clave);
}
async function rastroDe(tabla: string, registroId: string) {
  return db.select().from(changeLog).where(and(eq(changeLog.tabla, tabla), eq(changeLog.registroId, registroId)));
}

async function nuevoLead(programa = programId, correo = `${crypto.randomUUID()}@retia.test`) {
  return (await db.insert(leads).values({
    programId: programa, fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, emailNormalizado: correo, nombre: "Persona de prueba",
  }).returning())[0];
}
async function nuevoDeal(dueno: string | null, programa = programId, etapa: "registrado" | "contactado" = "registrado") {
  const lead = await nuevoLead(programa);
  return (await db.insert(deals).values({ programId: programa, leadId: lead.id, ownerUserId: dueno, etapa }).returning())[0];
}
async function nuevaSuelta(programa = programId, host = "a@calendly.co") {
  return (await db.insert(calls).values({
    programId: programa,
    calendlyHostEmail: host,
    emailLead: `${crypto.randomUUID()}@retia.co`,
    origen: "calendly",
    resultado: "agendada",
    fechaAgenda: new Date("2099-11-13T15:00:00Z"),
    huellaFila: `calendly:${crypto.randomUUID()}`,
  }).returning())[0];
}

describe("acciones MCP de bandeja, personas y contactos", () => {
  // Falla si una capacidad se pregunta con un rol escrito a mano: el gerente sin operaComoCloser no trabaja leads, y asignar compras es de administración.
  // También si se ofrece al gerente una acción cuya función de lib/ siempre lo rechaza porque exige trabajaLeads (registrar plata, reclamar, marcar llamadas).
  it("cada rol descubre solo las acciones que su pantalla le permite", async () => {
    const closer = await acciones(tokens.closerA);
    const gerente = await acciones(tokens.gerente);
    const deLeads = [
      "crear_persona", "marcar_novedad_vista", "registrar_abono", "cambiar_plataforma_de_abono", "reclamar_deal", "reclamar_todos_por_settear",
      "completar_agendada", "pegar_grain", "marcar_confirmacion", "corregir_resultado", "marcar_show", "marcar_fallida",
    ];
    for (const clave of deLeads) {
      expect(closer, clave).toContain(clave);
      expect(gerente, clave).not.toContain(clave);
    }
    expect(closer).not.toContain("asignar_compra");
    expect(gerente).toContain("asignar_compra");
    for (const clave of ["crear_deal", "descartar_llamada_suelta", "crear_deal_desde_suelta", "confirmar_contacto", "separar_contacto"]) {
      expect(closer, clave).toContain(clave);
      expect(gerente, clave).toContain(clave);
    }
  });

  // Falla si reclamar_deal vuelve a mostrar el dueño como id crudo: reasignar_deal lo da como { id, nombre }.
  it("reclamar_deal muestra el dueño como reasignar_deal: id y nombre", async () => {
    const deal = await nuevoDeal(null);
    const previa = await preparar("reclamar_deal", { deal_id: deal.id }, tokens.closerA);
    expect(previa.fila).toMatchObject({ se_puede_aplicar: true, antes: { dueno: null }, despues: { dueno: { id: closerA, nombre: expect.any(String) } } });
  });

  // Falla si reclamar todos toca deals de otro programa, o deja el rastro con origen distinto de mcp.
  it("reclamar_todos_por_settear reclama solo los sin dueño del programa y deja rastro mcp", async () => {
    const propios = [await nuevoDeal(null), await nuevoDeal(null)];
    const ajeno = await nuevoDeal(null, otroProgramId);
    const conDueno = await nuevoDeal(closerB);
    const previa = await preparar("reclamar_todos_por_settear", { programa_id: programId }, tokens.closerA);
    expect(previa.fila).toMatchObject({ se_puede_aplicar: true, antes: { sin_dueno: 2 }, despues: { reclamados: 2, saltados: 0 } });
    expect(previa.fila.detalle?.total).toBe(2);
    expect(await confirmar(previa.id, tokens.closerA)).toMatchObject({ estado: "aplicada", creados: [] });
    for (const deal of propios) {
      expect((await db.select().from(deals).where(eq(deals.id, deal.id)))[0].ownerUserId).toBe(closerA);
      expect((await rastroDe("deals", deal.id)).some((c) => c.campo === "ownerUserId" && c.origen === "mcp")).toBe(true);
    }
    expect((await db.select().from(deals).where(eq(deals.id, ajeno.id)))[0].ownerUserId).toBeNull();
    expect((await db.select().from(deals).where(eq(deals.id, conDueno.id)))[0].ownerUserId).toBe(closerB);
  });

  // Falla si la persona se duplica con el mismo correo, o si crear persona deja rastro de otro origen. También si confirmar_cambio no devuelve el id
  // de lo que creó (una IA no podría encadenar crear_persona con crear_deal) o devuelve uno que no está en la base (ticket 386), y si
  // pide el id del programa, que ninguna herramienta entrega: basta con su nombre.
  it("crear_persona da de alta una vez y la segunda vista previa dice que ya existe", async () => {
    const argumentos = { correo: " Ana@Retia.TEST ", nombre: "Ana" };
    const previa = await preparar("crear_persona", argumentos, tokens.closerA, "Bandeja A");
    expect(previa.fila.se_puede_aplicar).toBe(true);
    expect(previa.paraLaPersona).toContain("Ana: crear la persona");
    const aplicada = await confirmar(previa.id, tokens.closerA);
    expect(aplicada.estado).toBe("aplicada");
    const creadas = await db.select().from(leads).where(eq(leads.emailNormalizado, "ana@retia.test"));
    expect(creadas).toHaveLength(1);
    expect(aplicada.creados).toEqual([{ tipo: "persona", id: creadas[0].id }]);
    expect((await rastroDe("leads", creadas[0].id)).every((c) => c.origen === "mcp")).toBe(true);
    const repetida = await preparar("crear_persona", argumentos, tokens.closerA);
    expect(repetida.fila).toMatchObject({ se_puede_aplicar: false, detalle: expect.objectContaining({ lead_id: creadas[0].id }) });
    expect(await db.select().from(leads).where(eq(leads.emailNormalizado, "ana@retia.test"))).toHaveLength(1);
  });

  // Falla si crear deal abre otro sobre quien ya tiene uno abierto, o si acepta una persona de otro programa.
  it("crear_deal respeta el deal abierto y el programa como frontera", async () => {
    const abierto = await nuevoDeal(closerA);
    const conDeal = await preparar("crear_deal", { programa_id: programId, persona: { tipo: "existente", lead_id: abierto.leadId } }, tokens.closerA);
    expect(conDeal.fila).toMatchObject({ se_puede_aplicar: false, detalle: expect.objectContaining({ deal_existente_id: abierto.id }) });
    const deOtroPrograma = await nuevoLead(otroProgramId);
    const ajena = await preparar("crear_deal", { programa_id: programId, persona: { tipo: "existente", lead_id: deOtroPrograma.id } }, tokens.closerA);
    expect(ajena.fila.se_puede_aplicar).toBe(false);
    const libre = await nuevoLead();
    const previa = await preparar("crear_deal", { persona: { tipo: "existente", lead_id: libre.id } }, tokens.closerA, "Bandeja A");
    expect(previa.fila.se_puede_aplicar).toBe(true);
    const aplicada = await confirmar(previa.id, tokens.closerA);
    expect(aplicada.estado).toBe("aplicada");
    const creado = (await db.select().from(deals).where(eq(deals.leadId, libre.id)))[0];
    expect(aplicada.creados).toEqual([{ tipo: "deal", id: creado.id }]);
    expect(creado).toMatchObject({ etapa: "en_gestion", ownerUserId: closerA });
    expect((await rastroDe("deals", creado.id)).filter((c) => c.campo === "leadId").map((c) => c.origen)).toEqual(["mcp"]);
  });

  // Falla si la IA puede abrir un segundo deal a alguien que otro closer ya trabajó sin que la vista previa lo diga, o si el sí
  // a esa vista previa vale para un parecido que apareció después (ADR 0158).
  it("crear_deal muestra los parecidos en la vista previa y uno nuevo la invalida", async () => {
    const lead = await nuevoLead();
    await db.insert(deals).values({ programId, leadId: lead.id, ownerUserId: closerB, etapa: "cierre_perdido" });
    const argumentos = { programa_id: programId, persona: { tipo: "existente", lead_id: lead.id } };

    const previa = await preparar("crear_deal", argumentos, tokens.closerA);
    expect(previa.fila.se_puede_aplicar).toBe(true);
    expect(previa.paraLaPersona).toContain("Closer B");

    await nuevoLead();
    expect((await confirmar(previa.id, tokens.closerA)).estado).toBe("rechazada");
    expect(await db.select().from(deals).where(eq(deals.leadId, lead.id))).toHaveLength(1);

    const deNuevo = await preparar("crear_deal", argumentos, tokens.closerA);
    expect((await confirmar(deNuevo.id, tokens.closerA)).estado).toBe("aplicada");
  });

  // Falla si alguna de las otras dos altas a mano del MCP calla los parecidos, o si el aviso de la suelta pisa el de que no se deshace.
  it("crear_persona y crear_deal_desde_suelta también avisan", async () => {
    const parecida = await nuevoLead();
    const llamada = await nuevaSuelta();
    const persona = await preparar("crear_persona", { programa_id: programId, correo: "nueva@retia.test", nombre: parecida.nombre }, tokens.closerA);
    const suelta = await preparar("crear_deal_desde_suelta", { llamada_id: llamada.id, nombre: parecida.nombre }, tokens.closerA);
    for (const previa of [persona, suelta]) {
      expect(previa.fila.se_puede_aplicar).toBe(true);
      expect(previa.paraLaPersona).toContain("nombre parecido");
    }
    expect(suelta.paraLaPersona).toContain("se puede aplicar. ");
    expect(suelta.paraLaPersona).toContain("No se deshace en un paso");
  });

  // Falla si quien no hospeda la cita (ni administra) puede descartarla, o si descartar la borra en vez de anularla.
  it("descartar_llamada_suelta la anula para su host y la rechaza para otro closer", async () => {
    const llamada = await nuevaSuelta();
    expect((await preparar("descartar_llamada_suelta", { llamada_id: llamada.id }, tokens.closerB)).fila.se_puede_aplicar).toBe(false);
    const previa = await preparar("descartar_llamada_suelta", { llamada_id: llamada.id, motivo: "Prueba" }, tokens.closerA);
    expect(previa.fila.se_puede_aplicar).toBe(true);
    expect((await confirmar(previa.id, tokens.closerA)).estado).toBe("aplicada");
    const despues = (await db.select().from(calls).where(eq(calls.id, llamada.id)))[0];
    expect(despues.anuladoEn).not.toBeNull();
    expect(despues.motivoAnulacion).toBe("Prueba");
    expect((await rastroDe("calls", llamada.id)).every((c) => c.origen === "mcp")).toBe(true);
  });

  // Falla si descartar una suelta con cita futura no avisa que la cita sigue viva en Calendly.
  it("descartar_llamada_suelta avisa de la cita futura que sigue en Calendly", async () => {
    const llamada = await nuevaSuelta();
    const previa = await preparar("descartar_llamada_suelta", { llamada_id: llamada.id }, tokens.closerA);
    expect(previa.paraLaPersona).toContain("no se cancela en Calendly");
  });

  // Falla si una llamada suelta de otro programa se puede descartar o convertir en deal desde este programa.
  it("las llamadas sueltas de otro programa responden como inexistentes", async () => {
    const ajena = await nuevaSuelta(otroProgramId);
    for (const accion of ["descartar_llamada_suelta", "crear_deal_desde_suelta"]) {
      const previa = await preparar(accion, { llamada_id: ajena.id }, tokens.gerente);
      expect(previa.fila, accion).toMatchObject({ se_puede_aplicar: false, razon: "No existe esa llamada suelta." });
    }
    expect((await db.select().from(calls).where(eq(calls.id, ajena.id)))[0].anuladoEn).toBeNull();
  });

  // Falla si crear deal desde una suelta no crea la persona con el correo de la cita, no cuelga la llamada o pierde el origen mcp.
  it("crear_deal_desde_suelta crea la persona, abre el deal y cuelga la llamada", async () => {
    const llamada = await nuevaSuelta();
    const previa = await preparar("crear_deal_desde_suelta", { llamada_id: llamada.id, nombre: "Beto" }, tokens.closerA);
    expect(previa.fila.se_puede_aplicar).toBe(true);
    expect(previa.paraLaPersona).toContain("dueño: Closer A");
    expect((await confirmar(previa.id, tokens.closerA)).estado).toBe("aplicada");
    const colgada = (await db.select().from(calls).where(eq(calls.id, llamada.id)))[0];
    expect(colgada.dealId).not.toBeNull();
    const deal = (await db.select().from(deals).where(eq(deals.id, colgada.dealId!)))[0];
    expect(deal.programId).toBe(programId);
    expect((await rastroDe("deals", deal.id)).filter((c) => c.campo === "leadId").map((c) => c.origen)).toEqual(["mcp"]);
  });

  // Falla si un closer puede asignar compras de la pasarela, o si una compra de otro programa se asigna desde este.
  it("asignar_compra es de administración y no cruza programas", async () => {
    const compra = (await db.insert(comprasPasarela).values({
      programId, integracionId, proveedor: "hotmart", transaccion: crypto.randomUUID(), evento: "PURCHASE_APPROVED", estado: "sin_emparejar",
    }).returning())[0];
    const destino = await nuevoLead();
    expect(texto(await post({
      name: "preparar_accion",
      arguments: { programa: "bandeja-a", accion: "asignar_compra", argumentos: { compra_id: compra.id, lead_id: destino.id } },
    }, tokens.closerA))).toContain("No puedes usar esa acción");
    const deOtroPrograma = await nuevoLead(otroProgramId);
    const cruzada = await preparar("asignar_compra", { compra_id: compra.id, lead_id: deOtroPrograma.id }, tokens.gerente);
    expect(cruzada.fila.se_puede_aplicar).toBe(false);
    const previa = await preparar("asignar_compra", { compra_id: compra.id, lead_id: destino.id }, tokens.gerente);
    expect(previa.fila.se_puede_aplicar).toBe(true);
    expect((await confirmar(previa.id, tokens.gerente)).estado).toBe("aplicada");
    expect((await db.select().from(comprasPasarela).where(eq(comprasPasarela.id, compra.id)))[0])
      .toMatchObject({ estado: "emparejada", leadId: destino.id, emparejadaPor: "manual" });
    expect((await rastroDe("compras_pasarela", compra.id)).every((c) => c.origen === "mcp")).toBe(true);
  });

  // Falla si escribir en un deal sin dueño lo deja a nombre de quien escribe sin que lo haya leído antes de decir que sí.
  it.each([
    ["registrar_actividad", { tipo: "contacto", canal: "whatsapp", nota: "Le escribí" }],
    ["anotar", { comentario: "Le escribí" }],
  ])("%s avisa que el deal sin dueño queda a nombre de quien lo hace", async (accion, argumentos) => {
    const deal = await nuevoDeal(null);
    const previa = await preparar(accion, { deal_id: deal.id, ...argumentos }, tokens.closerA);
    expect(previa.paraLaPersona).toContain("queda a tu nombre");
    expect((await confirmar(previa.id, tokens.closerA)).estado).toBe("aplicada");
    expect((await db.select().from(deals).where(eq(deals.id, deal.id)))[0].ownerUserId).toBe(closerA);
  });

  // Falla si un closer que no es dueño del deal abierto puede decidir un posible duplicado, si confirmar deja el rastro sin mcp, o si separar
  // abre un deal nuevo sin decirlo o no devuelve los ids de la persona y el deal que crea (sin ellos la IA no encadena el paso siguiente).
  it.each(["confirmar_contacto", "separar_contacto"])("%s solo lo decide el dueño del deal abierto o quien administra", async (accion) => {
    const lead = await nuevoLead();
    await db.insert(deals).values({ programId, leadId: lead.id, ownerUserId: closerA, etapa: "registrado" });
    const [fuente] = await db.insert(sources).values({ programId, nombre: "Formulario" }).returning();
    // Dos envíos: el de la persona y el que trajo el otro correo. Separar mueve solo el segundo y la persona conserva su fecha.
    const [, envio] = await db.insert(submissions).values([
      { leadId: lead.id, sourceId: fuente.id, token: crypto.randomUUID(), fechaEnvio: FECHA_LEAD_DE_PRUEBA },
      { leadId: lead.id, sourceId: fuente.id, token: crypto.randomUUID(), fechaEnvio: FECHA_LEAD_DE_PRUEBA },
    ]).returning();
    const contacto = (await db.insert(leadContactos).values({
      leadId: lead.id, programId, tipo: "correo", valor: `otro-${crypto.randomUUID()}@retia.test`, submissionId: envio.id, esPrincipal: false, confirmado: false,
    }).returning())[0];
    const ajena = await preparar(accion, { contacto_id: contacto.id }, tokens.closerB);
    expect(ajena.fila.se_puede_aplicar).toBe(false);
    expect(ajena.fila.razon).toContain("dueño del deal");
    const previa = await preparar(accion, { contacto_id: contacto.id }, tokens.closerA);
    expect(previa.fila.se_puede_aplicar).toBe(true);
    if (accion === "separar_contacto") {
      expect(previa.paraLaPersona).toContain("abrirle un deal sin dueño");
      const aplicada = await confirmar(previa.id, tokens.closerA);
      const [nueva] = await db.select().from(leads).where(eq(leads.emailNormalizado, contacto.valor));
      const [dealNuevo] = await db.select().from(deals).where(eq(deals.leadId, nueva.id));
      expect(aplicada.creados).toEqual([{ tipo: "persona", id: nueva.id }, { tipo: "deal", id: dealNuevo.id }]);
    }
    if (accion === "confirmar_contacto") {
      expect((await confirmar(previa.id, tokens.closerA)).estado).toBe("aplicada");
      expect((await db.select().from(leadContactos).where(eq(leadContactos.id, contacto.id)))[0].confirmado).toBe(true);
      expect((await rastroDe("lead_contactos", contacto.id)).every((c) => c.origen === "mcp")).toBe(true);
    }
  });

  // Falla si un lote separa dos contactos de la misma persona: la vista previa diría que los dos se aplican y, al confirmar,
  // el primero mueve los envíos y el segundo se rechaza por la huella. Confirmar dos de la misma persona sí va en un lote.
  it("un lote con dos contactos de la misma persona se rechaza al preparar separar, no confirmar", async () => {
    const lead = await nuevoLead();
    await db.insert(deals).values({ programId, leadId: lead.id, ownerUserId: closerA, etapa: "registrado" });
    const contactos = await db.insert(leadContactos).values([1, 2].map(() => ({
      leadId: lead.id, programId, tipo: "correo" as const, valor: `otro-${crypto.randomUUID()}@retia.test`, esPrincipal: false, confirmado: false,
    }))).returning();
    const lote = contactos.map((contacto) => ({ contacto_id: contacto.id }));
    const separar = await post({ name: "preparar_accion", arguments: { programa: "bandeja-a", accion: "separar_contacto", lote } }, tokens.closerA);
    expect(texto(separar)).toContain("Las filas 1 y 2 del lote son del mismo registro");
    const confirmarLote = await post({ name: "preparar_accion", arguments: { programa: "bandeja-a", accion: "confirmar_contacto", lote } }, tokens.closerA);
    expect((contenido(confirmarLote)!.filas as { se_puede_aplicar: boolean }[]).map((fila) => fila.se_puede_aplicar)).toEqual([true, true]);
  });

  // Falla si un closer puede marcar como vista la novedad de otro, o si marcarla no deja la fila como leída.
  it("marcar_novedad_vista solo marca las novedades propias", async () => {
    const deal = await nuevoDeal(closerA);
    const llamada = await nuevaSuelta();
    const novedad = (await db.insert(notificacionesCalendly).values({
      userId: closerA, programId, dealId: deal.id, callId: llamada.id, tipo: "cita_nueva", claveEvento: crypto.randomUUID(),
    }).returning())[0];
    const ajena = await preparar("marcar_novedad_vista", { notificacion_id: novedad.id }, tokens.closerB);
    expect(ajena.fila).toMatchObject({ se_puede_aplicar: false, antes: null });
    expect((await db.select().from(notificacionesCalendly).where(eq(notificacionesCalendly.id, novedad.id)))[0].leidaEn).toBeNull();
    const previa = await preparar("marcar_novedad_vista", { notificacion_id: novedad.id }, tokens.closerA);
    expect(previa.fila).toMatchObject({ se_puede_aplicar: true, detalle: expect.objectContaining({ deal_id: deal.id }) });
    expect((await confirmar(previa.id, tokens.closerA)).estado).toBe("aplicada");
    expect((await db.select().from(notificacionesCalendly).where(eq(notificacionesCalendly.id, novedad.id)))[0].leidaEn).not.toBeNull();
    const vista = await preparar("marcar_novedad_vista", { notificacion_id: novedad.id }, tokens.closerA);
    expect(vista.fila).toMatchObject({ se_puede_aplicar: false, razon: "Esa novedad ya estaba vista." });
  });
});
