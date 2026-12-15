import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { calls, changeLog, dealActividades, dealLineas, deals, leads, mcpVistasPrevias, miembrosPrograma, motivos, programs, users } from "@/lib/db/schema";
import { huellaDeCita } from "@/lib/calendly/huella";
import { avisandoReservaSinRegistrar, ReservaSinRegistrar, reservarParaDeal } from "@/lib/deals/agendar-llamada";
import { fechaHoraEnBogota } from "@/lib/format";
import type { Db } from "@/lib/db/tipos";
import { emitirTokenPersonal } from "@/lib/mcp/token";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { lineaConCupoDePrueba } from "./helpers/catalogo-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";

// Tanda O3 del 386: editar deal y agendar/reagendar. Calendly es el único borde que se simula.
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
  // Como el real, avisa apenas Calendly acepta la reserva.
  calendly.reservarCita.mockReset().mockImplementation(async (_token: string, datos: { alAceptar?: (uuid: string | null) => void }) => {
    datos.alAceptar?.(null);
    datos.alAceptar?.("invitado-o3");
    return {
      uuidInvitado: "invitado-o3",
      uriEvento: "https://api.calendly.com/scheduled_events/o3",
      fecha: INSTANTE,
      hostEmail: "closer@calendly.co",
      joinUrl: "https://meet.example.com/calendly",
    };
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

  // Falla si la huella no mira lo que esta acción cambia: se aplicaría sobre un descuento o un motivo que la persona no leyó.
  it.each(["descuento", "motivo"])("rechaza si el %s cambió en la app después de la vista previa", async (que) => {
    const [m1, m2, m3] = await db.insert(motivos).values(["Sin dinero", "Sin tiempo", "No responde"].map((nombre) => ({ nombre, tipo: "perdida" as const }))).returning();
    const deal = await nuevoDeal(programaA, { etapa: "cierre_perdido", motivoId: m1.id });
    await lineaConCupoDePrueba(db, deal.id);
    const { previa } = await preparar("editar_deal", { deal_id: deal.id, motivo_id: m2.id });
    expect(previa.filas[0]).toMatchObject({ se_puede_aplicar: true });
    if (que === "motivo") await db.update(deals).set({ motivoId: m3.id }).where(eq(deals.id, deal.id));
    else await db.update(dealLineas).set({ valorVendidoUsd: "900" }).where(eq(dealLineas.dealId, deal.id));
    expect((await confirmar(previa.id)).filas).toEqual([expect.objectContaining({ estado: "rechazada", razon: "El deal cambió desde la vista previa." })]);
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
    expect(segunda.previa.filas[0]).toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("El deal ya tiene una cita agendada") });
  });

  // Falla si una cita vieja sin resultado bloquea con el mensaje genérico, sin decir que está vencida ni qué hacer.
  it("una cita agendada que ya pasó sin resultado se nombra como vencida", async () => {
    const deal = await nuevoDeal(programaA);
    await db.insert(calls).values({ dealId: deal.id, programId: programaA, closerUserId: closerId, emailLead: "vencida@retia.co", origen: "crm", resultado: "agendada", fechaAgenda: new Date("2020-01-01T15:00:00Z") });
    const { previa } = await preparar("agendar_llamada", { deal_id: deal.id, ...manual });
    expect(previa.filas[0]).toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("ya pasó sin resultado") });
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
    const [llamada] = await db.select().from(calls).where(eq(calls.dealId, deal.id));
    expect(llamada).toMatchObject({ resultado: "agendada", origen: "calendly", calendlyHostEmail: "closer@calendly.co" });
  });

  // Falla si, cuando el proceso murió entre la reserva y el COMMIT, repetir la confirmación manda a prepararla de nuevo sin más: quedarían dos citas.
  it("una confirmación cortada pide revisar si la cita existe antes de agendar otra, solo si iba a reservar", async () => {
    for (const [hora, pideRevisar] of [[{ modo: "calendly", dia: DIA, hora: HORA }, true], [manual, false]] as const) {
      const { previa } = await preparar("agendar_llamada", { deal_id: (await nuevoDeal(programaA)).id, ...hora });
      await db.update(mcpVistasPrevias).set({ confirmadaEn: new Date(Date.now() - 2 * 60_000) }).where(eq(mcpVistasPrevias.id, previa.id));
      const [fila] = (await confirmar(previa.id)).filas;
      expect(fila.estado).toBe("rechazada");
      expect(/Calendly/.test(fila.razon ?? ""), hora.modo).toBe(pideRevisar);
    }
  });

  it("una hora que Calendly ya no tiene libre no se puede aplicar", async () => {
    calendly.horasDisponibles.mockResolvedValue([]);
    const deal = await nuevoDeal(programaA);
    const { previa } = await preparar("agendar_llamada", { deal_id: deal.id, modo: "calendly", dia: DIA, hora: HORA });
    expect(previa.filas[0]).toMatchObject({ se_puede_aplicar: false });
    expect(previa.filas[0].razon).toContain("no está libre en Calendly");
    // Falla si la razón no manda a mirar las horas libres del deal.
    expect(previa.filas[0].razon).toContain("horas_disponibles");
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
    // El deal de otro closer del mismo programa responde como uno que no existe, sin leer Calendly: su error nombraba al dueño.
    const [otroCloser] = await db.insert(users).values({ email: "o3-otro-closer@retia.co", nombre: "Otro Closer O3", rol: "closer", closerId: "Otro Closer O3" }).returning();
    const deOtro = await nuevoDeal(programaA, { ownerUserId: otroCloser.id });
    const respuesta = await post({ name: "horas_disponibles", arguments: { id_del_deal: deOtro.id, desde: DIA } }, tokenCloser);
    expect(respuesta.result?.isError).toBe(true);
    expect(JSON.stringify(respuesta.result)).toContain("No existe el deal.");
    expect(JSON.stringify(respuesta.result)).not.toContain("Otro Closer O3");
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

describe("una reserva de Calendly que el CRM no alcanza a registrar (ticket 530)", () => {
  // Calendly acepta la reserva y devuelve una fecha inválida: la escritura del CRM falla DENTRO de la transacción,
  // después de reservar, con un error que no es de negocio. Es el caso del tope de tiempo o de un error de base.
  async function confirmarConEscrituraQueFalla(dealId: string) {
    calendly.reservarCita.mockImplementation(async (_token: string, datos: { alAceptar?: (uuid: string | null) => void }) => {
      datos.alAceptar?.(null);
      datos.alAceptar?.("invitado-530");
      return {
        uuidInvitado: "invitado-530",
        uriEvento: "https://api.calendly.com/scheduled_events/530",
        fecha: new Date(Number.NaN),
        hostEmail: null,
        joinUrl: null,
      };
    });
    const { previa } = await preparar("agendar_llamada", { deal_id: dealId, modo: "calendly", dia: DIA, hora: HORA });
    return (await post({ name: "confirmar_cambio", arguments: { id: previa.id } }, tokenCloser)).result!.structuredContent as {
      filas: Array<{ estado: string; aviso: string | null }>;
    };
  }

  it("la reserva no se cancela, la fila avisa que la cita sí quedó y el deal queda con una nota", async () => {
    // Falla si confirmar_cambio cancela la reserva (el lead recibe confirmación y cancelación), si responde un error
    // genérico en vez de decir que la cita quedó (la persona la vuelve a agendar), o si no deja la nota durable.
    const deal = await nuevoDeal(programaA);
    const confirmado = await confirmarConEscrituraQueFalla(deal.id);

    expect(confirmado.filas[0].estado).toBe("rechazada");
    expect(confirmado.filas[0].aviso).toContain("sí quedó reservada en Calendly");
    expect(confirmado.filas[0].aviso).toContain("no la vuelvas a agendar");
    expect(confirmado.filas[0].aviso).toContain(fechaHoraEnBogota(INSTANTE));
    expect(calendly.cancelarCita).not.toHaveBeenCalled();
    expect(await db.select().from(calls).where(eq(calls.dealId, deal.id))).toHaveLength(0);
    const notas = await db.select().from(dealActividades)
      .where(and(eq(dealActividades.dealId, deal.id), eq(dealActividades.tipo, "nota")));
    expect(notas).toHaveLength(1);
    expect(notas[0].nota).toContain("quedó reservada");
  });

  // Falla si un choque (40P01) al reservar en Calendly dice «prepáralo de nuevo» sin más: la cita pudo quedar y se agenda doble.
  it("un choque con otro cambio al reservar pide revisar la cita antes de preparar otra", async () => {
    const deal = await nuevoDeal(programaA);
    const { previa } = await preparar("agendar_llamada", { deal_id: deal.id, modo: "calendly", dia: DIA, hora: HORA });
    calendly.reservarCita.mockRejectedValueOnce(Object.assign(new Error("deadlock detected"), { code: "40P01" }));
    const { filas } = await confirmar(previa.id) as unknown as { filas: { estado: string; razon: string }[] };
    expect(filas[0]).toMatchObject({ estado: "rechazada", razon: expect.stringContaining("Revisa primero si existe") });
  });

  const notasDe = async (dealId: string) =>
    (await db.select().from(dealActividades).where(and(eq(dealActividades.dealId, dealId), eq(dealActividades.tipo, "nota"))))
      .map((fila) => fila.nota ?? "");

  it("si el webhook ya registró la reserva en el deal, sale el error original y no queda nota", async () => {
    // Falla si la verificación deja de mirar la huella: diría que el CRM no la registró, con una nota falsa en el deal.
    const deal = await nuevoDeal(programaA);
    const original = new Error("la escritura falló después de que llegó el webhook");
    await expect(avisandoReservaSinRegistrar(db, async (anotarReserva) => {
      await reservarParaDeal(db, deal.id, INSTANTE, { anotarReserva });
      // El webhook colgó la cita del deal mientras la escritura del CRM fallaba.
      await db.insert(calls).values({
        dealId: deal.id,
        programId: programaA,
        origen: "calendly",
        resultado: "agendada",
        fechaAgenda: INSTANTE,
        huellaFila: huellaDeCita("invitado-o3"),
      });
      throw original;
    })).rejects.toBe(original);
    expect(await notasDe(deal.id)).toEqual([]);
  });

  it.each([
    ["con la huella del invitado", false],
    ["con el cuerpo de Calendly ilegible (sin huella)", true],
  ])("al reagendar a la misma hora, %s, la cita vieja no cuenta como registrada y la nota dice que sigue activa", async (_caso, sinHuella) => {
    // Falla si la verificación vuelve a ser por fecha: la cita vieja, agendada a esa hora, daría un falso «ya está»
    // y la persona vería un error genérico. Y falla si la nota no avisa que la cita anterior sigue activa en Calendly.
    // Sin huella (Calendly respondió 2xx y el cuerpo no se pudo leer) la fecha es lo único que queda: en una reagenda
    // no sirve, porque la cita vieja ocupa esa misma hora (revisión de Codex del 9-dic).
    if (sinHuella) {
      calendly.reservarCita.mockImplementation(async (_token: string, datos: { alAceptar?: (uuid: string | null) => void }) => {
        datos.alAceptar?.(null);
        throw new Error("Calendly respondió 2xx con un cuerpo ilegible");
      });
    }
    const deal = await nuevoDeal(programaA, { etapa: "agendado" });
    await db.insert(calls).values({
      dealId: deal.id,
      programId: programaA,
      closerUserId: closerId,
      origen: "crm",
      resultado: "agendada",
      fechaAgenda: INSTANTE,
    });
    await expect(avisandoReservaSinRegistrar(db, async (anotarReserva) => {
      await reservarParaDeal(db, deal.id, INSTANTE, { anotarReserva, reagenda: true });
      throw new Error("la transacción del reagendamiento no confirmó");
    })).rejects.toBeInstanceOf(ReservaSinRegistrar);
    const notas = await notasDe(deal.id);
    expect(notas).toHaveLength(1);
    expect(notas[0]).toContain("La cita anterior sigue activa en Calendly");
  });
});
