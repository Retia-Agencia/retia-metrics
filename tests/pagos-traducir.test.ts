import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { enlacesPago, plataformasPago, programs, skus } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { traducirCompra } from "@/lib/pagos/traducir";
import type { EventoHotmart } from "@/lib/pagos/hotmart";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { skuVirtualDePrueba } from "./helpers/catalogo-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

const APROBADA = Date.parse("2026-11-16T12:00:00-05:00");
const compra = (off: string | null, value = 99, currency = "USD"): EventoHotmart["data"]["purchase"] => ({
  transaction: `tx-${off ?? "sin"}-${currency}`, approved_date: APROBADA,
  full_price: { value, currency_value: currency }, price: { value: 777, currency_value: "USD" },
  ...(off === null ? {} : { offer: { code: off } }), status: "APPROVED",
});

describe("traducir una compra de Hotmart", () => {
  let db: Db; let vaciar: () => Promise<void>; let cerrar: () => Promise<void>;
  let programId: string; let plataformaId: string; let cohorteId: string; let skuVirtualId: string;
  let enlaces: Record<string, string>;
  beforeAll(async () => ({ db, vaciar, cerrar } = await crearBaseReutilizable()));
  beforeEach(async () => {
    await vaciar();
    const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "lider-arte", nombre: "LíderArte" }).returning();
    programId = programa.id;
    const [plataforma] = await db.select().from(plataformasPago).where(eq(plataformasPago.nombre, "Hotmart"));
    plataformaId = plataforma.id;
    const [cohorte] = await insertarCiclosDePrueba(db, { programId, codigo: "P7", metaCupos: 20, fechaInicioClases: "2026-12-01", fechaInicioVentas: "2026-11-01", fechaCierreVentas: "2026-11-30" });
    cohorteId = cohorte.id;
    skuVirtualId = (await skuVirtualDePrueba(db, cohorte.id)).id;
    const filas = await db.insert(enlacesPago).values([
      { programId, plataformaId, nombre: "P6", monto: "99", moneda: "USD", url: "https://pay.hotmart.com/A?off=aaa", skuId: skuVirtualId },
      { programId, plataformaId, nombre: "P7", monto: "99", moneda: "USD", url: "https://pay.hotmart.com/B?x=1&off=bbb", skuId: skuVirtualId },
      { programId, plataformaId, nombre: "Separar", monto: "49", moneda: "USD", url: "https://pay.hotmart.com/C?off=ccc", skuId: skuVirtualId },
    ]).returning();
    enlaces = { aaa: filas[0].id, bbb: filas[1].id, ccc: filas[2].id };
  });
  afterAll(async () => cerrar());

  it.each([["aaa", 99], ["bbb", 99], ["ccc", 49]] as const)("resuelve off=%s y conserva lo reportado", async (off, pagado) => {
    const r = await traducirCompra(db, programId, compra(off, pagado));
    expect(r).toMatchObject({ enlacePagoId: enlaces[off], monto: pagado, moneda: "USD", estado: "sin_emparejar", motivoRevision: null });
  });
  it("no usa el precio del enlace como monto ni descuento", async () => {
    expect(await traducirCompra(db, programId, compra("ccc", 17))).toMatchObject({ monto: 17, moneda: "USD" });
  });
  it("manda una oferta desconocida a revisión", async () => {
    expect(await traducirCompra(db, programId, compra("zzz"))).toMatchObject({ estado: "en_revision", motivoRevision: "oferta_desconocida" });
  });
  it("una compra sin oferta queda en revisión antes de mirar moneda o SKU", async () => {
    expect(await traducirCompra(db, programId, compra(null, 99, "BRL"))).toMatchObject({ estado: "en_revision", motivoRevision: "sin_oferta" });
  });
  it("prioriza moneda no soportada después de resolver la oferta", async () => {
    expect(await traducirCompra(db, programId, compra("aaa", 99, "BRL"))).toMatchObject({ estado: "en_revision", motivoRevision: "moneda_no_soportada", enlacePagoId: enlaces.aaa });
  });

  // ADR 0151 punto 7. Falla si la compra vuelve a ubicarse por la fecha o por "el único SKU con cupo del ciclo": con
  // Virtual y Presencial vendiendo a la vez, la compra de Presencial caería en revisión o en el SKU equivocado.
  it("va al SKU de su enlace aunque dos SKUs con cupo vendan ese día, y sin SKU queda en revisión", async () => {
    const [presencial] = await db.insert(skus).values({
      programId, nombre: "Presencial", slug: "presencial", cohortId: cohorteId, codigo: "lider_arte_presencial_p7",
      precioListaUsd: "1500", cuentaComoCupo: true, fechaInicioVentas: "2026-11-01", fechaCierreVentas: "2026-11-30", metaCupos: 10,
    }).returning();
    await db.insert(enlacesPago).values([
      { programId, plataformaId, nombre: "Presencial", monto: "1500", moneda: "USD", url: "https://pay.hotmart.com/D?off=ddd", skuId: presencial.id },
      { programId, plataformaId, nombre: "Sin SKU", monto: "10", moneda: "USD", url: "https://pay.hotmart.com/E?off=eee" },
    ]);

    expect(await traducirCompra(db, programId, compra("ddd", 1500)))
      .toMatchObject({ estado: "sin_emparejar", motivoRevision: null, skuId: presencial.id, cohortId: cohorteId });
    expect(await traducirCompra(db, programId, compra("eee", 10)))
      .toMatchObject({ estado: "en_revision", motivoRevision: "enlace_sin_sku", skuId: null, cohortId: null });
  });
});
