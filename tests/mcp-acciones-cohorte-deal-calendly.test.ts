import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { calls, changeLog, dealActividades, deals, leads, miembrosPrograma, motivos, programs, users } from "@/lib/db/schema";
import { huellaDeCita } from "@/lib/calendly/huella";
import { compensandoSiFalla, reservarParaDeal } from "@/lib/deals/agendar-llamada";
import type { Db } from "@/lib/db/tipos";
import { emitirTokenPersonal } from "@/lib/mcp/token";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

// Tanda O3 del 386: próxima cohorte, editar deal y agendar/reagendar. Calendly es el único borde que se simula.
const estado = vi.hoisted(() => ({ db: null as Db | null }));
const calendly = vi.hoisted(() => ({
  eventoParaAgendar: vi.fn(),
  horasDisponibles: vi.fn(),
  horarioDelEvento: vi.fn(),
  reservarCita: vi.fn(),
  cancelarCita: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ get db() { return estado.db; } }));
vi.mock("@/lib/calendly/escritura", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/calendly/escritura")>()),
  eventoParaAgendar: calendly.eventoParaAgendar,
  horasDisponibles: calendly.horasDisponibles,
  horarioDelEvento: calendly.horarioDelEvento,
  reservarCita: calendly.reservarCita,
  cancelarCita: calendly.cancelarCita,
}));

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programaA: string;
let programaB: string;
let closerId: string;
let tokenCloser: string;
let tokenGerente: string;
let cohorteFuturaA: string;
let cohorteFuturaB: string;

const DIA = "2099-03-02";
const HORA = "10:00";
const INSTANTE = new Date(`${DIA}T${HORA}:00-05:00`);

beforeAll(async () => { ({ db, cerrar, vaciar } = await crearBaseReutilizable()); estado.db = db; });
afterAll(async () => { estado.db = null; await cerrar(); });

beforeEach(async () => {
  await vaciar();
  calendly.eventoParaAgendar.mockReset().mockResolvedValue({
    token: "token-de-prueba",
    eventTypeUri: "https://api.calendly.com/event_types/prueba",
    conLocation: false,
    tracking: { codigoDeTracking: null },
    etiqueta: "Round robin de prueba",
  });
  calendly.horasDisponibles.mockReset().mockResolvedValue([INSTANTE]);
  calendly.horarioDelEvento.mockReset().mockResolvedValue(null);
  calendly.reservarCita.mockReset().mockResolvedValue({
    uuidInvitado: "invitado-o3",
    uriEvento: "https://api.calendly.com/scheduled_events/o3",
    fecha: INSTANTE,
    hostEmail: "closer@calendly.co",
    joinUrl: "https://meet.example.com/calendly",
  });
  calendly.cancelarCita.mockReset().mockResolvedValue("cancelada");
  const [a, b] = await db.insert(programs).values([
    { ...PROGRAMA_DE_PRUEBA, slug: "o3-a", nombre: "O3 A" },
    { ...PROGRAMA_DE_PRUEBA, slug: "o3-b", nombre: "O3 B" },
  ]).returning();
  programaA = a.id;
  programaB = b.id;
  const [closer, gerente] = await db.insert(users).values([
    { email: "o3-closer@retia.co", nombre: "Closer O3", rol: "closer", closerId: "Closer O3" },
    { email: "o3-gerente@retia.co", nombre: "Gerente O3", rol: "gerente" },
  ]).returning();
  closerId = closer.id;
  await db.insert(miembrosPrograma).values({ userId: closerId, programId: programaA });
  tokenCloser = (await emitirTokenPersonal(db, { userId: closerId, actorId: closerId, nombre: "O3", scope: "escritura" })).valor;
  tokenGerente = (await emitirTokenPersonal(db, { userId: gerente.id, actorId: gerente.id, nombre: "O3 gerente", scope: "escritura" })).valor;
  const futura = { metaCupos: 10, fechaInicioClases: "2099-02-01", fechaInicioVentas: "2099-01-01", fechaCierreVentas: "2099-12-31" };
  [cohorteFuturaA, cohorteFuturaB] = (await insertarCiclosDePrueba(db, [
    { programId: programaA, codigo: "FA", ...futura },
    { programId: programaB, codigo: "FB", ...futura },
  ])).map((c) => c.id);
});

async function nuevoDeal(programId: string, valores: Partial<typeof deals.$inferInsert> = {}) {
  const [lead] = await db.insert(leads).values({
    programId,
    fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA,
    emailNormalizado: `${crypto.randomUUID()}@retia.co`,
  }).returning();
  return (await db.insert(deals).values({
    programId,
    leadId: lead.id,
    ownerUserId: closerId,
    etapa: "contactado",
    ...valores,
  }).returning())[0];
}

async function post(params: Record<string, unknown>, token: string) {
  const { POST } = await import("@/app/api/mcp/route");
  const respuesta = await POST(new Request("https://crm.retia.test/api/mcp", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: crypto.randomUUID(), method: "tools/call", params }),
  }));
  const bruto = await respuesta.text();
  const linea = bruto.startsWith("event:") ? bruto.split("\n").find((x) => x.startsWith("data: "))?.slice(6) ?? "{}" : bruto;
  return JSON.parse(linea) as { result?: { structuredContent?: Record<string, unknown>; isError?: boolean } };
}

type Fila = { objetivo_id: string; se_puede_aplicar: boolean; razon: string | null; efecto_externo: boolean; aviso?: string };

async function preparar(accion: string, argumentos: Record<string, unknown>, programa = "o3-a", token = tokenCloser) {
  const respuesta = await post({ name: "preparar_accion", arguments: { programa, accion, argumentos } }, token);
  return { error: respuesta.result?.isError === true, previa: respuesta.result?.structuredContent as { id: string; filas: Fila[] } };
}

async function confirmar(id: string) {
  const respuesta = await post({ name: "confirmar_cambio", arguments: { id } }, tokenCloser);
  return respuesta.result!.structuredContent as { filas: Array<{ objetivo_id: string; estado: string; razon: string | null }> };
}

async function origenesDelRastro(tabla: string, registroId: string, campo?: string) {
  const filas = await db.select().from(changeLog)
    .where(and(eq(changeLog.tabla, tabla), eq(changeLog.registroId, registroId)));
  return filas.filter((fila) => !campo || fila.campo === campo).map((fila) => fila.origen);
}

describe("próxima cohorte por el MCP", () => {
  it("un deal de otro programa no se manda a la cohorte de este, ni uno solo ni en lote", async () => {
    // Falla si alguien quita la reja de programa: un closer mandaría estudiantes a una cohorte que no es de su programa.
    // El CHECK deals_esperando_corte_con_texto exige destino o texto cuando el pendiente es proxima_cohorte.
    const esperando = { pendiente: "proxima_cohorte", cohorteDestinoTexto: "Próxima cohorte" } as const;
    const dealA = await nuevoDeal(programaA, esperando);
    const dealB = await nuevoDeal(programaB, esperando);

    // Un deal del programa B dentro del programa A: la reja de programa lo trata como inexistente.
    const lote = await preparar("asignar_proxima_cohorte", { deal_ids: [dealA.id, dealB.id], id_de_la_cohorte: cohorteFuturaA });
    expect(lote.previa.filas.find((f) => f.objetivo_id === dealA.id)).toMatchObject({ se_puede_aplicar: true });
    expect(lote.previa.filas.find((f) => f.objetivo_id === dealB.id)).toMatchObject({ se_puede_aplicar: false, razon: "No existe ese deal" });

    // Un deal de A hacia la cohorte de B: lo rechaza la función compartida, en las dos acciones.
    const haciaB = await preparar("asignar_proxima_cohorte", { deal_ids: [dealA.id], id_de_la_cohorte: cohorteFuturaB });
    expect(haciaB.previa.filas[0]).toMatchObject({
      se_puede_aplicar: false,
      razon: "Todos los deals deben esperar próxima cohorte en este programa.",
    });
    const solo = await preparar("proxima_cohorte", { deal_id: (await nuevoDeal(programaA)).id, id_de_la_cohorte: cohorteFuturaB });
    expect(solo.previa.filas[0]).toMatchObject({ se_puede_aplicar: false, razon: "La cohorte destino no existe o es de otro programa." });

    const resultado = await confirmar(lote.previa.id);
    expect(resultado.filas.find((f) => f.objetivo_id === dealA.id)?.estado).toBe("aplicada");
    expect(resultado.filas.find((f) => f.objetivo_id === dealB.id)?.estado).toBe("rechazada");
    const [afuera] = await db.select().from(deals).where(eq(deals.id, dealB.id));
    expect(afuera.cohorteDestinoId).toBeNull();
    const [adentro] = await db.select().from(deals).where(eq(deals.id, dealA.id));
    expect(adentro.cohorteDestinoId).toBe(cohorteFuturaA);
    // El rastro dice que vino del MCP, no de la app.
    expect(await origenesDelRastro("deals", dealA.id, "cohorteDestinoId")).toEqual(["mcp"]);
  });

  it("dejar a un estudiante esperando una cohorte futura no cambia su etapa", async () => {
    const deal = await nuevoDeal(programaA);
    const { previa } = await preparar("proxima_cohorte", { deal_id: deal.id, id_de_la_cohorte: cohorteFuturaA });
    expect(previa.filas[0]).toMatchObject({ se_puede_aplicar: true });
    expect((await confirmar(previa.id)).filas[0].estado).toBe("aplicada");
    expect((await db.select().from(deals).where(eq(deals.id, deal.id)))[0]).toMatchObject({
      etapa: "contactado",
      pendiente: "proxima_cohorte",
      cohorteDestinoId: cohorteFuturaA,
    });
  });
});

describe("editar_deal por el MCP", () => {
  it("cambia el motivo de pérdida sin tocar la etapa, y la etapa no entra por aquí", async () => {
    // Falla si editar_deal acepta una etapa: la etapa solo la escribe moverEtapa (ADR 0037).
    const [m1, m2] = await db.insert(motivos).values([
      { nombre: "Sin dinero", tipo: "perdida" },
      { nombre: "Sin tiempo", tipo: "perdida" },
    ]).returning();
    const deal = await nuevoDeal(programaA, { etapa: "cierre_perdido", motivoId: m1.id });

    const conEtapa = await preparar("editar_deal", { deal_id: deal.id, etapa: "ganado_completo" });
    expect(conEtapa.error).toBe(true);

    const { previa } = await preparar("editar_deal", { deal_id: deal.id, motivo_id: m2.id });
    expect(previa.filas[0]).toMatchObject({ se_puede_aplicar: true });
    expect((await confirmar(previa.id)).filas[0].estado).toBe("aplicada");
    expect((await db.select().from(deals).where(eq(deals.id, deal.id)))[0]).toMatchObject({
      etapa: "cierre_perdido",
      motivoId: m2.id,
    });
    expect(await origenesDelRastro("deals", deal.id, "motivoId")).toEqual(["mcp"]);
  });
});

describe("agendar y reagendar por el MCP", () => {
  const manual = { modo: "manual", dia: DIA, hora: HORA, link_reunion: "https://meet.example.com/manual" };

  it("una cita manual se registra sin tocar Calendly y un deal con cita agendada no agenda otra", async () => {
    const deal = await nuevoDeal(programaA);
    const { previa } = await preparar("agendar_llamada", { deal_id: deal.id, ...manual });
    expect(previa.filas[0]).toMatchObject({ se_puede_aplicar: true, efecto_externo: false });
    expect((await confirmar(previa.id)).filas[0].estado).toBe("aplicada");

    const [llamada] = await db.select().from(calls).where(eq(calls.dealId, deal.id));
    expect(llamada).toMatchObject({ resultado: "agendada", closerUserId: closerId, origen: "crm" });
    expect(llamada.fechaAgenda?.toISOString()).toBe(INSTANTE.toISOString());
    expect((await db.select().from(deals).where(eq(deals.id, deal.id)))[0].etapa).toBe("agendado");
    expect(await origenesDelRastro("calls", llamada.id)).toContain("mcp");
    expect(calendly.reservarCita).not.toHaveBeenCalled();

    const segunda = await preparar("agendar_llamada", { deal_id: deal.id, ...manual });
    expect(segunda.previa.filas[0]).toMatchObject({ se_puede_aplicar: false, razon: "El deal ya tiene una cita agendada." });
  });

  it("la vista previa de Calendly no reserva nada y confirmar reserva una sola vez", async () => {
    // Falla si preparar_accion reserva en Calendly: una vista previa nunca debe crear citas reales.
    const deal = await nuevoDeal(programaA);
    const { previa } = await preparar("agendar_llamada", { deal_id: deal.id, modo: "calendly", dia: DIA, hora: HORA });
    expect(previa.filas[0]).toMatchObject({ se_puede_aplicar: true, efecto_externo: true });
    expect(previa.filas[0].aviso).toContain("Round robin de prueba");
    expect(previa.filas[0].aviso).toContain("hora de Bogotá");
    expect(calendly.reservarCita).not.toHaveBeenCalled();

    expect((await confirmar(previa.id)).filas[0].estado).toBe("aplicada");
    expect(calendly.reservarCita).toHaveBeenCalledTimes(1);
    expect(calendly.reservarCita.mock.calls[0][1]).toMatchObject({ startTime: INSTANTE });
    expect(calendly.cancelarCita).not.toHaveBeenCalled();
    const [llamada] = await db.select().from(calls).where(eq(calls.dealId, deal.id));
    expect(llamada).toMatchObject({ resultado: "agendada", origen: "calendly", calendlyHostEmail: "closer@calendly.co" });
  });

  it("una hora que Calendly ya no tiene libre no se puede aplicar", async () => {
    calendly.horasDisponibles.mockResolvedValue([]);
    const deal = await nuevoDeal(programaA);
    const { previa } = await preparar("agendar_llamada", { deal_id: deal.id, modo: "calendly", dia: DIA, hora: HORA });
    expect(previa.filas[0]).toMatchObject({ se_puede_aplicar: false });
    expect(previa.filas[0].razon).toContain("no está libre en Calendly");
    expect(calendly.reservarCita).not.toHaveBeenCalled();
  });

  it("un gerente que no opera como closer no agenda: registrar una llamada es trabajar el lead", async () => {
    const deal = await nuevoDeal(programaA);
    const { error } = await preparar("agendar_llamada", { deal_id: deal.id, ...manual }, "o3-a", tokenGerente);
    expect(error).toBe(true);
    expect(await db.select().from(calls).where(eq(calls.dealId, deal.id))).toHaveLength(0);
  });

  it("horas_disponibles lee la agenda del deal para quien trabaja leads, y un deal ajeno o un gerente sin operar como closer no la consultan", async () => {
    const deal = await nuevoDeal(programaA);
    const ajeno = await nuevoDeal(programaB);
    const horas = await post({ name: "horas_disponibles", arguments: { id_del_deal: deal.id, desde: DIA } }, tokenCloser);
    expect(horas.result?.structuredContent).toMatchObject({
      id_del_deal: deal.id, desde: DIA, hasta: "2099-03-08", total: 1, horas: [{ dia: DIA, hora: HORA }], horario_semanal: null,
    });
    expect(calendly.horasDisponibles).toHaveBeenCalledTimes(1);
    calendly.horasDisponibles.mockClear();

    expect((await post({ name: "horas_disponibles", arguments: { id_del_deal: ajeno.id, desde: DIA } }, tokenCloser)).result?.isError).toBe(true);
    // Al gerente la herramienta ni se le registra: el servidor responde error de protocolo, sin resultado.
    expect((await post({ name: "horas_disponibles", arguments: { id_del_deal: deal.id, desde: DIA } }, tokenGerente)).result?.structuredContent).toBeUndefined();
    expect(calendly.horasDisponibles).not.toHaveBeenCalled();
  });

  it("reagendar cierra la cita vieja como reagendada y crea la nueva", async () => {
    const deal = await nuevoDeal(programaA, { etapa: "agendado" });
    const [vieja] = await db.insert(calls).values({
      dealId: deal.id,
      programId: programaA,
      closerUserId: closerId,
      emailLead: "reagenda@retia.co",
      origen: "crm",
      resultado: "agendada",
      fechaAgenda: new Date("2099-02-01T15:00:00Z"),
    }).returning();
    const { previa } = await preparar("reagendar_llamada", { deal_id: deal.id, llamada_id: vieja.id, ...manual });
    expect(previa.filas[0]).toMatchObject({ se_puede_aplicar: true });
    expect((await confirmar(previa.id)).filas[0].estado).toBe("aplicada");

    const filas = await db.select().from(calls).where(eq(calls.dealId, deal.id));
    expect(filas.find((f) => f.id === vieja.id)?.resultado).toBe("reagendada");
    const nueva = filas.find((f) => f.id !== vieja.id);
    expect(nueva).toMatchObject({ resultado: "agendada", closerUserId: closerId });
    expect(nueva?.fechaAgenda?.toISOString()).toBe(INSTANTE.toISOString());
    expect(await origenesDelRastro("calls", nueva!.id)).toContain("mcp");
  });
});

describe("una reserva de Calendly que el CRM no guarda (ticket 530)", () => {
  // Una fecha inválida hace fallar la escritura DENTRO de la transacción, después de reservar: es el caso del
  // tope de tiempo o de un error de base, que no se simulan.
  async function confirmarConEscrituraQueFalla(dealId: string) {
    calendly.reservarCita.mockResolvedValue({
      uuidInvitado: "invitado-530",
      uriEvento: "https://api.calendly.com/scheduled_events/530",
      fecha: new Date(Number.NaN),
      hostEmail: null,
      joinUrl: null,
    });
    const { previa } = await preparar("agendar_llamada", { deal_id: dealId, modo: "calendly", dia: DIA, hora: HORA });
    return post({ name: "confirmar_cambio", arguments: { id: previa.id } }, tokenCloser);
  }

  const notasDelDeal = async (dealId: string) =>
    (await db.select().from(dealActividades).where(and(eq(dealActividades.dealId, dealId), eq(dealActividades.tipo, "nota"))))
      .map((fila) => fila.nota ?? "");

  it("si la transacción falla después de reservar, la reserva se cancela una vez", async () => {
    // Falla si confirmar_cambio deja de correr la compensación: el lead queda invitado a una llamada que el CRM no tiene.
    const deal = await nuevoDeal(programaA);
    await confirmarConEscrituraQueFalla(deal.id);

    expect(calendly.reservarCita).toHaveBeenCalledTimes(1);
    expect(calendly.cancelarCita).toHaveBeenCalledTimes(1);
    expect(calendly.cancelarCita.mock.calls[0].slice(0, 3)).toEqual([
      "token-de-prueba",
      "https://api.calendly.com/scheduled_events/530",
      "No se pudo registrar la cita",
    ]);
    expect(await db.select().from(calls).where(eq(calls.dealId, deal.id))).toHaveLength(0);
    expect(await notasDelDeal(deal.id)).toEqual([]);
  });

  it("si la cancelación también falla, el deal queda con una nota que sobrevive al rollback, y sale el error original", async () => {
    // Falla si el rastro se escribe con la transacción fallida (se pierde en el rollback) o no se escribe: nadie vería
    // la cita huérfana. Y falla si la compensación tapa el error de la escritura.
    calendly.cancelarCita.mockRejectedValue(new Error("Calendly no responde"));
    const deal = await nuevoDeal(programaA);
    const original = new Error("la transacción no alcanzó a confirmar");
    await expect(compensandoSiFalla(db, (alFallar) => db.transaction(async (tx) => {
      await reservarParaDeal(tx, deal.id, INSTANTE, { alFallar });
      throw original;
    }))).rejects.toBe(original);

    expect(calendly.cancelarCita).toHaveBeenCalledTimes(1);
    const notas = await notasDelDeal(deal.id);
    expect(notas).toHaveLength(1);
    expect(notas[0]).toContain("no se pudo cancelar");
  });

  it("una escritura que falla después de guardar la cita no la cancela", async () => {
    // Falla si la compensación no mira si el CRM ya guardó la cita (error después del commit, o el webhook ya la colgó):
    // cancelaría la cita real del lead.
    const deal = await nuevoDeal(programaA);
    const original = new Error("la escritura respondió error después del commit");
    await expect(compensandoSiFalla(db, async (alFallar) => {
      const cita = await reservarParaDeal(db, deal.id, INSTANTE, { alFallar });
      await db.insert(calls).values({
        dealId: deal.id,
        programId: programaA,
        origen: "calendly",
        resultado: "agendada",
        fechaAgenda: cita.fecha,
        huellaFila: huellaDeCita(cita.uuidInvitado),
      });
      throw original;
    })).rejects.toBe(original);
    expect(calendly.cancelarCita).not.toHaveBeenCalled();
  });
});
