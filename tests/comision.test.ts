import { abonoDePrueba, skuVirtualDePrueba } from "./helpers/catalogo-de-prueba";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { moverEtapa } from "@/lib/deals/mover-etapa";
import { hoyEnBogota } from "@/lib/format";
import {
  abonos,
  dealActividades,
  dealLineas,
  dealEtapaHistorial,
  deals,
  leads,
  motivos,
  programs,
  skus,
  users,
} from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { comisionDeDeal } from "@/lib/queries/comision";
import { armarVistaDelDashboard } from "@/lib/queries/vista-dashboard";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let cohortId: string;
let gerente: string;
let closer: string;
let secuencia = 0;

// El dia real de Bogota y no una fecha fija: `moverEtapa` fecha la venta con `now()` en el historial, asi que
// una fecha escrita a mano saca la venta del rango "hoy" en cuanto pasa la medianoche (rojo el 2-oct).
const HOY = hoyEnBogota();
const sistema = { tipo: "sistema" } as const;

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => {
  await vaciar();
  const [p] = await db
    .insert(programs)
    .values({ ...PROGRAMA_DE_PRUEBA, slug: "programa-a", nombre: "Programa A" })
    .returning();
  programId = p.id;
  cohortId = (await insertarCiclosDePrueba(db, { programId, codigo: "C1", metaCupos: 10 }))[0].id;
  const [g] = await db.insert(users).values({ email: "gerente@retiagrowth.com", rol: "gerente" }).returning();
  gerente = g.id;
  const [u] = await db
    .insert(users)
    .values({ email: "ana@retiagrowth.com", rol: "closer", closerId: "Ana" })
    .returning();
  closer = u.id;
}, 60_000);

afterAll(async () => {
  await cerrar();
});

async function dealAtendido(valorVendidoUsd: string | null = "1000") {
  const [lead] = await db
    .insert(leads)
    .values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: `lead-${++secuencia}@correo.co` })
    .returning();
  const [deal] = await db
    .insert(deals)
    .values({
      leadId: lead.id,
      programId,
      cohortId,
      etapa: "atendido",
      ownerUserId: closer,
      valorVendidoUsd,
    })
    .returning();
  return deal.id;
}

async function vender(porcentaje: string | null, valor = "1000") {
  // D9: el % es del SKU.
  await skuVirtualDePrueba(db, cohortId, "1000", porcentaje);
  await db.update(skus).set({ comisionPorcentaje: porcentaje }).where(eq(skus.programId, programId));
  const dealId = await dealAtendido(valor);
  await abonoDePrueba(db, { dealId, programId, fecha: HOY, monto: "500", comprobanteUrl: "https://drive.google.com/abono" });
  if (porcentaje === null) {
    // Fixture historico: estas ventas existen antes de la reja del ticket 356. Una
    // venta nueva sin porcentaje ya no puede llegar a esta etapa por el motor.
    await db.update(deals).set({ etapa: "ganado_parcial" }).where(eq(deals.id, dealId));
    await db.insert(dealEtapaHistorial).values({ dealId, a: "ganado_parcial" });
  } else {
    await moverEtapa(db, { dealId, a: "ganado_parcial", actor: sistema });
  }
  const [deal] = await db.select().from(deals).where(eq(deals.id, dealId));
  return deal;
}

async function lineaDelDeal(dealId: string) {
  return (await db.select().from(dealLineas).where(eq(dealLineas.dealId, dealId)))[0]!;
}

const vista = () => armarVistaDelDashboard({ programId, hoy: HOY, preset: "hoy" }, db);

describe("comisionDeDeal", () => {
  it("calcula porcentaje y redondea a centavos; un dato ausente es null", () => {
    expect(comisionDeDeal("797", "10.04")).toBe(80.02);
    expect(comisionDeDeal("1500", "6.67")).toBe(100.05);
    expect(comisionDeDeal(null, "10")).toBeNull();
    expect(comisionDeDeal("1000", null)).toBeNull();
  });
});

describe("porcentaje del SKU congelado en la línea", () => {
  it("una venta conserva el porcentaje anterior y una nueva toma el vigente", async () => {
    const primera = await vender("10.04");
    expect((await lineaDelDeal(primera.id)).comisionPorcentaje).toBe("10.04");

    await db.update(skus).set({ comisionPorcentaje: "6.67" }).where(eq(skus.programId, programId));
    const sinCambiar = await lineaDelDeal(primera.id);
    expect(sinCambiar.comisionPorcentaje).toBe("10.04");
    expect(comisionDeDeal(sinCambiar.valorVendidoUsd, sinCambiar.comisionPorcentaje)).toBe(100.4);

    const segunda = await vender("6.67");
    expect((await lineaDelDeal(segunda.id)).comisionPorcentaje).toBe("6.67");
    expect((await vista()).comparativo[0]).toMatchObject({ cierres: 2, comisionUsd: 167.1, ventasSinComision: 0 });
  });

  // Falla si un movimiento de etapa suelta o recongela el % (ADR 0137, enmienda del 20-nov): solo anular el abono que deja al
  // deal sin venta lo suelta. La venta sale y vuelve por el motor con su abono vigente todo el tiempo.
  it("salir de venta y volver por movimientos de etapa no pisa el porcentaje congelado", async () => {
    const vendido = await vender("10.04");
    await db.update(skus).set({ comisionPorcentaje: "6.67" }).where(eq(skus.programId, programId));
    const comoCloser = { tipo: "usuario", userId: closer, rol: "closer", operaComoCloser: false } as const;
    const motivo = async (tipo: "perdida" | "recuperacion") =>
      (await db.insert(motivos).values({ nombre: `Motivo ${tipo}`, tipo }).returning())[0].id;

    await moverEtapa(db, { dealId: vendido.id, a: "cierre_perdido", actor: comoCloser, motivoId: await motivo("perdida") });
    await moverEtapa(db, { dealId: vendido.id, a: "en_gestion", actor: comoCloser, motivoId: await motivo("recuperacion") });
    await db.insert(dealActividades).values({ dealId: vendido.id, tipo: "contacto", canal: "WhatsApp", userId: closer, nota: "Contestó" });
    await moverEtapa(db, { dealId: vendido.id, a: "calificado", actor: comoCloser });
    await moverEtapa(db, { dealId: vendido.id, a: "ganado_parcial", actor: sistema });

    const [{ etapa }] = await db.select({ etapa: deals.etapa }).from(deals).where(eq(deals.id, vendido.id));
    expect(etapa).toBe("ganado_parcial");
    expect((await lineaDelDeal(vendido.id)).comisionPorcentaje).toBe("10.04");
  });

});

describe("comision del comparativo", () => {
  it("cuenta los mismos cierres, omite anulados y separa ventas incompletas", async () => {
    const completa = await vender("10");
    const sinPorcentaje = await vender(null);
    const anulada = await vender("10");
    await db
      .update(deals)
      .set({ anuladoEn: new Date(), anuladoPor: gerente, motivoAnulacion: "duplicado" })
      .where(eq(deals.id, anulada.id));

    const fila = (await vista()).comparativo[0];
    expect(fila).toMatchObject({ cierres: 2, comisionUsd: 100, ventasSinComision: 1 });
    const lineaCompleta = await lineaDelDeal(completa.id);
    expect(comisionDeDeal(lineaCompleta.valorVendidoUsd, lineaCompleta.comisionPorcentaje)).toBe(100);
    expect((await lineaDelDeal(sinPorcentaje.id)).comisionPorcentaje).toBeNull();
  });

  it("sin porcentaje conserva null, y marca la venta", async () => {
    const deal = await vender(null);
    const v = await vista();
    expect((await lineaDelDeal(deal.id)).comisionPorcentaje).toBeNull();
    expect(v.comparativo[0]).toMatchObject({ cierres: 1, comisionUsd: 0, ventasSinComision: 1 });
  });

  it("un closer sin closer_id aparece por su users.id en caja y comisión", async () => {
    const venta = await vender("10");
    await db.update(users).set({ closerId: null }).where(eq(users.id, closer));
    await db
      .update(abonos)
      .set({ registradoPorUserId: closer, closerId: null })
      .where(eq(abonos.dealId, venta.id));

    const fila = (await vista()).comparativo.find((f) => f.closerId === "ana@retiagrowth.com");
    expect(fila).toMatchObject({
      caja: [{ moneda: "USD", total: 500 }],
      cierres: 1,
      comisionUsd: 100,
      ventasSinComision: 0,
    });
  });
});
