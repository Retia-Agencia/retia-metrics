import { abonoDePrueba } from "./helpers/catalogo-de-prueba";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { calls, dealEtapaHistorial, deals, leads, programs, reglasComision, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { armarVistaDelDashboard } from "@/lib/queries/vista-dashboard";
import { comisionesPorCloser } from "@/lib/queries/comision";
import { armarVistaDeMisMetricas } from "@/lib/queries/mi-espacio-metricas";
import { cajaRecaudada, embudoDelRango } from "@/lib/queries/dashboard";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";

const HOY = "2026-10-02";
let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => {
  await vaciar();
}, 60_000);

afterAll(async () => cerrar());

describe("read model de Mis métricas", () => {
  it("cuadra con el dashboard filtrado por el mismo closer, incluida comisión", async () => {
    const [programa] = await db.insert(programs).values({
      ...PROGRAMA_DE_PRUEBA,
      slug: "programa-a",
      nombre: "Programa A",
    }).returning();
    const [closer] = await db.insert(users).values({ email: "ana@retia.co", rol: "closer", closerId: "Ana" }).returning();
    await db.insert(reglasComision).values({ programId: programa.id, userId: closer.id, vigenteDesde: "2026-01-01", porcentaje: "10" });
    const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programa.id, emailNormalizado: "lead@retia.co" }).returning();
    const [deal] = await db.insert(deals).values({
      programId: programa.id,
      leadId: lead.id,
      ownerUserId: closer.id,
      etapa: "ganado_parcial",
      valorVendidoUsd: "1000",
    }).returning();
    await db.insert(dealEtapaHistorial).values({
      dealId: deal.id,
      de: "atendido",
      a: "ganado_parcial",
      fecha: new Date("2026-10-02T15:00:00Z"),
    });
    const [otro] = await db.insert(users).values({ email: "otro@retia.co", rol: "closer", closerId: "Otro" }).returning();
    await db.insert(calls).values([
      { programId: programa.id, dealId: deal.id, closerUserId: closer.id, fechaAgenda: new Date("2026-10-02T14:00:00Z"), resultado: "show" },
      { programId: programa.id, dealId: deal.id, closerUserId: closer.id, fechaAgenda: new Date("2026-10-02T16:00:00Z"), resultado: "no_show" },
      { programId: programa.id, dealId: deal.id, closerUserId: otro.id, fechaAgenda: new Date("2026-10-02T17:00:00Z"), resultado: "show" },
    ]);
    await abonoDePrueba(db, { dealId: deal.id, programId: programa.id, closerId: "Ana", fecha: HOY, monto: "250", moneda: "USD" });

    const entrada = { programId: programa.id, hoy: HOY, preset: "hoy", claveCloser: closer.id };
    const [dashboard, miEspacio, comisiones] = await Promise.all([
      armarVistaDelDashboard(entrada, db),
      armarVistaDeMisMetricas({ programa: { id: programa.id, slug: programa.slug, nombre: programa.nombre }, closerUserId: closer.id, hoy: HOY, periodo: { preset: "hoy" }, origen: "/mi-espacio?tab=metricas" }, db),
      comisionesPorCloser({ programId: programa.id, rango: { desde: HOY, hasta: HOY } }, db),
    ]);

    expect(miEspacio.a).toMatchObject({
      agendas: dashboard.embudo.agendas,
      shows: dashboard.embudo.llamadasConShow,
      cierres: dashboard.embudo.cierres,
      razonCierre: dashboard.embudo.razonCierre,
      caja: dashboard.caja,
      noShows: 1,
    });
    expect(comisiones).toMatchObject([{ userId: closer.id, totalUsd: 25 }]);
    expect(comisiones[0]).toMatchObject(miEspacio.a.comision);
    for (const detalle of Object.values(miEspacio.detalles)) {
      expect(detalle.href).toContain("/p/programa-a/hub/lista?");
      expect(detalle.href).toMatch(/closer=[a-f0-9]{64}/);
      expect(detalle.href).not.toContain("Ana");
      expect(detalle.desgloses.porCloser).toEqual([]);
    }
  });
});

describe("ticket 167: el closer se identifica por users.id", () => {
  async function sembrarPrograma() {
    const [programa] = await db.insert(programs).values({
      ...PROGRAMA_DE_PRUEBA,
      slug: "programa-a",
      nombre: "Programa A",
    }).returning();
    return programa;
  }

  async function sembrarDealVendido(programaId: string, ownerUserId: string) {
    const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programaId, emailNormalizado: `lead-${ownerUserId}@retia.co` }).returning();
    const [deal] = await db.insert(deals).values({
      programId: programaId,
      leadId: lead.id,
      ownerUserId,
      etapa: "ganado_parcial",
      valorVendidoUsd: "1000",
    }).returning();
    await db.insert(dealEtapaHistorial).values({
      dealId: deal.id,
      de: "atendido",
      a: "ganado_parcial",
      fecha: new Date("2026-10-02T15:00:00Z"),
    });
    return deal;
  }

  it("(a) un closer SIN closer_id cuenta por su users.id en Mi espacio y en el dashboard filtrado", async () => {
    const programa = await sembrarPrograma();
    // El closer no tiene el texto `closer_id`: antes del 167 esto reventaba Mi espacio
    // y el filtro del dashboard devolvia vacio.
    const [closer] = await db.insert(users).values({ email: "sinid@retia.co", rol: "closer", closerId: null }).returning();
    await db.insert(reglasComision).values({ programId: programa.id, userId: closer.id, vigenteDesde: "2026-01-01", porcentaje: "10" });
    const deal = await sembrarDealVendido(programa.id, closer.id);
    // Su llamada y su abono se registran por FK (ticket 167), sin texto.
    await db.insert(calls).values({
      programId: programa.id, dealId: deal.id, closerUserId: closer.id,
      fechaAgenda: new Date("2026-10-02T14:00:00Z"), resultado: "show",
    });
    await abonoDePrueba(db, {
      dealId: deal.id, programId: programa.id, registradoPorUserId: closer.id,
      fecha: HOY, monto: "250", moneda: "USD",
    });

    const alcance = { programId: programa.id, rango: { desde: HOY, hasta: HOY }, claveCloser: closer.id };
    const embudo = await embudoDelRango(alcance, db);
    const caja = await cajaRecaudada(alcance, db);
    expect(embudo.agendas).toBe(1);
    expect(embudo.llamadasConShow).toBe(1);
    expect(embudo.cierres).toBe(1);
    expect(caja).toEqual([{ moneda: "USD", total: 250 }]);

    const miEspacio = await armarVistaDeMisMetricas(
      { programa: { id: programa.id, slug: programa.slug, nombre: programa.nombre }, closerUserId: closer.id, hoy: HOY, periodo: { preset: "hoy" }, origen: "/mi-espacio?tab=metricas" },
      db,
    );
    expect(miEspacio.a).toMatchObject({ agendas: 1, shows: 1, cierres: 1, caja: [{ moneda: "USD", total: 250 }] });
    expect(miEspacio.a.comision.totalUsd).toBe(25); // 250 recaudados × 10 %
    // Falla si la lista que abre la comisión no es la de los deals que la suman.
    expect(miEspacio.dealsDeLaComision).toEqual([expect.objectContaining({ dealId: deal.id, comisionUsd: 25 })]);
  });

  it("(b) un closer CON closer_id y un abono historico sin FK cuenta igual que antes", async () => {
    const programa = await sembrarPrograma();
    const [closer] = await db.insert(users).values({ email: "conid@retia.co", rol: "closer", closerId: "Ana" }).returning();
    const deal = await sembrarDealVendido(programa.id, closer.id);
    // Historico: el abono SOLO trae el texto, sin FK (como antes del 167); la llamada va por FK (401 M10).
    await db.insert(calls).values({
      programId: programa.id, dealId: deal.id, closerUserId: closer.id,
      fechaAgenda: new Date("2026-10-02T14:00:00Z"), resultado: "show",
    });
    await abonoDePrueba(db, {
      dealId: deal.id, programId: programa.id, closerId: "Ana",
      fecha: HOY, monto: "250", moneda: "USD",
    });

    // Filtrar por su users.id debe recoger lo historico (texto "Ana") y lo de FK.
    const alcance = { programId: programa.id, rango: { desde: HOY, hasta: HOY }, claveCloser: closer.id };
    const embudo = await embudoDelRango(alcance, db);
    const caja = await cajaRecaudada(alcance, db);
    expect(embudo.agendas).toBe(1);
    expect(embudo.cierres).toBe(1);
    expect(caja).toEqual([{ moneda: "USD", total: 250 }]);

    const miEspacio = await armarVistaDeMisMetricas(
      { programa: { id: programa.id, slug: programa.slug, nombre: programa.nombre }, closerUserId: closer.id, hoy: HOY, periodo: { preset: "hoy" }, origen: "/mi-espacio?tab=metricas" },
      db,
    );
    expect(miEspacio.a).toMatchObject({ agendas: 1, shows: 1, cierres: 1, caja: [{ moneda: "USD", total: 250 }] });
  });

  it("(c) un parametro de closer invalido se ignora: la vista es la del programa entero", async () => {
    const programa = await sembrarPrograma();
    const [closer] = await db.insert(users).values({ email: "x@retia.co", rol: "closer", closerId: null }).returning();
    const deal = await sembrarDealVendido(programa.id, closer.id);
    await db.insert(calls).values({
      programId: programa.id, dealId: deal.id, closerUserId: closer.id,
      fechaAgenda: new Date("2026-10-02T14:00:00Z"), resultado: "show",
    });

    // La pagina valida el `?closer=` como uuid y, si no lo es, pasa `null`. Aqui se
    // simula ese `null`: el embudo es el del programa entero, no uno vacio.
    const programaEntero = await embudoDelRango({ programId: programa.id, rango: { desde: HOY, hasta: HOY }, claveCloser: null }, db);
    expect(programaEntero.agendas).toBe(1);
    expect(programaEntero.cierres).toBe(1);
  });
});
