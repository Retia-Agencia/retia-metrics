import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { calls, deals, leads, programs, sources, submissions, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { embudoDelFormulario, tasasDelEmbudo } from "@/lib/queries/embudo-formulario";
import { cargarRoasDePauta } from "@/lib/queries/roas-de-pauta";
import { listaDeMetrica } from "@/lib/queries/metricas-con-filas";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";

/**
 * Ticket 126, parte A: el embudo del formulario por canal. La unidad es el registro (fuente,
 * token): un parcial y su completa son uno. Por la fecha del primer envío en Bogotá. Agendó es
 * el hecho del código (`con_calendly`); llegó al Calendly es agendó o calidad High (ADR 0069).
 */

const RANGO = { desde: "2026-09-01", hasta: "2026-09-30" };

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let sourceId: string;
let otraFuenteId: string;
let leadId: string;
let otroLeadId: string;

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => {
  await vaciar();
  const [p, q] = await db
    .insert(programs)
    .values([
      { ...PROGRAMA_DE_PRUEBA, slug: "p", nombre: "P" },
      { ...PROGRAMA_DE_PRUEBA, slug: "q", nombre: "Q" },
    ])
    .returning();
  programId = p.id;
  [sourceId, otraFuenteId] = await Promise.all([
    db.insert(sources).values({ programId, nombre: "Typeform" }).returning().then(([f]) => f.id),
    db.insert(sources).values({ programId: q.id, nombre: "Typeform" }).returning().then(([f]) => f.id),
  ]);
  [leadId, otroLeadId] = await Promise.all([
    db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: "a@c.co" }).returning().then(([l]) => l.id),
    db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: q.id, emailNormalizado: "a@c.co" }).returning().then(([l]) => l.id),
  ]);
}, 60_000);

afterAll(async () => {
  await cerrar();
});

const meta = { utmSource: "facebook", utmMedium: "cpc", utmCampaign: "c1" };
const envio = (token: string, fecha: string, extra: Partial<typeof submissions.$inferInsert> = {}) => ({
  leadId,
  sourceId,
  token,
  esParcial: false,
  fechaEnvio: new Date(fecha),
  ...extra,
});

describe("tasasDelEmbudo", () => {
  it("calcula cada paso sobre el anterior y sobre dejó datos", () => {
    expect(tasasDelEmbudo({ dejoDatos: 10, completo: 8, llegoCalendly: 4, agendo: 4 })).toEqual({
      completo: { sobreAnterior: 0.8, sobreDejoDatos: 0.8 },
      llegoCalendly: { sobreAnterior: 0.5, sobreDejoDatos: 0.4 },
      agendo: { sobreAnterior: 1, sobreDejoDatos: 0.4 },
    });
  });

  it("devuelve null para la base anterior cero y conserva la tasa sobre dejó datos", () => {
    expect(tasasDelEmbudo({ dejoDatos: 10, completo: 0, llegoCalendly: 2, agendo: 1 }).llegoCalendly).toEqual({
      sobreAnterior: null,
      sobreDejoDatos: 0.2,
    });
  });

  it("devuelve todas las tasas en null cuando nadie dejó datos", () => {
    expect(tasasDelEmbudo({ dejoDatos: 0, completo: 0, llegoCalendly: 0, agendo: 0 })).toEqual({
      completo: { sobreAnterior: null, sobreDejoDatos: null },
      llegoCalendly: { sobreAnterior: null, sobreDejoDatos: null },
      agendo: { sobreAnterior: null, sobreDejoDatos: null },
    });
  });
});

describe("embudoDelFormulario", () => {
  it("un parcial y su completa son UN registro, en el canal de la completa", async () => {
    await db.insert(submissions).values([
      envio("t1", "2026-09-10T15:00:00Z", { esParcial: true }),
      envio("t1", "2026-09-10T15:05:00Z", { ...meta, leadQuality: "Low" }),
    ]);
    const r = await embudoDelFormulario(db, { programId, rango: RANGO });
    expect(r.total).toEqual({ dejoDatos: 1, completo: 1, llegoCalendly: 0, agendo: 0 });
    expect(r.filas.find((f) => f.canalClave === "facebook")).toMatchObject({ canal: "Facebook", area: "paid", dejoDatos: 1, completo: 1 });
  });

  it("un parcial solo dejó datos y no completó", async () => {
    await db.insert(submissions).values(envio("t1", "2026-09-10T15:00:00Z", { ...meta, esParcial: true }));
    const r = await embudoDelFormulario(db, { programId, rango: RANGO });
    expect(r.total).toEqual({ dejoDatos: 1, completo: 0, llegoCalendly: 0, agendo: 0 });
  });

  it("un parcial sin fecha usa el mismo día de creación en el embudo y en ROAS", async () => {
    const [parcial] = await db.insert(submissions).values({
      leadId,
      sourceId,
      token: "parcial-sin-fecha",
      esParcial: true,
      fechaEnvio: null,
      createdAt: new Date("2026-09-10T23:30:00-05:00"),
      ...meta,
    }).returning();

    const dia = { desde: "2026-09-10", hasta: "2026-09-10" };
    const embudo = await embudoDelFormulario(db, { programId, rango: dia });
    const roas = await cargarRoasDePauta(db, programId, dia, "2026-09-10");

    expect(embudo.total).toMatchObject({ dejoDatos: 1, completo: 0 });
    expect(roas.envios.find((fila) => fila.envioId === parcial.id)?.diaEnvio).toBe("2026-09-10");
    expect(embudo.filas.find((fila) => fila.dejoDatos === 1)).toBeDefined();
  });

  it("agendó es el hecho con_calendly, y quien agendó también llegó al Calendly", async () => {
    await db.insert(submissions).values(envio("t1", "2026-09-10T15:00:00Z", { ...meta, calificacion: "con_calendly" }));
    const r = await embudoDelFormulario(db, { programId, rango: RANGO });
    expect(r.total).toEqual({ dejoDatos: 1, completo: 1, llegoCalendly: 1, agendo: 1 });
    expect(r.sinCalidad).toBe(0);
  });

  it("High sin agenda llegó al Calendly; Low no; sin calidad se cuenta aparte", async () => {
    await db.insert(submissions).values([
      envio("alto", "2026-09-10T15:00:00Z", { esParcial: true, leadQuality: " high " }),
      envio("bajo", "2026-09-10T15:00:00Z", { leadQuality: "Low" }),
      envio("viejo", "2026-09-10T15:00:00Z", {}),
    ]);
    const r = await embudoDelFormulario(db, { programId, rango: RANGO });
    expect(r.total).toEqual({ dejoDatos: 3, completo: 2, llegoCalendly: 1, agendo: 0 });
    expect(r.sinCalidad).toBe(1);
  });

  it("no lee la variable estado: con_calendly_sin_agenda sin calidad NO llegó", async () => {
    await db.insert(submissions).values(envio("t1", "2026-09-10T15:00:00Z", { calificacion: "con_calendly_sin_agenda" }));
    const r = await embudoDelFormulario(db, { programId, rango: RANGO });
    expect(r.total.llegoCalendly).toBe(0);
  });

  it("cuenta por el día del primer envío en Bogotá, y completa aunque termine después del rango", async () => {
    await db.insert(submissions).values([
      // 23:30 del 30-sep en Bogotá (ya 1-oct en UTC): dentro.
      envio("borde", "2026-10-01T04:30:00Z", { esParcial: true }),
      envio("borde", "2026-10-01T15:00:00Z", {}),
      // 19:00 del 31-ago en Bogotá (1-sep 00:00 UTC): fuera.
      envio("antes", "2026-09-01T00:00:00Z", {}),
      // Sin fecha de envío: usa created_at; este queda fuera del rango.
      { leadId, sourceId, token: "sin-fecha", esParcial: false, fechaEnvio: null, createdAt: new Date("2026-10-02T10:00:00-05:00") },
    ]);
    const r = await embudoDelFormulario(db, { programId, rango: RANGO });
    expect(r.total).toEqual({ dejoDatos: 1, completo: 1, llegoCalendly: 0, agendo: 0 });
  });

  it("el mismo token en dos fuentes son dos registros; otro programa no cuenta", async () => {
    const segunda = await db.insert(sources).values({ programId, nombre: "Dapta" }).returning().then(([f]) => f.id);
    await db.insert(submissions).values([
      envio("t1", "2026-09-10T15:00:00Z", {}),
      { ...envio("t1", "2026-09-10T15:00:00Z", {}), sourceId: segunda },
      { ...envio("t1", "2026-09-10T15:00:00Z", {}), leadId: otroLeadId, sourceId: otraFuenteId },
    ]);
    const r = await embudoDelFormulario(db, { programId, rango: RANGO });
    expect(r.total.dejoDatos).toBe(2);
  });

  it("todo par con UTM forma un canal y Sin UTM se muestra siempre", async () => {
    await db.insert(submissions).values(envio("t1", "2026-09-10T15:00:00Z", { utmSource: "tiktok", utmMedium: "video" }));
    const r = await embudoDelFormulario(db, { programId, rango: RANGO });
    const de = (o: string) => r.filas.find((f) => f.origen === o);
    expect(de("canal")).toMatchObject({ dejoDatos: 1, canal: "Tiktok", area: "organico" });
    expect(de("sin_utm")).toMatchObject({ dejoDatos: 0 });
    expect(r.filas.map((f) => f.origen)).toEqual(["canal", "sin_utm"]);
  });

  it("conserva áreas distintas cuando el mismo source llega con medios diferentes", async () => {
    await db.insert(submissions).values([
      envio("paid", "2026-09-10T15:00:00Z", { utmSource: "facebook", utmMedium: "cpc" }),
      envio("organico", "2026-09-10T15:01:00Z", { utmSource: "facebook", utmMedium: "organic" }),
    ]);
    const r = await embudoDelFormulario(db, { programId, rango: RANGO });
    expect(r.filas.filter((f) => f.canalClave === "facebook").map((f) => [f.area, f.dejoDatos])).toEqual([
      ["organico", 1],
      ["paid", 1],
    ]);
  });

  it("No agendaron comparte universo con su lista y sale al recibir una cita vigente", async () => {
    const [closer] = await db.insert(users).values({ email: "closer@prueba.test", rol: "closer", closerId: "Ana" }).returning();
    const nuevos = await db.insert(leads).values([
      { fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: "b@c.co", nombre: "B" },
      { fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: "c@c.co", nombre: "C" },
    ]).returning();
    await db.update(leads).set({ nombre: "A" }).where(eq(leads.id, leadId));
    const [sinCita, yaAgendado, vigenteTrasAnulado] = await db.insert(deals).values([
      { programId, leadId, ownerUserId: closer.id, etapa: "calificado" },
      { programId, leadId: nuevos[0].id, ownerUserId: closer.id, etapa: "agendado" },
      { programId, leadId: nuevos[1].id, ownerUserId: closer.id, etapa: "calificado" },
    ]).returning();
    await db.insert(deals).values({
      programId,
      leadId: nuevos[1].id,
      ownerUserId: closer.id,
      etapa: "agendado",
      anuladoEn: new Date("2026-09-11T15:00:00Z"),
      anuladoPor: closer.id,
      motivoAnulacion: "Corrección",
    });
    await db.insert(submissions).values([
      envio("sin-cita", "2026-09-10T15:00:00Z", { leadQuality: "High" }),
      { ...envio("ya-agendado", "2026-09-10T16:00:00Z", { leadQuality: "High" }), leadId: nuevos[0].id },
      { ...envio("anulado", "2026-09-10T17:00:00Z", { leadQuality: "High" }), leadId: nuevos[1].id },
      { ...envio("otro-programa", "2026-09-10T18:00:00Z", { leadQuality: "High" }), leadId: otroLeadId, sourceId: otraFuenteId },
    ]);

    const antes = await embudoDelFormulario(db, { programId, rango: RANGO });
    const [listaAntes] = await listaDeMetrica("no_agendaron", { programId, rango: RANGO, hoy: "2026-09-30" }, 1, db);
    expect(antes.total).toEqual({ dejoDatos: 3, completo: 3, llegoCalendly: 3, agendo: 0 });
    expect(antes.noAgendaron).toBe(2);
    expect(listaAntes.subtotal.cantidad).toBe(antes.noAgendaron);
    expect(new Set(listaAntes.filas.map((fila) => fila.dealId))).toEqual(new Set([sinCita.id, vigenteTrasAnulado.id]));
    expect(listaAntes.filas.some((fila) => fila.dealId === yaAgendado.id)).toBe(false);

    await db.insert(calls).values({
      programId,
      dealId: sinCita.id,
      closerUserId: closer.id,
      fechaAgenda: new Date("2026-09-11T15:00:00Z"),
    });
    const despues = await embudoDelFormulario(db, { programId, rango: RANGO });
    const [listaDespues] = await listaDeMetrica("no_agendaron", { programId, rango: RANGO, hoy: "2026-09-30" }, 1, db);
    expect(despues.total).toEqual(antes.total);
    expect(despues.noAgendaron).toBe(1);
    expect(listaDespues.subtotal.cantidad).toBe(despues.noAgendaron);
    expect(listaDespues.filas.map((fila) => fila.dealId)).toEqual([vigenteTrasAnulado.id]);
  });

  // Atrapa: No agendaron ignoraba el filtro de closer y devolvía el total del programa (554, revisión de #319).
  it("No agendaron con un closer trae solo los deals de ese closer", async () => {
    const [ana, beto] = await db.insert(users).values([
      { email: "ana@prueba.test", rol: "closer", closerId: "Ana" },
      { email: "beto@prueba.test", rol: "closer", closerId: "Beto" },
    ]).returning();
    const [otroLead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: "b@c.co", nombre: "B" }).returning();
    const [deDeAna, deDeBeto] = await db.insert(deals).values([
      { programId, leadId, ownerUserId: ana.id, etapa: "calificado" },
      { programId, leadId: otroLead.id, ownerUserId: beto.id, etapa: "calificado" },
    ]).returning();
    await db.insert(submissions).values([
      envio("de-ana", "2026-09-10T15:00:00Z", { leadQuality: "High" }),
      { ...envio("de-beto", "2026-09-10T16:00:00Z", { leadQuality: "High" }), leadId: otroLead.id },
    ]);

    const ids = async (claveCloser?: string) => {
      const [lista] = await listaDeMetrica("no_agendaron", { programId, rango: RANGO, hoy: "2026-09-30", ...(claveCloser ? { claveCloser } : {}) }, 1, db);
      return lista.filas.map((fila) => fila.dealId).sort();
    };
    expect(await ids()).toEqual([deDeAna.id, deDeBeto.id].sort());
    expect(await ids(ana.id)).toEqual([deDeAna.id]);
    expect(await ids(beto.id)).toEqual([deDeBeto.id]);
    expect(await ids("00000000-0000-4000-8000-000000000000")).toEqual([]);
  });

  // Falla si un closer vuelve a ver en No agendaron los deals de otro closer (decisión 1 del 561): el alcance de quien pide
  // acota la lista y su total, en la pantalla y en el MCP.
  it("No agendaron con el alcance de un closer trae solo los deals que ese closer abre", async () => {
    const [ana, beto] = await db.insert(users).values([
      { email: "ana-alcance@prueba.test", rol: "closer", closerId: "Ana" },
      { email: "beto-alcance@prueba.test", rol: "closer", closerId: "Beto" },
    ]).returning();
    const [otroLead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: "alcance@c.co", nombre: "B" }).returning();
    const [deDeAna] = await db.insert(deals).values([
      { programId, leadId, ownerUserId: ana.id, etapa: "calificado" },
      { programId, leadId: otroLead.id, ownerUserId: beto.id, etapa: "calificado" },
    ]).returning();
    await db.insert(submissions).values([
      envio("alcance-ana", "2026-09-10T15:00:00Z", { leadQuality: "High" }),
      { ...envio("alcance-beto", "2026-09-10T16:00:00Z", { leadQuality: "High" }), leadId: otroLead.id },
    ]);
    const [lista] = await listaDeMetrica("no_agendaron", { programId, rango: RANGO, hoy: "2026-09-30", alcanceDelRol: { tipo: "dueno", userId: ana.id } }, 1, db);
    expect(lista.filas.map((fila) => fila.dealId)).toEqual([deDeAna.id]);
    expect(lista.subtotal.cantidad).toBe(1);
  });

  it("No agendaron cuenta personas y muestra el deal abierto, en cualquier orden de inserción", async () => {
    const [closer] = await db.insert(users).values({ email: "closer@prueba.test", rol: "closer", closerId: "Ana" }).returning();
    const [soloPerdido] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: "p@c.co", nombre: "P" }).returning();
    const [abierto] = await db.insert(deals).values([
      { programId, leadId, ownerUserId: closer.id, etapa: "calificado", createdAt: new Date("2026-09-12T15:00:00Z") },
    ]).returning();
    await db.insert(deals).values([
      { programId, leadId, ownerUserId: closer.id, etapa: "cierre_perdido", createdAt: new Date("2026-08-01T15:00:00Z") },
      { programId, leadId: soloPerdido.id, ownerUserId: closer.id, etapa: "cierre_perdido" },
    ]);
    await db.insert(submissions).values([
      envio("segundo", "2026-09-12T15:00:00Z", { leadQuality: "High" }),
      envio("primero", "2026-09-10T15:00:00Z", { leadQuality: "High" }),
      { ...envio("perdido", "2026-09-10T16:00:00Z", { leadQuality: "High" }), leadId: soloPerdido.id },
    ]);

    const embudo = await embudoDelFormulario(db, { programId, rango: RANGO });
    const [lista] = await listaDeMetrica("no_agendaron", { programId, rango: RANGO, hoy: "2026-09-30" }, 1, db);
    expect(embudo.total.llegoCalendly).toBe(3);
    expect(embudo.noAgendaron).toBe(1);
    expect(lista.subtotal.cantidad).toBe(1);
    expect(lista.filas.map((fila) => [fila.dealId, fila.fecha])).toEqual([[abierto.id, "2026-09-10"]]);
  });
});
