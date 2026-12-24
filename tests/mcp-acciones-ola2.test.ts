import { abonoDePrueba, lineaConCupoDePrueba, skuVirtualDePrueba } from "./helpers/catalogo-de-prueba";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, asc, eq, inArray } from "drizzle-orm";
import { abonos, calls, changeLog, dealActividades, deals, leads, miembrosPrograma, plataformasPago, plataformasPrograma, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { emitirTokenPersonal } from "@/lib/mcp/token";
import { pegarGrainMcp } from "@/lib/mcp/acciones/pegar-grain";
import { tablaClasificada } from "@/lib/crm/columnas";
import { ErrorDeApp } from "@/lib/errors";
import { vigente } from "@/lib/queries/vigente";
import { anularAbono, registrarAbono } from "@/lib/deals/abonos";
import { marcarFallida } from "@/lib/deals/llamadas";
import { camposDeCobroDeDeal } from "@/lib/deals/estado-para-accion";
import { NOMBRE_DE_ETAPA } from "@/lib/deals/etapas";
import { ETIQUETA_DE_RESULTADO } from "@/lib/deals/estado-de-llamada";
import { moverEtapaMcp } from "@/lib/mcp/acciones/mover-etapa";
import { eventosDeshacibles } from "@/lib/deshacer/deshacer";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { sembrarIntegracion } from "./helpers/integracion-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

const estado = vi.hoisted(() => ({ db: null as Db | null }));
const grain = vi.hoisted(() => ({ programarLectura: vi.fn() }));
vi.mock("@/lib/db", () => ({ get db() { return estado.db; } }));
vi.mock("@/lib/grain/despues", () => ({
  programarLecturaDeGrain: grain.programarLectura,
}));

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let otroProgramId: string;
let closerId: string;
let otroCloserId: string;
let token: string;
let plataformaId: string;
let otraPlataformaId: string;
let cohorteId: string;

beforeAll(async () => { ({ db, cerrar, vaciar } = await crearBaseReutilizable()); estado.db = db; });
afterAll(async () => { estado.db = null; await cerrar(); });
afterEach(() => { vi.unstubAllGlobals(); });

beforeEach(async () => {
  grain.programarLectura.mockClear();
  await vaciar();
  const [programa, otro] = await db.insert(programs).values([
    { ...PROGRAMA_DE_PRUEBA, slug: "ola-2", nombre: "Ola 2" },
    { ...PROGRAMA_DE_PRUEBA, slug: "ola-2-otro", nombre: "Ola 2 otro" },
  ]).returning();
  programId = programa.id; otroProgramId = otro.id;
  const [closer, otroCloser] = await db.insert(users).values([
    { email: "ola2@retia.co", nombre: "Closer ola 2", rol: "closer", closerId: "Closer ola 2" },
    { email: "otro-ola2@retia.co", nombre: "Otro closer", rol: "closer", closerId: "Otro closer" },
  ]).returning();
  closerId = closer.id;
  otroCloserId = otroCloser.id;
  await db.insert(miembrosPrograma).values([
    { userId: closerId, programId, calendlyEmail: "ola2@calendly.co" },
    { userId: otroCloserId, programId, calendlyEmail: "otro-ola2@calendly.co" },
  ]);
  token = (await emitirTokenPersonal(db, { userId: closerId, actorId: closerId, nombre: "Ola 2", scope: "escritura" })).valor;
  [plataformaId, otraPlataformaId] = (await db.insert(plataformasPago).values([{ nombre: "Wompi ola 2" }, { nombre: "PayPal ola 2" }]).returning()).map((x) => x.id);
  await db.insert(plataformasPrograma).values([{ programId, plataformaId }, { programId, plataformaId: otraPlataformaId }]);
  cohorteId = (await insertarCiclosDePrueba(db, { programId, codigo: "O2", metaCupos: 10, fechaInicioClases: "2027-01-01", fechaInicioVentas: "2026-01-01", fechaCierreVentas: "2026-12-31" }))[0].id;
  await skuVirtualDePrueba(db, cohorteId);
});

async function nuevoDeal(
  etapa: typeof deals.$inferInsert.etapa = "atendido",
  programa = programId,
  ownerUserId: string | null = closerId,
) {
  const [lead] = await db.insert(leads).values({ programId: programa, fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, emailNormalizado: `${crypto.randomUUID()}@retia.co` }).returning();
  const [deal] = await db.insert(deals).values({ leadId: lead.id, programId: programa, ownerUserId, cohortId: programa === programId ? cohorteId : null, etapa, valorVendidoUsd: "1000" }).returning();
  return deal.id;
}

async function correoDeLead(dealId: string) {
  const [fila] = await db.select({ correo: leads.emailNormalizado }).from(deals).innerJoin(leads, eq(leads.id, deals.leadId)).where(eq(deals.id, dealId));
  return fila.correo;
}

async function nuevaLlamada(dealId: string, resultado: typeof calls.$inferInsert.resultado = "agendada") {
  return (await db.insert(calls).values({ dealId, programId, closerUserId: closerId, emailLead: `${crypto.randomUUID()}@retia.co`, origen: "crm", resultado, fechaAgenda: new Date("2026-11-01T10:00:00-05:00") }).returning())[0].id;
}

function request(metodo: string, params: Record<string, unknown>, credencial = token) { return new Request("https://crm.retia.test/api/mcp", { method: "POST", headers: { authorization: `Bearer ${credencial}`, "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: crypto.randomUUID(), method: metodo, params }) }); }
async function post(metodo: string, params: Record<string, unknown>, credencial = token) { const { POST } = await import("@/app/api/mcp/route"); const respuesta = await POST(request(metodo, params, credencial)); const bruto = await respuesta.text(); const linea = bruto.startsWith("event:") ? bruto.split("\n").find((x) => x.startsWith("data: "))?.slice(6) ?? "{}" : bruto; return JSON.parse(linea) as Record<string, unknown>; }
function contenido(r: Record<string, unknown>) { return (r.result as { structuredContent?: Record<string, unknown> } | undefined)?.structuredContent; }
function texto(r: Record<string, unknown>) { return ((r.result as { content?: { text: string }[] } | undefined)?.content?.[0]?.text) ?? JSON.stringify(r); }
async function preparar(accion: string, argumentos: Record<string, unknown>) { return contenido(await post("tools/call", { name: "preparar_accion", arguments: { programa: "ola-2", accion, argumentos } }))!; }
async function confirmar(id: string) { return contenido(await post("tools/call", { name: "confirmar_cambio", arguments: { id } }))!; }
async function aplicar(accion: string, argumentos: Record<string, unknown>) { const previa = await preparar(accion, argumentos); expect(previa.filas).toEqual([expect.objectContaining({ se_puede_aplicar: true })]); return confirmar(previa.id as string); }
async function deshacer(dealId: string, eventoId: string) { const previa = await preparar("deshacer_evento", { deal_id: dealId, evento_id: eventoId }); return confirmar(previa.id as string); }
function evento(resultado: Record<string, unknown>) { return (resultado.filas as { evento_id: string | null }[])[0].evento_id; }

type EscenarioMatriz = "otro_programa" | "otro_dueno" | "normal";

interface CasoMatriz {
  argumentos: Record<string, unknown>;
  snapshot: () => Promise<unknown>;
}

async function snapshotDeCaso(
  dealId: string,
  callIds: string[] = [],
): Promise<unknown> {
  const [deal] = await db.select({
    etapa: deals.etapa,
    pendiente: deals.pendiente,
    ownerUserId: deals.ownerUserId,
    anuladoEn: deals.anuladoEn,
    motivoAnulacion: deals.motivoAnulacion,
  }).from(deals).where(eq(deals.id, dealId));
  const llamadas = [];
  for (const callId of callIds) {
    const [llamada] = await db.select({
      id: calls.id,
      dealId: calls.dealId,
      resultado: calls.resultado,
      linkGrain: calls.linkGrain,
      anuladoEn: calls.anuladoEn,
      motivoAnulacion: calls.motivoAnulacion,
    }).from(calls).where(eq(calls.id, callId));
    llamadas.push(llamada);
  }
  const pagos = await db.select({
    id: abonos.id,
    plataformaId: abonos.plataformaId,
    anuladoEn: abonos.anuladoEn,
    motivoAnulacion: abonos.motivoAnulacion,
  }).from(abonos).where(eq(abonos.dealId, dealId)).orderBy(asc(abonos.id));
  return { deal, llamadas, pagos };
}

function fronteraDe(escenario: EscenarioMatriz) {
  return {
    programa: escenario === "otro_programa" ? otroProgramId : programId,
    ownerUserId: escenario === "otro_dueno" ? otroCloserId : closerId,
  };
}

async function casoDeLlamada(
  escenario: EscenarioMatriz,
  opciones: {
    etapa: typeof deals.$inferInsert.etapa;
    resultado: typeof calls.$inferInsert.resultado;
    argumentos: (dealId: string, callId: string) => Record<string, unknown>;
  },
): Promise<CasoMatriz> {
  const frontera = fronteraDe(escenario);
  const dealId = await nuevoDeal(opciones.etapa, frontera.programa, frontera.ownerUserId);
  const [llamada] = await db.insert(calls).values({
    dealId,
    programId: frontera.programa,
    closerUserId: frontera.ownerUserId,
    emailLead: `${crypto.randomUUID()}@retia.co`,
    origen: "crm",
    resultado: opciones.resultado,
    fechaAgenda: new Date("2026-11-01T10:00:00-05:00"),
  }).returning();
  return {
    argumentos: opciones.argumentos(dealId, llamada.id),
    snapshot: () => snapshotDeCaso(dealId, [llamada.id]),
  };
}

async function casoDeAbono(
  escenario: EscenarioMatriz,
  accion: "cambiar" | "anular",
): Promise<CasoMatriz> {
  const frontera = fronteraDe(escenario);
  const dealId = await nuevoDeal("atendido", frontera.programa, frontera.ownerUserId);
  const [abono] = await abonoDePrueba(db, {
    dealId,
    programId: frontera.programa,
    fecha: "2026-11-13",
    monto: "25",
    moneda: "USD",
    lineaSinClasificar: true,
    nota: "Mentoría",
    plataformaId,
    registradoPorUserId: frontera.ownerUserId,
  });
  return {
    argumentos: accion === "cambiar" ? {
      deal_id: dealId,
      abono_id: abono.id,
      plataforma_id: otraPlataformaId,
      motivo: "Plataforma equivocada",
    } : {
      deal_id: dealId,
      abono_id: abono.id,
      motivo: "Duplicado",
    },
    snapshot: () => snapshotDeCaso(dealId),
  };
}

async function casoDeSuelta(escenario: EscenarioMatriz): Promise<CasoMatriz> {
  const programa = escenario === "otro_programa" ? otroProgramId : programId;
  const dealOwnerId = escenario === "otro_dueno" ? closerId : closerId;
  const hostId = escenario === "otro_dueno" ? otroCloserId : closerId;
  const dealId = await nuevoDeal("contactado", programa, dealOwnerId);
  const [llamada] = await db.insert(calls).values({
    programId: programa,
    closerUserId: hostId,
    calendlyHostEmail: escenario === "otro_dueno" ? "otro-ola2@calendly.co" : "ola2@calendly.co",
    emailLead: `${crypto.randomUUID()}@retia.co`,
    origen: "calendly",
    resultado: "agendada",
    fechaAgenda: new Date("2099-11-13T15:00:00Z"),
    huellaFila: `calendly:${crypto.randomUUID()}`,
  }).returning();
  return {
    argumentos: { deal_id: dealId, llamada_id: llamada.id },
    snapshot: () => snapshotDeCaso(dealId, [llamada.id]),
  };
}

/** Cobro (386, O1): el snapshot incluye los campos que cada acción escribe, para que "no cambió nada" sea cierto. */
async function casoDeCobro(
  escenario: EscenarioMatriz,
  argumentos: (dealId: string, abonoId: string) => Record<string, unknown>,
): Promise<CasoMatriz> {
  const frontera = fronteraDe(escenario);
  const dealId = await nuevoDeal("atendido", frontera.programa, frontera.ownerUserId);
  const [abono] = await abonoDePrueba(db, {
    dealId,
    programId: frontera.programa,
    fecha: "2026-11-13",
    monto: "25",
    moneda: "USD",
    lineaSinClasificar: true,
    plataformaId,
    registradoPorUserId: frontera.ownerUserId,
  });
  return {
    argumentos: argumentos(dealId, abono.id),
    snapshot: async () => [
      await snapshotDeCaso(dealId),
      await camposDeCobroDeDeal(db, dealId),
      (await db.select({ comprobanteUrl: abonos.comprobanteUrl }).from(abonos).where(eq(abonos.id, abono.id)))[0],
    ],
  };
}

const CASOS_OLA_2 = [
  {
    accion: "marcar_show",
    crear: (escenario: EscenarioMatriz) => casoDeLlamada(escenario, {
      etapa: "atendido",
      resultado: "agendada",
      argumentos: (dealId, callId) => ({ deal_id: dealId, llamada_id: callId }),
    }),
  },
  {
    accion: "pegar_grain",
    crear: (escenario: EscenarioMatriz) => casoDeLlamada(escenario, {
      etapa: "atendido",
      resultado: "agendada",
      argumentos: (dealId, callId) => ({
        deal_id: dealId,
        llamada_id: callId,
        link_grain: "https://grain.com/share/matriz",
      }),
    }),
  },
  {
    accion: "corregir_resultado",
    crear: (escenario: EscenarioMatriz) => casoDeLlamada(escenario, {
      etapa: "contactado",
      resultado: "show",
      argumentos: (dealId, callId) => ({
        deal_id: dealId,
        llamada_id: callId,
        resultado: "no_show",
        motivo: "Resultado equivocado",
      }),
    }),
  },
  {
    accion: "marcar_fallida",
    crear: (escenario: EscenarioMatriz) => casoDeLlamada(escenario, {
      etapa: "agendado",
      resultado: "agendada",
      argumentos: (dealId, callId) => ({
        deal_id: dealId,
        llamada_id: callId,
        resultado: "no_show",
      }),
    }),
  },
  { accion: "asignar_llamada_suelta", crear: casoDeSuelta },
  {
    accion: "registrar_abono",
    crear: async (escenario: EscenarioMatriz) => {
      const frontera = fronteraDe(escenario);
      const dealId = await nuevoDeal("atendido", frontera.programa, frontera.ownerUserId);
      return {
        argumentos: {
          deal_id: dealId,
          fecha: "2026-11-13",
          monto: "25",
          plataforma_id: plataformaId,
          comprobante_url: "https://example.test/matriz",
        },
        snapshot: () => snapshotDeCaso(dealId),
      };
    },
  },
  { accion: "cambiar_plataforma_de_abono", crear: (escenario: EscenarioMatriz) => casoDeAbono(escenario, "cambiar") },
  {
    accion: "anular_deal",
    crear: async (escenario: EscenarioMatriz) => {
      const frontera = fronteraDe(escenario);
      const dealId = await nuevoDeal("atendido", frontera.programa, frontera.ownerUserId);
      return {
        argumentos: { deal_id: dealId, motivo: "Duplicado" },
        snapshot: () => snapshotDeCaso(dealId),
      };
    },
  },
  { accion: "anular_abono", crear: (escenario: EscenarioMatriz) => casoDeAbono(escenario, "anular") },
  {
    accion: "anular_llamada",
    crear: (escenario: EscenarioMatriz) => casoDeLlamada(escenario, {
      etapa: "atendido",
      resultado: "agendada",
      argumentos: (dealId, callId) => ({
        deal_id: dealId,
        llamada_id: callId,
        motivo: "Duplicada",
      }),
    }),
  },
  { accion: "marcar_link_enviado", crear: (escenario: EscenarioMatriz) => casoDeCobro(escenario, (dealId) => ({ deal_id: dealId })) },
  {
    accion: "editar_acuerdo_de_pago",
    crear: (escenario: EscenarioMatriz) => casoDeCobro(escenario, (dealId) => ({ deal_id: dealId, acuerdo_pago: "Paga en dos partes." })),
  },
  {
    accion: "pegar_comprobante",
    crear: (escenario: EscenarioMatriz) => casoDeCobro(escenario, (dealId, abonoId) => ({
      deal_id: dealId,
      abono_id: abonoId,
      comprobante_url: "https://example.test/tardio",
    })),
  },
] as const;

describe("acciones MCP ola 2", () => {
  it.each([
    ["marcar_show", async () => { const dealId = await nuevoDeal(); const callId = await nuevaLlamada(dealId); return { dealId, callId, args: { deal_id: dealId, llamada_id: callId }, campo: "resultado", antes: "agendada", despues: "show" }; }],
    ["pegar_grain", async () => { const dealId = await nuevoDeal(); const callId = await nuevaLlamada(dealId); return { dealId, callId, args: { deal_id: dealId, llamada_id: callId, link_grain: "https://grain.com/share/ola2" }, campo: "linkGrain", antes: null, despues: "https://grain.com/share/ola2" }; }],
    ["corregir_resultado", async () => { const dealId = await nuevoDeal("contactado"); const callId = await nuevaLlamada(dealId, "show"); return { dealId, callId, args: { deal_id: dealId, llamada_id: callId, resultado: "no_show", motivo: "Resultado equivocado" }, campo: "resultado", antes: "show", despues: "no_show" }; }],
  ] as const)("%s confirma, deja rastro mcp y no ofrece undo compuesto", async (accion, crear) => {
    const caso = await crear();
    const previa = await preparar(accion, caso.args);
    expect(previa.filas).toEqual([expect.objectContaining({ se_puede_aplicar: true })]);
    if (accion === "pegar_grain") expect(grain.programarLectura).not.toHaveBeenCalled();
    const resultado = await confirmar(previa.id as string);
    if (accion === "pegar_grain") {
      expect(grain.programarLectura).toHaveBeenCalledTimes(1);
      expect(grain.programarLectura).toHaveBeenCalledWith(caso.callId);
    }
    const eventoId = evento(resultado);
    expect(eventoId).toBeNull();
    expect(((await db.select().from(calls).where(eq(calls.id, caso.callId)))[0] as Record<string, unknown>)[caso.campo]).toBe(caso.despues);
    expect((await db.select().from(changeLog).where(eq(changeLog.registroId, caso.callId))).every((x) => x.origen === "mcp")).toBe(true);
  });

  // Falla si una acción mueve el deal de etapa y la persona lo aprueba sin leerlo: su resumen solo habla de la llamada.
  it("marcar_show dice a qué etapa pasa el deal", async () => {
    const dealId = await nuevoDeal("agendado");
    const previa = await preparar("marcar_show", { deal_id: dealId, llamada_id: await nuevaLlamada(dealId) });
    expect(previa.texto_para_la_persona).toContain("etapa Agendado → Atendido");
  });

  it("link enviado, acuerdo de pago y comprobante tardío confirman con rastro mcp y sin tocar etapa ni caja", async () => {
    const dealId = await nuevoDeal("atendido");
    const [abono] = await abonoDePrueba(db, { dealId, programId, fecha: "2026-11-13", monto: "25", moneda: "USD", lineaSinClasificar: true, plataformaId, registradoPorUserId: closerId });
    const etapaAntes = (await db.select().from(deals).where(eq(deals.id, dealId)))[0].etapa;
    const pagosAntes = (await db.select().from(abonos).where(eq(abonos.dealId, dealId))).length;

    await aplicar("marcar_link_enviado", { deal_id: dealId });
    await aplicar("editar_acuerdo_de_pago", { deal_id: dealId, acuerdo_pago: "Paga en dos partes.", fecha_limite_pago: "2026-12-20" });
    await aplicar("pegar_comprobante", { deal_id: dealId, abono_id: abono.id, comprobante_url: "https://example.test/tardio" });

    expect(await camposDeCobroDeDeal(db, dealId)).toMatchObject({ acuerdoPago: "Paga en dos partes.", fechaLimitePago: "2026-12-20", handoffEn: expect.any(Date) });
    expect((await db.select().from(abonos).where(eq(abonos.id, abono.id)))[0].comprobanteUrl).toBe("https://example.test/tardio");
    expect((await db.select().from(deals).where(eq(deals.id, dealId)))[0].etapa).toBe(etapaAntes);
    expect(await db.select().from(abonos).where(eq(abonos.dealId, dealId))).toHaveLength(pagosAntes);
    for (const registroId of [dealId, abono.id]) {
      const filas = (await db.select().from(changeLog).where(eq(changeLog.registroId, registroId)))
        .filter((fila) => ["handoffEn", "acuerdoPago", "fechaLimitePago", "comprobanteUrl"].includes(fila.campo));
      expect(filas.length, String(registroId)).toBeGreaterThan(0);
      expect(filas.every((fila) => fila.origen === "mcp")).toBe(true);
    }

    const sinMotivo = await preparar("pegar_comprobante", { deal_id: dealId, abono_id: abono.id, comprobante_url: "https://example.test/otro" });
    expect(sinMotivo.filas).toEqual([expect.objectContaining({ se_puede_aplicar: false, razon: expect.stringContaining("motivo") })]);
  });

  // Falla si confirmar un abono o su deshacer se lee a ciegas: el monto, la fecha, la plataforma y los avisos que salen del CRM por la venta
  // tienen que estar en el texto; deshacer dice qué pago es y en qué etapa queda el deal, y lo que ya no se puede deshacer dice por qué.
  it("la vista previa de un abono dice monto, fecha, plataforma y a quién se avisa, y la de deshacer dice qué pago es y cómo queda el deal", async () => {
    const dealId = await nuevoDeal("compromiso_verbal");
    const previa = await preparar("registrar_abono", { deal_id: dealId, fecha: "2026-11-13", monto: "25", plataforma_id: plataformaId, comprobante_url: "https://example.test/ticket" });
    for (const dato of ["USD 25,00", "13 nov 2026", "Wompi ola 2", "Customer Success", "Meta"]) expect(previa.texto_para_la_persona).toContain(dato);
    const resultado = await confirmar(previa.id as string);
    const elAlta = { deal_id: dealId, evento_id: evento(resultado)! };
    const deshacerla = await preparar("deshacer_evento", elAlta);
    const etapas = `${NOMBRE_DE_ETAPA.ganado_parcial} → ${NOMBRE_DE_ETAPA.compromiso_verbal}`;
    for (const dato of ["USD 25,00", "13 nov 2026", etapas]) expect(deshacerla.texto_para_la_persona).toContain(dato);
    await confirmar(deshacerla.id as string);
    expect((await preparar("deshacer_evento", elAlta)).filas).toEqual([expect.objectContaining({ se_puede_aplicar: false, razon: expect.any(String) })]);
  });

  // Falla si registrar_abono pierde la cédula que se le manda, pisa la que ya había o confirma «guardar» cuando otro guardó una tras la vista previa.
  it("registrar_abono guarda la cédula que falta y la vista previa avisa cuando ya hay una", async () => {
    const dealId = await nuevoDeal("atendido");
    const cedulaDelLead = async () => (await db.select({ cedula: leads.cedula }).from(deals).innerJoin(leads, eq(leads.id, deals.leadId)).where(eq(deals.id, dealId)))[0].cedula;
    const pago = { deal_id: dealId, fecha: "2026-11-13", monto: "25", plataforma_id: plataformaId };

    const ponerCedula = async (cedula: string | null) => {
      const [{ leadId }] = await db.select({ leadId: deals.leadId }).from(deals).where(eq(deals.id, dealId));
      await db.update(leads).set({ cedula }).where(eq(leads.id, leadId));
    };
    const vencida = await preparar("registrar_abono", { ...pago, comprobante_url: "https://example.test/cedula-1", cedula: "1.020.304.050" });
    await ponerCedula("555");
    expect((await confirmar(vencida.id as string)).filas).toEqual([expect.objectContaining({ estado: "rechazada" })]);
    await ponerCedula(null);

    const previa = await preparar("registrar_abono", { ...pago, comprobante_url: "https://example.test/cedula-1", cedula: "1.020.304.050" });
    expect(previa.texto_para_la_persona).toContain("1020304050");
    await confirmar(previa.id as string);
    expect(await cedulaDelLead()).toBe("1020304050");

    const otra = await preparar("registrar_abono", { ...pago, comprobante_url: "https://example.test/cedula-2", cedula: "999" });
    expect(otra.texto_para_la_persona).toContain("ya tiene una");
    await confirmar(otra.id as string);
    expect(await cedulaDelLead()).toBe("1020304050");
  });

  // Falla si lo que alguien anuló en la app no se puede deshacer hablando: la ficha tiene que decir qué pasó, quién y con qué id.
  it("una anulación hecha en la app sale en la bitácora de la ficha, y con ese id se deshace", async () => {
    const dealId = await nuevoDeal("ganado_parcial");
    const [abono] = await abonoDePrueba(db, { dealId, programId, fecha: "2026-11-13", monto: "25", moneda: "USD", plataformaId, registradoPorUserId: closerId });
    await anularAbono(db, { userId: closerId, rol: "closer", operaComoCloser: false }, { abonoId: abono.id });
    const enLaBitacora = async () => {
      const { ficha } = contenido(await post("tools/call", { name: "ficha_de_deal", arguments: { programa: "ola-2", id: dealId } }))! as {
        ficha: { bitacora: { eventos: { evento_id: string; que: string }[] } };
      };
      return ficha.bitacora.eventos.find((fila) => fila.que.includes("USD 25,00 del 13 nov 2026"))!;
    };
    const anulacion = await enLaBitacora();
    expect(anulacion).toMatchObject({ por: "Closer ola 2", se_puede_deshacer: true, razon: null });
    await aplicar("deshacer_evento", { deal_id: dealId, evento_id: anulacion.evento_id });
    expect(await db.select().from(abonos).where(and(eq(abonos.id, abono.id), vigente(abonos)))).toHaveLength(1);
  });

  // Falla si un pago que ya está en el deal se prepara otra vez como si fuera nuevo: la persona dice que sí y la caja lo cuenta doble.
  // También si una transferencia repartida en dos líneas, que es normal, recibe la orden de no confirmar.
  it("registrar_abono avisa si el deal ya tiene un abono igual o con el mismo comprobante, sin impedirlo", async () => {
    const pago = { deal_id: await nuevoDeal("compromiso_verbal"), fecha: "2026-11-13", monto: "25", plataforma_id: plataformaId, comprobante_url: "https://example.test/pago" };
    await aplicar("registrar_abono", pago);
    const otroComprobante = { comprobante_url: "https://example.test/otro" };
    const igual = await preparar("registrar_abono", { ...pago, ...otroComprobante });
    expect(igual.filas).toEqual([expect.objectContaining({ se_puede_aplicar: true })]);
    expect(igual.texto_para_la_persona).toContain("El deal ya tiene el abono de USD 25,00 del 13 nov 2026.");
    expect(igual.texto_para_la_persona).not.toContain("está bien confirmar");
    expect((await preparar("registrar_abono", { ...pago, monto: "30" })).texto_para_la_persona).toMatch(/con este mismo comprobante\. .*está bien confirmar/);
    expect((await preparar("registrar_abono", { ...pago, ...otroComprobante, monto: "30" })).texto_para_la_persona).not.toContain("El deal ya tiene");
  });

  it("registrar_abono ticket deshace el abono y restaura etapa y pendiente", async () => {
    const dealId = await nuevoDeal("compromiso_verbal");
    const antes = (await db.select().from(deals).where(eq(deals.id, dealId)))[0];
    const resultado = await aplicar("registrar_abono", {
      deal_id: dealId,
      fecha: "2026-11-13",
      monto: "25",
      plataforma_id: plataformaId,
      comprobante_url: "https://example.test/ticket",
    });
    const eventoId = evento(resultado);
    expect(eventoId).not.toBeNull();
    const [abono] = await db.select().from(abonos).where(eq(abonos.dealId, dealId));
    await deshacer(dealId, eventoId!);
    expect(await db.select().from(abonos).where(and(eq(abonos.id, abono.id), vigente(abonos)))).toHaveLength(0);
    expect((await db.select().from(deals).where(eq(deals.id, dealId)))[0]).toMatchObject({
      etapa: antes.etapa,
      pendiente: antes.pendiente,
    });
  });

  it("cambiar_plataforma_de_abono confirma, deja rastro mcp y, como en la app, no se deshace", async () => {
    const dealId = await nuevoDeal();
    const [abono] = await abonoDePrueba(db, { dealId, programId, fecha: "2026-11-13", monto: "25", moneda: "USD", lineaSinClasificar: true, nota: "Mentoría", plataformaId, registradoPorUserId: closerId });
    const resultado = await aplicar("cambiar_plataforma_de_abono", { deal_id: dealId, abono_id: abono.id, plataforma_id: otraPlataformaId, motivo: "Plataforma equivocada" });
    expect((await db.select().from(abonos).where(eq(abonos.id, abono.id)))[0].plataformaId).toBe(otraPlataformaId);
    expect(evento(resultado)).toBeNull();
    const rastro = await db.select().from(changeLog).where(and(eq(changeLog.registroId, abono.id), eq(changeLog.campo, "plataformaId")));
    expect(rastro.map((fila) => fila.origen)).toEqual(["mcp"]);
  });

  // Falla si anular la única cita de un Agendado deja caer el deal en Re-agenda sin decirlo antes de confirmar, o avisa con otra cita en pie.
  it("anular_llamada avisa que el deal pasa a Re-agenda solo si era su única cita", async () => {
    const unica = await nuevoDeal("agendado");
    const citaUnica = await nuevaLlamada(unica);
    const aviso = await preparar("anular_llamada", { deal_id: unica, llamada_id: citaUnica, motivo: "Error" });
    expect(aviso.texto_para_la_persona).toContain("Re-agenda sin fecha");
    const conOtra = await nuevoDeal("agendado");
    const [primera] = [await nuevaLlamada(conOtra), await nuevaLlamada(conOtra)];
    const sinAviso = await preparar("anular_llamada", { deal_id: conOtra, llamada_id: primera, motivo: "Error" });
    expect(sinAviso.texto_para_la_persona).not.toContain("Re-agenda");
  });

  // Falla si pegar Grain sobre una llamada no_show no avisa que la deja como realizada y reemplaza ese resultado.
  it("pegar_grain avisa cuando la llamada figura como no show", async () => {
    const dealId = await nuevoDeal();
    const callId = await nuevaLlamada(dealId, "no_show");
    const previa = await preparar("pegar_grain", { deal_id: dealId, llamada_id: callId, link_grain: "https://grain.com/share/noshow" });
    const [fila] = previa.filas as { detalle: { aviso: string } }[];
    expect(fila.detalle.aviso).toContain("la deja como realizada (show) y reemplaza ese resultado");
  });

  // Falla si una anulación hecha por el asistente no devuelve su evento, o si deshacer ese evento no recupera el registro.
  it.each(["anular_deal", "anular_abono", "anular_llamada"] as const)("%s guarda motivo y origen mcp, y el evento que devuelve la deshace", async (accion) => {
    const dealId = await nuevoDeal();
    const motivo = "Duplicado confirmado";
    let argumentos: Record<string, unknown> = { deal_id: dealId, motivo };
    let tabla: typeof deals | typeof abonos | typeof calls = deals;
    let id = dealId;
    if (accion === "anular_abono") { const fila = (await abonoDePrueba(db, { dealId, programId, fecha: "2026-11-13", monto: "25", moneda: "USD", lineaSinClasificar: true, nota: "Mentoría", plataformaId, registradoPorUserId: closerId }))[0]; id = fila.id; tabla = abonos; argumentos = { ...argumentos, abono_id: id }; }
    if (accion === "anular_llamada") { id = await nuevaLlamada(dealId); tabla = calls; argumentos = { ...argumentos, llamada_id: id }; }
    const previa = await preparar(accion, argumentos);
    expect(previa.texto_para_la_persona).toContain(motivo);
    // Sin la fecha, dos abonos del mismo monto se leen igual y se anula el que no era.
    if (accion === "anular_abono") expect(previa.texto_para_la_persona).toContain("13 nov 2026");
    const resultado = await confirmar(previa.id as string);
    expect(await db.select().from(tabla).where(and(eq(tabla.id, id), vigente(tabla)))).toHaveLength(0);
    const [fila] = await db.select().from(tabla).where(eq(tabla.id, id));
    expect(fila.motivoAnulacion).toBe(motivo);
    expect((await deshacer(dealId, evento(resultado)!)).filas).toEqual([expect.objectContaining({ estado: "aplicada" })]);
    expect(await db.select().from(tabla).where(and(eq(tabla.id, id), vigente(tabla)))).toHaveLength(1);
    expect((await db.select().from(changeLog).where(eq(changeLog.registroId, id))).every((x) => x.origen === "mcp")).toBe(true);
  });

  // Falla si la vista previa de una anulación que no se va a aplicar le ofrece a la persona deshacerla (554, hallazgo 16).
  it("una anulación que no se puede aplicar no ofrece deshacerla", async () => {
    const dealId = await nuevoDeal();
    await abonoDePrueba(db, { dealId, programId, fecha: "2026-11-13", monto: "25", moneda: "USD", lineaSinClasificar: true, nota: "Mentoría", plataformaId, registradoPorUserId: closerId });
    const previa = await preparar("anular_deal", { deal_id: dealId, motivo: "Duplicado" });
    expect((previa.filas as { se_puede_aplicar: boolean }[])[0].se_puede_aplicar).toBe(false);
    expect(previa.texto_para_la_persona).not.toContain("se puede deshacer");
  });

  it("registrar_abono rechaza sobrepago, plataforma inactiva y comprobante ausente", async () => {
    const dealId = await nuevoDeal("compromiso_verbal");
    await db.update(deals).set({ valorVendidoUsd: "100" }).where(eq(deals.id, dealId));
    // ADR 0137 punto 8: el valor que limita el abono vive en la línea.
    await lineaConCupoDePrueba(db, dealId);
    const base = { deal_id: dealId, fecha: "2026-11-13", plataforma_id: plataformaId, comprobante_url: "https://example.test/abono" };
    expect((await preparar("registrar_abono", { ...base, monto: "100.01" }).then((x) => x.filas) as { se_puede_aplicar: boolean }[])[0].se_puede_aplicar).toBe(false);
    const [inactiva] = await db.insert(plataformasPago).values({ nombre: "Inactiva ola 2", activo: false }).returning();
    await db.insert(plataformasPrograma).values({ programId, plataformaId: inactiva.id });
    expect((await preparar("registrar_abono", { ...base, monto: "50", plataforma_id: inactiva.id }).then((x) => x.filas) as { se_puede_aplicar: boolean }[])[0].se_puede_aplicar).toBe(false);
    const sinComprobante = await post("tools/call", { name: "preparar_accion", arguments: { programa: "ola-2", accion: "registrar_abono", argumentos: { deal_id: dealId, fecha: "2026-11-13", monto: "50", plataforma_id: plataformaId } } });
    expect(texto(sinComprobante)).toContain("Sin el enlace del comprobante, el abono se registra a mano en la app");
    expect(await db.select().from(abonos).where(eq(abonos.dealId, dealId))).toHaveLength(0);
  });

  // Falla si un agente registra o pega un comprobante de otro deal sin que la persona vea de quién es, o si confirmarlo no se lee en la vista previa.
  it.each(["registrar_abono", "pegar_comprobante"] as const)("%s dice en la vista previa de quién es un comprobante repetido y exige confirmarlo", async (accion) => {
    const comprobanteUrl = "https://example.test/compartido";
    const pagoAnterior = { programId, fecha: "2026-11-12", monto: "25", moneda: "USD", plataformaId, registradoPorUserId: closerId };
    await abonoDePrueba(db, { ...pagoAnterior, dealId: await nuevoDeal("atendido", programId, otroCloserId), comprobanteUrl });
    const dealId = await nuevoDeal("compromiso_verbal");
    const argumentos = accion === "registrar_abono"
      ? { deal_id: dealId, fecha: "2026-11-13", monto: "25", plataforma_id: plataformaId, comprobante_url: comprobanteUrl }
      : { deal_id: dealId, abono_id: (await abonoDePrueba(db, { ...pagoAnterior, dealId }))[0].id, comprobante_url: comprobanteUrl };

    expect((await preparar(accion, argumentos)).filas).toEqual([
      expect.objectContaining({ se_puede_aplicar: false, razon: expect.stringContaining("Otro closer") }),
    ]);
    const confirmada = await preparar(accion, { ...argumentos, confirmar_comprobante_repetido: true });
    expect(confirmada.texto_para_la_persona).toMatch(/comprobante repetido confirmado: ya está en el deal de .*Otro closer/);
    expect((await confirmar(confirmada.id as string)).filas).toEqual([expect.objectContaining({ estado: "aplicada" })]);
    expect((await db.select().from(abonos).where(eq(abonos.dealId, dealId)))[0].comprobanteUrl).toBe(comprobanteUrl);
  });

  it("una huella de llamada cambiada entre preparar y confirmar rechaza sin aplicar", async () => {
    const dealId = await nuevoDeal();
    const callId = await nuevaLlamada(dealId);
    const previa = await preparar("marcar_show", { deal_id: dealId, llamada_id: callId });
    await db.update(calls).set({ linkGrain: "https://grain.com/share/cambio-app" }).where(eq(calls.id, callId));
    const resultado = await confirmar(previa.id as string);
    expect(resultado.filas).toEqual([expect.objectContaining({ estado: "rechazada", razon: "El deal cambió desde la vista previa." })]);
    expect((await db.select().from(calls).where(eq(calls.id, callId)))[0].resultado).toBe("agendada");
  });

  it.each(["registrar_abono", "cambiar_plataforma_de_abono", "anular_abono"] as const)(
    "%s rechaza si otro abono cambió el saldo después de preparar",
    async (accion) => {
      const dealId = await nuevoDeal();
      const [objetivo] = await abonoDePrueba(db, {
        dealId,
        programId,
        fecha: "2026-11-12",
        monto: "20",
        moneda: "USD",
        lineaSinClasificar: true,
        plataformaId,
        registradoPorUserId: closerId,
      });
      const argumentos = accion === "registrar_abono" ? {
        deal_id: dealId,
        fecha: "2026-11-13",
        monto: "25",
        plataforma_id: plataformaId,
        comprobante_url: "https://example.test/nuevo",
      } : accion === "cambiar_plataforma_de_abono" ? {
        deal_id: dealId,
        abono_id: objetivo.id,
        plataforma_id: otraPlataformaId,
        motivo: "Plataforma equivocada",
      } : {
        deal_id: dealId,
        abono_id: objetivo.id,
        motivo: "Duplicado",
      };
      const previa = await preparar(accion, argumentos);
      expect(previa.filas).toEqual([expect.objectContaining({ se_puede_aplicar: true })]);
      await registrarAbono(db, {
        userId: closerId,
        rol: "closer",
        operaComoCloser: false,
      }, {
        dealId,
        fecha: "2026-11-13",
        monto: "1",
        moneda: "USD",
        plataformaId,
        comprobanteUrl: "https://example.test/app",
      }, { origen: "app" });
      const cantidadAntes = (await db.select().from(abonos).where(and(eq(abonos.dealId, dealId), vigente(abonos)))).length;
      const resultado = await confirmar(previa.id as string);
      expect(resultado.filas).toEqual([expect.objectContaining({
        estado: "rechazada",
        razon: "El deal cambió desde la vista previa.",
      })]);
      expect(await db.select().from(abonos).where(and(eq(abonos.dealId, dealId), vigente(abonos)))).toHaveLength(cantidadAntes);
      expect((await db.select().from(abonos).where(eq(abonos.id, objetivo.id)))[0]).toMatchObject({
        plataformaId,
        anuladoEn: null,
      });
    },
  );

  // Falla si la vista previa no ve un abono que entró después: la persona confirmaría un saldo que ya no es, o el pago repetido.
  it("deshacer_evento rechaza si entró otro abono después de preparar, aunque la etapa no cambie", async () => {
    const dealId = await nuevoDeal("ganado_parcial");
    const [, objetivo] = await abonoDePrueba(db, ["10", "20"].map((monto) => (
      { dealId, programId, fecha: "2026-11-12", monto, moneda: "USD", plataformaId, registradoPorUserId: closerId })));
    const anulado = await aplicar("anular_abono", { deal_id: dealId, abono_id: objetivo.id, motivo: "Duplicado" });
    const previa = await preparar("deshacer_evento", { deal_id: dealId, evento_id: evento(anulado)! });
    expect(previa.filas).toEqual([expect.objectContaining({ se_puede_aplicar: true })]);
    await registrarAbono(db, { userId: closerId, rol: "closer", operaComoCloser: false }, {
      dealId, fecha: "2026-11-13", monto: "1", moneda: "USD", plataformaId, comprobanteUrl: "https://example.test/app",
    });
    expect((await confirmar(previa.id as string)).filas).toEqual([expect.objectContaining({ estado: "rechazada" })]);
    expect((await db.select().from(abonos).where(eq(abonos.id, objetivo.id)))[0].anuladoEn).not.toBeNull();
  });

  // Falla si el asistente entrega el id de un deal que esa persona no puede abrir, o calla el de uno suyo.
  it.each([
    ["de otro closer", () => otroCloserId, false],
    ["suyo", () => closerId, true],
  ])("deshacer la anulación de un deal cuando el lead abrió otro %s lo rechaza y solo da el id si puede abrirlo", async (_nombre, dueno, daElId) => {
    const dealId = await nuevoDeal();
    const anulado = await aplicar("anular_deal", { deal_id: dealId, motivo: "Duplicado" });
    const [{ leadId }] = await db.select().from(deals).where(eq(deals.id, dealId));
    const [otro] = await db.insert(deals).values({ leadId, programId, ownerUserId: dueno(), etapa: "en_gestion" }).returning();
    const [fila] = (await preparar("deshacer_evento", { deal_id: dealId, evento_id: evento(anulado)! })).filas as { detalle: Record<string, unknown> }[];
    expect(fila).toMatchObject({ se_puede_aplicar: false, razon: expect.any(String) });
    expect(fila.detalle.deal_existente_id).toBe(daElId ? otro.id : undefined);
  });

  it("deshacer_evento restaura el pendiente de una llamada fallida", async () => {
    const dealId = await nuevoDeal("agendado");
    const callId = await nuevaLlamada(dealId);
    const actor = { userId: closerId, rol: "closer" as const, operaComoCloser: false };
    await marcarFallida(db, actor, { callId, resultado: "no_show" }, { origen: "app" });
    const resultado = (await eventosDeshacibles(db, actor, dealId)).find((fila) => (
      fila.tabla === "calls" && fila.resumen.some((campo) => campo.campo === "resultado")
    ));
    expect(resultado).toBeDefined();
    await deshacer(dealId, resultado!.id);
    expect((await db.select().from(calls).where(eq(calls.id, callId)))[0].resultado).toBe("agendada");
    expect((await db.select().from(deals).where(eq(deals.id, dealId)))[0].pendiente).toBeNull();
  });

  it.each(["agendado", "ganado_completo", "cierre_perdido"] as const)(
    "marcar_fallida en %s: el pendiente de la vista previa es el que queda en la base",
    async (etapa) => {
      const dealId = await nuevoDeal(etapa);
      const callId = await nuevaLlamada(dealId);
      const previa = await preparar("marcar_fallida", { deal_id: dealId, llamada_id: callId, resultado: "no_show" });
      const [fila] = previa.filas as { se_puede_aplicar: boolean; despues: { pendiente: unknown; etapa: unknown } }[];
      expect(fila.se_puede_aplicar).toBe(true);
      await confirmar(previa.id as string);
      const [deal] = await db.select().from(deals).where(eq(deals.id, dealId));
      expect(fila.despues.pendiente).toBe(deal.pendiente);
      expect(fila.despues.etapa).toBe(deal.etapa);
      if (etapa === "agendado") expect(deal.pendiente).toBe("reagenda");
      else expect(deal.pendiente).not.toBe("reagenda");
    },
  );

  it("marcar_fallida avisa de Calendly solo para una cancelada con cita futura", async () => {
    const dealId = await nuevoDeal("agendado");
    const [llamada] = await db.insert(calls).values({
      dealId,
      programId,
      closerUserId: closerId,
      emailLead: "calendly@retia.co",
      origen: "calendly",
      resultado: "agendada",
      fechaAgenda: new Date("2099-11-13T15:00:00Z"),
      huellaFila: "calendly:FUTURA",
    }).returning();
    const base = { deal_id: dealId, llamada_id: llamada.id };
    expect((await preparar("marcar_fallida", { ...base, resultado: "no_show" }).then((x) => x.filas) as Record<string, unknown>[])[0]).toMatchObject({
      efecto_externo: false,
    });
    expect((await preparar("marcar_fallida", { ...base, resultado: "cancelada" }).then((x) => x.filas) as Record<string, unknown>[])[0]).toMatchObject({
      efecto_externo: true,
      aviso: "También cancelará la cita en Calendly, y deshacer no la restaura.",
    });
  });

  // Falla si marcar con el resultado que la llamada ya tiene se ofrece como un cambio aplicable.
  it("marcar_fallida con el resultado que la llamada ya tiene dice que no cambia nada", async () => {
    const dealId = await nuevoDeal("agendado");
    const [llamada] = await db.insert(calls).values({
      dealId, programId, closerUserId: closerId, emailLead: "ya-cancelada@retia.co", origen: "calendly",
      resultado: "cancelada", fechaAgenda: new Date("2026-01-13T15:00:00Z"), huellaFila: "calendly:YA_CANCELADA",
    }).returning();
    const fila = (await preparar("marcar_fallida", { deal_id: dealId, llamada_id: llamada.id, resultado: "cancelada" }).then((x) => x.filas) as Record<string, unknown>[])[0];
    expect(fila).toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("no cambia nada") });
  });

  it("Calendly falla después del commit: conserva la fallida, avisa y deja nota", async () => {
    await sembrarIntegracion(db, programId, "calendly", { token: "token", claveFirma: "clave" });
    const dealId = await nuevoDeal("agendado");
    const [llamada] = await db.insert(calls).values({
      dealId,
      programId,
      closerUserId: closerId,
      emailLead: "falla-calendly@retia.co",
      origen: "calendly",
      resultado: "agendada",
      fechaAgenda: new Date("2099-11-13T15:00:00Z"),
      huellaFila: "calendly:FALLA",
    }).returning();
    const fetch = vi.fn().mockRejectedValue(new Error("Calendly no responde"));
    vi.stubGlobal("fetch", fetch);
    const resultado = await aplicar("marcar_fallida", {
      deal_id: dealId,
      llamada_id: llamada.id,
      resultado: "cancelada",
    });
    expect(resultado.filas).toEqual([expect.objectContaining({
      estado: "aplicada",
      evento_id: null,
      aviso: "La cita en Calendly no se pudo cancelar; quedó pendiente y el deal tiene una nota para reintentar.",
    })]);
    expect((await db.select().from(calls).where(eq(calls.id, llamada.id)))[0].resultado).toBe("cancelada");
    expect(await db.select().from(dealActividades).where(eq(dealActividades.dealId, dealId))).toEqual([
      expect.objectContaining({ nota: "La cita anterior de Calendly no se pudo cancelar. Reintenta la cancelación." }),
    ]);
  });

  it("un rechazo dentro de la transacción no llama Calendly", async () => {
    const dealId = await nuevoDeal("agendado");
    const [llamada] = await db.insert(calls).values({
      dealId,
      programId,
      closerUserId: closerId,
      emailLead: "rechazo@retia.co",
      origen: "calendly",
      resultado: "agendada",
      fechaAgenda: new Date("2099-11-13T15:00:00Z"),
      huellaFila: "calendly:RECHAZO",
    }).returning();
    const previa = await preparar("marcar_fallida", {
      deal_id: dealId,
      llamada_id: llamada.id,
      resultado: "cancelada",
    });
    await db.update(calls).set({ linkGrain: "https://grain.com/cambio" }).where(eq(calls.id, llamada.id));
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect((await confirmar(previa.id as string)).filas).toEqual([expect.objectContaining({ estado: "rechazada" })]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("pegar_grain no agenda la lectura de Grain si la fila falla antes del commit", async () => {
    const dealId = await nuevoDeal();
    const callId = await nuevaLlamada(dealId);
    const previa = await preparar("pegar_grain", { deal_id: dealId, llamada_id: callId, link_grain: "https://grain.com/share/rollback" });
    const original = pegarGrainMcp.aplicar.bind(pegarGrainMcp);
    const espia = vi.spyOn(pegarGrainMcp, "aplicar").mockImplementationOnce(async (...args) => {
      await original(...args);
      throw new ErrorDeApp("Falla simulada antes del commit.", 500);
    });
    try {
      const resultado = await confirmar(previa.id as string);
      expect(resultado.filas).toEqual([expect.objectContaining({ estado: "rechazada" })]);
    } finally {
      espia.mockRestore();
    }
    expect(grain.programarLectura).not.toHaveBeenCalled();
    expect((await db.select().from(calls).where(eq(calls.id, callId)))[0].linkGrain).toBeNull();
  });

  it("asignar_llamada_suelta avisa solo cuando reemplaza una cita", async () => {
    await db.update(miembrosPrograma).set({ calendlyEmail: "host@calendly.co" })
      .where(eq(miembrosPrograma.userId, closerId));
    const dealId = await nuevoDeal("contactado");
    const correoDelLead = await correoDeLead(dealId);
    const crearSuelta = async (huella: string) => (await db.insert(calls).values({
      programId,
      closerUserId: closerId,
      calendlyHostEmail: "host@calendly.co",
      emailLead: correoDelLead,
      origen: "calendly",
      resultado: "agendada",
      fechaAgenda: new Date("2099-11-14T15:00:00Z"),
      huellaFila: `calendly:${huella}`,
    }).returning())[0];
    const sinReemplazo = await crearSuelta("SIN-REEMPLAZO");
    const antesDeLaCita = await preparar("asignar_llamada_suelta", {
      deal_id: dealId,
      llamada_id: sinReemplazo.id,
    });
    expect((antesDeLaCita.filas as Record<string, unknown>[])[0]).toMatchObject({ efecto_externo: false });

    await db.insert(calls).values({
      dealId,
      programId,
      closerUserId: closerId,
      emailLead: "vieja@retia.co",
      origen: "calendly",
      resultado: "agendada",
      fechaAgenda: new Date("2099-11-13T15:00:00Z"),
      huellaFila: "calendly:VIEJA",
    });
    // Esa cita entró después de la vista previa: aplicarla la cancelaría sin que nadie lo hubiera leído.
    expect((await confirmar(antesDeLaCita.id as string)).filas).toEqual([expect.objectContaining({ estado: "rechazada", razon: "El deal cambió desde la vista previa." })]);

    const conReemplazo = await crearSuelta("CON-REEMPLAZO");
    const previa = await preparar("asignar_llamada_suelta", {
      deal_id: dealId,
      llamada_id: conReemplazo.id,
    });
    expect((previa.filas as Record<string, unknown>[])[0]).toMatchObject({
      efecto_externo: true,
      aviso: "También cancelará la cita en Calendly, y deshacer no la restaura.",
    });
    expect(previa.texto_para_la_persona).toContain("se cancela la cita del 13 nov 2099");
  });

  // Falla si colgar una llamada le cambia el dueño al deal sin decirlo, si calla qué SKU vende, o si la respuesta no trae con qué deshacerlo.
  it("asignar_llamada_suelta dice quién queda de dueño y qué SKU vende, y el evento que devuelve la vuelve a dejar suelta", async () => {
    const dealId = await nuevoDeal("contactado", programId, null);
    await lineaConCupoDePrueba(db, dealId);
    const [suelta] = await db.insert(calls).values({
      programId, closerUserId: closerId, calendlyHostEmail: "ola2@calendly.co", emailLead: "suelta@retia.co", origen: "calendly",
      resultado: "agendada", fechaAgenda: new Date("2099-11-14T15:00:00Z"), huellaFila: "calendly:SIN-DUENO",
    }).returning();
    const previa = await preparar("asignar_llamada_suelta", { deal_id: dealId, llamada_id: suelta.id });
    expect(previa.texto_para_la_persona).toContain("dueño: sin dueño → Closer ola 2; SKU: ola_2_programa_virtual_o2 por USD 1.000,00");
    const eventoId = evento(await confirmar(previa.id as string));
    expect((await deshacer(dealId, eventoId!)).filas).toEqual([expect.objectContaining({ estado: "aplicada" })]);
    expect((await db.select().from(calls).where(eq(calls.id, suelta.id)))[0].dealId).toBeNull();
  });

  // Falla si la persona no sabe que el dueño anterior queda de setter, o si cree que deshacer se lo quita.
  it("asignar_llamada_suelta nombra al setter que deja en la llamada y avisa que deshacer no lo quita", async () => {
    const dealId = await nuevoDeal("contactado", programId, otroCloserId);
    await db.insert(dealActividades).values({ dealId, tipo: "contacto", canal: "whatsapp", userId: otroCloserId });
    const [suelta] = await db.insert(calls).values({
      programId, closerUserId: closerId, calendlyHostEmail: "ola2@calendly.co", emailLead: "setter@retia.co", origen: "calendly",
      resultado: "agendada", fechaAgenda: new Date("2099-11-14T15:00:00Z"), huellaFila: "calendly:CON-SETTER",
    }).returning();
    const [{ id: userId }] = await db.insert(users).values({ email: "admin-ola2@retia.co", nombre: "Admin", rol: "developer" }).returning();
    const { valor: deAdmin } = await emitirTokenPersonal(db, { userId, actorId: userId, nombre: "Admin", scope: "escritura" });
    const pedir = async (name: string, argumentos: Record<string, unknown>) => contenido(await post("tools/call", { name, arguments: argumentos }, deAdmin))!;

    const previa = await pedir("preparar_accion", { programa: "ola-2", accion: "asignar_llamada_suelta", argumentos: { deal_id: dealId, llamada_id: suelta.id } });
    expect(previa.texto_para_la_persona).toContain("setter de la llamada: Otro closer");
    expect(previa.texto_para_la_persona).toContain("Otro closer sigue como setter de la llamada");
    const evento_id = evento(await pedir("confirmar_cambio", { id: previa.id }));
    const vuelta = await pedir("preparar_accion", { programa: "ola-2", accion: "deshacer_evento", argumentos: { deal_id: dealId, evento_id } });
    await pedir("confirmar_cambio", { id: vuelta.id });
    expect((await db.select().from(calls).where(eq(calls.id, suelta.id)))[0]).toMatchObject({ dealId: null, setterUserId: otroCloserId });
  });

  // Falla si con un deal propio y el id de una llamada o un abono de otro, la vista previa rechaza pero muestra lo ajeno.
  it("un deal propio no sirve para ver la grabación, el abono, el deal ni la cita de otro closer", async () => {
    const deal_id = await nuevoDeal();
    const ajeno = await nuevoDeal("atendido", programId, otroCloserId);
    const deOtroCloser = { programId, closerUserId: otroCloserId, calendlyHostEmail: "otro-ola2@calendly.co", emailLead: "ajena@retia.co", origen: "calendly", fechaAgenda: new Date("2099-11-14T15:00:00Z") };
    const [llamada, suelta] = await db.insert(calls).values([
      { ...deOtroCloser, dealId: ajeno, resultado: "show", linkGrain: "https://grain.com/share/ajena", huellaFila: "calendly:AJENA" },
      { ...deOtroCloser, resultado: "agendada", huellaFila: "calendly:SUELTA-AJENA" },
    ]).returning();
    const [abono] = await abonoDePrueba(db, { dealId: ajeno, programId, fecha: "2026-11-13", monto: "321.45", moneda: "USD", lineaSinClasificar: true, plataformaId, registradoPorUserId: otroCloserId });
    for (const [accion, argumentos] of [
      ["pegar_grain", { llamada_id: llamada.id, link_grain: "https://grain.com/share/propia" }],
      ["anular_abono", { abono_id: abono.id, motivo: "Duplicado" }],
      ["asignar_llamada_suelta", { llamada_id: llamada.id }],
      ["asignar_llamada_suelta", { llamada_id: suelta.id }],
    ] as const) {
      const previa = await preparar(accion, { deal_id, ...argumentos });
      expect(previa.filas, accion).toEqual([expect.objectContaining({ se_puede_aplicar: false })]);
      expect(JSON.stringify(previa), accion).not.toMatch(new RegExp(`share/ajena|321[.,]45|2099|${ajeno}`));
    }
  });

  // Falla si el registro le dice a la IA que una columna la cambian menos acciones de las que la cambian: respondería que no se puede o usaría otra.
  it.each(CASOS_OLA_2)("$accion está en cada columna de deal, llamada o abono que cambia", async ({ accion, crear }) => {
    await aplicar(accion, (await crear("normal")).argumentos);
    const cambios = await db.select().from(changeLog).where(and(eq(changeLog.origen, "mcp"), inArray(changeLog.tabla, ["deals", "calls", "abonos"])));
    expect(cambios.length).toBeGreaterThan(0);
    for (const { tabla, campo } of cambios) {
      const nombre = campo.replace(/[A-Z]/g, (letra) => `_${letra.toLowerCase()}`);
      const acciones = tablaClasificada(tabla)?.columnas.find((columna) => columna.nombre === nombre)?.acciones;
      if (acciones) expect(acciones, `${tabla}.${nombre}`).toContain(accion);
    }
  });

  it.each(CASOS_OLA_2)(
    "$accion protege programa y dueño (el scope de lectura y ver como los prueba mcp-acciones)",
    async ({ accion, crear }) => {
      const fetchCalendly = vi.fn().mockRejectedValue(new Error("Calendly no debe ejecutarse"));
      vi.stubGlobal("fetch", fetchCalendly);

      const ajeno = await crear("otro_programa");
      const ajenoAntes = await ajeno.snapshot();
      const previaAjena = await preparar(accion, ajeno.argumentos);
      expect(previaAjena.filas).toEqual([expect.objectContaining({
        se_puede_aplicar: false,
        razon: "No existe el deal.",
      })]);
      const forjada = await post("tools/call", {
        name: "preparar_accion",
        arguments: {
          programa: "ola-2-otro",
          accion,
          argumentos: ajeno.argumentos,
        },
      });
      expect(texto(forjada)).toContain("No existe ese programa");
      expect(await ajeno.snapshot()).toEqual(ajenoAntes);

      const deOtro = await crear("otro_dueno");
      const deOtroAntes = await deOtro.snapshot();
      const previaDeOtro = await preparar(accion, deOtro.argumentos);
      expect(previaDeOtro.filas).toEqual([expect.objectContaining({
        se_puede_aplicar: false,
        razon: expect.any(String),
      })]);
      const confirmacionDeOtro = await confirmar(previaDeOtro.id as string);
      expect(confirmacionDeOtro.filas).toEqual([expect.objectContaining({
        estado: "rechazada",
      })]);
      expect(await deOtro.snapshot()).toEqual(deOtroAntes);

      expect(fetchCalendly).not.toHaveBeenCalled();
    },
  );
});

describe("avisos de la vista previa de acciones MCP", () => {
  // Falla si registrar_abono, que deja el deal vendido y avisa a Customer Success y a Meta, vuelve a declarar efecto_externo false.
  // También si un abono sobre un deal que ya estaba vendido promete esos avisos otra vez.
  it("el abono que deja el deal vendido por primera vez declara su efecto afuera; el siguiente no", async () => {
    const dealId = await nuevoDeal("compromiso_verbal");
    const pago = { deal_id: dealId, fecha: "2026-11-13", monto: "25", plataforma_id: plataformaId, comprobante_url: "https://example.test/primer-pago" };
    const primera = (await preparar("registrar_abono", pago)).filas as { efecto_externo: boolean; que_hace_afuera?: string }[];
    expect(primera[0].efecto_externo).toBe(true);
    expect(primera[0].que_hace_afuera).toContain("Customer Success");
    await aplicar("registrar_abono", pago);
    const segunda = (await preparar("registrar_abono", { ...pago, monto: "5", comprobante_url: "https://example.test/segundo-pago" })).filas as { efecto_externo: boolean; que_hace_afuera?: string }[];
    expect(segunda[0].efecto_externo).toBe(false);
    expect(segunda[0].que_hace_afuera).toBeUndefined();
  });

  // Falla si colgar una cita de otro correo vuelve a salir sin aviso: la pantalla muestra los dos correos y quien cuelga decide.
  it("asignar_llamada_suelta avisa cuando el correo de la llamada no es el del lead del deal", async () => {
    await db.update(miembrosPrograma).set({ calendlyEmail: "host@calendly.co" }).where(eq(miembrosPrograma.userId, closerId));
    const dealId = await nuevoDeal("contactado");
    const suelta = async (emailLead: string, huella: string) => (await db.insert(calls).values({
      programId, closerUserId: closerId, calendlyHostEmail: "host@calendly.co", emailLead, origen: "calendly", resultado: "agendada",
      fechaAgenda: new Date("2099-11-14T15:00:00Z"), huellaFila: `calendly:${huella}`,
    }).returning())[0];
    const ajena = await suelta("otra-persona@retia.co", "AJENA");
    const filaAjena = ((await preparar("asignar_llamada_suelta", { deal_id: dealId, llamada_id: ajena.id })).filas as { se_puede_aplicar: boolean; aviso?: string }[])[0];
    expect(filaAjena.se_puede_aplicar).toBe(true);
    expect(filaAjena.aviso).toContain("otra-persona@retia.co");
    expect(filaAjena.aviso).toContain(await correoDeLead(dealId));
    const propia = await suelta(await correoDeLead(dealId), "PROPIA");
    expect(((await preparar("asignar_llamada_suelta", { deal_id: dealId, llamada_id: propia.id })).filas as { aviso?: string }[])[0].aviso).toBeUndefined();
  });

  // Falla si pasar a Atendido una cita cancelada vuelve a decir solo «queda como Realizada»: reemplaza el resultado y quien confirma debe saberlo.
  it("mover_etapa a Atendido avisa que reemplaza el resultado de una llamada cancelada o no show", async () => {
    const dealId = await nuevoDeal("agendado");
    await nuevaLlamada(dealId, "cancelada");
    const fila = ((await preparar("mover_etapa", { movimientos: [{ deal_id: dealId, a: "atendido" }] })).filas as { se_puede_aplicar: boolean; detalle: { aviso?: string } }[])[0];
    expect(fila.se_puede_aplicar).toBe(true);
    expect(fila.detalle.aviso).toContain(ETIQUETA_DE_RESULTADO.cancelada);
    const otro = await nuevoDeal("agendado");
    await nuevaLlamada(otro, "agendada");
    const sinPisar = ((await preparar("mover_etapa", { movimientos: [{ deal_id: otro, a: "atendido" }] })).filas as { detalle: { aviso?: string } }[])[0];
    expect(sinPisar.detalle.aviso ?? "").not.toContain("reemplaza");
  });

  // Falla si el comprobante repetido le dice a un closer el nombre de la persona de un deal que no es suyo (decisión 2 del 561: solo que existe, su etapa y su dueño).
  it("el comprobante repetido en el deal de otro closer no nombra al lead, y en uno propio sí", async () => {
    const crear = async (dueno: string, nombre: string, comprobante: string) => {
      const dealId = await nuevoDeal("ganado_parcial", programId, dueno);
      const [{ leadId }] = await db.select({ leadId: deals.leadId }).from(deals).where(eq(deals.id, dealId));
      await db.update(leads).set({ nombre }).where(eq(leads.id, leadId));
      await abonoDePrueba(db, { dealId, programId, fecha: "2026-11-01", monto: "10", moneda: "USD", plataformaId, registradoPorUserId: dueno, comprobanteUrl: comprobante });
      return dealId;
    };
    await crear(otroCloserId, "Persona Ajena", "https://example.test/repetido-ajeno");
    await crear(closerId, "Persona Propia", "https://example.test/repetido-propio");
    const mio = await nuevoDeal("compromiso_verbal");
    const pago = { deal_id: mio, fecha: "2026-11-13", monto: "25", plataforma_id: plataformaId };
    const ajeno = ((await preparar("registrar_abono", { ...pago, comprobante_url: "https://example.test/repetido-ajeno" })).filas as { se_puede_aplicar: boolean; razon: string }[])[0];
    expect(ajeno.se_puede_aplicar).toBe(false);
    expect(ajeno.razon).toContain("Otro closer");
    expect(ajeno.razon).not.toContain("Persona Ajena");
    expect(((await preparar("registrar_abono", { ...pago, comprobante_url: "https://example.test/repetido-propio" })).filas as { razon: string }[])[0].razon).toContain("Persona Propia");
  });

  // Falla si un número que la base no guarda (22003) vuelve a responder «Error interno.» en la fila de la vista previa.
  it("un desborde numérico de la base se dice en español en la fila", async () => {
    const dealId = await nuevoDeal("contactado");
    const espia = vi.spyOn(moverEtapaMcp, "revisar").mockRejectedValueOnce(Object.assign(new Error("numeric field overflow"), { code: "22003" }));
    try {
      const fila = ((await preparar("mover_etapa", { movimientos: [{ deal_id: dealId, a: "calificado" }] })).filas as { se_puede_aplicar: boolean; razon: string }[])[0];
      expect(fila.se_puede_aplicar).toBe(false);
      expect(fila.razon).toContain("demasiado grande");
    } finally {
      espia.mockRestore();
    }
  });
});
