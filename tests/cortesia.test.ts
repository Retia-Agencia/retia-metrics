import { abonoDePrueba } from "./helpers/catalogo-de-prueba";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { marcarCortesia } from "@/lib/deals/cortesia";
import { moverEtapa } from "@/lib/deals/mover-etapa";
import { propiedadesQueLeFaltan } from "@/lib/deals/requisitos";
import { abonos, calls, changeLog, deals, leads, programs, reglasComision, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { hoyEnBogota } from "@/lib/format";
import { comisionesPorCloser } from "@/lib/queries/comision";
import { contarCortesias, embudoDelRango } from "@/lib/queries/dashboard";
import { estudiantesDe } from "@/lib/queries/estudiantes";
import { listaDeMetrica } from "@/lib/queries/metricas-con-filas";
import { saldosDeDeals } from "@/lib/queries/saldo";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let gerente: string;
let closer: string;
let cohortId: string;
let secuencia = 0;
const HOY = hoyEnBogota();
const rango = { desde: HOY, hasta: HOY };

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => {
  await vaciar();
  const [programa] = await db.insert(programs).values({
    ...PROGRAMA_DE_PRUEBA,
    slug: "cortesias",
    nombre: "Cortesías",
  }).returning();
  programId = programa.id;
  gerente = (await db.insert(users).values({ email: "gerente@retia.test", rol: "gerente" }).returning())[0].id;
  closer = (await db.insert(users).values({ email: "closer@retia.test", rol: "closer", closerId: "Ana" }).returning())[0].id;
  cohortId = (await insertarCiclosDePrueba(db, {
    programId,
    codigo: "C1",
    metaCupos: 10,
    fechaInicioClases: "2026-12-01",
    fechaInicioVentas: "2026-09-01",
    fechaCierreVentas: "2026-11-30",
  }))[0].id;
}, 60_000);

afterAll(async () => cerrar());

async function crearDeal(opciones: { etapa?: "atendido" | "en_gestion"; valor?: string | null } = {}) {
  const [lead] = await db.insert(leads).values({
    fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA,
    programId,
    emailNormalizado: `cortesia-${++secuencia}@retia.test`,
  }).returning();
  return (await db.insert(deals).values({
    leadId: lead.id,
    programId,
    cohortId,
    ownerUserId: closer,
    etapa: opciones.etapa ?? "atendido",
    valorVendidoUsd: opciones.valor === undefined ? "500" : opciones.valor,
  }).returning())[0];
}

const comoGerente = () => ({ userId: gerente, rol: "gerente" as const, operaComoCloser: false });
const comoCloser = () => ({ userId: closer, rol: "closer" as const, operaComoCloser: false });

describe("marcar una cortesía", () => {
  it("la lleva a Completo con valor cero, rastro y requisitos satisfechos", async () => {
    const antes = await crearDeal();
    await marcarCortesia(db, comoGerente(), { dealId: antes.id });

    const [deal] = await db.select().from(deals).where(eq(deals.id, antes.id));
    expect(deal).toMatchObject({ etapa: "ganado_completo", cortesia: true, valorVendidoUsd: "0.00" });
    expect(await db.select().from(abonos).where(eq(abonos.dealId, deal.id))).toEqual([]);
    const campos = (await db.select().from(changeLog).where(eq(changeLog.registroId, deal.id))).map((r) => r.campo);
    expect(campos).toEqual(expect.arrayContaining(["cortesia", "valorVendidoUsd"]));
    const saldo = (await saldosDeDeals(db, [deal.id])).get(deal.id)!;
    expect(propiedadesQueLeFaltan(deal.etapa, {
      cortesia: deal.cortesia,
      tieneCohorte: deal.cohortId != null,
      tieneDueno: deal.ownerUserId != null,
      esVentaDirecta: false,
      tieneContactoRegistrado: false,
      tieneLlamadaConFecha: false,
      llamadaSucedio: false,
      fechaLimitePago: deal.fechaLimitePago,
      valorVendidoUsd: Number(deal.valorVendidoUsd),
      abonosVigentes: saldo.abonosVigentes,
      saldo: saldo.saldo,
      motivoId: deal.motivoId,
    })).toEqual([]);
  });

  it("rechaza al closer dueño y no mueve la fila", async () => {
    const antes = await crearDeal();
    await expect(marcarCortesia(db, comoCloser(), { dealId: antes.id })).rejects.toMatchObject({
      status: 403,
      message: "Marcar una cortesía es de quien administra.",
    });
    const [despues] = await db.select().from(deals).where(eq(deals.id, antes.id));
    expect(despues).toMatchObject({ etapa: antes.etapa, cortesia: false, valorVendidoUsd: antes.valorVendidoUsd });
  });

  it("rechaza un deal con abono vigente", async () => {
    const deal = await crearDeal();
    await abonoDePrueba(db, { dealId: deal.id, programId, fecha: HOY, monto: "1" });
    await expect(marcarCortesia(db, comoGerente(), { dealId: deal.id })).rejects.toMatchObject({ status: 409 });
  });

  it("rechaza una etapa que no tiene la transición permitida", async () => {
    const deal = await crearDeal({ etapa: "en_gestion" });
    await expect(marcarCortesia(db, comoGerente(), { dealId: deal.id })).rejects.toMatchObject({ status: 409 });
  });

});

describe("cortesías en estudiantes y métricas", () => {
  it("separa la cortesía de ventas, tasa, comisión y lista", async () => {
    const normal = await crearDeal({ valor: "1000" });
    await abonoDePrueba(db, { dealId: normal.id, programId, fecha: HOY, monto: "1000" });
    await moverEtapa(db, { dealId: normal.id, a: "ganado_completo", actor: { tipo: "sistema" } });
    const cortesia = await crearDeal();
    await marcarCortesia(db, comoGerente(), { dealId: cortesia.id });
    await db.insert(calls).values({ programId, dealId: normal.id, fechaLlamada: new Date(), resultado: "show" });

    await db.insert(reglasComision).values({ programId, userId: closer, vigenteDesde: "2026-01-01", porcentaje: "10" });

    const embudo = await embudoDelRango({ programId, rango }, db);
    expect(embudo).toMatchObject({ cierres: 1, razonCierre: { valor: 1 } });
    expect(await comisionesPorCloser({ programId, rango }, db)).toEqual([
      expect.objectContaining({ closerId: "Ana", totalUsd: 100, deals: [expect.objectContaining({ dealId: normal.id })] }),
    ]);
    expect((await estudiantesDe(db, programId)).map((e) => e.dealId).sort()).toEqual([normal.id, cortesia.id].sort());
    expect(await contarCortesias({ programId, rango }, db)).toBe(1);

    const [listaCortesias] = await listaDeMetrica("cortesias", { programId, rango, hoy: HOY }, 1, db);
    const [listaCierres] = await listaDeMetrica("cierres", { programId, rango, hoy: HOY }, 1, db);
    expect(listaCortesias.subtotal.cantidad).toBe(1);
    expect(listaCortesias.filas.map((f) => f.dealId)).toEqual([cortesia.id]);
    expect(listaCierres.filas.map((f) => f.dealId)).toEqual([normal.id]);
  });
});
