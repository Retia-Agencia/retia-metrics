import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { calls, deals, leads, programs } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { listaDeMetrica } from "@/lib/queries/metricas-con-filas";
import { agendasCreadasPorDia, resultadoDeCitasPorDia, showPorCitaDelRango, showPorCitaDeRangos } from "@/lib/queries/tasa-show-por-cita";
import { armarVistaDelDashboard } from "@/lib/queries/vista-dashboard";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { duenoDePrueba } from "./helpers/dueno-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;

beforeAll(async () => ({ db, cerrar, vaciar } = await crearBaseReutilizable()));
beforeEach(async () => vaciar());
afterAll(async () => cerrar());

describe("% de show por cita", () => {
  it("un recorte por ids vacío no incluye ninguna cita", async () => {
    const dia = "2026-10-14";
    const ahora = new Date(`${dia}T23:59:59.999-05:00`);
    const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "tasas", nombre: "Tasas" }).returning();
    const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programa.id, emailNormalizado: "corte-vacio@retia.co" }).returning();
    const [deal] = await db.insert(deals).values({ programId: programa.id, leadId: lead.id, etapa: "atendido" }).returning();
    await db.insert(calls).values({ programId: programa.id, dealId: deal.id, fechaAgenda: new Date(`${dia}T09:00:00-05:00`), resultado: "show" });

    const show = await showPorCitaDelRango({
      programId: programa.id,
      rango: { desde: dia, hasta: dia },
      soloDealsDe: { ids: [] },
    }, ahora, db);

    expect(show).toMatchObject({ citasDelDia: 0, citasQueYaDebianOcurrir: 0, realizadas: 0, porcentaje: null });
  });

  it("se separa del % por deal y cada conteo coincide con su lista", async () => {
    const dia = "2026-10-14";
    const ahora = new Date(`${dia}T23:59:59.999-05:00`);
    const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "tasas", nombre: "Tasas" }).returning();
    const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programa.id, emailNormalizado: "dos-citas@retia.co" }).returning();
    const [deal] = await db.insert(deals).values({ programId: programa.id, leadId: lead.id, etapa: "atendido" }).returning();
    // Un deal con dos citas el mismo día: por deal es 1 de 1 con show; por cita, 1 de 2.
    await db.insert(calls).values([
      { programId: programa.id, dealId: deal.id, fechaAgenda: new Date(`${dia}T09:00:00-05:00`), createdAt: new Date(`${dia}T08:00:00-05:00`), resultado: "show" },
      { programId: programa.id, dealId: deal.id, fechaAgenda: new Date(`${dia}T11:00:00-05:00`), createdAt: new Date(`${dia}T08:30:00-05:00`), resultado: "no_show" },
    ]);

    const [vista, showPorCita] = await Promise.all([
      armarVistaDelDashboard({ programId: programa.id, hoy: dia, periodo: { preset: "hoy" }, preset: "hoy", claveCloser: null, ahora }, db),
      showPorCitaDelRango({ programId: programa.id, rango: { desde: dia, hasta: dia }, claveCloser: null }, ahora, db),
    ]);
    expect(showPorCita).toMatchObject({ citasDelDia: 2, citasQueYaDebianOcurrir: 2, realizadas: 1, porcentaje: 0.5 });
    expect(vista.embudo.razonShow.valor).toBe(1);

    const filtros = { programId: programa.id, rango: { desde: dia, hasta: dia }, hoy: dia, ahora };
    const total = async (metrica: "citas_debidas" | "shows") =>
      (await listaDeMetrica(metrica, filtros, 1, db))[0]!.filas.length;
    expect(await total("citas_debidas")).toBe(showPorCita.citasQueYaDebianOcurrir);
    expect(await total("shows")).toBe(showPorCita.realizadas);
  });

  it("una cita que todavía no llega no cuenta en el denominador", async () => {
    const dia = "2026-10-14";
    const ahora = new Date(`${dia}T10:00:00-05:00`);
    const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "tasas", nombre: "Tasas" }).returning();
    const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programa.id, emailNormalizado: "tarde@retia.co" }).returning();
    const [deal] = await db.insert(deals).values({ programId: programa.id, leadId: lead.id, etapa: "agendado" }).returning();
    await db.insert(calls).values([
      { programId: programa.id, dealId: deal.id, fechaAgenda: new Date(`${dia}T09:00:00-05:00`), resultado: "show" },
      { programId: programa.id, dealId: deal.id, fechaAgenda: new Date(`${dia}T15:00:00-05:00`) },
    ]);

    const showPorCita = await showPorCitaDelRango({ programId: programa.id, rango: { desde: dia, hasta: dia }, claveCloser: null }, ahora, db);
    expect(showPorCita).toMatchObject({ citasDelDia: 2, citasQueYaDebianOcurrir: 1, realizadas: 1, porcentaje: 1 });
  });

  it("un show marcado antes de su hora cuenta igual en Realizadas, en el numerador del % de show y en su lista", async () => {
    const dia = "2026-10-14";
    const ahora = new Date(`${dia}T10:00:00-05:00`);
    const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "tasas", nombre: "Tasas" }).returning();
    const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programa.id, emailNormalizado: "show-anticipado@retia.co" }).returning();
    const [deal] = await db.insert(deals).values({ programId: programa.id, leadId: lead.id, etapa: "atendido" }).returning();
    await db.insert(calls).values({
      programId: programa.id,
      dealId: deal.id,
      fechaAgenda: new Date(`${dia}T15:00:00-05:00`),
      resultado: "show",
    });

    const [vista, showPorCita] = await Promise.all([
      armarVistaDelDashboard({ programId: programa.id, hoy: dia, periodo: { preset: "hoy" }, preset: "hoy", claveCloser: null, ahora }, db),
      showPorCitaDelRango({ programId: programa.id, rango: { desde: dia, hasta: dia }, claveCloser: null }, ahora, db),
    ]);
    const filtros = { programId: programa.id, rango: { desde: dia, hasta: dia }, hoy: dia, ahora };
    const [listaDeShows] = await listaDeMetrica("shows", filtros, 1, db);

    expect(vista.embudo.llamadasConShow).toBe(1);
    expect(showPorCita).toMatchObject({ citasQueYaDebianOcurrir: 1, realizadas: 1, porcentaje: 1 });
    expect(listaDeShows!.filas).toHaveLength(showPorCita.realizadas);
  });

  it("una cancelada no entra al denominador y una cita sin marcar es un dato que falta (378, ADR 0115 N3)", async () => {
    const dia = "2026-10-14";
    const ahora = new Date(`${dia}T23:59:59.999-05:00`);
    const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "tasas", nombre: "Tasas" }).returning();
    const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programa.id, emailNormalizado: "mezcla@retia.co" }).returning();
    const [deal] = await db.insert(deals).values({ programId: programa.id, leadId: lead.id, etapa: "agendado" }).returning();
    await db.insert(calls).values([
      { programId: programa.id, dealId: deal.id, fechaAgenda: new Date(`${dia}T09:00:00-05:00`), resultado: "show" },
      { programId: programa.id, dealId: deal.id, fechaAgenda: new Date(`${dia}T10:00:00-05:00`), resultado: "agendada" },
      { programId: programa.id, dealId: deal.id, fechaAgenda: new Date(`${dia}T11:00:00-05:00`), resultado: "cancelada" },
    ]);

    const showPorCita = await showPorCitaDelRango({ programId: programa.id, rango: { desde: dia, hasta: dia }, claveCloser: null }, ahora, db);
    // La cancelada queda fuera de TODO; la sin marcar sigue en el denominador pero se cuenta aparte.
    expect(showPorCita).toMatchObject({ citasDelDia: 2, citasQueYaDebianOcurrir: 2, realizadas: 1, sinMarcar: 1, porcentaje: 0.5 });

    // La cifra y su lista dan lo mismo: el caso que las hacía divergir era la cancelada.
    const filtros = { programId: programa.id, rango: { desde: dia, hasta: dia }, hoy: dia, ahora };
    const total = async (metrica: "citas_debidas" | "citas_sin_marcar") =>
      (await listaDeMetrica(metrica, filtros, 1, db))[0]!.filas.length;
    expect(await total("citas_debidas")).toBe(showPorCita.citasQueYaDebianOcurrir);
    expect(await total("citas_sin_marcar")).toBe(showPorCita.sinMarcar);
  });

  it("si ninguna cita debida tiene resultado, el porcentaje no es 0,0 %: es null", async () => {
    const dia = "2026-10-14";
    const ahora = new Date(`${dia}T23:59:59.999-05:00`);
    const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "tasas", nombre: "Tasas" }).returning();
    const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programa.id, emailNormalizado: "sin-marcar@retia.co" }).returning();
    const [deal] = await db.insert(deals).values({ programId: programa.id, leadId: lead.id, etapa: "agendado" }).returning();
    await db.insert(calls).values([
      { programId: programa.id, dealId: deal.id, fechaAgenda: new Date(`${dia}T09:00:00-05:00`), resultado: "agendada" },
      { programId: programa.id, dealId: deal.id, fechaAgenda: new Date(`${dia}T10:00:00-05:00`), resultado: "agendada" },
    ]);
    const showPorCita = await showPorCitaDelRango({ programId: programa.id, rango: { desde: dia, hasta: dia }, claveCloser: null }, ahora, db);
    expect(showPorCita).toMatchObject({ citasQueYaDebianOcurrir: 2, realizadas: 0, sinMarcar: 2, porcentaje: null });
  });

  // Falla si los cuatro grupos no suman Citas (una reagendada o una anulada que entra, una cita suelta que se pierde, una de
  // hoy en el grupo equivocado), o si una vencida sin resultado se cuenta como No asistió o desaparece. También si la lista de
// citas futuras deja fuera la de un deal de cortesía que Por venir sí cuenta.
  it("el resultado por día reparte las Citas en cuatro grupos y deja aparte canceladas y reagendadas", async () => {
    const [ayer, hoy] = ["2026-10-13", "2026-10-14"];
    const ahora = new Date(`${hoy}T12:00:00-05:00`);
    const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "resultado", nombre: "Resultado" }).returning();
    const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programa.id, emailNormalizado: "resultado@retia.co" }).returning();
    const [deal] = await db.insert(deals).values({ programId: programa.id, leadId: lead.id, etapa: "agendado" }).returning();
    const [leadDeCortesia] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programa.id, emailNormalizado: "cortesia@retia.co" }).returning();
    const [cortesia] = await db.insert(deals).values({ programId: programa.id, leadId: leadDeCortesia.id, etapa: "agendado", cortesia: true }).returning();
    const quienAnula = await duenoDePrueba(db, programa.id);
    const cita = (dia: string, hora: string, resultado: typeof calls.$inferInsert.resultado, extra: Partial<typeof calls.$inferInsert> = {}) => ({
      programId: programa.id, dealId: deal.id, resultado, fechaAgenda: new Date(`${dia}T${hora}:00-05:00`), createdAt: new Date(`${ayer}T07:00:00-05:00`), ...extra,
    });
    await db.insert(calls).values([
      cita(ayer, "09:00", "show"),
      cita(ayer, "10:00", "agendada"),
      cita(ayer, "11:00", "reagendada"),
      cita(ayer, "12:00", "show", { dealId: null }),
      cita(ayer, "13:00", "show", { anuladoEn: new Date(), anuladoPor: quienAnula }),
      cita(hoy, "09:00", "agendada"),
      cita(hoy, "10:00", "no_show"),
      cita(hoy, "11:00", "cancelada"),
      cita(hoy, "15:00", "agendada"),
      cita(hoy, "16:00", "agendada", { dealId: cortesia.id }),
    ]);

    const alcance = { programId: programa.id, rango: { desde: ayer, hasta: hoy } };
    const dias = await resultadoDeCitasPorDia(alcance, ahora, db);
    expect(dias).toEqual([
      { dia: ayer, realizadas: 2, noAsistio: 0, sinResultado: 1, porVenir: 0, canceladas: 0, reagendadas: 1, citasQueYaDebianOcurrir: 3 },
      { dia: hoy, realizadas: 0, noAsistio: 1, sinResultado: 1, porVenir: 2, canceladas: 1, reagendadas: 0, citasQueYaDebianOcurrir: 2 },
    ]);
    const suma = (campo: Exclude<keyof (typeof dias)[number], "dia">) => dias.reduce((total, dia) => total + dia[campo], 0);
    const total = async (metrica: "agendas" | "citas_sin_marcar" | "citas_debidas" | "agendas_futuras") =>
      (await listaDeMetrica(metrica, { ...alcance, hoy, ahora }, 1, db))[0]!.subtotal.cantidad;
    expect(suma("realizadas") + suma("noAsistio") + suma("sinResultado") + suma("porVenir")).toBe(await total("agendas"));
    expect(suma("sinResultado")).toBe(await total("citas_sin_marcar"));
    expect(suma("citasQueYaDebianOcurrir")).toBe(await total("citas_debidas"));
    expect(suma("porVenir")).toBe(await total("agendas_futuras"));
    // Agendar se cuenta el día en que se creó la cita, y con closer no hay cifra en vez de un cero.
    expect(await agendasCreadasPorDia(alcance, db)).toEqual(new Map([[ayer, 9]]));
    expect(await agendasCreadasPorDia({ ...alcance, claveCloser: quienAnula }, db)).toBeNull();
  });

  it("leído por conjunto da lo mismo que cada rango solo, sin cruzar programas (438)", async () => {
    // Falla si showPorCitaDeRangos reparte mal los días o junta los alcances: una columna de la tabla de Pauta tomaría
    // citas de otro programa, de otra cohorte, anuladas o de un recorte vacío, y su % de show no sería el de ese rango.
    const ahora = new Date("2026-10-31T23:59:59-05:00");
    const [a, b, ajeno, vacio, recortado] = await db.insert(programs).values([
      { ...PROGRAMA_DE_PRUEBA, slug: "show-a", nombre: "A" },
      { ...PROGRAMA_DE_PRUEBA, slug: "show-b", nombre: "B" },
      { ...PROGRAMA_DE_PRUEBA, slug: "show-ajeno", nombre: "Ajeno" },
      { ...PROGRAMA_DE_PRUEBA, slug: "show-vacio", nombre: "Vacío" },
      { ...PROGRAMA_DE_PRUEBA, slug: "show-recortado", nombre: "Recortado" },
    ]).returning();
    const [cohorteA, cohorteB] = await insertarCiclosDePrueba(db, [
      { programId: a.id, codigo: "A1", metaCupos: 10 },
      { programId: b.id, codigo: "B1", metaCupos: 10 },
    ]);
    const quienAnula = await duenoDePrueba(db, a.id);
    let n = 0;
    const cita = async (programId: string, cohortId: string | null, dia: string, resultado: typeof calls.$inferInsert.resultado, anulada = false) => {
      const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: `conjunto-${++n}@retia.co` }).returning();
      const [deal] = await db.insert(deals).values({ programId, leadId: lead.id, cohortId, etapa: "agendado" }).returning();
      await db.insert(calls).values({
        programId, dealId: deal.id, fechaAgenda: new Date(`${dia}T09:00:00-05:00`), resultado,
        ...(anulada ? { anuladoEn: new Date(), anuladoPor: quienAnula } : {}),
      });
    };
    await cita(a.id, cohorteA.id, "2026-10-02", "show");
    await cita(a.id, cohorteA.id, "2026-10-02", "agendada");
    await cita(a.id, cohorteA.id, "2026-10-07", "show");
    await cita(a.id, cohorteA.id, "2026-10-07", "cancelada");
    await cita(a.id, cohorteA.id, "2026-10-13", "no_show");
    await cita(a.id, cohorteA.id, "2026-10-14", "agendada");
    await cita(a.id, cohorteA.id, "2026-10-02", "show", true);
    await cita(a.id, null, "2026-10-02", "show");
    await cita(b.id, cohorteB.id, "2026-10-05", "show");
    await cita(b.id, cohorteB.id, "2026-10-20", "no_show");
    await cita(ajeno.id, null, "2026-10-02", "show");
    await cita(recortado.id, null, "2026-10-03", "show");

    const deA = { programId: a.id, cohorteId: cohorteA.id, claveCloser: null };
    const deB = { programId: b.id, cohorteId: cohorteB.id, claveCloser: null };
    const pedidos = [
      { ...deA, rango: { desde: "2026-10-01", hasta: "2026-10-15" } },
      { ...deA, rango: { desde: "2026-10-01", hasta: "2026-10-04" } },
      { ...deA, rango: { desde: "2026-10-05", hasta: "2026-10-11" } },
      { ...deA, rango: { desde: "2026-10-12", hasta: "2026-10-15" } },
      { ...deB, rango: { desde: "2026-10-04", hasta: "2026-10-25" } },
      { ...deB, rango: { desde: "2026-10-18", hasta: "2026-10-25" } },
      { programId: vacio.id, claveCloser: null, rango: { desde: "2026-10-01", hasta: "2026-10-31" } },
      { programId: recortado.id, claveCloser: null, soloDealsDe: { ids: [] }, rango: { desde: "2026-10-01", hasta: "2026-10-31" } },
    ];

    const conjunto = await showPorCitaDeRangos(pedidos, ahora, db);
    const sueltos = [];
    for (const pedido of pedidos) sueltos.push(await showPorCitaDelRango(pedido, ahora, db));
    expect(conjunto).toEqual(sueltos);
    // El ancla: ni la anulada, ni la de otra cohorte, ni la del programa ajeno entran al total de A.
    expect(conjunto[0]).toMatchObject({ citasDelDia: 5, realizadas: 2, sinMarcar: 2 });
    expect(conjunto[7]).toMatchObject({ citasDelDia: 0, porcentaje: null });
    // Un programa con dos alcances distintos fuera del rango no se puede leer junto: se dice, no se mezcla.
    await expect(showPorCitaDeRangos([pedidos[0], { ...pedidos[1], cohorteId: null }], ahora, db)).rejects.toThrow(/filtros distintos/);
  });
});
