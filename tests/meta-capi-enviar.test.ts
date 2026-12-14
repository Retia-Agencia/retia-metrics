import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { calls, deals, eventosMeta, integraciones, leads, programs, sources, submissions, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { enviarEventosPendientes } from "@/lib/meta-capi/enviar";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";

let db: Db;
let vaciar: () => Promise<void>;
let cerrar: () => Promise<void>;
let secuencia = 0;
const ahora = new Date("2026-10-20T15:00:00Z");

beforeAll(async () => ({ db, vaciar, cerrar } = await crearBaseReutilizable()));
beforeEach(async () => { await vaciar(); });
afterAll(async () => cerrar());

async function evento(input: { token?: string; dataset?: string; eventTime?: Date; anulado?: boolean; programId?: string; intentos?: number; tipo?: "purchase" | "atendido"; etapa?: "ganado_parcial" | "atendido" | "agendado"; asistio?: boolean } = {}) {
  secuencia += 1;
  let programId = input.programId;
  if (!programId) {
    const [programa] = await db.insert(programs).values({
      ...PROGRAMA_DE_PRUEBA, slug: `envio-${secuencia}`, nombre: `Envío ${secuencia}`,
    }).returning();
    programId = programa.id;
    await db.insert(integraciones).values({
      programId, tipo: "meta_capi", secretos: { token: input.token ?? `token-${secuencia}` },
      config: { datasetId: input.dataset ?? `${secuencia}`, encendido: true },
    });
  }
  const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: `envio-${secuencia}@retia.co` }).returning();
  const anulador = input.anulado
    ? (await db.insert(users).values({ email: `anula-${secuencia}@retia.co`, rol: "gerente" }).returning())[0]
    : null;
  // Un Purchase sale de una venta: el deal está en Abonado salvo que el caso diga otra cosa, y una venta tiene dueño.
  const [dueno] = await db.insert(users).values({ email: `dueno-${secuencia}@retia.co`, rol: "closer" }).returning();
  const [deal] = await db.insert(deals).values({
    programId, leadId: lead.id, valorVendidoUsd: "1000", ownerUserId: dueno.id,
    etapa: input.etapa ?? ((input.tipo ?? "purchase") === "purchase" ? "ganado_parcial" : "atendido"),
    ...(anulador ? { anuladoEn: ahora, anuladoPor: anulador.id, motivoAnulacion: "Registrado sobre el lead equivocado" } : {}),
  }).returning();
  // Un Atendido sale de una llamada que ocurrió, salvo que el caso diga otra cosa.
  if (input.tipo === "atendido") {
    await db.insert(calls).values({ dealId: deal.id, programId, fechaAgenda: ahora, resultado: input.asistio === false ? "agendada" : "show" });
  }
  const [fila] = await db.insert(eventosMeta).values({
    programId, dealId: deal.id, evento: input.tipo ?? "purchase", eventId: deal.id,
    eventTime: input.eventTime ?? new Date(ahora.getTime() - 60_000), valor: "1000", intentos: input.intentos ?? 0,
  }).returning();
  return fila;
}

describe("envío de la outbox de Meta", () => {
  it("marca éxito y manda cada programa únicamente con su token", async () => {
    await evento({ token: "token-a", dataset: "101" });
    await evento({ token: "token-b", dataset: "202" });
    const f = vi.fn(async (url: string | URL | Request, opciones?: RequestInit) => {
      void url;
      void opciones;
      return Response.json({ events_received: 1 });
    });
    await enviarEventosPendientes(db, f as typeof fetch, ahora);
    expect(f).toHaveBeenCalledTimes(2);
    for (const [url, opciones] of f.mock.calls) {
      // Falla si el fetch no lleva limite de tiempo: un Meta colgado traba el cron entero.
      expect(opciones?.signal).toBeInstanceOf(AbortSignal);
      const body = JSON.parse(String(opciones?.body)) as { access_token: string };
      expect(body.access_token).toBe(String(url).includes("/101/events") ? "token-a" : "token-b");
    }
    expect((await db.select().from(eventosMeta)).every((fila) => fila.estado === "enviado")).toBe(true);
  });

  it("guarda el error de Meta y programa el reintento exponencial", async () => {
    const fila = await evento();
    const f = vi.fn(async () => Response.json({ error: { message: "token vencido" } }, { status: 400 })) as typeof fetch;
    await enviarEventosPendientes(db, f, ahora);
    let [guardada] = await db.select().from(eventosMeta).where(eq(eventosMeta.id, fila.id));
    expect(guardada).toMatchObject({ estado: "fallido", intentos: 1, ultimoError: "token vencido" });
    expect(guardada.proximoIntentoEn).toEqual(new Date(ahora.getTime() + 5 * 60_000));
    await enviarEventosPendientes(db, f, guardada.proximoIntentoEn!);
    [guardada] = await db.select().from(eventosMeta).where(eq(eventosMeta.id, fila.id));
    expect(guardada.intentos).toBe(2);
    expect(guardada.proximoIntentoEn).toEqual(new Date(ahora.getTime() + 15 * 60_000));
  });

  it("vence a los siete días y omite un deal anulado sin llamar a Meta", async () => {
    await evento({ eventTime: new Date(ahora.getTime() - 7 * 24 * 60 * 60_000) });
    await evento({ anulado: true });
    const f = vi.fn(async () => Response.json({})) as typeof fetch;
    await enviarEventosPendientes(db, f, ahora);
    expect(f).not.toHaveBeenCalled();
    expect((await db.select().from(eventosMeta)).map((fila) => [fila.estado, fila.razon]))
      .toEqual(expect.arrayContaining([["vencido", null], ["omitido", "anulado"]]));
  });

  // Falla si una venta anulada antes del envío y recuperada a tiempo nunca le llega a Meta, o si una recuperada
  // después de la ventana de siete días se manda o se marca vencida (ticket 552, punto 4; ADR 0097 puntos 3 y 6).
  it("un deal anulado que se recupera dentro de la ventana sale en la corrida siguiente", async () => {
    const aTiempo = await evento({ anulado: true });
    const tarde = await evento({ anulado: true, eventTime: new Date(ahora.getTime() - 7 * 24 * 60 * 60_000) });
    const f = vi.fn(async () => Response.json({})) as typeof fetch;
    await enviarEventosPendientes(db, f, ahora);
    await db.update(deals).set({ anuladoEn: null, anuladoPor: null, motivoAnulacion: null })
      .where(inArray(deals.id, [aTiempo.dealId, tarde.dealId]));

    await enviarEventosPendientes(db, f, ahora);

    expect(f).toHaveBeenCalledTimes(1);
    const estados = new Map((await db.select().from(eventosMeta)).map((fila) => [fila.id, [fila.estado, fila.razon]]));
    expect(estados.get(aTiempo.id)).toEqual(["enviado", null]);
    expect(estados.get(tarde.id)).toEqual(["omitido", "anulado"]);
  });

  // Falla si se manda a Meta la compra de una venta que se deshizo anulando su pago (el deal volvió a Atendido), o la
  // asistencia de un Agendado → Atendido deshecho (la llamada volvió a agendada); 554, ADR 0097 punto 3, decidir al enviar.
  it("una venta o una asistencia deshecha se omite y la real sale", async () => {
    const ventaDeshecha = await evento({ etapa: "atendido" });
    const venta = await evento({ programId: ventaDeshecha.programId });
    const asistenciaDeshecha = await evento({ programId: ventaDeshecha.programId, tipo: "atendido", etapa: "agendado", asistio: false });
    const f = vi.fn(async () => Response.json({})) as unknown as typeof fetch & { mock: { calls: unknown[][] } };
    await enviarEventosPendientes(db, f, ahora);
    expect(f.mock.calls.flatMap((llamada) => cuerpoDe(llamada).data.map((dato) => dato.event_id))).toEqual([venta.dealId]);
    const estados = new Map((await db.select().from(eventosMeta)).map((fila) => [fila.id, [fila.estado, fila.razon]]));
    expect(estados.get(ventaDeshecha.id)).toEqual(["omitido", "venta_deshecha"]);
    expect(estados.get(asistenciaDeshecha.id)).toEqual(["omitido", "atendido_deshecho"]);
  });
});

type Cuerpo = { data: { event_name: string; event_id: string; custom_data?: unknown; user_data: { fbc?: string } }[] };
const cuerpoDe = (llamada: unknown[]) => JSON.parse(String((llamada[1] as RequestInit).body)) as Cuerpo;

describe("qué se manda en cada evento", () => {
  async function envio(fila: Awaited<ReturnType<typeof evento>>, token: string, respuestas: Record<string, string>, fecha: Date) {
    const [deal] = await db.select().from(deals).where(eq(deals.id, fila.dealId));
    let [fuente] = await db.select().from(sources).where(eq(sources.programId, fila.programId));
    fuente ??= (await db.insert(sources).values({ programId: fila.programId, nombre: "F", tipo: "webhook", proveedor: "typeform", activo: true }).returning())[0];
    await db.insert(submissions).values({
      sourceId: fuente.id, leadId: deal.leadId, token, createdAt: fecha,
      respuestas,
    });
  }

  // Falla si se manda el clic MAS VIEJO (como antes), uno posterior al evento, o la macro sin expandir.
  it("usa el clic más reciente anterior al evento e ignora macros", async () => {
    const fila = await evento();
    const creadoEn = new Date("2026-10-20T14:59:00Z");
    await db.update(eventosMeta).set({ createdAt: creadoEn }).where(eq(eventosMeta.id, fila.id));
    const dia = (n: number) => new Date(`2026-10-${10 + n}T12:00:00Z`);
    await envio(fila, "a", { fbclid: "viejo" }, dia(1));
    await envio(fila, "b", { fbclid: "reciente" }, dia(3));
    await envio(fila, "c", { fbclid: "{{click_id}}" }, dia(5));
    await envio(fila, "d", { fbclid: "posterior" }, new Date("2026-10-20T14:59:30Z"));
    const f = vi.fn(async () => Response.json({})) as unknown as typeof fetch & { mock: { calls: unknown[][] } };
    await enviarEventosPendientes(db, f, ahora);
    expect(cuerpoDe(f.mock.calls[0]).data[0].user_data.fbc).toBe(`fb.1.${dia(3).getTime()}.reciente`);
  });

  // Falla si el evento sale siempre como Purchase (con valor) aunque la fila sea Atendido.
  it("manda Atendido con su nombre y sin custom_data", async () => {
    await evento({ tipo: "atendido" });
    const f = vi.fn(async () => Response.json({})) as unknown as typeof fetch & { mock: { calls: unknown[][] } };
    await enviarEventosPendientes(db, f, ahora);
    const [evt] = cuerpoDe(f.mock.calls[0]).data;
    expect(evt.event_name).toBe("Atendido");
    expect(evt).not.toHaveProperty("custom_data");
  });

  // Falla si un evento que ya fallo viaja en el lote de los demas: Meta rechaza el lote entero y los buenos nunca salen.
  it("el evento que ya fallo se manda solo y los nuevos juntos", async () => {
    const primero = await evento({ intentos: 1 });
    await evento({ programId: primero.programId });
    await evento({ programId: primero.programId });
    const f = vi.fn(async () => Response.json({})) as unknown as typeof fetch & { mock: { calls: unknown[][] } };
    await enviarEventosPendientes(db, f, ahora);
    expect(f.mock.calls.map((llamada) => cuerpoDe(llamada).data.length).sort()).toEqual([1, 2]);
  });
});
