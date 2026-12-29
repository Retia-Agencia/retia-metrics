import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { calls, changeLog, dealActividades, dealEtapaHistorial, deals, leads, miembrosPrograma, programs, reglasComision, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { EtapaDeal } from "@/lib/deals/etapas";
import { emitirTokenPersonal } from "@/lib/mcp/token";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { abonoDePrueba, skuVirtualDePrueba } from "./helpers/catalogo-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";
import { hoyEnBogota } from "@/lib/format";

const estado = vi.hoisted(() => ({ db: null as Db | null }));
vi.mock("@/lib/db", () => ({ get db() { return estado.db; } }));

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let closerId: string;
let otroCloserId: string;
let token: string;
let tokenPaid: string;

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
    slug: "acciones-closer",
    nombre: "Acciones closer",
  }).returning();
  programId = programa.id;
  const [closer, otro, paid] = await db.insert(users).values([
    { email: "acciones-closer@retia.test", nombre: "Closer", rol: "closer", closerId: "Closer" },
    { email: "acciones-otro@retia.test", nombre: "Otro", rol: "closer", closerId: "Otro" },
    { email: "acciones-paid@retia.test", nombre: "Paid", rol: "paid_trafficker" },
  ]).returning();
  closerId = closer.id;
  otroCloserId = otro.id;
  await db.insert(miembrosPrograma).values([
    { userId: closerId, programId },
    { userId: otroCloserId, programId },
  ]);
  token = (await emitirTokenPersonal(db, { userId: closerId, actorId: closerId, nombre: "Closer", scope: "escritura" })).valor;
  tokenPaid = (await emitirTokenPersonal(db, { userId: paid.id, actorId: paid.id, nombre: "Paid", scope: "lectura" })).valor;
});

async function nuevoDeal(ownerUserId: string | null = closerId, etapa: EtapaDeal = "contactado") {
  const [lead] = await db.insert(leads).values({
    programId,
    fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA,
    emailNormalizado: `${crypto.randomUUID()}@retia.test`,
  }).returning();
  return (await db.insert(deals).values({ programId, leadId: lead.id, ownerUserId, etapa }).returning())[0];
}

function request(params: Record<string, unknown>, valor = token) {
  return new Request("https://crm.retia.test/api/mcp", {
    method: "POST",
    headers: { authorization: `Bearer ${valor}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: crypto.randomUUID(), method: "tools/call", params }),
  });
}

async function post(params: Record<string, unknown>, valor = token) {
  const { POST } = await import("@/app/api/mcp/route");
  const respuesta = await POST(request(params, valor));
  const texto = await respuesta.text();
  const dato = texto.startsWith("event:")
    ? texto.split("\n").find((parte) => parte.startsWith("data: "))?.slice(6) ?? "{}"
    : texto;
  return JSON.parse(dato) as Record<string, unknown>;
}

function contenido(respuesta: Record<string, unknown>) {
  return (respuesta.result as { structuredContent?: Record<string, unknown> } | undefined)?.structuredContent;
}

function texto(respuesta: Record<string, unknown>) {
  return ((respuesta.result as { content?: { text: string }[] } | undefined)?.content?.[0]?.text) ?? JSON.stringify(respuesta);
}

async function aplicar(accion: string, argumentos: Record<string, unknown>, valor = token) {
  const previa = contenido(await post({
    name: "preparar_accion",
    arguments: { programa: "acciones-closer", accion, argumentos },
  }, valor))!;
  expect(previa.filas).toEqual([expect.objectContaining({ se_puede_aplicar: true })]);
  const resultado = contenido(await post({ name: "confirmar_cambio", arguments: { id: previa.id } }, valor))!;
  expect(resultado.filas).toEqual([expect.objectContaining({ estado: "aplicada" })]);
  return previa.texto_para_la_persona as string;
}

async function esperarRastroMcp(registroId: string) {
  const filas = await db.select().from(changeLog).where(eq(changeLog.registroId, registroId));
  expect(filas.some((fila) => fila.origen === "mcp")).toBe(true);
}

describe("acciones altas del closer por MCP", () => {
  it("reclama un deal sin dueño y rechaza el deal de otro closer", async () => {
    const libre = await nuevoDeal(null);
    await aplicar("reclamar_deal", { deal_id: libre.id });
    expect((await db.select().from(deals).where(eq(deals.id, libre.id)))[0].ownerUserId).toBe(closerId);
    await esperarRastroMcp(libre.id);

    const ajeno = await nuevoDeal(otroCloserId);
    const previa = contenido(await post({
      name: "preparar_accion",
      arguments: { programa: "acciones-closer", accion: "reclamar_deal", argumentos: { deal_id: ajeno.id } },
    }))!;
    expect(previa.filas).toEqual([expect.objectContaining({ se_puede_aplicar: false, razon: "No existe el deal." })]);
  });

  it("registra una actividad con fecha del servidor", async () => {
    const deal = await nuevoDeal();
    await aplicar("registrar_actividad", {
      deal_id: deal.id,
      tipo: "contacto",
      canal: "WhatsApp",
      nota: "Respondió el mensaje.",
    });
    const [actividad] = await db.select().from(dealActividades).where(eq(dealActividades.dealId, deal.id));
    expect(actividad).toMatchObject({ tipo: "contacto", canal: "WhatsApp", nota: "Respondió el mensaje." });
    expect(actividad.fecha).toBeInstanceOf(Date);
    await esperarRastroMcp(actividad.id);
  });

  it("anota comentario y próximo contacto", async () => {
    const deal = await nuevoDeal(closerId, "atendido");
    // Falla si la persona confirma sin ver qué se anota: la vista previa tiene que decir el comentario y la fecha.
    const vistaPrevia = await aplicar("anotar", {
      deal_id: deal.id,
      comentario: "Escribir después del comité.",
      proximo_contacto: "2026-12-10",
    });
    expect(vistaPrevia).toContain("«Escribir después del comité.»");
    expect(vistaPrevia).toContain("10 dic 2026");
    const [actividad] = await db.select().from(dealActividades).where(eq(dealActividades.dealId, deal.id));
    expect(actividad).toMatchObject({ tipo: "nota", nota: "Escribir después del comité.", proximoContacto: "2026-12-10" });
    await esperarRastroMcp(actividad.id);
  });

  it("completa una cita agendada del deal", async () => {
    const deal = await nuevoDeal(closerId, "agendado");
    const [llamada] = await db.insert(calls).values({
      programId,
      dealId: deal.id,
      closerUserId: null,
      resultado: "agendada",
      origen: "calendly",
      emailLead: "cita@retia.test",
    }).returning();
    await aplicar("completar_agendada", {
      deal_id: deal.id,
      llamada_id: llamada.id,
      dia: "2026-12-12",
      hora: "09:30",
      link_calendly: "https://calendly.com/retia/cita",
    });
    const [completada] = await db.select().from(calls).where(eq(calls.id, llamada.id));
    expect(completada).toMatchObject({ closerUserId: closerId, linkCalendly: "https://calendly.com/retia/cita" });
    expect(completada.fechaAgenda?.toISOString()).toBe("2026-12-12T14:30:00.000Z");
    await esperarRastroMcp(llamada.id);
  });
});

describe("mis cifras", () => {
  it("devuelve solo las cifras del closer de la sesión y no acepta pedir otro closer", async () => {
    const respuesta = contenido(await post({
      name: "mis_cifras",
      arguments: { programa: "acciones-closer", periodo: "este_mes" },
    }))!;
    expect(respuesta).toMatchObject({
      programa: { slug: "acciones-closer" },
      cifras: { ventas: { valor: 0, unidad: "ventas" }, comision: { moneda: "USD" }, pendientes_de_resultado: { unidad: "personas" } },
      // Falla si mis_cifras no dice a quién atribuye cada cifra: citas y realizadas no son del mismo criterio que ventas (557, H-MET-10).
      criterio_de_closer: expect.stringContaining("quien tomó la llamada"),
    });
    expect(respuesta.enlace).toContain("/mi-espacio?tab=metricas");

    const ajeno = await post({
      name: "mis_cifras",
      arguments: { programa: "acciones-closer", periodo: "este_mes", closer_user_id: otroCloserId },
    });
    expect(texto(ajeno)).toContain("«closer_user_id» no existe");
  });

  // Falla si mis_cifras nunca compara (la salida prometía una comparación que siempre llegaba nula) o compara sin pedirlo.
  it("compara con el periodo anterior solo cuando se pide", async () => {
    const pedir = async (extra: Record<string, string>) => contenido(await post({
      name: "mis_cifras",
      arguments: { programa: "acciones-closer", periodo: "custom", desde: "2026-11-02", hasta: "2026-11-06", ...extra },
    }))!;
    expect((await pedir({})).comparacion).toBeNull();
    expect((await pedir({ comparar: "anterior" })).comparacion).toMatchObject({ cifras: { ventas: { unidad: "ventas" } } });
  });

  // Falla si un closer recibe por `comision_por_linea` la comisión de otro, o si deja de ver la suya.
  it("comision_por_linea le da al closer solo la suya, y a paid trafficker ninguna", async () => {
    await skuVirtualDePrueba(db, (await insertarCiclosDePrueba(db, { programId, codigo: "C1", metaCupos: 10 }))[0].id);
    await db.insert(reglasComision).values([closerId, otroCloserId].map((userId) => ({ programId, userId, vigenteDesde: "2026-01-01", porcentaje: "10" })));
    const propio = await nuevoDeal(closerId, "ganado_parcial");
    const ajeno = await nuevoDeal(otroCloserId, "ganado_parcial");
    for (const deal of [propio, ajeno]) {
      await db.insert(dealEtapaHistorial).values({ dealId: deal.id, de: "atendido", a: "ganado_parcial" });
      await abonoDePrueba(db, { dealId: deal.id, programId, fecha: hoyEnBogota(), monto: "500", comprobanteUrl: "https://drive.google.com/abono" });
    }
    const pedido = { name: "comision_por_linea", arguments: { programa: "acciones-closer", periodo: "hoy" } };
    const suya = contenido(await post(pedido)) as { total_de_deals: number; closers: Array<{ id_del_usuario: string; deals: Array<{ id_del_deal: string; lineas: unknown[] }> }> };
    expect(suya.total_de_deals).toBe(1);
    expect(suya.closers.map((closer) => closer.id_del_usuario)).toEqual([closerId]);
    expect(suya.closers[0].deals).toEqual([expect.objectContaining({ id_del_deal: propio.id, lineas: [expect.objectContaining({ porcentaje_de_comision: 10 })] })]);

    const negada = await post(pedido, tokenPaid);
    expect(texto(negada)).toContain("comision_por_linea");
    expect(contenido(negada)).toBeUndefined();
  });

  it("no expone mis_cifras a paid trafficker", async () => {
    const respuesta = await post({
      name: "mis_cifras",
      arguments: { programa: "acciones-closer", periodo: "este_mes" },
    }, tokenPaid);
    expect(texto(respuesta)).toContain("mis_cifras");
    expect(contenido(respuesta)).toBeUndefined();
  });
});
