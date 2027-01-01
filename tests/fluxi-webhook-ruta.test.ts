import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { calls, dealActividades, deals, entregasWebhook, leads, miembrosPrograma, programs, sobresCrudos, sources, submissions, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { citaElegida } from "@/lib/deals/agendar-llamada";
import { corregirResultado, marcarFallidaSinCalendly, reagendarLlamadaSinCalendly } from "@/lib/deals/llamadas";
import { abrirDeal } from "@/lib/deals/mover-etapa";
import { listar as listarCitas } from "@/lib/queries/hechos/cita";
import { llamadasSueltasDelPrograma } from "@/lib/queries/inbox";
import { reprocesarSobre } from "@/lib/ingesta/procesar-sobre";
import { entregasHuerfanas } from "@/lib/queries/entregas-webhook";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

/** La ruta de Fluxi con avisos firmados. Con base porque lo que protege son los índices únicos y la transacción de cada aviso. */

const holder: { db: Db | null } = { db: null };
vi.mock("@/lib/db", () => ({ get db() { return holder.db; } }));

const SECRETO = "secreto-de-fluxi";
let db: Db;
let vaciar: () => Promise<void>;
let cerrar: () => Promise<void>;
const anterior = process.env.FLUXI_WEBHOOK_SECRET;

beforeAll(async () => { ({ db, vaciar, cerrar } = await crearBaseReutilizable()); });
beforeEach(async () => {
  await vaciar();
  holder.db = db;
  process.env.FLUXI_WEBHOOK_SECRET = SECRETO;
});
afterAll(async () => {
  if (anterior === undefined) delete process.env.FLUXI_WEBHOOK_SECRET;
  else process.env.FLUXI_WEBHOOK_SECRET = anterior;
  holder.db = null;
  await cerrar();
});

const REGLA = "regla-de-prueba";

const aviso = (extra: Record<string, unknown> = {}) => ({
  event: "lead.qualified", event_id: "evt_1", version: 1, test: false, occurred_at: "2026-12-30T15:00:00Z",
  account_id: "cuenta", contact: { email: "ana@correo.test" },
  data: { conversation_id: 55, summary: "Quiere empezar en enero.", rule_key: REGLA }, ...extra,
});

/** De hace dos días: Fluxi reintenta hasta 48 horas y no dice si renueva la hora. */
const HORA = String(Math.floor(Date.now() / 1000) - 48 * 3600);
const firmar = (firmado: string) => `sha256=${createHmac("sha256", SECRETO).update(firmado, "utf8").digest("hex")}`;

async function enviar(cuerpo: unknown, firma?: string | null) {
  const texto = typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo);
  const headers = new Headers({ "x-fluxi-timestamp": HORA });
  const enviada = firma === undefined ? firmar(`${HORA}.${texto}`) : firma;
  if (enviada !== null) headers.set("x-fluxi-signature", enviada);
  const { POST } = await import("@/app/api/webhooks/fluxi/route");
  return POST(new Request("https://crm.test/api/webhooks/fluxi", { method: "POST", headers, body: texto }));
}

/** Un aviso de cita con la forma de las muestras del proveedor: el correo solo llega cuando la persona lo da. */
function cita(evento: string, { correo, hora = "15:00:00", vendedor = "vera@crm.test", id = 7001, dia = 12, ...extra }:
  { correo?: string; hora?: string; vendedor?: string; id?: number; dia?: number } & Record<string, unknown> = {}) {
  return aviso({
    event: `appointment.${evento}`, event_id: `appointment.${evento}:fluxi:${id}:${hora}`, occurred_at: `2026-12-30T${hora}Z`,
    contact: { channel: "whatsapp", id: 1, name: "Ana Prueba", phone: "+573000000000", ...(correo ? { email: correo } : {}) },
    data: {
      appointment_id: id, conversation_id: 55, starts_at: `2099-01-${dia}T15:00:00Z`, ends_at: `2099-01-${dia}T15:30:00Z`,
      timezone: "America/Bogota", status: { booked: "prebooked", cancelled: "cancelled" }[evento] ?? "confirmed", source: "fluxi",
      rule_key: REGLA, rule_name: "Regla", seller_id: 1, seller_email: vendedor, seller_name: "Vera",
    },
    ...extra,
  });
}

const sobres = () => db.select().from(sobresCrudos);
const lista = async () => (await entregasHuerfanas(null, db)).entregas;

describe("POST /api/webhooks/fluxi", () => {
  // Falla si un aviso que no es de una cita, o uno de prueba, mueve personas, deals o llamadas, o si un evento nuevo se toma por error.
  it("lo que no se aplica queda guardado, sin programa y sin tocar leads, deals ni llamadas", async () => {
    const [{ id: programId }] = await db.insert(programs)
      .values({ ...PROGRAMA_DE_PRUEBA, slug: "lanzamiento", nombre: "Lanzamiento", fluxiRuleKey: REGLA }).returning();
    const [lead] = await db.insert(leads).values({
      programId, emailNormalizado: "ana@correo.test", nombre: "Ana", fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA,
    }).returning();
    await abrirDeal(db, { leadId: lead.id, programId, etapa: "registrado", actor: { tipo: "sistema" } });
    const negocio = async () => [await db.select().from(leads), await db.select().from(deals), await db.select().from(calls)];
    const antes = await negocio();

    const eventos = [
      "lead.qualified", "lead.disqualified", "appointment.attended", "appointment.no_show", "sale.paid", "sale.cancelled", "algo.nuevo",
    ];
    for (const event of eventos) expect((await enviar(aviso({ event, event_id: `evt_${event}` }))).status).toBe(200);
    for (const evento of ["booked", "confirmed", "updated", "rescheduled", "cancelled"]) {
      expect((await enviar(cita(evento, { correo: "nueva@correo.test", test: true }))).status).toBe(200);
    }

    expect(await negocio()).toEqual(antes);
    expect((await sobres()).filter((s) => !s.prueba).map((s) => [s.origen, s.programId, s.eventoId, s.error]).sort())
      .toEqual(eventos.map((event) => ["fluxi", null, `evt_${event}`, null]).sort());
    for (const entrega of await lista()) {
      expect(entrega).toMatchObject({ motivo: "recibido_sin_aplicar", codigoHttp: 200, fuenteNombre: "Fluxi", reprocesable: false });
    }
  });

  // Falla si se acepta un cuerpo sin autenticar (también sin secreto en el servidor) o si la hora queda por fuera de lo firmado.
  it("sin firma, con una mala o sin secreto responde 401 y no guarda el cuerpo", async () => {
    const cuerpo = JSON.stringify(aviso());
    for (const firma of [null, "sha256=zz", firmar(cuerpo), firmar(`${HORA}.otro`)]) {
      expect((await enviar(cuerpo, firma)).status).toBe(401);
    }
    delete process.env.FLUXI_WEBHOOK_SECRET;
    expect((await enviar(cuerpo)).status).toBe(401);
    expect(await sobres()).toHaveLength(0);
    expect((await lista()).map((e) => `${e.fuenteNombre} ${e.motivo}`).sort())
      .toEqual(["Fluxi firma_ausente", "Fluxi firma_invalida", "Fluxi firma_invalida", "Fluxi firma_invalida", "Fluxi sin_secreto"]);
  });

  // Falla si un reintento crea otro sobre o si se confunde con un guardado fallido (503 y 48 horas de reintentos).
  it("un aviso repetido, seguido o a la vez, deja un sobre y siempre responde 200", async () => {
    const respuestas = [
      await enviar(aviso()), await enviar(aviso()),
      ...await Promise.all([1, 2, 3].map(() => enviar(aviso({ event_id: "evt_2" })))),
    ];
    expect(respuestas.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);

    const guardados = await sobres();
    expect(guardados.map((s) => s.eventoId).sort()).toEqual(["evt_1", "evt_2"]);
    // El repetido apunta al sobre que ya estaba: la retención borra la entrega junto con él.
    const primero = guardados.find((s) => s.eventoId === "evt_1");
    expect((await lista()).filter((e) => e.sobreId === primero?.id).map((e) => e.motivo).sort()).toEqual(["recibido_sin_aplicar", "repetido"]);
  });

  // Falla si se responde 200 a un aviso que no quedó en ninguna parte: el proveedor no lo volvería a mandar.
  it("si la base no guarda, responde 503", async () => {
    const real = db.insert.bind(db) as (tabla: unknown) => unknown;
    const espia = vi.spyOn(db, "insert").mockImplementation(((tabla: unknown) => {
      if (tabla === sobresCrudos) throw new Error("fallo simulado");
      return real(tabla);
    }) as never);
    try {
      expect((await enviar(aviso())).status).toBe(503);
    } finally {
      espia.mockRestore();
    }
    expect(await db.select().from(entregasWebhook)).toHaveLength(0);
  });

  // Falla si un aviso incompleto se pierde o hace reintentar 48 horas, o si una prueba se ve igual que un aviso real.
  it("un cuerpo que no se entiende queda con su error, y una prueba queda marcada", async () => {
    const incompletos = ["no es json", "null", aviso({ event_id: undefined }), aviso({ event_id: "x".repeat(5000) }), aviso({ event: undefined, event_id: "evt_3" })];
    for (const cuerpo of incompletos) expect((await enviar(cuerpo)).status).toBe(200);
    expect((await lista()).map((e) => [e.motivo, e.errorSobre !== null])).toEqual(incompletos.map(() => ["contenido_invalido", true]));

    await enviar(aviso({ event_id: "evt_prueba", test: true }));
    expect((await lista()).filter((e) => e.prueba).map((e) => e.motivo)).toEqual(["recibido_sin_aplicar"]);
  });

  // Falla si otro origen puede guardar un sobre sin programa: el programa es frontera y quedaría invisible en su pantalla.
  it("solo un aviso de Fluxi puede guardarse sin programa", async () => {
    await expect(db.insert(sobresCrudos).values({ origen: "calendly", cuerpo: "{}" })).rejects.toThrow();
  });
});

describe("las citas de Fluxi", () => {
  let programId: string;
  let vera: string;
  let otro: string;

  beforeEach(async () => {
    const [programa] = await db.insert(programs)
      .values({ ...PROGRAMA_DE_PRUEBA, slug: "lanzamiento", nombre: "Lanzamiento", fluxiRuleKey: REGLA }).returning();
    programId = programa.id;
    const closers = await db.insert(users)
      .values([{ email: "vera@crm.test", rol: "closer" }, { email: "otro@crm.test", rol: "closer" }]).returning();
    [vera, otro] = closers.map((closer) => closer.id);
    await db.insert(miembrosPrograma).values(closers.map(({ id }) => ({ userId: id, programId })));
  });

  const llamadas = () => db.select().from(calls);
  const losDeals = () => db.select().from(deals);

  // Falla si el repetido o el simultáneo duplica la llamada, si la cita sin correo desaparece del Inbox, si `updated` abre
  // un segundo deal o si inventa una aplicación al formulario.
  it("de la reserva al correo: una llamada, suelta hasta que llega el correo, y luego una persona y un deal con su closer", async () => {
    await Promise.all([enviar(cita("confirmed", { hora: "15:00:01" })), enviar(cita("booked")), enviar(cita("booked"))]);
    const [suelta] = await llamadasSueltasDelPrograma(db, programId);
    expect(await llamadas()).toEqual([expect.objectContaining({
      id: suelta.callId, origen: "fluxi", resultado: "agendada", dealId: null, closerUserId: vera,
      raw: expect.objectContaining({ nombre: "Ana Prueba", telefono: "+573000000000" }),
    })]);
    expect(await losDeals()).toHaveLength(0);

    const conCorreo = cita("updated", { correo: " Ana@Correo.test ", hora: "15:05:00" });
    for (const cuerpo of [conCorreo, conCorreo, cita("updated", { correo: "ana@correo.test", hora: "15:06:00" })]) {
      expect((await enviar(cuerpo)).status).toBe(200);
    }
    const [deal, ...otrosDeals] = await losDeals();
    expect(otrosDeals).toEqual([]);
    expect(deal).toMatchObject({ programId, etapa: "agendado", ownerUserId: vera, submissionOrigenId: null });
    expect(await db.select().from(leads)).toEqual([expect.objectContaining({
      id: deal.leadId, emailNormalizado: "ana@correo.test", nombre: "Ana Prueba", entrada: "crm", numAplicaciones: 0,
    })]);
    expect(await llamadas()).toEqual([expect.objectContaining({ id: suelta.callId, dealId: deal.id, emailLead: "ana@correo.test" })]);
  });

  // Falla si un aviso viejo que llega tarde pisa el vendedor, la hora o el correo de uno más nuevo.
  it("ordena por la hora del aviso: el nuevo cambia el dueño y el viejo que llega después no lo devuelve", async () => {
    await enviar(cita("confirmed", { correo: "ana@correo.test" }));
    await enviar(cita("updated", { vendedor: "otro@crm.test", hora: "16:00:00" }));
    const despues = [await llamadas(), await losDeals()];
    expect(despues).toMatchObject([[{ closerUserId: otro, emailLead: "ana@correo.test" }], [{ ownerUserId: otro }]]);
    expect((await db.select().from(dealActividades)).map((a) => a.nota)).toEqual([expect.stringContaining("La cita de Fluxi")]);

    await enviar(cita("updated", { correo: "vieja@correo.test", hora: "15:30:00" }));
    expect([await llamadas(), await losDeals()]).toEqual(despues);
  });

  // Falla si el correo de otra persona mueve la cita de deal, si el cambio queda en silencio o si cada aviso repite la nota.
  it("otro correo en una cita que ya tiene deal deja una sola nota y no la mueve", async () => {
    await enviar(cita("confirmed", { correo: "ana@correo.test" }));
    const [{ id: dealId }] = await losDeals();
    for (const hora of ["16:00:00", "16:30:00"]) await enviar(cita("updated", { correo: "luz@correo.test", hora }));
    await enviar(cita("updated", { correo: "ana@correo.test", hora: "17:00:00" }));
    await enviar(cita("updated", { correo: "luz@correo.test", hora: "17:30:00" }));
    expect((await llamadas()).map((c) => c.dealId)).toEqual([dealId]);
    expect(await losDeals()).toHaveLength(1);
    expect((await db.select().from(dealActividades)).map((a) => a.nota)).toEqual([expect.stringContaining("luz@correo.test")]);
  });

  // Falla si una cita de Fluxi reemplazada se busca en Calendly, o si su nota dice que se cancela allá.
  it("otra cita de la misma persona reemplaza la anterior en el mismo deal, sin llamar a Calendly", async () => {
    const red = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("sin red"));
    try {
      await enviar(cita("confirmed", { correo: "ana@correo.test" }));
      await enviar(cita("confirmed", { correo: "ana@correo.test", id: 7002, hora: "16:00:00" }));
      expect(red).not.toHaveBeenCalled();
    } finally {
      red.mockRestore();
    }
    expect((await llamadas()).map((c) => [c.huellaFila, c.resultado]).sort()).toEqual([["fluxi:7001", "reagendada"], ["fluxi:7002", "agendada"]]);
    expect(await losDeals()).toHaveLength(1);
    expect((await db.select().from(dealActividades)).map((a) => a.nota)).toEqual([expect.stringContaining("cancelarla en Fluxi")]);
  });

  const historia = async () => (await llamadas()).sort((a, b) => a.huellaFila!.localeCompare(b.huellaFila!))
    .map((c) => [c.huellaFila, c.resultado, c.fechaAgenda?.getUTCDate()]);

  const resumenes = async () => (await db.select().from(dealActividades)).map((a) => a.nota!).filter((nota) => nota.startsWith("Resumen escrito por Fluxi"));

  // Falla si un aviso repetido crea o cambia algo, si el resumen que llega antes que la cita se pierde, si el que llega
  // después no queda o queda dos veces, si uno de otro programa cae en este deal, si el enlace lleva el `:2` de la huella, si la reagenda o la cita retomada abren otro deal, si la cita retomada
  // sigue cancelada, o si algo de esto llama a Calendly.
  it("la secuencia completa deja una persona, un deal con su closer y una llamada por cada hora o vuelta de la cita", async () => {
    const red = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("sin red"));
    const correo = "ana@correo.test";
    const nueva = { correo, dia: 14, vendedor: "otro@crm.test" };
    const todo = async () => [
      await db.select().from(leads), await losDeals(), await llamadas(), await db.select().from(dealActividades),
    ];
    const pasos: [unknown, string | null][] = [
      [aviso(), null],
      [cita("booked"), null],
      [cita("confirmed", { hora: "15:00:01" }), null],
      [cita("updated", { correo, hora: "15:05:00" }), null],
      [cita("rescheduled", { ...nueva, hora: "16:00:00" }), null],
      [cita("cancelled", { ...nueva, hora: "17:00:00" }), "reagenda"],
      [cita("confirmed", { ...nueva, hora: "18:00:00", event_id: "appointment.confirmed:fluxi:7001:r1" }), null],
    ];
    try {
      for (const [cuerpo, pendiente] of pasos) {
        expect(await (await enviar(cuerpo)).json()).toMatchObject({ ok: true });
        const despues = await todo();
        expect((await losDeals()).map((d) => d.pendiente ?? null)).toEqual(despues[1].length ? [pendiente] : []);
        await enviar(cuerpo);
        expect(await todo()).toEqual(despues);
      }
      expect(await resumenes()).toEqual([expect.stringContaining("Quiere empezar en enero.")]);
      const descarte = aviso({ event: "lead.disqualified", event_id: "evt_2", data: { conversation_id: 55, summary: "Ya no quiere." } });
      for (const cuerpo of [descarte, descarte]) await enviar(cuerpo);
      expect((await resumenes()).filter((nota) => nota.includes("Ya no quiere."))).toHaveLength(1);
      await enviar(aviso({ event_id: "evt_3", data: { conversation_id: 55, summary: "De otro programa.", rule_key: "otra-regla" } }));
      expect(await resumenes()).toHaveLength(2);
      expect(red).not.toHaveBeenCalled();
    } finally {
      red.mockRestore();
    }
    expect([...new Set((await llamadas()).map((c) => c.linkCalendly))]).toEqual(["https://app.fluxi.co/chatbot?appointment=fluxi:7001"]);

    expect(await db.select().from(leads)).toHaveLength(1);
    const [deal, ...otrosDeals] = await losDeals();
    expect(otrosDeals).toEqual([]);
    expect(deal).toMatchObject({ programId, etapa: "agendado", ownerUserId: otro });
    expect(await historia()).toEqual([["fluxi:7001", "reagendada", 12], ["fluxi:7001:2", "cancelada", 14], ["fluxi:7001:3", "agendada", 14]]);
    expect((await llamadas()).every((c) => c.dealId === deal.id)).toBe(true);
    expect((await llamadas()).find((c) => c.huellaFila === "fluxi:7001")?.closerUserId).toBe(vera);
    // Falla si la movida o la cancelada cuentan en el Hub además de la vigente.
    const citas = await listarCitas(db, { programId, rango: { desde: "2099-01-01", hasta: "2099-01-31" }, pagina: { limite: 10, offset: 0 } });
    expect(citas.filas.map((c) => [c.dia, c.area])).toEqual([["2099-01-14", "sin_envio_origen"]]);
  });

  // Falla si quien ya llegó por un formulario pierde su origen cuando Fluxi le abre un deal nuevo.
  it("el deal nuevo de quien ya había llenado un formulario conserva su envío de origen", async () => {
    const [lead] = await db.insert(leads)
      .values({ programId, emailNormalizado: "ana@correo.test", fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA }).returning();
    const [fuente] = await db.insert(sources).values({ programId, nombre: "Formulario" }).returning();
    const [, reciente] = await db.insert(submissions).values([
      { sourceId: fuente.id, leadId: lead.id, token: "viejo", fechaEnvio: new Date("2026-10-01T15:00:00Z") },
      { sourceId: fuente.id, leadId: lead.id, token: "reciente", fechaEnvio: new Date("2026-11-01T15:00:00Z") },
    ]).returning();

    await enviar(cita("confirmed", { correo: "ana@correo.test" }));
    expect(await losDeals()).toMatchObject([{ leadId: lead.id, submissionOrigenId: reciente.id }]);
  });

  // Falla si una cancelación vieja pisa una reagenda nueva, si un aviso atrasado o un `updated` sin estado revive una cita cancelada, si se pierde la
  // cancelación de una cita que nunca se vio, o si al llegar el correo la llamada movida se queda suelta.
  it("al revés: manda el aviso más nuevo, aunque sea el primero que llega", async () => {
    await enviar(cita("rescheduled", { dia: 14, hora: "16:00:00" }));
    await enviar(cita("cancelled", { hora: "15:30:00" }));
    await enviar(cita("booked"));
    expect(await historia()).toEqual([["fluxi:7001", "agendada", 14]]);

    // `updated` con otra hora también es una reagenda.
    await enviar(cita("updated", { dia: 15, hora: "17:00:00" }));
    expect(await llamadasSueltasDelPrograma(db, programId)).toHaveLength(1);
    await enviar(cita("cancelled", { correo: "ana@correo.test", dia: 15, hora: "19:00:00" }));
    await enviar(cita("confirmed", { dia: 15, hora: "18:00:00" }));
    const sinEstado = cita("updated", { dia: 16, hora: "19:30:00" });
    await enviar({ ...sinEstado, data: { ...sinEstado.data, status: undefined } });
    expect(await historia()).toEqual([["fluxi:7001", "reagendada", 14], ["fluxi:7001:2", "cancelada", 15]]);
    expect(await losDeals()).toMatchObject([{ etapa: "agendado", pendiente: "reagenda", ownerUserId: vera }]);
    expect((await llamadas()).filter((c) => c.dealId === null)).toEqual([]);

    await enviar(cita("cancelled", { correo: "luz@correo.test", id: 70012, hora: "16:00:00" }));
    await enviar(cita("booked", { id: 70012 }));
    expect((await historia()).filter(([huella]) => huella === "fluxi:70012")).toEqual([["fluxi:70012", "cancelada", 12]]);
  });

  // Falla si un aviso pisa el resultado que marcó una persona o revive una llamada anulada, o si el cambio real queda en silencio.
  it("lo que marcó una persona no se toca, y el cambio de Fluxi queda a la vista", async () => {
    const correo = "ana@correo.test";
    await enviar(cita("confirmed", { correo }));
    await db.update(calls).set({ resultado: "show" });
    for (const hora of ["16:00:00", "16:30:00"]) await enviar(cita("cancelled", { correo, hora }));
    expect(await historia()).toEqual([["fluxi:7001", "show", 12]]);
    expect((await db.select().from(dealActividades)).map((a) => a.nota)).toEqual([expect.stringContaining("Realizada")]);

    await enviar(cita("rescheduled", { correo, dia: 14, hora: "17:00:00" }));
    const conReagenda = [["fluxi:7001", "show", 12], ["fluxi:7001:2", "agendada", 14]];
    expect(await historia()).toEqual(conReagenda);

    await db.update(calls).set({ anuladoEn: new Date(), anuladoPor: vera, motivoAnulacion: "Prueba" }).where(eq(calls.huellaFila, "fluxi:7001:2"));
    await enviar(cita("rescheduled", { correo, dia: 15, hora: "18:00:00" }));
    expect(await historia()).toEqual(conReagenda);
    expect((await lista()).filter((e) => e.reprocesable).map((e) => e.errorSobre)).toEqual([expect.stringContaining("anulada")]);
  });

  // Falla si la cita que sigue a una suelta descartada se pierde o pide recuperar una llamada que no se puede recuperar.
  it("una suelta descartada no frena la cita: la hora nueva y la retomada nacen sueltas, y con correo entran a su deal", async () => {
    const descartar = (huella: string) => db.update(calls)
      .set({ anuladoEn: new Date(), anuladoPor: vera, motivoAnulacion: "Prueba" }).where(eq(calls.huellaFila, huella));
    await enviar(cita("booked"));
    await descartar("fluxi:7001");
    await enviar(cita("rescheduled", { dia: 14, hora: "16:00:00" }));
    expect((await llamadasSueltasDelPrograma(db, programId)).map((s) => s.fechaAgenda?.getUTCDate())).toEqual([14]);

    await descartar("fluxi:7001:2");
    await enviar(cita("cancelled", { dia: 14, hora: "17:00:00" }));
    await enviar(cita("confirmed", { correo: "ana@correo.test", dia: 14, hora: "18:00:00" }));
    expect(await historia()).toEqual([["fluxi:7001", "agendada", 12], ["fluxi:7001:2", "agendada", 14], ["fluxi:7001:3", "agendada", 14]]);
    const [deal] = await losDeals();
    expect((await llamadas()).filter((c) => c.dealId !== null)).toEqual([expect.objectContaining({ huellaFila: "fluxi:7001:3", dealId: deal.id })]);
  });

  // Falla si el servidor deja mover o cancelar desde el CRM una cita de Fluxi, si alcanza a reservar en Calendly antes de
  // rechazarlo, si tampoco deja marcar que la persona no asistió, o si la cita de Fluxi frena mover otra del mismo deal.
  it("mover o cancelar la cita se rechaza y manda a Fluxi; el resultado sí se marca", async () => {
    await enviar(cita("confirmed", { correo: "ana@correo.test" }));
    const [{ id: callId, dealId }] = await llamadas();
    const actor = { userId: vera, rol: "closer" as const, operaComoCloser: false };
    const antes = await llamadas();
    const red = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("sin red"));
    const enFluxi = { message: expect.stringContaining("Esta cita es de Fluxi") };
    try {
      await expect(reagendarLlamadaSinCalendly(db, actor, { callId, fechaAgenda: new Date("2099-01-20T15:00:00Z") })).rejects.toMatchObject(enFluxi);
      await expect(citaElegida(db, dealId!, { tipo: "calendly", fecha: new Date("2099-01-20T15:00:00Z") }, { anotarReserva: vi.fn(), reagendaDe: callId }))
        .rejects.toMatchObject(enFluxi);
      await expect(marcarFallidaSinCalendly(db, actor, { callId, resultado: "cancelada" })).rejects.toMatchObject(enFluxi);
      expect(red).not.toHaveBeenCalled();
      expect(await llamadas()).toEqual(antes);

      await marcarFallidaSinCalendly(db, actor, { callId, resultado: "no_show" }, { ahora: new Date("2099-01-13T15:00:00Z") });
      await expect(corregirResultado(db, actor, { callId, resultado: "cancelada", motivo: "Avisó antes" })).rejects.toMatchObject(enFluxi);
      expect(await historia()).toEqual([["fluxi:7001", "no_show", 12]]);

      await db.update(calls).set({ resultado: "agendada" }).where(eq(calls.id, callId));
      const [otra] = await db.insert(calls)
        .values({ programId, dealId, origen: "crm", resultado: "agendada", fechaAgenda: new Date("2099-01-18T15:00:00Z") }).returning();
      await expect(citaElegida(db, dealId!, { tipo: "manual", dia: "2099-01-20", hora: "10:00", link: "https://meet.example.com/cita" },
        { anotarReserva: vi.fn(), reagendaDe: otra.id })).resolves.toMatchObject({ fechaAgenda: new Date("2099-01-20T15:00:00Z") });
    } finally {
      red.mockRestore();
    }
  });

  // Falla si un `rule_key` desconocido cae en un programa, o si el aviso no se puede reprocesar más de una vez hasta configurarlo.
  it("un identificador sin programa queda con error y se reprocesa al configurarlo", async () => {
    await db.update(programs).set({ fluxiRuleKey: null }).where(eq(programs.id, programId));
    expect(await (await enviar(cita("booked", { correo: "ana@correo.test" }))).json()).toEqual({ ok: false, guardado: true });
    expect([await llamadas(), await losDeals(), await db.select().from(leads)]).toEqual([[], [], []]);
    const [entrega] = await lista();
    expect(entrega).toMatchObject({ motivo: "fallo_ingesta", reprocesable: true, errorSobre: expect.stringContaining(REGLA) });

    expect((await reprocesarSobre(db, entrega.sobreId!))?.resultado.motivo).toBe("fallo_ingesta");
    await db.update(programs).set({ fluxiRuleKey: REGLA }).where(eq(programs.id, programId));
    expect((await reprocesarSobre(db, entrega.sobreId!))?.resultado.motivo).toBe("procesado");
    expect(await losDeals()).toHaveLength(1);
    expect(await reprocesarSobre(db, entrega.sobreId!)).toBeNull();
  });

  // Falla si un fallo a mitad deja la llamada sin su deal o pierde el aviso.
  it("si aplicar falla a mitad no queda nada escrito, y el aviso queda para reprocesar", async () => {
    const base = db as unknown as { transaction: (fn: (tx: Db) => Promise<unknown>) => Promise<unknown> };
    const real = base.transaction.bind(base);
    const espia = vi.spyOn(base, "transaction").mockImplementation((fn) =>
      real(async (tx) => { await fn(tx); throw new Error("fallo simulado"); }));
    try {
      expect((await enviar(cita("booked", { correo: "ana@correo.test" }))).status).toBe(200);
    } finally {
      espia.mockRestore();
    }
    expect([await llamadas(), await losDeals(), await db.select().from(leads)]).toEqual([[], [], []]);
    expect(await lista()).toEqual([expect.objectContaining({ motivo: "fallo_ingesta", reprocesable: true })]);
  });
});
