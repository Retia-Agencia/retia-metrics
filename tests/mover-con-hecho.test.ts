import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { abonos, calls, dealActividades, dealEtapaHistorial, deals, leads, motivos, plataformasPago, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { moverConHecho } from "@/lib/deals/mover-con-hecho";
import { resolverMotivoLibre } from "@/lib/deals/resolver-motivo-libre";
import { resumenDelCambio } from "@/lib/deals/resumen-del-cambio";
import type { EtapaDeal } from "@/lib/deals/etapas";
import { ErrorDeApp } from "@/lib/errors";
import { vigente } from "@/lib/queries/vigente";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { skuVirtualDePrueba } from "./helpers/catalogo-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let cohortId: string;
let closerId: string;
let motivoOtroId: string;
let plataformaId: string;
let secuencia = 0;

const actor = () => ({ userId: closerId, rol: "closer" as const, operaComoCloser: false });

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => {
  await vaciar();
  programId = (await db.insert(programs).values({
    ...PROGRAMA_DE_PRUEBA,
    slug: "mover-con-hecho",
    nombre: "Mover con hecho",
  }).returning())[0].id;
  cohortId = (await insertarCiclosDePrueba(db, {
    programId,
    codigo: "C1",
    metaCupos: 10,
    fechaInicioClases: "2026-12-01",
    fechaInicioVentas: "2026-09-01",
    fechaCierreVentas: "2026-11-30",
  }))[0].id;
  await skuVirtualDePrueba(db, cohortId);
  closerId = (await db.insert(users).values({ email: "closer-mover-hecho@retia.co", rol: "closer" }).returning())[0].id;
  motivoOtroId = (await db.insert(motivos).values({ nombre: "Otro", tipo: "reagenda", pideTexto: true }).returning())[0].id;
  plataformaId = (await db.insert(plataformasPago).values({ nombre: "Plataforma mover" }).returning())[0].id;
});

afterAll(async () => cerrar());

async function nuevoDeal(etapa: EtapaDeal, ownerUserId: string | null = closerId) {
  const leadId = (await db.insert(leads).values({
    fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA,
    programId,
    emailNormalizado: `mover-hecho-${secuencia++}@retia.co`,
  }).returning())[0].id;
  return (await db.insert(deals).values({
    leadId,
    programId,
    cohortId,
    ownerUserId,
    etapa,
    valorVendidoUsd: "1000",
  }).returning())[0];
}

async function etapaDe(dealId: string) {
  return (await db.select({ etapa: deals.etapa }).from(deals).where(eq(deals.id, dealId)))[0].etapa;
}

describe("moverConHecho", () => {
  it("resuelve motivo libre reutilizando, reactivando, creando y guardando Otro con nota", async () => {
    const deal = await nuevoDeal("compromiso_verbal");
    const activo = (await db.insert(motivos).values({ nombre: "Sin presupuesto", tipo: "a_futuro" }).returning())[0];
    const inactivo = (await db.insert(motivos).values({ nombre: "Viaje próximo", tipo: "a_futuro", activo: false }).returning())[0];

    const reutilizado = await resolverMotivoLibre(db, {
      motivoLibre: { texto: "sin PRESUPUESTO", guardarComoOpcion: true },
      tipo: "a_futuro",
      actorUserId: closerId,
      dealId: deal.id,
      etiqueta: "lead@retia.co",
      origen: "app",
    });
    expect(reutilizado).toBe(activo.id);

    const reactivado = await resolverMotivoLibre(db, {
      motivoLibre: { texto: "VIAJE PRÓXIMO", guardarComoOpcion: true },
      tipo: "a_futuro",
      actorUserId: closerId,
      dealId: deal.id,
      etiqueta: "lead@retia.co",
      origen: "app",
    });
    expect(reactivado).toBe(inactivo.id);
    expect((await db.select({ activo: motivos.activo }).from(motivos).where(eq(motivos.id, inactivo.id)))[0].activo).toBe(true);

    const creado = await resolverMotivoLibre(db, {
      motivoLibre: { texto: "Espera un ascenso", guardarComoOpcion: true },
      tipo: "a_futuro",
      actorUserId: closerId,
      dealId: deal.id,
      etiqueta: "lead@retia.co",
      origen: "app",
    });
    expect((await db.select().from(motivos).where(eq(motivos.id, creado)))[0]).toMatchObject({
      nombre: "Espera un ascenso",
      tipo: "a_futuro",
      pideTexto: false,
    });

    const otro = await resolverMotivoLibre(db, {
      motivoLibre: { texto: "Debe resolver una mudanza", guardarComoOpcion: false },
      tipo: "retroceso",
      actorUserId: closerId,
      dealId: deal.id,
      etiqueta: "lead@retia.co",
      origen: "app",
    });
    expect((await db.select().from(motivos).where(eq(motivos.id, otro)))[0]).toMatchObject({
      nombre: "Otro",
      tipo: "retroceso",
      pideTexto: true,
    });
    expect(await db.select().from(dealActividades).where(and(
      eq(dealActividades.dealId, deal.id),
      eq(dealActividades.nota, "Debe resolver una mudanza"),
    ))).toHaveLength(1);
  });

  it("una corrección no puede crear motivos libres aunque coincida con RETRO", async () => {
    const deal = await nuevoDeal("compromiso_verbal");
    await expect(moverConHecho(db, actor(), {
      dealId: deal.id,
      a: "atendido",
      correccion: true,
      motivoLibre: { texto: "No debe entrar al catálogo", guardarComoOpcion: true },
    })).rejects.toThrow("Una corrección no acepta motivos libres");
    expect(await db.select().from(motivos).where(eq(motivos.nombre, "No debe entrar al catálogo"))).toHaveLength(0);
  });

  it("Agendado → Atendido marca Show y pega Grain en una sola llamada", async () => {
    const deal = await nuevoDeal("agendado");
    const callId = (await db.insert(calls).values({
      dealId: deal.id,
      programId,
      closerUserId: closerId,
      fechaAgenda: new Date("2026-10-10T15:00:00Z"),
      resultado: "agendada",
      origen: "crm",
    }).returning())[0].id;

    const { cambio } = await moverConHecho(db, actor(), {
      dealId: deal.id,
      a: "atendido",
      hecho: { tipo: "atendido", callId, linkGrain: "https://grain.com/share/prueba" },
    });

    expect(await etapaDe(deal.id)).toBe("atendido");
    expect((await db.select().from(calls).where(eq(calls.id, callId)))[0]).toMatchObject({
      resultado: "show",
      linkGrain: "https://grain.com/share/prueba",
    });
    // El cambio se arma desde lo escrito, y de ahí sale el aviso (ticket 220).
    expect(cambio.etapaDespues).toBe("atendido");
    expect(resumenDelCambio(cambio)).toContain("El deal pasó a Atendido.");
  });

  it.each(["atendido", "compromiso_verbal"] as const)(
    "%s → Ganado Completo deja un abono vigente y un solo movimiento (ticket 233)",
    async (etapaInicial) => {
      const deal = await nuevoDeal(etapaInicial);
      const resultado = await moverConHecho(db, actor(), {
        dealId: deal.id,
        a: "ganado_parcial",
        hecho: { tipo: "abono", fecha: "2026-10-09", monto: "1000", moneda: "USD", plataformaId },
      });

      expect(resultado.etapa).toBe("ganado_completo");
      expect(await etapaDe(deal.id)).toBe("ganado_completo");
      expect(await db.select().from(abonos).where(and(eq(abonos.dealId, deal.id), vigente(abonos)))).toHaveLength(1);
      expect(await db.select().from(dealEtapaHistorial).where(eq(dealEtapaHistorial.dealId, deal.id))).toHaveLength(1);
    },
  );

  it("Atendido → Ganado Parcial devuelve la etapa que decidió el abono", async () => {
    const deal = await nuevoDeal("atendido");
    const resultado = await moverConHecho(db, actor(), {
      dealId: deal.id,
      a: "ganado_parcial",
      hecho: { tipo: "abono", fecha: "2026-10-09", monto: "250", moneda: "USD", plataformaId },
    });

    expect(resultado.etapa).toBe("ganado_parcial");
    expect(await etapaDe(deal.id)).toBe("ganado_parcial");
    expect(await db.select().from(abonos).where(and(eq(abonos.dealId, deal.id), vigente(abonos)))).toHaveLength(1);
  });

  it("el descuento del diálogo del abono congela el total antes del pago (Ganado Completo)", async () => {
    const deal = await nuevoDeal("compromiso_verbal");
    const resultado = await moverConHecho(db, actor(), {
      dealId: deal.id,
      a: "ganado_parcial",
      datos: { descuentoUsd: 200 },
      hecho: { tipo: "abono", fecha: "2026-10-09", monto: "800", moneda: "USD", plataformaId },
    });

    expect(resultado.etapa).toBe("ganado_completo");
    const [fila] = await db.select({ valor: deals.valorVendidoUsd }).from(deals).where(eq(deals.id, deal.id));
    expect(Number(fila.valor)).toBe(800);
  });

  it("el descuento del diálogo del abono deja el saldo correcto (Ganado Parcial)", async () => {
    const deal = await nuevoDeal("atendido");
    const resultado = await moverConHecho(db, actor(), {
      dealId: deal.id,
      a: "ganado_parcial",
      datos: { descuentoUsd: 200, fechaLimitePago: "2026-11-20" },
      hecho: { tipo: "abono", fecha: "2026-10-09", monto: "300", moneda: "USD", plataformaId },
    });

    expect(resultado.etapa).toBe("ganado_parcial");
    const [fila] = await db
      .select({ valor: deals.valorVendidoUsd, fechaLimite: deals.fechaLimitePago })
      .from(deals)
      .where(eq(deals.id, deal.id));
    expect(Number(fila.valor)).toBe(800);
    expect(fila.fechaLimite).toBe("2026-11-20");
  });

  it("un descuento igual al ticket deshace el abono", async () => {
    const deal = await nuevoDeal("compromiso_verbal");
    await expect(moverConHecho(db, actor(), {
      dealId: deal.id,
      a: "ganado_parcial",
      datos: { descuentoUsd: 1000 },
      hecho: { tipo: "abono", fecha: "2026-10-09", monto: "100", moneda: "USD", plataformaId },
    })).rejects.toThrow(/descuento/);
    expect(await etapaDe(deal.id)).toBe("compromiso_verbal");
    expect(await db.select().from(abonos).where(eq(abonos.dealId, deal.id))).toHaveLength(0);
  });

  it("Calificado → Agendado crea la cita", async () => {
    const deal = await nuevoDeal("calificado");
    await moverConHecho(db, actor(), {
      dealId: deal.id,
      a: "agendado",
      hecho: { tipo: "agendado", fechaAgenda: new Date("2026-10-15T14:00:00Z") },
    });
    expect(await etapaDe(deal.id)).toBe("agendado");
    expect(await db.select().from(calls).where(eq(calls.dealId, deal.id))).toHaveLength(1);
  });

  it("un rechazo del motor deshace la llamada y el Show", async () => {
    const deal = await nuevoDeal("compromiso_verbal");
    await expect(moverConHecho(db, actor(), {
      dealId: deal.id,
      a: "agendado",
      hecho: { tipo: "atendido", fechaAgenda: new Date("2026-10-15T14:00:00Z") },
    })).rejects.toThrow();
    expect(await etapaDe(deal.id)).toBe("compromiso_verbal");
    expect(await db.select().from(calls).where(eq(calls.dealId, deal.id))).toHaveLength(0);
  });

  it("una etapa que no admite pago deshace el abono", async () => {
    const deal = await nuevoDeal("registrado");
    await expect(moverConHecho(db, actor(), {
      dealId: deal.id,
      a: "ganado_parcial",
      hecho: { tipo: "abono", fecha: "2026-10-09", monto: "250", moneda: "USD", plataformaId },
    })).rejects.toThrow();
    expect(await etapaDe(deal.id)).toBe("registrado");
    expect(await db.select().from(abonos).where(eq(abonos.dealId, deal.id))).toHaveLength(0);
  });

  it("rechaza con 422 una re-agenda sin comentario cuando el motivo pide texto", async () => {
    const deal = await nuevoDeal("atendido");
    const error = await moverConHecho(db, actor(), {
      dealId: deal.id,
      a: "atendido",
      pendiente: "reagenda",
      motivoId: motivoOtroId,
    }).catch((causa: unknown) => causa);
    expect(error).toBeInstanceOf(ErrorDeApp);
    expect((error as ErrorDeApp).status).toBe(422);
  });
  it("una flecha que solo pone el pendiente en la misma etapa (PR2) sí pasa por el motor", async () => {
    const deal = await nuevoDeal("atendido");
    const motivoId = (await db.insert(motivos).values({ nombre: "Sin comunicación", tipo: "reagenda" }).returning())[0].id;
    await moverConHecho(db, actor(), { dealId: deal.id, a: "atendido", pendiente: "reagenda", motivoId });
    const [fila] = await db.select({ etapa: deals.etapa, pendiente: deals.pendiente }).from(deals).where(eq(deals.id, deal.id));
    expect(fila).toEqual({ etapa: "atendido", pendiente: "reagenda" });
  });

  // Falla si repetir el pendiente con otra fecha responde que sí y no la guarda: el seguimiento sale el día viejo.
  it("cambiar solo la fecha de un seguimiento la guarda", async () => {
    const deal = await nuevoDeal("atendido");
    for (const fechaSeguimiento of ["2099-01-10", "2099-01-20"]) {
      await moverConHecho(db, actor(), { dealId: deal.id, a: "atendido", pendiente: "seguimiento", datos: { fechaSeguimiento } });
      expect((await db.select().from(deals).where(eq(deals.id, deal.id)))[0]).toMatchObject({ pendiente: "seguimiento", fechaSeguimiento });
    }
  });

  // Ticket 228: "Lo estoy trabajando" mueve Potencial/Registrado a En gestión por E1 (ahora
  // `ambos`), con un comentario obligatorio que se escribe como nota antes de mover. Esa nota
  // cuenta como la actividad que E1 exige.
  it.each(["potencial", "registrado"] as const)(
    "'Lo estoy trabajando' lleva %s a En gestión con la nota escrita (ticket 228)",
    async (etapa) => {
      const deal = await nuevoDeal(etapa);
      await moverConHecho(db, actor(), {
        dealId: deal.id,
        a: "en_gestion",
        comentario: "Le escribí por WhatsApp, quedó de responder.",
      });
      expect(await etapaDe(deal.id)).toBe("en_gestion");
      const notas = await db
        .select()
        .from(dealActividades)
        .where(eq(dealActividades.dealId, deal.id));
      expect(notas).toHaveLength(1);
      expect(notas[0]).toMatchObject({
        tipo: "nota",
        nota: "Le escribí por WhatsApp, quedó de responder.",
        userId: closerId,
      });
    },
  );

  it("sin comentario, 'Lo estoy trabajando' se rechaza: E1 exige la actividad (ticket 228)", async () => {
    const deal = await nuevoDeal("potencial");
    const error = await moverConHecho(db, actor(), {
      dealId: deal.id,
      a: "en_gestion",
    }).catch((causa: unknown) => causa);
    expect(error).toBeInstanceOf(ErrorDeApp);
    expect((error as ErrorDeApp).message).toContain("Escribe qué hiciste");
    expect(await etapaDe(deal.id)).toBe("potencial");
    expect(await db.select().from(dealActividades).where(eq(dealActividades.dealId, deal.id))).toHaveLength(0);
  });

  it("'Lo estoy trabajando' sobre un deal sin dueño lo reclama y lo mueve (ticket 228)", async () => {
    const deal = await nuevoDeal("registrado", null);
    await moverConHecho(db, actor(), { dealId: deal.id, a: "en_gestion", comentario: "Lo llamé, no contestó." });
    const [fila] = await db.select({ etapa: deals.etapa, owner: deals.ownerUserId }).from(deals).where(eq(deals.id, deal.id));
    expect(fila).toEqual({ etapa: "en_gestion", owner: closerId });
  });
});
