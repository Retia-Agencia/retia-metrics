import { createHmac } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { calls, deals, entregasWebhook, leads, programs, sobresCrudos } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { abrirDeal } from "@/lib/deals/mover-etapa";
import { entregasHuerfanas } from "@/lib/queries/entregas-webhook";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

/** La ruta de Fluxi con avisos firmados. Con base porque lo que protege es el índice único que para los repetidos. */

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

const aviso = (extra: Record<string, unknown> = {}) => ({
  event: "appointment.booked", event_id: "evt_1", version: 1, test: false, occurred_at: "2026-12-30T15:00:00Z",
  account_id: "cuenta", contact: { email: "ana@correo.test" }, data: {}, ...extra,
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

const sobres = () => db.select().from(sobresCrudos);
const lista = async () => (await entregasHuerfanas(null, db)).entregas;

describe("POST /api/webhooks/fluxi", () => {
  // Falla si un aviso empieza a mover personas, deals o llamadas, o si un evento nuevo del proveedor se toma por error.
  it("guarda cada tipo de aviso, sin programa y sin tocar leads, deals ni llamadas", async () => {
    const [{ id: programId }] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "lanzamiento", nombre: "Lanzamiento" }).returning();
    const [lead] = await db.insert(leads).values({
      programId, emailNormalizado: "ana@correo.test", nombre: "Ana", fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA,
    }).returning();
    await abrirDeal(db, { leadId: lead.id, programId, etapa: "registrado", actor: { tipo: "sistema" } });
    const negocio = async () => [await db.select().from(leads), await db.select().from(deals), await db.select().from(calls)];
    const antes = await negocio();

    const eventos = [
      "lead.qualified", "lead.disqualified", "appointment.booked", "appointment.confirmed", "appointment.rescheduled",
      "appointment.cancelled", "appointment.attended", "appointment.no_show", "sale.paid", "sale.cancelled", "algo.nuevo",
    ];
    for (const event of eventos) expect((await enviar(aviso({ event, event_id: `evt_${event}` }))).status).toBe(200);

    expect(await negocio()).toEqual(antes);
    expect((await sobres()).map((s) => [s.origen, s.programId, s.eventoId, s.error]).sort())
      .toEqual(eventos.map((event) => ["fluxi", null, `evt_${event}`, null]).sort());
    for (const entrega of await lista()) {
      expect(entrega).toMatchObject({ motivo: "recibido_sin_aplicar", codigoHttp: 200, fuenteNombre: "Fluxi", prueba: false, reprocesable: false });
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

  // Falla si un aviso sin rule_key, como los de hoy, se trata distinto del que ya lo trae.
  it("un aviso sin rule_key se guarda igual que uno que lo trae", async () => {
    await enviar(aviso());
    await enviar(aviso({ event_id: "evt_2", data: { rule_key: "regla", rule_name: "Regla" } }));
    expect((await sobres()).map((s) => [s.programId, s.error])).toEqual([[null, null], [null, null]]);
    expect((await lista()).map((e) => e.motivo)).toEqual(["recibido_sin_aplicar", "recibido_sin_aplicar"]);
  });
});
