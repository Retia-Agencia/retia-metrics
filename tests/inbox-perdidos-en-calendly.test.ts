import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { deals, leads, programs, sources, submissions, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { EtapaDeal } from "@/lib/deals/etapas";
import { perdidosEnCalendly } from "@/lib/queries/inbox";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";

const AHORA = new Date("2026-10-02T15:00:00.000Z");

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let otroProgramId: string;
let sourceId: string;
let otraSourceId: string;
let ownerId: string;
let n = 0;

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => {
  await vaciar();
  const [programa] = await db
    .insert(programs)
    .values({ ...PROGRAMA_DE_PRUEBA, slug: "p", nombre: "P" })
    .returning();
  const [otro] = await db
    .insert(programs)
    .values({ ...PROGRAMA_DE_PRUEBA, slug: "q", nombre: "Q" })
    .returning();
  programId = programa.id;
  otroProgramId = otro.id;
  const [fuente] = await db.insert(sources).values({ programId, nombre: "Typeform", activo: true }).returning();
  const [otraFuente] = await db.insert(sources).values({ programId, nombre: "Calendly", activo: true }).returning();
  sourceId = fuente.id;
  otraSourceId = otraFuente.id;
  const [owner] = await db.insert(users).values({ email: "maru@retiagrowth.com", rol: "closer", closerId: "Maru" }).returning();
  ownerId = owner.id;
}, 60_000);

afterAll(async () => {
  await cerrar();
});

async function crear(o: {
  minutos?: number;
  programa?: string;
  etapa?: EtapaDeal;
  owner?: string | null;
  parcial?: boolean;
  anulado?: boolean;
  token?: string;
  leadQuality?: string | null;
} = {}) {
  const numero = ++n;
  const programa = o.programa ?? programId;
  const token = o.token ?? `token-${numero}`;
  const [lead] = await db
    .insert(leads)
    .values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programa, emailNormalizado: `lead${numero}@correo.co`, nombre: `Lead ${numero}` })
    .returning();
  const [envio] = await db
    .insert(submissions)
    .values({
      leadId: lead.id,
      sourceId,
      token,
      esParcial: o.parcial ?? true,
      leadQuality: o.leadQuality === undefined ? "High" : o.leadQuality,
      fechaEnvio: new Date(AHORA.getTime() - (o.minutos ?? 6) * 60_000),
      utmSource: "facebook",
      utmMedium: "paid_social",
      utmCampaign: "octubre",
    })
    .returning();
  const anulacion = o.anulado
    ? { anuladoEn: AHORA, anuladoPor: ownerId, motivoAnulacion: "error de tecleo" }
    : {};
  const [deal] = await db
    .insert(deals)
    .values({
      leadId: lead.id,
      programId: programa,
      submissionOrigenId: envio.id,
      ownerUserId: o.owner ?? null,
      etapa: o.etapa ?? "potencial",
      ...anulacion,
    })
    .returning();
  return { dealId: deal.id, token };
}

async function completar(token: string, fuente: string = sourceId) {
  await db.insert(submissions).values({ sourceId: fuente, token, esParcial: false, fechaEnvio: AHORA });
}

describe("perdidosEnCalendly", () => {
  it("incluye un parcial de hace 6 minutos con sus minutos y origen", async () => {
    const { dealId } = await crear();
    const filas = await perdidosEnCalendly(db, programId, AHORA);
    expect(filas).toEqual([
      expect.objectContaining({
        dealId,
        minutos: 6,
        origen: expect.objectContaining({ utmSource: "facebook", utmMedium: "paid_social", utmCampaign: "octubre", traidoPorNombre: null, area: "paid" }),
      }),
    ]);
  });

  it("excluye un parcial de hace 2 minutos", async () => {
    await crear({ minutos: 2 });
    expect(await perdidosEnCalendly(db, programId, AHORA)).toEqual([]);
  });

  it("excluye cuando llego el completo de la misma fuente y token", async () => {
    const { token } = await crear();
    await completar(token);
    expect(await perdidosEnCalendly(db, programId, AHORA)).toEqual([]);
  });

  it("no confunde un completo con el mismo token de otra fuente", async () => {
    const { dealId, token } = await crear();
    await completar(token, otraSourceId);
    expect((await perdidosEnCalendly(db, programId, AHORA)).map((fila) => fila.dealId)).toEqual([dealId]);
  });

  it("excluye deals con dueno, en otra etapa, sin calidad High, nacidos de completo, anulados o de otro programa", async () => {
    await crear({ owner: ownerId });
    await crear({ etapa: "calificado" });
    await crear({ leadQuality: null });
    await crear({ leadQuality: "Low" });
    await crear({ parcial: false });
    await crear({ anulado: true });
    await crear({ programa: otroProgramId });
    expect(await perdidosEnCalendly(db, programId, AHORA)).toEqual([]);
  });

  it("ordena dos coincidencias con el parcial mas antiguo primero", async () => {
    const reciente = await crear({ minutos: 6 });
    const antiguo = await crear({ minutos: 20 });
    expect((await perdidosEnCalendly(db, programId, AHORA)).map((fila) => fila.dealId)).toEqual([
      antiguo.dealId,
      reciente.dealId,
    ]);
  });
});
