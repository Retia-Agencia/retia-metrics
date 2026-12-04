import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { calls, deals, leads, programs } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { listaDeMetrica } from "@/lib/queries/metricas-con-filas";
import { showPorCitaDelRango } from "@/lib/queries/tasa-show-por-cita";
import { armarVistaDelDashboard } from "@/lib/queries/vista-dashboard";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";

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
});
