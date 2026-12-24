import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { deals, leads, programs, sources, submissions } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { EntradaEnvio } from "@/lib/ingesta/envio";
import { ingerirEntradas } from "@/lib/ingesta/ingerir";
import { abrirDeal } from "@/lib/deals/mover-etapa";
import { tableroKanban } from "@/lib/queries/kanban";
import { seccionesSinDueno } from "@/lib/queries/inbox-sin-dueno";
import { fichaDeDeal } from "@/lib/queries/ficha-deal";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { duenoDePrueba } from "./helpers/dueno-de-prueba";

/**
 * Ticket 115, ADR 0060: el origen es del envio y el deal recuerda el que lo abrio. Ninguna
 * pantalla vuelve a mostrar una combinacion de UTM que no vino de un clic real.
 */

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let sourceId: string;

const CAMPOS = {
  token: "Token",
  correo: "Correo",
  fechaEnvio: "Submitted At",
  estadoHoja: "Estado",
  utmSource: "utm_source",
  utmMedium: "utm_medium",
  utmCampaign: "utm_campaign",
} as const;

function entrada(o: {
  token: string;
  correo: string;
  fecha?: string | null;
  estado: string;
  utm?: [string, string, string];
}): EntradaEnvio {
  const [s, m, c] = o.utm ?? ["", "", ""];
  return {
    sourceId,
    zona: "UTC",
    posicion: null,
    columnas: {
      Token: o.token,
      Correo: o.correo,
      "Submitted At": o.fecha === null ? "1/1/0001 0:00:00" : (o.fecha ?? "2026-09-20T15:00:00Z"),
      Estado: o.estado,
      utm_source: s,
      utm_medium: m,
      utm_campaign: c,
    },
    campos: { ...CAMPOS },
  };
}

const conRegla = { aplicarReglaDeDeals: true } as const;

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => {
  await vaciar();
  const [p] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "t", nombre: "T" }).returning();
  programId = p.id;
  const [f] = await db.insert(sources).values({ programId, nombre: "Typeform", tipo: "google_sheet" }).returning();
  sourceId = f.id;
}, 60_000);

afterAll(async () => {
  await cerrar();
});

async function envioDeToken(token: string) {
  const [e] = await db.select().from(submissions).where(eq(submissions.token, token));
  return e;
}

describe("el deal que abre la ingesta recuerda el envio que lo abrio", () => {
  it("dos envios con UTM distintas: el origen es el que abrio el deal, completo, sin mezclarlos", async () => {
    // El primero no abre deal (entra sin la regla, como el traslado desde la hoja) y trae campaña; el
    // segundo la abre y NO trae campaña. Un resumen "el mas reciente no vacio" le pegaba la campaña del
    // primero. (Desde el ADR 0069 todo envío por el webhook abre deal: ya no hay un Estado que no abra.)
    await ingerirEntradas(
      db,
      programId,
      [entrada({ token: "t1", correo: "ana@correo.co", fecha: "2026-09-10T15:00:00Z", estado: "", utm: ["facebook", "cpc", "camp-a"] })],
    );
    expect(await db.select().from(deals)).toHaveLength(0);
    await ingerirEntradas(
      db,
      programId,
      [entrada({ token: "t2", correo: "ana@correo.co", fecha: "2026-09-20T15:00:00Z", estado: "setteo_no_calificado", utm: ["instagram", "stories", ""] })],
      conRegla,
    );

    const [deal] = await db.select().from(deals);
    expect(deal.submissionOrigenId).toBe((await envioDeToken("t2")).id);

    const esperado = { utmSource: "instagram", utmMedium: "stories", utmCampaign: null };
    const { pendienteSetteo } = await seccionesSinDueno(db, programId);
    expect(pendienteSetteo[0].origen).toMatchObject(esperado);
    const tablero = await tableroKanban(db, programId, { tipo: "todos" }, {}, "2026-09-21");
    const tarjeta = tablero.columnas.flatMap((c) => c.tarjetas)[0];
    expect([tarjeta.utmSource, tarjeta.utmMedium]).toEqual(["instagram", "stories"]);
    const ficha = await fichaDeDeal(db, programId, deal.id);
    // Desde el 139 la ficha devuelve el envío de origen con sus seis UTM crudos (`utmsDelEnvio`).
    expect(ficha!.origen).toMatchObject({
      envioId: deal.submissionOrigenId,
      utm: { source: "instagram", medium: "stories", campaign: null },
    });
    // A-31: la fecha del origen es la del ENVIO (20-sep), no la de ingesta (hoy).
    expect(ficha!.origen!.fecha.toISOString()).toBe("2026-09-20T15:00:00.000Z");
  });

  it("un lead con deal Completo que vuelve a enviar abre un deal nuevo con el envio nuevo; el cerrado no cambia", async () => {
    await ingerirEntradas(
      db,
      programId,
      [entrada({ token: "t1", correo: "ana@correo.co", fecha: "2026-09-10T15:00:00Z", estado: "setteo_no_calificado", utm: ["facebook", "cpc", "c1"] })],
      conRegla,
    );
    const [primero] = await db.select().from(deals);
    // Prepara el estado directo en la base: no es lo que prueba este test.
    await db.update(deals).set({ etapa: "ganado_completo", ownerUserId: await duenoDePrueba(db, programId) }).where(eq(deals.id, primero.id));

    await ingerirEntradas(
      db,
      programId,
      [entrada({ token: "t2", correo: "ana@correo.co", fecha: "2026-09-25T15:00:00Z", estado: "setteo_no_calificado", utm: ["tiktok", "linktree", "c2"] })],
      conRegla,
    );

    const todos = await db.select().from(deals);
    expect(todos).toHaveLength(2);
    const cerrado = todos.find((d) => d.id === primero.id)!;
    const nuevo = todos.find((d) => d.id !== primero.id)!;
    expect(cerrado.submissionOrigenId).toBe((await envioDeToken("t1")).id);
    expect(nuevo.submissionOrigenId).toBe((await envioDeToken("t2")).id);
  });

  it("un parcial que abre el deal es su origen", async () => {
    await ingerirEntradas(
      db,
      programId,
      [entrada({ token: "t1", correo: "ana@correo.co", fecha: null, estado: "setteo_no_calificado", utm: ["ig", "paid_social", "c1"] })],
      conRegla,
    );
    const [envio] = await db.select().from(submissions);
    expect(envio.esParcial).toBe(true);
    const [deal] = await db.select().from(deals);
    expect(deal.submissionOrigenId).toBe(envio.id);
  });

  it("abrirDeal rechaza un envio de origen de otro lead", async () => {
    await ingerirEntradas(db, programId, [
      entrada({ token: "t1", correo: "ana@correo.co", estado: "descartado" }),
      entrada({ token: "t2", correo: "beto@correo.co", estado: "descartado" }),
    ]);
    const [ana] = await db.select().from(leads).where(eq(leads.emailNormalizado, "ana@correo.co"));
    await expect(
      abrirDeal(db, {
        leadId: ana.id,
        programId,
        etapa: "registrado",
        actor: { tipo: "sistema" },
        submissionOrigenId: (await envioDeToken("t2")).id,
      }),
    ).rejects.toMatchObject({ status: 422 });
    expect(await db.select().from(deals)).toHaveLength(0);
  });
});
