import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import {
  calls,
  changeLog,
  dealActividades,
  dealEtapaHistorial,
  deals,
  leads,
  mcpLlamadas,
  mcpVistasPrevias,
  miembrosPrograma,
  motivos,
  programs,
  users,
} from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { emitirTokenPersonal } from "@/lib/mcp/token";
import { anotarFila, anotarFilaSinResultado } from "@/lib/mcp/vistas-previas";
import { moverEtapa } from "@/lib/deals/mover-etapa";
import { moverConHecho } from "@/lib/deals/mover-con-hecho";
import { moverEtapaMcp } from "@/lib/mcp/acciones/mover-etapa";
import { ACCIONES } from "@/lib/mcp/acciones";
import { loteEnPalabras } from "@/lib/mcp/lotes";
import { prepararAccionMcp } from "@/lib/mcp/herramientas/acciones";
import type { ContextoMcp } from "@/lib/mcp/herramientas/tipos";
import { consultarDatosMcp } from "@/lib/mcp/herramientas/datos";
import { editarConRastro } from "@/lib/crm/rastro";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";

const estado = vi.hoisted(() => ({ db: null as Db | null }));
vi.mock("@/lib/db", () => ({ get db() { return estado.db; } }));

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programaA: string;
let programaB: string;
let closerId: string;
let otroCloserId: string;
let developerId: string;
let tokenEscritura: { id: string; valor: string };
let tokenLectura: { id: string; valor: string };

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
    { ...PROGRAMA_DE_PRUEBA, slug: "accion-a", nombre: "Acción A" },
    { ...PROGRAMA_DE_PRUEBA, slug: "accion-b", nombre: "Acción B" },
  ]).returning();
  programaA = a.id;
  programaB = b.id;
  const [closer, otro, developer] = await db.insert(users).values([
    { email: "accion-closer@r.co", nombre: "Closer", rol: "closer", closerId: "Closer" },
    { email: "accion-otro@r.co", nombre: "Otro", rol: "closer", closerId: "Otro" },
    { email: "accion-dev@r.co", nombre: "Developer", rol: "developer" },
  ]).returning();
  closerId = closer.id;
  otroCloserId = otro.id;
  developerId = developer.id;
  await db.insert(miembrosPrograma).values([
    { userId: closerId, programId: programaA },
    { userId: otroCloserId, programId: programaA },
  ]);
  tokenEscritura = await emitirTokenPersonal(db, { userId: closerId, actorId: closerId, nombre: "Escritura", scope: "escritura" });
  tokenLectura = await emitirTokenPersonal(db, { userId: closerId, actorId: closerId, nombre: "Lectura", scope: "lectura" });
});

async function nuevoDeal(programId = programaA, ownerUserId = closerId) {
  const [lead] = await db.insert(leads).values({
    programId,
    fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA,
    emailNormalizado: `${crypto.randomUUID()}@r.co`,
  }).returning();
  const [deal] = await db.insert(deals).values({ leadId: lead.id, programId, ownerUserId, etapa: "contactado" }).returning();
  await db.insert(dealActividades).values({ dealId: deal.id, tipo: "contacto", canal: "whatsapp", userId: ownerUserId });
  return deal.id;
}

function request(metodo: string, params: Record<string, unknown>, token: string) {
  return new Request("https://crm.retia.test/api/mcp", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: crypto.randomUUID(), method: metodo, params }),
  });
}

async function post(metodo: string, params: Record<string, unknown>, token: string) {
  const { POST } = await import("@/app/api/mcp/route");
  const respuesta = await POST(request(metodo, params, token));
  const texto = await respuesta.text();
  if (texto.startsWith("event:")) {
    const linea = texto.split("\n").find((parte) => parte.startsWith("data: "));
    return JSON.parse(linea?.slice(6) ?? "{}") as Record<string, unknown>;
  }
  return JSON.parse(texto) as Record<string, unknown>;
}

function contenido(respuesta: Record<string, unknown>) {
  return (respuesta.result as { structuredContent?: Record<string, unknown> } | undefined)?.structuredContent;
}

function texto(respuesta: Record<string, unknown>) {
  return ((respuesta.result as { content?: { text: string }[] } | undefined)?.content?.[0]?.text) ?? JSON.stringify(respuesta);
}

/** Con el ejemplo que la IA recibe, a menos que el test pida otra cosa: uno que no se pueda aplicar tumba los demás tests. */
async function preparar(
  dealId: string,
  token = tokenEscritura.valor,
  programa = "accion-a",
  movimiento: Record<string, unknown> = (moverEtapaMcp.ejemplo as { movimientos: Record<string, unknown>[] }).movimientos[0],
) {
  return post("tools/call", {
    name: "preparar_accion",
    arguments: {
      programa,
      accion: "mover_etapa",
      argumentos: { movimientos: [{ ...movimiento, deal_id: dealId }] },
    },
  }, token);
}

async function prepararLote(dealIds: string[]) {
  const lote = dealIds.map((deal_id) => ({ movimientos: [{ deal_id, a: "calificado" }] }));
  return post("tools/call", { name: "preparar_accion", arguments: { programa: "accion-a", accion: "mover_etapa", lote } }, tokenEscritura.valor);
}

type FilaConfirmada = { objetivo_id: string; estado: string; razon: string | null };
const etapaDe = async (dealId: string) => (await db.select().from(deals).where(eq(deals.id, dealId)))[0].etapa;

/** Con un token real: la vista previa que guarda apunta a él. */
const contextoDeDeveloper = async () => ({
  db,
  session: { user: { id: developerId, operaComoCloser: false, alcanceLimitado: false } },
  rol: "developer",
  tokenId: (await emitirTokenPersonal(db, { userId: developerId, actorId: developerId, nombre: "Developer", scope: "escritura" })).id,
  escritura: true,
} as unknown as ContextoMcp);

async function confirmar(id: string, token = tokenEscritura.valor, extra: Record<string, unknown> = {}) {
  return post("tools/call", { name: "confirmar_cambio", arguments: { id, ...extra } }, token);
}

describe("acciones MCP", () => {
  it("un closer prepara y confirma; cambia etapa, deja historial y el deshacer deja todo change_log con origen mcp", async () => {
    const dealId = await nuevoDeal();
    const capacidades = contenido(await post("tools/call", { name: "capacidades", arguments: {} }, tokenEscritura.valor))!;
    expect((capacidades.acciones as { clave: string }[]).map((accion) => accion.clave)).toEqual([
      "mover_etapa", "deshacer_evento", "marcar_show", "pegar_grain", "corregir_resultado", "marcar_confirmacion",
      "registrar_abono", "cambiar_plataforma_de_abono", "anular_deal", "anular_abono", "registrar_devolucion", "anular_devolucion", "anular_llamada",
      "marcar_fallida", "asignar_llamada_suelta",
      "reclamar_deal", "registrar_actividad", "anotar", "completar_agendada",
      "asignar_sku", "editar_valor_linea", "quitar_linea", "anular_linea", "cambiar_sku",
      "marcar_link_enviado", "editar_acuerdo_de_pago", "pegar_comprobante", "marcar_onboarded", "desmarcar_onboarded",
      "editar_deal", "agendar_llamada", "reagendar_llamada",
      "reclamar_todos_por_settear", "descartar_llamada_suelta", "crear_deal_desde_suelta", "crear_persona", "crear_deal",
      "confirmar_contacto", "separar_contacto", "marcar_novedad_vista",
      "crear_plataforma",
      "crear_recurso", "reemplazar_recurso", "desactivar_recurso", "borrar_recurso",
      "corregir_persona", "deshacer_correccion_de_persona",
      "asignar_cuenta_de_calendly", "asignar_evento_de_calendly",
    ]);
    const previa = contenido(await preparar(dealId))!;
    expect((previa.filas as { se_puede_aplicar: boolean }[])[0].se_puede_aplicar).toBe(true);
    expect(previa.texto_para_la_persona).not.toContain(dealId);
    const confirmada = await confirmar(previa.id as string);
    expect(texto(confirmada)).not.toContain(dealId);
    const resultado = contenido(confirmada)!;
    const eventoId = (resultado.filas as { estado: string; evento_id: string }[])[0].evento_id;
    expect((await db.select().from(deals).where(eq(deals.id, dealId)))[0].etapa).toBe("calificado");
    const historial = await db.select().from(dealEtapaHistorial).where(eq(dealEtapaHistorial.dealId, dealId));
    expect(historial).toHaveLength(1);
    expect(eventoId).toBe(historial[0].id);

    const deshacer = contenido(await post("tools/call", {
      name: "preparar_accion",
      arguments: { programa: "accion-a", accion: "deshacer_evento", argumentos: { deal_id: dealId, evento_id: eventoId } },
    }, tokenEscritura.valor))!;
    expect(deshacer.filas).toEqual([expect.objectContaining({ se_puede_aplicar: true })]);
    const resultadoDeshacer = contenido(await confirmar(deshacer.id as string))!;
    expect(resultadoDeshacer.filas).toEqual([expect.objectContaining({ estado: "aplicada" })]);
    expect((await db.select().from(deals).where(eq(deals.id, dealId)))[0].etapa).toBe("contactado");
    const cambios = await db.select().from(changeLog).where(eq(changeLog.registroId, dealId));
    expect(cambios.length).toBeGreaterThan(0);
    expect(cambios.every((fila) => fila.origen === "mcp")).toBe(true);
    expect(contenido(await confirmar(previa.id as string))).toEqual(resultado);
    const historialFinal = await db.select().from(dealEtapaHistorial).where(eq(dealEtapaHistorial.dealId, dealId));
    expect(historialFinal).toHaveLength(2);
    // Migración 0135: el movimiento y el deshacer del MCP dejan su puerta en el historial.
    expect(historialFinal.map((fila) => fila.origen)).toEqual(["mcp", "mcp"]);
  });

  it("la vista previa de mover dice el pendiente que se quita", async () => {
    const dealId = await nuevoDeal();
    await db.update(deals).set({ pendiente: "seguimiento" }).where(eq(deals.id, dealId));
    const previa = contenido(await preparar(dealId))!;
    expect(previa.texto_para_la_persona).toContain("Contactado → Calificado; se quita el pendiente");
    await confirmar(previa.id as string);
    expect((await db.select().from(deals).where(eq(deals.id, dealId)))[0].pendiente).toBeNull();
  });

  // Falla si la corrección por MCP sigue las flechas en vez de ir libre, pierde el origen mcp, o promete un deshacer que la regla rechaza.
  it("mover_etapa con correccion lleva el deal a una etapa fuera de las flechas, con origen mcp y sin evento de deshacer", async () => {
    const dealId = await nuevoDeal();
    const previa = contenido(await preparar(dealId, tokenEscritura.valor, "accion-a", { a: "registrado", correccion: true, comentario_motivo: "Se capturó mal" }))!;
    expect(previa.texto_para_la_persona).toContain("corrección");
    const resultado = contenido(await confirmar(previa.id as string))!;
    expect(resultado.filas).toEqual([expect.objectContaining({ estado: "aplicada", evento_id: null })]);
    expect((await db.select().from(deals).where(eq(deals.id, dealId)))[0].etapa).toBe("registrado");
    const [fila] = await db.select().from(dealEtapaHistorial).where(eq(dealEtapaHistorial.dealId, dealId));
    expect(fila.origen).toBe("mcp");
  });

  // Falla si escribir un motivo nuevo por MCP no lo crea en el catálogo o deja el deal sin cerrar con ese motivo.
  it("mover_etapa con motivo_libre crea el motivo y cierra el deal con él", async () => {
    const dealId = await nuevoDeal();
    const previa = contenido(await preparar(dealId, tokenEscritura.valor, "accion-a", { a: "cierre_perdido", motivo_libre: { texto: "Se fue con otra academia", guardar_como_opcion: true } }))!;
    expect(previa.texto_para_la_persona).toContain("opción del catálogo");
    // Falla si la vista previa calla que Cierre perdido no vuelve a la etapa de antes: el sí se daría creyendo que hay deshacer.
    expect(previa.texto_para_la_persona).toContain("no se podrá deshacer");
    const reversible = contenido(await preparar(await nuevoDeal()))!;
    expect(reversible.texto_para_la_persona).not.toContain("no se podrá deshacer");
    await confirmar(previa.id as string);
    const [creado] = await db.select().from(motivos).where(eq(motivos.nombre, "Se fue con otra academia"));
    expect(creado.tipo).toBe("perdida");
    const [fila] = await db.select().from(dealEtapaHistorial).where(eq(dealEtapaHistorial.dealId, dealId));
    expect(fila.motivoId).toBe(creado.id);
  });

  it("el historial de etapas guarda el origen de cada movimiento y ninguna fila nueva queda nula", async () => {
    const dealId = await nuevoDeal();
    const actor = { tipo: "usuario" as const, userId: closerId, rol: "closer" as const, operaComoCloser: false };
    await moverEtapa(db, { dealId, a: "calificado", actor });
    await moverEtapa(db, { dealId, a: "contactado", correccion: true, actor, origen: "mcp" });
    const filas = await db.select().from(dealEtapaHistorial).where(eq(dealEtapaHistorial.dealId, dealId));
    expect(filas.map((fila) => fila.origen).sort()).toEqual(["app", "mcp"]);
    expect(filas.every((fila) => fila.origen !== null)).toBe(true);
    // El mismo movimiento con origen mcp marca también todas las filas de change_log que produce.
    const cambios = await db.select().from(changeLog).where(eq(changeLog.registroId, dealId));
    expect(cambios.length).toBeGreaterThan(0);
    expect(cambios.some((fila) => fila.origen === "mcp")).toBe(true);
  });

  // Falla si el reclamo que hace E1, la llamada que E8 da por atendida o el motivo libre (su opción y su nota) firman «app»
  // cuando el movimiento vino del MCP: el rastro miente sobre la puerta (ticket 552, punto 11).
  it("el reclamo de E1, la llamada que E8 da por atendida y el motivo libre llevan el origen del movimiento", async () => {
    const actor = { userId: closerId, rol: "closer" as const, operaComoCloser: false };
    const [persona] = await db.insert(leads).values({
      programId: programaA, fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, emailNormalizado: `${crypto.randomUUID()}@r.co`,
    }).returning();
    const [sinDueno] = await db.insert(deals).values({ leadId: persona.id, programId: programaA, ownerUserId: null, etapa: "registrado" }).returning();
    await moverConHecho(db, actor, { dealId: sinDueno.id, a: "en_gestion", comentario: "Le escribí." }, { origen: "mcp" });
    const reclamo = (await db.select().from(changeLog).where(eq(changeLog.registroId, sinDueno.id)))
      .filter((fila) => fila.campo === "ownerUserId");
    expect(reclamo.map((fila) => fila.origen)).toEqual(["mcp"]);

    const conCita = await nuevoDeal();
    await db.update(deals).set({ etapa: "agendado" }).where(eq(deals.id, conCita));
    const [cita] = await db.insert(calls).values({
      dealId: conCita, programId: programaA, closerUserId: closerId, resultado: "agendada", origen: "app",
      fechaAgenda: new Date(Date.now() - 60 * 60 * 1000),
    }).returning();
    await moverEtapa(db, { dealId: conCita, a: "atendido", actor: { tipo: "usuario", ...actor }, origen: "mcp" });
    const atendida = await db.select().from(changeLog).where(eq(changeLog.registroId, cita.id));
    expect(atendida.length).toBeGreaterThan(0);
    expect(atendida.every((fila) => fila.origen === "mcp")).toBe(true);

    // El motivo escrito al mover crea su opción y su nota con el mismo origen.
    const aFuturo = await nuevoDeal();
    await moverConHecho(db, actor, {
      dealId: aFuturo, a: "a_futuro", motivoLibre: { texto: "Espera la prima de diciembre", guardarComoOpcion: false },
    }, { origen: "mcp" });
    const delMotivo = (await db.select().from(changeLog)).filter((fila) => fila.tabla === "motivos" || fila.tabla === "deal_actividades");
    expect(delMotivo.length).toBeGreaterThan(0);
    expect(delMotivo.every((fila) => fila.origen === "mcp")).toBe(true);
  });

  it("oculta un deal de otro programa y al confirmar no lo mueve; un programa ajeno es 404", async () => {
    const ajeno = await nuevoDeal(programaB);
    const previa = contenido(await preparar(ajeno))!;
    expect(previa.filas).toEqual([expect.objectContaining({ se_puede_aplicar: false, razon: "No existe el deal." })]);
    await confirmar(previa.id as string);
    expect((await db.select().from(deals).where(eq(deals.id, ajeno)))[0].etapa).toBe("contactado");
    expect(texto(await preparar(ajeno, tokenEscritura.valor, "accion-b"))).toContain("No existe ese programa");
  });

  it("un lote de 51 responde «divídelo en tandas», en mover_etapa", async () => {
    const id = "00000000-0000-4000-8000-000000000000";
    const mover = await post("tools/call", {
      name: "preparar_accion",
      arguments: { programa: "accion-a", accion: "mover_etapa", argumentos: { movimientos: Array.from({ length: 51 }, () => ({ deal_id: id, a: "calificado" })) } },
    }, tokenEscritura.valor);
    expect(texto(mover)).toContain("Máximo 50 por llamada: divídelo en tandas.");
  });

  it("rechaza el deal de otro dueño y continúa un lote", async () => {
    const uno = await nuevoDeal();
    const ajeno = await nuevoDeal(programaA, otroCloserId);
    const tres = await nuevoDeal();
    const previa = contenido(await post("tools/call", {
      name: "preparar_accion",
      arguments: { programa: "accion-a", accion: "mover_etapa", argumentos: { movimientos: [uno, ajeno, tres].map((deal_id) => ({ deal_id, a: "calificado" })) } },
    }, tokenEscritura.valor))!;
    const resultado = contenido(await confirmar(previa.id as string))!;
    expect((resultado.filas as { estado: string }[]).map((fila) => fila.estado)).toEqual(["aplicada", "rechazada", "aplicada"]);
    expect((await db.select().from(deals).where(eq(deals.id, ajeno)))[0].etapa).toBe("contactado");
  });

  it("confirmar dos veces devuelve el mismo resultado sin volver a mover, y una vista vencida da 409", async () => {
    const dealId = await nuevoDeal();
    const id = contenido(await preparar(dealId))!.id as string;
    const primera = contenido(await confirmar(id));
    const segunda = contenido(await confirmar(id));
    expect(segunda).toEqual(primera);
    expect(await db.select().from(dealEtapaHistorial).where(eq(dealEtapaHistorial.dealId, dealId))).toHaveLength(1);

    const otro = await nuevoDeal();
    const vencida = contenido(await preparar(otro))!.id as string;
    await db.update(mcpVistasPrevias).set({
      creadoEn: new Date(Date.now() - 20 * 60 * 1000),
      venceEn: new Date(Date.now() - 10 * 60 * 1000),
    }).where(eq(mcpVistasPrevias.id, vencida));
    expect(texto(await confirmar(vencida))).toContain("venció");
  });

  it("no confirma mover ni deshacer si el closer perdió el alcance después de preparar", async () => {
    const paraDeshacer = await nuevoDeal();
    await moverEtapa(db, {
      dealId: paraDeshacer,
      a: "calificado",
      actor: { tipo: "usuario", userId: closerId, rol: "closer", operaComoCloser: false },
    });
    const [evento] = await db.select().from(dealEtapaHistorial).where(eq(dealEtapaHistorial.dealId, paraDeshacer));
    const previaDeshacer = contenido(await post("tools/call", {
      name: "preparar_accion",
      arguments: {
        programa: "accion-a",
        accion: "deshacer_evento",
        argumentos: { deal_id: paraDeshacer, evento_id: evento.id },
      },
    }, tokenEscritura.valor))!;
    const paraMover = await nuevoDeal();
    const previaMover = contenido(await preparar(paraMover))!;

    await db.update(miembrosPrograma).set({ activo: false }).where(eq(miembrosPrograma.userId, closerId));

    expect(texto(await confirmar(previaDeshacer.id as string))).toContain("No existe ese programa");
    expect(texto(await confirmar(previaMover.id as string))).toContain("No existe ese programa");
    expect((await db.select().from(deals).where(eq(deals.id, paraDeshacer)))[0].etapa).toBe("calificado");
    expect((await db.select().from(deals).where(eq(deals.id, paraMover)))[0].etapa).toBe("contactado");
  });

  it("conserva solo filas comprometidas si una acción falla de forma no controlada", async () => {
    const ids = await Promise.all([nuevoDeal(), nuevoDeal(), nuevoDeal()]);
    const previa = contenido(await post("tools/call", {
      name: "preparar_accion",
      arguments: {
        programa: "accion-a",
        accion: "mover_etapa",
        argumentos: { movimientos: ids.map((deal_id) => ({ deal_id, a: "calificado" })) },
      },
    }, tokenEscritura.valor))!;
    const original = moverEtapaMcp.aplicar;
    let llamadas = 0;
    const espia = vi.spyOn(moverEtapaMcp, "aplicar").mockImplementation(async (...argumentos) => {
      llamadas += 1;
      if (llamadas === 2) throw new Error("Falla inyectada");
      return original(...argumentos);
    });
    try {
      expect(texto(await confirmar(previa.id as string))).toMatch(/Error interno.*Repite esta misma confirmación/);
    } finally {
      espia.mockRestore();
    }

    const estados = await Promise.all(ids.map(async (id) => (await db.select().from(deals).where(eq(deals.id, id)))[0].etapa));
    expect(estados).toEqual(["calificado", "contactado", "contactado"]);
    const [guardada] = await db.select().from(mcpVistasPrevias).where(eq(mcpVistasPrevias.id, previa.id as string));
    expect(guardada.resultado).toEqual(ids.map((id, i) => expect.objectContaining({ objetivo_id: id, estado: i === 0 ? "aplicada" : "rechazada" })));

    const reintento = contenido(await confirmar(previa.id as string))!;
    expect(reintento.filas).toEqual([
      expect.objectContaining({ objetivo_id: ids[0], estado: "aplicada" }),
      expect.objectContaining({ objetivo_id: ids[1], estado: "rechazada", razon: "No se aplicó: prepárala de nuevo." }),
      expect.objectContaining({ objetivo_id: ids[2], estado: "rechazada", razon: "No se aplicó: prepárala de nuevo." }),
    ]);
    expect(await db.select().from(dealEtapaHistorial)).toHaveLength(1);
  });

  // Falla si dos cambios a la vez sobre el mismo deal (40P01) vuelven a responder «Error interno», o si el choque de una fila frena las demás.
  it("un choque con otro cambio dice que esa fila no se aplicó y sigue con las demás", async () => {
    const ids = await Promise.all([nuevoDeal(), nuevoDeal()]);
    const previa = contenido(await post("tools/call", {
      name: "preparar_accion",
      arguments: { programa: "accion-a", accion: "mover_etapa", argumentos: { movimientos: ids.map((deal_id) => ({ deal_id, a: "calificado" })) } },
    }, tokenEscritura.valor))!;
    const espia = vi.spyOn(moverEtapaMcp, "aplicar").mockRejectedValueOnce(new Error("Failed query", { cause: Object.assign(new Error("deadlock detected"), { code: "40P01" }) }));
    const esperado = [
      expect.objectContaining({ objetivo_id: ids[0], estado: "rechazada", razon: expect.stringContaining("Otro cambio estaba usando estos mismos datos") }),
      expect.objectContaining({ objetivo_id: ids[1], estado: "aplicada" }),
    ];
    try {
      expect(contenido(await confirmar(previa.id as string))!.filas).toEqual(esperado);
    } finally {
      espia.mockRestore();
    }
    // La repetición informa lo mismo: la fila que chocó no se guardó como si fuera una falla interna.
    expect(contenido(await confirmar(previa.id as string))!.filas).toEqual(esperado);
  });

  // Falla si repetir la confirmación mientras la primera aplica dice «no se aplicó»: la IA prepara otra y el pago entra dos veces.
  it("repetir la confirmación dice que sigue en curso mientras la primera puede terminar, y que no se aplicó cuando ya no puede", async () => {
    const dealId = await nuevoDeal();
    const id = contenido(await preparar(dealId))!.id as string;
    const tomadaHace = (ms: number) => db.update(mcpVistasPrevias).set({ confirmadaEn: new Date(Date.now() - ms) }).where(eq(mcpVistasPrevias.id, id));
    await tomadaHace(1_000);
    expect(contenido(await confirmar(id))!.filas).toEqual([expect.objectContaining({ estado: "en_curso" })]);
    await tomadaHace(2 * 60_000);
    expect(contenido(await confirmar(id))!.filas).toEqual([expect.objectContaining({ estado: "rechazada", razon: "No se aplicó: prepárala de nuevo." })]);
    expect((await db.select().from(deals).where(eq(deals.id, dealId)))[0].etapa).toBe("contactado");
  });

  // Falla si una conexión cortada durante el COMMIT deja «no se aplicó» encima de una fila que sí quedó: la IA prepararía otra vez el pago.
  it("«no se aplicó» solo se anota en una fila que no tiene resultado", async () => {
    const id = contenido(await preparar(await nuevoDeal()))!.id as string;
    const [quedo, noQuedo] = [crypto.randomUUID(), crypto.randomUUID()];
    await anotarFilaSinResultado(db, id, { objetivo_id: noQuedo, estado: "rechazada" });
    await anotarFila(db, id, { objetivo_id: quedo, estado: "aplicada" });
    await anotarFilaSinResultado(db, id, { objetivo_id: quedo, estado: "rechazada" });
    const [{ resultado }] = await db.select().from(mcpVistasPrevias).where(eq(mcpVistasPrevias.id, id));
    expect(resultado).toEqual([{ objetivo_id: noQuedo, estado: "rechazada" }, { objetivo_id: quedo, estado: "aplicada" }]);
  });

  // Falla si un lote acepta dos veces el mismo deal: el resultado va por deal, y el segundo taparía que el primero sí se movió.
  it("rechaza un lote con el mismo deal repetido y dice qué hacer", async () => {
    const dealId = await nuevoDeal();
    const movimientos = [{ deal_id: dealId, a: "calificado" }, { deal_id: dealId.toUpperCase(), a: "calificado" }];
    const respuesta = await post("tools/call", { name: "preparar_accion", arguments: { programa: "accion-a", accion: "mover_etapa", argumentos: { movimientos } } }, tokenEscritura.valor);
    expect(texto(respuesta)).toContain("Cada deal va una sola vez por llamada");
  });

  // Falla si una fila inválida, o una que cambió entre la vista previa y el sí (caso 43), tumba el lote o se aplica igual.
  it("un lote aplica las filas buenas y dice cuál no servía y cuál cambió desde la vista previa", async () => {
    const [uno, cambia, tres] = await Promise.all([nuevoDeal(), nuevoDeal(), nuevoDeal()]);
    const previa = contenido(await prepararLote([uno, "no-es-un-deal", cambia, tres]))!;
    expect(previa.invalidas).toEqual([expect.objectContaining({ fila: 2 })]);
    await moverEtapa(db, { dealId: cambia, a: "calificado", actor: { tipo: "usuario", userId: closerId, rol: "closer", operaComoCloser: false } });

    const resultado = contenido(await confirmar(previa.id as string))!;
    expect((resultado.filas as FilaConfirmada[]).map((fila) => [fila.objetivo_id, fila.estado, fila.razon])).toEqual([
      [uno, "aplicada", null],
      [cambia, "rechazada", "El deal cambió desde la vista previa."],
      [tres, "aplicada", null],
    ]);
    expect(resultado.invalidas).toEqual([expect.objectContaining({ fila: 2 })]);
    expect(await db.select().from(dealEtapaHistorial).where(eq(dealEtapaHistorial.dealId, cambia))).toHaveLength(1);
  });

  // Falla si el mismo deal entra dos veces a un lote: aplicar la primera fila cambia la huella de la segunda, que se rechazaría al confirmar.
  it("rechaza al preparar un lote con el mismo deal en dos filas", async () => {
    const dealId = await nuevoDeal();
    expect(texto(await prepararLote([dealId, dealId.toUpperCase()]))).toContain("Cada uno va una sola vez por lote");
    expect(await db.select().from(mcpVistasPrevias)).toHaveLength(0);
  });

  // Falla si el corte de los 50 s (caso 44) pierde qué filas no se aplicaron, o si repetir la confirmación las aplica después.
  it("un lote para a los 50 segundos, dice qué filas quedaron y repetir la confirmación no aplica nada más", async () => {
    const ids = await Promise.all([nuevoDeal(), nuevoDeal(), nuevoDeal()]);
    const id = contenido(await prepararLote(ids))!.id as string;
    const ahoraReal = Date.now.bind(Date);
    let adelanto = 0;
    const reloj = vi.spyOn(Date, "now").mockImplementation(() => ahoraReal() + adelanto);
    const original = moverEtapaMcp.aplicar;
    const aplicar = vi.spyOn(moverEtapaMcp, "aplicar").mockImplementation(async (...argumentos) => {
      const aplicado = await original(...argumentos);
      adelanto = 51_000;
      return aplicado;
    });
    let primera;
    try {
      primera = contenido(await confirmar(id))!;
    } finally {
      aplicar.mockRestore();
      reloj.mockRestore();
    }
    expect((primera.filas as FilaConfirmada[]).map((fila) => fila.estado)).toEqual(["aplicada", "rechazada", "rechazada"]);
    expect((primera.filas as FilaConfirmada[])[2].razon).toContain("50 segundos");

    expect(contenido(await confirmar(id))).toEqual(primera);
    expect(await Promise.all(ids.map(etapaDe))).toEqual(["calificado", "contactado", "contactado"]);
  });

  // Falla si deshacer un lote por su vista previa (caso 45) deja filas sin deshacer o las deshace en otro orden que el inverso.
  it("deshacer con el id de la vista previa deshace cada fila aplicada del lote, de la última a la primera", async () => {
    const ids = await Promise.all([nuevoDeal(), nuevoDeal(), nuevoDeal()]);
    const lote = contenido(await prepararLote(ids))!;
    await confirmar(lote.id as string);

    const deshacer = contenido(await post("tools/call", {
      name: "preparar_accion",
      arguments: { programa: "accion-a", accion: "deshacer_evento", argumentos: { vista_previa_id: lote.id } },
    }, tokenEscritura.valor))!;
    expect((deshacer.filas as { objetivo_id: string; se_puede_aplicar: boolean }[]).map((fila) => [fila.objetivo_id, fila.se_puede_aplicar]))
      .toEqual([...ids].reverse().map((dealId) => [dealId, true]));
    const resultado = contenido(await confirmar(deshacer.id as string))!;
    expect((resultado.filas as FilaConfirmada[]).map((fila) => fila.objetivo_id)).toEqual([...ids].reverse());
    expect((resultado.filas as FilaConfirmada[]).every((fila) => fila.estado === "aplicada")).toBe(true);
    expect(await Promise.all(ids.map(etapaDe))).toEqual(["contactado", "contactado", "contactado"]);

    const otro = await emitirTokenPersonal(db, { userId: otroCloserId, actorId: otroCloserId, nombre: "Otro", scope: "escritura" });
    expect(texto(await post("tools/call", {
      name: "preparar_accion",
      arguments: { programa: "accion-a", accion: "deshacer_evento", argumentos: { vista_previa_id: lote.id } },
    }, otro.valor))).toContain("No existe una vista previa confirmada tuya");
  });

  // Falla si deshacer un lote revierte una fila que cambió después: pisaría sin aviso el cambio posterior (decisión 4 del 543),
  // sea del campo del evento o de otro registro que la reversión escribe (la cita que vuelve con el dueño).
  it("deshacer un lote no revierte la fila que cambió después, ni la de una cita reasignada después; las demás sí", async () => {
    const [tercero] = await db.insert(users).values({ email: "accion-tercero@r.co", nombre: "Tercero", rol: "closer", closerId: "Tercero" }).returning();
    await db.insert(miembrosPrograma).values({ userId: tercero.id, programId: programaA });
    const token = (await emitirTokenPersonal(db, { userId: developerId, actorId: developerId, nombre: "Dev", scope: "escritura" })).valor;
    const preparar = async (argumentos: Record<string, unknown>) =>
      contenido(await post("tools/call", { name: "preparar_accion", arguments: { programa: "accion-a", ...argumentos } }, token))!;
    const [cambia, conCita, queda] = await Promise.all([nuevoDeal(), nuevoDeal(), nuevoDeal()]);
    const [cita] = await db.insert(calls).values({
      programId: programaA, dealId: conCita, closerUserId: closerId, resultado: "agendada", origen: "crm", emailLead: "cita@r.co",
    }).returning();
    const lote = await preparar({ accion: "reasignar_deal", lote: [cambia, conCita, queda].map((deal_id) => ({ deal_id, id_del_usuario: otroCloserId })) });
    await confirmar(lote.id as string, token);
    const suelto = await preparar({ accion: "reasignar_deal", argumentos: { deal_id: cambia, id_del_usuario: tercero.id } });
    await confirmar(suelto.id as string, token);
    await editarConRastro({ db, tabla: calls, nombreTabla: "calls", actorId: developerId, etiqueta: "cita", origen: "app" }, cita.id, { closerUserId: tercero.id });

    const deshacer = await preparar({ accion: "deshacer_evento", argumentos: { vista_previa_id: lote.id } });
    const filas = deshacer.filas as { objetivo_id: string; se_puede_aplicar: boolean; razon: string | null }[];
    expect(filas.find((fila) => fila.objetivo_id === cambia)).toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("Cambió después del lote (Dueño") });
    expect(filas.find((fila) => fila.objetivo_id === conCita)).toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("Cambió después del lote (Closer de una llamada") });
    expect(filas.find((fila) => fila.objetivo_id === queda)).toMatchObject({ se_puede_aplicar: true });
    await confirmar(deshacer.id as string, token);
    const dueno = async (dealId: string) => (await db.select().from(deals).where(eq(deals.id, dealId)))[0].ownerUserId;
    expect(await Promise.all([cambia, conCita, queda].map(dueno))).toEqual([tercero.id, otroCloserId, closerId]);
    expect((await db.select().from(calls).where(eq(calls.id, cita.id)))[0].closerUserId).toBe(tercero.id);
  });

  // Falla si una acción que va de a una (agendar, reagendar, las del programa) acepta un lote, o si una que sí va pasa de su tope.
  it("cada acción acepta un lote hasta su tope o dice por qué va de a una", async () => {
    const contexto = await contextoDeDeveloper();
    for (const accion of ACCIONES) {
      const filas = "no" in accion.lote ? 1 : accion.lote.tope + 1;
      const esperado = "no" in accion.lote ? accion.lote.no : `Máximo ${accion.lote.tope} filas por lote`;
      const lote = Array.from({ length: filas }, () => ({}));
      await expect(prepararAccionMcp.ejecutar(contexto, { programa: "accion-a", accion: accion.clave, lote }), accion.clave).rejects.toThrow(esperado);
    }
  });

  // Falla si en una selección el argumento común pisa la columna del SELECT, o si una columna que no calza pasa sin explicar qué falta.
  it("en una selección cada columna pisa el argumento común, y columnas que no calzan dicen cuáles sobran y faltan", async () => {
    const dealId = await nuevoDeal();
    const puede = vi.spyOn(consultarDatosMcp, "puede").mockReturnValue(true);
    const filas = vi.spyOn(consultarDatosMcp, "ejecutar").mockResolvedValue({ texto: "", estructurado: { filas: [{ deal_id: dealId, id_del_usuario: otroCloserId }] } } as never);
    const contexto = await contextoDeDeveloper();
    try {
      const seleccion = { sql: "SELECT …", argumentos: { id_del_usuario: closerId } };
      const { estructurado } = await prepararAccionMcp.ejecutar(contexto, { programa: "accion-a", accion: "reasignar_deal", seleccion });
      const [guardada] = await db.select().from(mcpVistasPrevias).where(eq(mcpVistasPrevias.id, (estructurado as { id: string }).id));
      expect((guardada.argumentos as { lote: Record<string, unknown>[] }).lote).toEqual([{ deal_id: dealId, id_del_usuario: otroCloserId }]);

      filas.mockResolvedValue({ texto: "", estructurado: { filas: [{ id: dealId }] } } as never);
      await expect(prepararAccionMcp.ejecutar(contexto, { programa: "accion-a", accion: "reasignar_deal", seleccion: { sql: "SELECT …", argumentos: {} } }))
        .rejects.toThrow(/Sobran: id\. Faltan: deal_id, id_del_usuario\./);
    } finally {
      puede.mockRestore();
      filas.mockRestore();
    }
  });

  // Falla si la columna JSON de una selección llega como texto al esquema («expected array, received string»): mover_etapa
  // no podría ir por selección. Un texto que no es JSON queda en invalidas y las demás filas siguen.
  it("una selección con columna JSON alimenta mover_etapa, y la que no es JSON queda inválida con su razón", async () => {
    const dealId = await nuevoDeal();
    const movimientos = JSON.stringify([{ deal_id: dealId, a: "calificado" }]);
    const puede = vi.spyOn(consultarDatosMcp, "puede").mockReturnValue(true);
    const filas = vi.spyOn(consultarDatosMcp, "ejecutar").mockResolvedValue({ texto: "", estructurado: { filas: [{ movimientos }, { movimientos: "no es json" }] } } as never);
    try {
      const { estructurado } = await prepararAccionMcp.ejecutar(await contextoDeDeveloper(), { programa: "accion-a", accion: "mover_etapa", seleccion: { sql: "SELECT …", argumentos: {} } });
      const previa = estructurado as { filas: { objetivo_id: string; se_puede_aplicar: boolean }[]; invalidas: { fila: number; razon: string }[] };
      expect(previa.filas).toEqual([expect.objectContaining({ objetivo_id: dealId, se_puede_aplicar: true })]);
      expect(previa.invalidas).toEqual([{ fila: 2, razon: expect.stringContaining("json_build_array(json_build_object('deal_id', …, 'a', …)) AS movimientos") }]);
    } finally {
      puede.mockRestore();
      filas.mockRestore();
    }
  });

  // Falla si el comentario que la persona aprobó se pierde, o si la vista previa acepta sin texto un motivo que lo exige.
  it("perder un deal guarda el comentario como nota, y el motivo que pide texto lo exige desde la vista previa", async () => {
    const dealId = await nuevoDeal();
    const [motivo] = await db.insert(motivos).values({ nombre: "Otra razón de pérdida", tipo: "perdida", pideTexto: true }).returning();
    const perder = { a: "cierre_perdido", motivo_id: motivo.id };
    const sinTexto = contenido(await preparar(dealId, undefined, undefined, perder))!;
    expect(sinTexto.filas).toEqual([expect.objectContaining({ se_puede_aplicar: false })]);

    const previa = contenido(await preparar(dealId, undefined, undefined, { ...perder, comentario_motivo: "Viaja y retoma el otro año" }))!;
    expect(contenido(await confirmar(previa.id as string))!.filas).toEqual([expect.objectContaining({ estado: "aplicada" })]);
    const notas = await db.select().from(dealActividades).where(and(eq(dealActividades.dealId, dealId), eq(dealActividades.tipo, "nota")));
    expect(notas.map((nota) => nota.nota)).toEqual(["Viaja y retoma el otro año"]);
    expect((await db.select().from(changeLog).where(eq(changeLog.registroId, notas[0].id))).every((fila) => fila.origen === "mcp")).toBe(true);
  });

  // Falla si la vista previa dice que sí y confirmar dice que no (un deal sin dueño con actividad), o si calla que el deal queda a su nombre.
  it("pasar a En gestión un deal sin dueño responde lo mismo al preparar y al confirmar, y dice a quién queda", async () => {
    const dealId = await nuevoDeal();
    await db.update(deals).set({ etapa: "registrado", ownerUserId: null }).where(eq(deals.id, dealId));
    const sinComentario = contenido(await preparar(dealId, undefined, undefined, { a: "en_gestion" }))!;
    expect(sinComentario.filas).toEqual([expect.objectContaining({ se_puede_aplicar: false, razon: "Escribe qué hiciste con el lead." })]);

    const previa = contenido(await preparar(dealId, undefined, undefined, { a: "en_gestion", comentario_motivo: "Le escribí por WhatsApp" }))!;
    expect(previa.filas).toEqual([expect.objectContaining({ se_puede_aplicar: true })]);
    expect(previa.texto_para_la_persona).toContain("queda a tu nombre");
    expect(contenido(await confirmar(previa.id as string))!.filas).toEqual([expect.objectContaining({ estado: "aplicada" })]);
    expect((await db.select().from(deals).where(eq(deals.id, dealId)))[0]).toMatchObject({ etapa: "en_gestion", ownerUserId: closerId });
  });

  // Falla si la huella se toma después de revisar: lo que cambió en medio se aplicaría sin que la persona lo viera.
  it("rechaza al confirmar un cambio que entró mientras se armaba la vista previa", async () => {
    const dealId = await nuevoDeal();
    const original = moverEtapaMcp.revisar;
    const espia = vi.spyOn(moverEtapaMcp, "revisar").mockImplementationOnce(async (...argumentos) => {
      const revision = await original(...argumentos);
      await db.update(deals).set({ pendiente: "seguimiento" }).where(eq(deals.id, dealId));
      return revision;
    });
    const id = contenido(await preparar(dealId))!.id as string;
    espia.mockRestore();
    expect(contenido(await confirmar(id))!.filas).toEqual([expect.objectContaining({ estado: "rechazada", razon: "El deal cambió desde la vista previa." })]);
  });

  // Falla si un ZodError lanzado dentro de una acción vuelve a responder «Error interno.» o deja la bitácora sin el campo que falló.
  it("un ZodError dentro de revisar responde en español y queda como entrada inválida", async () => {
    const dealId = await nuevoDeal();
    const espia = vi.spyOn(moverEtapaMcp, "revisar").mockImplementationOnce(async () => z.object({ motivo_id: z.string() }).parse({}) as never);
    const respuesta = texto(await preparar(dealId));
    espia.mockRestore();
    expect(respuesta).not.toContain("Error interno");
    expect(respuesta).toContain("motivo_id");
    const [fila] = await db.select().from(mcpLlamadas).where(and(eq(mcpLlamadas.tokenId, tokenEscritura.id), eq(mcpLlamadas.herramienta, "preparar_accion")));
    expect(fila.codigoError).toMatch(/^ENTRADA_INVALIDA:/);
  });

  it("rechaza una huella cambiada por la app", async () => {
    const dealId = await nuevoDeal();
    const id = contenido(await preparar(dealId))!.id as string;
    await moverEtapa(db, {
      dealId,
      a: "calificado",
      actor: { tipo: "usuario", userId: closerId, rol: "closer", operaComoCloser: false },
    });
    const resultado = contenido(await confirmar(id))!;
    expect(resultado.filas).toEqual([expect.objectContaining({ estado: "rechazada", razon: "El deal cambió desde la vista previa." })]);
    expect(await db.select().from(dealEtapaHistorial).where(eq(dealEtapaHistorial.dealId, dealId))).toHaveLength(1);
  });

  it("un token distinto del mismo usuario recibe 409 y no mueve la base", async () => {
    const dealId = await nuevoDeal();
    const id = contenido(await preparar(dealId))!.id as string;
    const segundo = await emitirTokenPersonal(db, { userId: closerId, actorId: closerId, nombre: "Otro", scope: "escritura" });
    expect(texto(await confirmar(id, segundo.valor))).toContain("no es de esta conexión");
    expect((await db.select().from(deals).where(eq(deals.id, dealId)))[0].etapa).toBe("contactado");
  });

  it("un token de lectura no descubre acciones y preparar o confirmar forzados fallan", async () => {
    const capacidades = contenido(await post("tools/call", { name: "capacidades", arguments: {} }, tokenLectura.valor))!;
    expect(capacidades.acciones).toEqual([]);
    const listado = await post("tools/list", {}, tokenLectura.valor);
    expect(JSON.stringify(listado)).not.toContain("preparar_accion");
    expect(JSON.stringify(listado)).not.toContain("confirmar_cambio");
    expect(texto(await preparar(await nuevoDeal(), tokenLectura.valor))).toContain("not found");
    expect(texto(await confirmar(crypto.randomUUID(), tokenLectura.valor))).toContain("not found");
  });

  it("developer con ver como no obtiene acciones ni fuerza escrituras o lecturas ajenas al rol efectivo", async () => {
    const token = await emitirTokenPersonal(db, { userId: developerId, actorId: developerId, nombre: "Dev", scope: "escritura" });
    const dealId = await nuevoDeal();
    const preparada = contenido(await preparar(dealId, token.valor))!;
    const capacidades = contenido(await post("tools/call", { name: "capacidades", arguments: { vista: `usuario:${closerId}` } }, token.valor))!;
    expect(capacidades.acciones).toEqual([]);
    const listado = await post("tools/list", { vista: `usuario:${closerId}` }, token.valor);
    expect(JSON.stringify(listado)).toContain("preparar_accion");
    expect(JSON.stringify(listado)).toContain("confirmar_cambio");
    expect(texto(await post("tools/call", {
      name: "preparar_accion",
      arguments: {
        vista: `usuario:${closerId}`,
        programa: "accion-a",
        accion: "mover_etapa",
        argumentos: { movimientos: [{ deal_id: dealId, a: "calificado" }] },
      },
    }, token.valor))).toContain("mientras usas Ver como");
    expect(texto(await confirmar(preparada.id as string, token.valor, { vista: `usuario:${closerId}` }))).toMatch(/403|permiso|herramienta/i);

    const [paid] = await db.insert(users).values({ email: "vista-paid@r.co", nombre: "Paid", rol: "paid_trafficker" }).returning();
    // Falla si la negación por rol, con «Ver como», habla de quien pregunta en vez de la persona vista o deja de listar lo
    // que el rol de esa persona sí tiene (las acciones, aunque «Ver como» no escriba).
    const sinBuscar = texto(await post("tools/call", {
      name: "buscar",
      arguments: { vista: `usuario:${paid.id}`, texto: "Ana" },
    }, token.valor));
    expect(sinBuscar).toContain("La persona que estás viendo no puede usar esta herramienta con su rol: buscar.");
    expect(sinBuscar).toContain("pauta_roas");
    const sinReasignar = texto(await post("tools/call", {
      name: "capacidades",
      arguments: { vista: `usuario:${closerId}`, accion: "reasignar_deal" },
    }, token.valor));
    expect(sinReasignar).toContain("La persona que estás viendo no puede usar esa acción con su rol: reasignar_deal. Acciones de su rol:");
    expect(sinReasignar).toContain("mover_etapa");
    expect(sinReasignar).not.toContain("ninguna");
    expect((await db.select().from(deals).where(eq(deals.id, dealId)))[0].etapa).toBe("contactado");
    const denegadas = (await db.select().from(mcpLlamadas).where(eq(mcpLlamadas.tokenId, token.id)))
      .filter((fila) => fila.resultado === "denegado");
    expect(denegadas.map((fila) => fila.herramienta)).toEqual(expect.arrayContaining(["preparar_accion", "confirmar_cambio", "buscar"]));
  });

  it.each(["paid_trafficker", "customer_success"] as const)("%s no puede preparar mover_etapa", async (rol) => {
    const [usuario] = await db.insert(users).values({ email: `${rol}@r.co`, nombre: rol, rol }).returning();
    await db.insert(miembrosPrograma).values({ userId: usuario.id, programId: programaA });
    const token = await emitirTokenPersonal(db, { userId: usuario.id, actorId: usuario.id, nombre: rol, scope: "escritura" });
    expect(texto(await preparar(await nuevoDeal(), token.valor))).toContain("No puedes usar esa acción");
  });
});

describe("tope de movimientos de mover_etapa", () => {
  // Falla si en_lote o cuando_usarla dicen un tope distinto al del esquema (maxItems).
  it("el esquema, cuando_usarla y en_lote dicen el mismo número", () => {
    const tope = (z.toJSONSchema(moverEtapaMcp.argumentos, { io: "input", unrepresentable: "any" }) as unknown as { properties: { movimientos: { maxItems: number } } }).properties.movimientos.maxItems;
    expect(loteEnPalabras(moverEtapaMcp.lote)).toContain(String(tope));
    expect(moverEtapaMcp.cuandoUsarla).toContain(`hasta ${tope} movimientos`);
  });
});
