/** Líneas del deal como fuente de verdad: valor vendido, cupo, saldo y comisión viven en la línea. Es base porque los derivados salen de SQL sobre abonos y líneas. */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import {
  abonos, dealActividades, dealEtapaHistorial, dealLineas, deals, leads, plataformasPago,
  programs, skus, sources, users,
} from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { crearLineaSinClasificar } from "@/lib/deals/lineas";
import { anularAbono, registrarAbono } from "@/lib/deals/abonos";
import { anularLinea, asignarLineaYRecalcular, cambiarSkuDeLinea, quitarLinea } from "@/lib/deals/cambios-de-linea";
import { marcarCortesia } from "@/lib/deals/cortesia";
import { asignarLinea, asignarLineasPredeterminadas, editarValorDeLinea, pasarAlSkuQueVende } from "@/lib/deals/lineas";
import { ingerirEntradas } from "@/lib/ingesta/ingerir";
import { tableroKanban } from "@/lib/queries/kanban";
import { cajaRecaudada, dineroDelRango, ventasDelRangoConValor, ventasPorCohorte } from "@/lib/queries/dashboard";
import { ciclosPorDeal, dealEnCiclo } from "@/lib/queries/deal-en-ciclo";
import * as hechoAbono from "@/lib/queries/hechos/abono";
import { listaDeMetrica } from "@/lib/queries/metricas-con-filas";
import { saldosDeDeals, saldosDeLineas } from "@/lib/queries/saldo";
import { comisionesDeDeals, comisionesPorCloser, lineasDeComisionPorCloser } from "@/lib/queries/comision";
import { vigente } from "@/lib/queries/vigente";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";
import { ejecutarHerramienta } from "@/lib/mcp/herramientas";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let cohortId: string;
let cohort2Id: string;
let closerId: string;
let plataformaId: string;
let virtual1: string;
let virtual2: string;
let unoAUno1: string;

const actor = () => ({ userId: closerId, rol: "closer" as const, operaComoCloser: false });
const contexto = (etiqueta = "lineas@test.local") => ({ actorId: closerId, etiqueta });

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

// Las cohortes del test venden en noviembre de 2026: el día queda fijo para que no caduquen.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-19T17:00:00.000Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

beforeEach(async () => {
  await vaciar();
  const [programa] = await db.insert(programs).values({
    ...PROGRAMA_DE_PRUEBA, slug: "lineas-376", nombre: "Líneas 376",
  }).returning();
  programId = programa.id;
  [closerId] = (await db.insert(users).values({
    email: "lineas@retia.test", nombre: "Closer", rol: "closer", closerId: "Closer",
  }).returning()).map((fila) => fila.id);
  plataformaId = (await db.insert(plataformasPago).values({ nombre: "Prueba 376" }).returning())[0].id;
  const cohortes = await insertarCiclosDePrueba(db, [
    { programId, codigo: "C1", metaCupos: 10, fechaInicioVentas: "2026-11-01", fechaCierreVentas: "2026-11-30", fechaInicioClases: "2026-12-01" },
    { programId, codigo: "C2", metaCupos: 10, fechaInicioVentas: "2026-12-01", fechaCierreVentas: "2026-12-31", fechaInicioClases: "2027-01-02" },
  ]);
  cohortId = cohortes[0].id;
  cohort2Id = cohortes[1].id;
  // ADR 0151: el inicio de clases es del SKU; con él se ordenan los ciclos de «Ventas por cohorte».
  const filasSku = await db.insert(skus).values([
    { programId, nombre: "Programa virtual", slug: "programa_virtual", cohortId, codigo: "lineas_376_programa_virtual_c1", precioListaUsd: "100", cuentaComoCupo: true, comisionPorcentaje: "10", fechaInicioClases: "2026-12-01" },
    { programId, nombre: "Programa virtual", slug: "programa_virtual", cohortId: cohort2Id, codigo: "lineas_376_programa_virtual_c2", precioListaUsd: "120", cuentaComoCupo: true, comisionPorcentaje: "10", fechaInicioClases: "2027-01-02" },
    { programId, nombre: "Uno a uno", slug: "uno_a_uno", cohortId, codigo: "lineas_376_uno_a_uno_c1", precioListaUsd: "50" },
  ]).returning();
  virtual1 = filasSku[0].id;
  virtual2 = filasSku[1].id;
  unoAUno1 = filasSku[2].id;
});

afterAll(async () => cerrar());

async function crearDeal(etapa: typeof deals.$inferInsert.etapa = "compromiso_verbal") {
  const correo = `${crypto.randomUUID()}@lineas.test`;
  const [lead] = await db.insert(leads).values({ programId, emailNormalizado: correo, entrada: "crm" }).returning();
  const [deal] = await db.insert(deals).values({
    leadId: lead.id, programId, cohortId, etapa, ownerUserId: closerId,
  }).returning();
  await db.insert(dealEtapaHistorial).values({
    dealId: deal.id, de: null, a: etapa, pendienteDe: null, pendienteA: null,
    userId: closerId, origen: "app",
  });
  return { deal, correo };
}

async function asignar(deal: typeof deals.$inferSelect, skuId: string, valor?: number, confirmarRepetido?: boolean) {
  return db.transaction((tx) => asignarLinea(tx as Db, {
    deal, skuId, valorVendidoUsd: valor, confirmarRepetido, ...contexto(),
  }));
}

const pago = (dealId: string, monto: string, lineaId?: string) =>
  registrarAbono(db, actor(), {
    dealId, lineaId, fecha: "2026-11-19", monto, moneda: "USD",
    plataformaId, comprobanteUrl: `https://example.test/comprobante-${dealId}`,
  });

// Desde el 460 el abono elige su línea: un adicional sin clasificar se asigna aparte y se paga por su id.
async function lineaSinClasificar(deal: typeof deals.$inferSelect, monto: number) {
  return db.transaction((tx) => crearLineaSinClasificar(tx as Db, {
    deal, montoUsd: monto, cohortId, actorId: closerId, etiqueta: "adicional",
  }));
}

describe("líneas como fuente de verdad: el valor, el cupo y la comisión viven en la línea", () => {
  it("mantiene derivados después de asignar, editar, quitar, pagar, anular pago y anular línea", async () => {
    const { deal } = await crearDeal();
    const linea = await asignar(deal, virtual1, 90);
    let actual = (await db.select().from(deals).where(eq(deals.id, deal.id)))[0];
    expect(actual.cohortId).toBe(cohortId);
    expect(actual.valorVendidoUsd).toBeNull();

    await db.transaction((tx) => editarValorDeLinea(tx as Db, {
      deal: actual, lineaId: linea.id, valorVendidoUsd: 80, ...contexto(),
    }));
    actual = (await db.select().from(deals).where(eq(deals.id, deal.id)))[0];
    expect(actual.valorVendidoUsd).toBeNull();

    const propuesta = await asignar(actual, unoAUno1, 50);
    await db.transaction((tx) => quitarLinea(tx as Db, { deal: actual, lineaId: propuesta.id, ...contexto() }));
    const registrado = await pago(deal.id, "30", linea.id);
    actual = (await db.select().from(deals).where(eq(deals.id, deal.id)))[0];
    expect(actual.valorVendidoUsd).toBe("80.00");
    expect(actual.cohortId).toBe(cohortId);

    await anularAbono(db, actor(), { abonoId: registrado.abonoId, motivo: "Captura equivocada" });
    actual = (await db.select().from(deals).where(eq(deals.id, deal.id)))[0];
    expect(actual.valorVendidoUsd).toBeNull();

    await db.transaction((tx) => anularLinea(tx as Db, { deal: actual, lineaId: linea.id, ...contexto() }));
    actual = (await db.select().from(deals).where(eq(deals.id, deal.id)))[0];
    expect(actual.valorVendidoUsd).toBeNull();
    expect(actual.cohortId).toBe(cohortId); // sin líneas de cupo, conserva el valor actual
  });

  it("un deal con un SKU pagado completo y otro SKU sin abonos queda en Ganado parcial, no completo", async () => {
    const { deal } = await crearDeal();
    const virtual = await asignar(deal, virtual1, 100);
    const unoAUno = await asignar(deal, unoAUno1, 50);
    const primero = await pago(deal.id, "100", virtual.id);
    expect(primero.etapa).toBe("ganado_parcial");
    const ultimo = await pago(deal.id, "50", unoAUno.id);
    expect(ultimo.etapa).toBe("ganado_completo");

    const [otroUnoAUno] = await db.insert(skus).values({
      programId, nombre: "Otro uno a uno", slug: "otro_uno_a_uno", cohortId, codigo: "lineas_376_otro_uno_a_uno_c1", precioListaUsd: "50",
    }).returning();
    const propuesta = await asignar((await db.select().from(deals).where(eq(deals.id, deal.id)))[0], otroUnoAUno.id, 25);
    expect(propuesta.id).toBeTruthy();
    expect((await db.select().from(deals).where(eq(deals.id, deal.id)))[0].etapa).toBe("ganado_completo");

    await anularAbono(db, actor(), { abonoId: ultimo.abonoId, motivo: "Pago reversado" });
    expect((await db.select().from(deals).where(eq(deals.id, deal.id)))[0].etapa).toBe("ganado_parcial");
  });

  it("sin abonos vende por etapa y con abonos vende todas las líneas vigentes", async () => {
    const ganado = await crearDeal("ganado_parcial");
    const cupoVendido = await asignar(ganado.deal, virtual1, 100);
    expect((await saldosDeLineas(db, [ganado.deal.id])).get(cupoVendido.id)).toMatchObject({
      vendida: true, abonado: 0, saldo: 100,
    });

    const conOtroAbono = await crearDeal("ganado_parcial");
    const cupoPropuesto = await asignar(conOtroAbono.deal, virtual1, 100);
    const otraLinea = await asignar(conOtroAbono.deal, unoAUno1, 50);
    await pago(conOtroAbono.deal.id, "50", otraLinea.id);
    const saldosConAbono = await saldosDeLineas(db, [conOtroAbono.deal.id]);
    expect(saldosConAbono.get(cupoPropuesto.id)?.vendida).toBe(true);
    expect(saldosConAbono.get(otraLinea.id)?.vendida).toBe(true);

    const abierto = await crearDeal("atendido");
    const propuesta = await asignar(abierto.deal, virtual1, 100);
    expect((await saldosDeLineas(db, [abierto.deal.id])).get(propuesta.id)?.vendida).toBe(false);
  });

  // Falla si una línea propuesta (la que el webhook crea por cada SKU predeterminado) entra a Vendido, Ventas, cupos o comisión
  // antes del primer abono, o si con él no suma su valor completo ese día (ADR 0137, ADR 0140). Entra por `ingerirEntradas`,
  // la misma puerta del webhook de leads.
  it("un deal que nace por el webhook con dos SKUs predeterminados trae dos propuestas que no suman a nada hasta su primer abono", async () => {
    await db.update(skus).set({ predeterminado: true }).where(inArray(skus.id, [virtual1, virtual2]));
    const [fuente] = await db.insert(sources).values({ programId, nombre: "Typeform", tipo: "google_sheet" }).returning();
    await ingerirEntradas(db, programId, [{
      sourceId: fuente.id, zona: "UTC", posicion: null,
      columnas: { Token: "t-376", Correo: "webhook-376@lineas.test", WhatsApp: "", "Submitted At": "2026-11-19T15:00:00Z", Estado: "", utm_source: "", utm_medium: "", utm_campaign: "" },
      campos: { token: "Token", correo: "Correo", telefono: "WhatsApp", fechaEnvio: "Submitted At", estadoHoja: "Estado", utmSource: "utm_source", utmMedium: "utm_medium", utmCampaign: "utm_campaign" },
    }], { aplicarReglaDeDeals: true });
    const [nacido] = await db.select().from(deals).where(eq(deals.programId, programId));
    const propuestas = await db.select().from(dealLineas).where(eq(dealLineas.dealId, nacido.id));
    expect(propuestas).toHaveLength(2);
    // El deal nace en una etapa abierta; se le asigna la closer para que pueda abonar.
    await db.update(deals).set({ etapa: "compromiso_verbal", ownerUserId: closerId }).where(eq(deals.id, nacido.id));

    const hoy = { desde: "2026-11-19", hasta: "2026-11-19" };
    const cifras = async () => ({
      dinero: await dineroDelRango({ programId, rango: hoy }, db),
      cuposC1: await ventasDelRangoConValor({ programId, rango: hoy, cohorteId: cohortId, soloCupo: true }, db),
      cuposC2: await ventasDelRangoConValor({ programId, rango: hoy, cohorteId: cohort2Id, soloCupo: true }, db),
      comision: (await comisionesDeDeals(db, [nacido.id])).get(nacido.id),
    });

    const antes = await cifras();
    expect(antes.dinero).toMatchObject({ vendido: 0, ventas: 0, lineas: 0 });
    expect(antes.cuposC1).toHaveLength(0);
    expect(antes.cuposC2).toHaveLength(0);
    expect(antes.comision).toBe(0);

    await pago(nacido.id, "30", propuestas.find((linea) => linea.skuId === virtual1)!.id);

    const despues = await cifras();
    expect(despues.dinero).toMatchObject({ vendido: 220, ventas: 1, lineas: 2 });
    expect(despues.cuposC1).toHaveLength(1);
    expect(despues.cuposC2).toHaveLength(1);
    expect(despues.comision).toBe(22);
  });

  it("saldo del deal suma líneas vendidas y el sobrepago se rechaza por su línea", async () => {
    const { deal } = await crearDeal();
    const virtual = await asignar(deal, virtual1, 100);
    const unoAUno = await asignar(deal, unoAUno1, 50);
    await pago(deal.id, "40", virtual.id);
    await pago(deal.id, "20", unoAUno.id);
    const saldoDeal = (await saldosDeDeals(db, [deal.id])).get(deal.id)!;
    const saldos = await saldosDeLineas(db, [deal.id]);
    expect(saldoDeal).toMatchObject({ precio: 150, abonado: 60, saldo: 90 });
    expect([...saldos.values()].filter((linea) => linea.vendida).reduce((n, linea) => n + linea.saldo!, 0)).toBe(90);
    await expect(pago(deal.id, "61", virtual.id)).rejects.toThrow("supera el saldo de la línea");
  });

  it("ADR 0137 enmienda del 20-nov: la línea sin clasificar no paga comisión", async () => {
    const { deal } = await crearDeal();
    // Abono parcial al programa (el deal sigue abierto) y el 1:1 aparte.
    await pago(deal.id, "40");
    const adicional = await lineaSinClasificar(deal, 25);
    await pago(deal.id, "25", adicional.id);
    const lineas = await db.select().from(dealLineas).where(eq(dealLineas.dealId, deal.id));
    expect(lineas.map((linea) => linea.comisionPorcentaje).sort()).toEqual(["0.00", "10.00"]);

    const [fila] = await comisionesPorCloser({ programId, rango: { desde: "2026-11-01", hasta: "2026-11-30" } }, db);
    expect(fila.comisionUsd).toBe(10);
    expect(fila.ventasSinComision).toBe(0);
  });

  it("ADR 0137 enmienda del 20-nov: un SKU con 0 % no paga comisión y uno con % nulo sí", async () => {
    await db.update(skus).set({ comisionPorcentaje: "0" }).where(eq(skus.id, unoAUno1));
    const { deal } = await crearDeal();
    const virtual = await asignar(deal, virtual1, 100);
    const unoAUno = await asignar(deal, unoAUno1, 50);
    await pago(deal.id, "40", virtual.id);
    await pago(deal.id, "50", unoAUno.id);
    const [conCero] = await comisionesPorCloser({ programId, rango: { desde: "2026-11-01", hasta: "2026-11-30" } }, db);
    expect(conCero.comisionUsd).toBe(10);

    // El porcentaje ya quedó congelado: cambiar el SKU no altera la comisión de esta línea.
    await db.update(skus).set({ comisionPorcentaje: null }).where(eq(skus.id, unoAUno1));
    const [conNulo] = await comisionesPorCloser({ programId, rango: { desde: "2026-11-01", hasta: "2026-11-30" } }, db);
    expect(conNulo.comisionUsd).toBe(10);
  });

  // Falla si la línea vendida sin abono propio deja de marcarse o deja de pagar (527: la regla se conserva, se audita),
  // o si `lineasDeComisionPorCloser` y `comisionesPorCloser` dejan de sumar lo mismo por closer.
  it("527: la línea sin abono propio de un deal pagado sale marcada, sigue pagando y la auditoría cuadra con la comisión", async () => {
    await db.update(skus).set({ comisionPorcentaje: "0" }).where(eq(skus.id, unoAUno1));
    const { deal } = await crearDeal();
    const virtual = await asignar(deal, virtual1, 100);
    const unoAUno = await asignar(deal, unoAUno1, 50);
    // Solo se paga el 1:1: el programa virtual queda vendido colgado de ese abono.
    expect((await pago(deal.id, "50", unoAUno.id)).etapa).toBe("ganado_parcial");
    // Un segundo deal con una línea sin %: no suma y cuenta como venta sin comisión en las dos lecturas.
    const sinPorcentaje = await crearDeal();
    const lineaSinPorcentaje = await asignar(sinPorcentaje.deal, virtual1, 100);
    await pago(sinPorcentaje.deal.id, "100", lineaSinPorcentaje.id);
    await db.update(dealLineas).set({ comisionPorcentaje: null })
      .where(and(eq(dealLineas.id, lineaSinPorcentaje.id), vigente(dealLineas)));

    const alcance = { programId, rango: { desde: "2026-11-01", hasta: "2026-11-30" } };
    const [auditoria] = await lineasDeComisionPorCloser(alcance, db);
    const lineas = auditoria.deals.flatMap((fila) => fila.lineas);
    expect(lineas.find((linea) => linea.lineaId === virtual.id)).toMatchObject({
      sinAbonoPropio: true, abonosPropios: 0, comisionUsd: 10,
    });
    expect(lineas.find((linea) => linea.lineaId === unoAUno.id)).toMatchObject({ sinAbonoPropio: false, abonosPropios: 1 });

    const sumadas = auditoria.deals.filter((fila) => fila.comisionUsd !== null);
    expect(await comisionesPorCloser(alcance, db)).toEqual([{
      userId: auditoria.userId,
      closerId: auditoria.closerId,
      comisionUsd: sumadas.reduce((total, fila) => total + fila.comisionUsd!, 0),
      ventasSinComision: auditoria.deals.length - sumadas.length,
    }]);
    expect(auditoria.deals.length - sumadas.length).toBe(1);

    // Falla si la herramienta del MCP se aparta de la misma lectura o si su salida no cumple el esquema que publica.
    const [gerente] = await db.insert(users).values({ email: "gerente-527@retia.test", rol: "gerente" }).returning();
    const { comisionPorLineaMcp } = await import("@/lib/mcp/herramientas/comision");
    const { estructurado } = await ejecutarHerramienta(comisionPorLineaMcp, {
      db, tokenId: "test", escritura: false, rol: "gerente",
      session: { expires: "2099-01-01T00:00:00.000Z", user: { id: gerente.id, rol: "gerente", operaComoCloser: false, closerId: null, alcanceLimitado: false } },
    }, { programa: "lineas-376", tamano_de_pagina: 50, periodo: "este_mes", pagina: 1 });
    const salida = comisionPorLineaMcp.salida.parse(estructurado) as {
      closers: Array<{ comision: { valor: number }; ventas_sin_comision: number; lineas_sin_abono_propio: number }>;
    };
    const [suma] = await comisionesPorCloser(alcance, db);
    expect(salida.closers).toEqual([expect.objectContaining({
      comision: expect.objectContaining({ valor: suma.comisionUsd, moneda: "USD" }),
      ventas_sin_comision: suma.ventasSinComision,
      lineas_sin_abono_propio: 1,
    })]);

    // Falla si la herramienta no pagina las ventas (552), o si cortar la página cambia lo que suma cada closer.
    const sesion = { db, tokenId: "test", escritura: false, rol: "gerente" as const, session: { expires: "2099-01-01T00:00:00.000Z", user: { id: gerente.id, rol: "gerente" as const, operaComoCloser: false, closerId: null, alcanceLimitado: false } } };
    const segunda = comisionPorLineaMcp.salida.parse((await ejecutarHerramienta(comisionPorLineaMcp, sesion, { programa: "lineas-376", tamano_de_pagina: 50, periodo: "este_mes", pagina: 2 })).estructurado) as typeof salida & { total_de_ventas: number; pagina: number; hay_otra_pagina: boolean };
    expect(segunda).toMatchObject({ total_de_ventas: 2, pagina: 2, hay_otra_pagina: false });
    expect(segunda.closers).toEqual([expect.objectContaining({ comision: expect.objectContaining({ valor: suma.comisionUsd }), ventas_sin_comision: suma.ventasSinComision, deals: [] })]);
  });

  // Falla si la página parte mal las ventas entre closers: repite una, se salta una o recorta de más al cruzar de closer.
  it("552: cortarVentasPorPagina reparte las ventas en orden a través de los closers", async () => {
    const { cortarVentasPorPagina } = await import("@/lib/mcp/herramientas/comision");
    const closers = [{ nombre: "a", deals: [1, 2, 3] }, { nombre: "b", deals: [4, 5] }, { nombre: "c", deals: [6] }];
    const pagina = (numero: number) => cortarVentasPorPagina(closers, numero, 2).map((closer) => closer.deals);
    expect(pagina(1)).toEqual([[1, 2], [], []]);
    expect(pagina(2)).toEqual([[3], [4], []]);
    expect(pagina(3)).toEqual([[], [5], [6]]);
    expect(pagina(4)).toEqual([[], [], []]);
  });

  // Falla si `sinAbonoPropio` vuelve a marcar la línea de cupo de un deal vendido sin ningún abono: vende por etapa
  // (ADR 0137) y no cuelga de otra línea; marcarla pedía revisar algo correcto (falso positivo de Codex en #244).
  it("527: un deal vendido sin ningún abono no marca su línea de cupo como sin abono propio", async () => {
    const { deal } = await crearDeal("ganado_parcial");
    const cupo = await asignar(deal, virtual1, 100);
    const [auditoria] = await lineasDeComisionPorCloser({ programId, rango: { desde: "2026-11-01", hasta: "2026-11-30" } }, db);
    expect(auditoria.deals.flatMap((fila) => fila.lineas).find((linea) => linea.lineaId === cupo.id))
      .toMatchObject({ abonosPropios: 0, sinAbonoPropio: false });
  });

  it("cambiar SKU pasando abonos conserva Recaudado y deriva el ciclo de la línea nueva", async () => {
    const { deal, correo } = await crearDeal();
    const vieja = await asignar(deal, virtual1);
    const pagoRegistrado = await pago(deal.id, "30", vieja.id);
    const actual = (await db.select().from(deals).where(eq(deals.id, deal.id)))[0];

    const resultado = await db.transaction((tx) => cambiarSkuDeLinea(tx as Db, {
      deal: actual, lineaId: vieja.id, skuId: virtual2, motivo: "Empieza con el grupo siguiente",
      abonos: "pasar", actorId: closerId, etiqueta: correo,
    }));

    expect((await db.select().from(abonos).where(eq(abonos.id, pagoRegistrado.abonoId)))[0])
      .toMatchObject({ lineaId: resultado.linea.id, anuladoEn: null });
    expect((await db.select().from(dealLineas).where(eq(dealLineas.id, vieja.id)))[0].anuladaEn).not.toBeNull();
    expect((await db.select().from(deals).where(eq(deals.id, deal.id)))[0].cohortId).toBe(cohort2Id);
    expect((await saldosDeDeals(db, [deal.id])).get(deal.id)?.abonado).toBe(30);
  });

  it("cambiar SKU descartando abonos anula los pagos y la línea anterior", async () => {
    const { deal, correo } = await crearDeal();
    const vieja = await asignar(deal, virtual1);
    const pagoRegistrado = await pago(deal.id, "30", vieja.id);
    const actual = (await db.select().from(deals).where(eq(deals.id, deal.id)))[0];

    await db.transaction((tx) => cambiarSkuDeLinea(tx as Db, {
      deal: actual, lineaId: vieja.id, skuId: virtual2, motivo: "Pago asociado al SKU equivocado",
      abonos: "descartar", actorId: closerId, etiqueta: correo,
    }));

    expect((await db.select().from(abonos).where(eq(abonos.id, pagoRegistrado.abonoId)))[0])
      .toMatchObject({ motivoAnulacion: "Pago asociado al SKU equivocado" });
    expect((await db.select().from(abonos).where(eq(abonos.id, pagoRegistrado.abonoId)))[0].anuladoEn).not.toBeNull();
    expect((await db.select().from(dealLineas).where(eq(dealLineas.id, vieja.id)))[0].anuladaEn).not.toBeNull();
  });

  // Atrapa el incidente 510: anular la línea pagada dejaba el abono huérfano, fuera de Recaudado y dentro de Entró a caja.
  it("anular una línea anula sus abonos: el pago no queda huérfano y caja y saldo siguen cuadrando (ADR 0137 §10, 6-dic)", async () => {
    const { deal } = await crearDeal();
    const linea = await asignar(deal, virtual1, 100);
    const registrado = await pago(deal.id, "30", linea.id);
    const actual = (await db.select().from(deals).where(eq(deals.id, deal.id)))[0];

    await db.transaction((tx) => anularLinea(tx as Db, { deal: actual, lineaId: linea.id, ...contexto() }));

    expect((await db.select().from(dealLineas).where(eq(dealLineas.id, linea.id)))[0].anuladaEn).not.toBeNull();
    expect((await db.select().from(abonos).where(eq(abonos.id, registrado.abonoId)))[0].anuladoEn).not.toBeNull();
    const rango = { desde: "2026-01-01", hasta: "2026-12-31" };
    expect(await cajaRecaudada({ programId, rango }, db)).toEqual([{ moneda: "USD", total: 0 }]);
    expect((await dineroDelRango({ programId, rango }, db)).recaudado).toBe(0);
  });

  // Falla si anular la línea de una cortesía la saca de Completo pero le deja la marca: el deal queda fuera de toda venta
  // y rechaza cualquier abono, también con otro SKU (ticket 552, punto 10; ADR 0117: salir de Completo es quitar la cortesía).
  it("anular la línea de una cortesía le quita la marca y el deal vuelve a recibir pagos con otro SKU", async () => {
    const { deal } = await crearDeal();
    const linea = await asignar(deal, virtual1, 100);
    const [gerente] = await db.insert(users).values({ email: "gerente-lineas@retia.test", rol: "gerente" }).returning();
    await marcarCortesia(db, { userId: gerente.id, rol: "gerente" }, { dealId: deal.id });
    const cortesia = (await db.select().from(deals).where(eq(deals.id, deal.id)))[0];

    await db.transaction((tx) => anularLinea(tx as Db, { deal: cortesia, lineaId: linea.id, rol: "gerente", actorId: gerente.id, etiqueta: "lineas@test.local" }));

    const anulada = (await db.select().from(deals).where(eq(deals.id, deal.id)))[0];
    expect(anulada).toMatchObject({ cortesia: false, etapa: "compromiso_verbal" });
    const otra = await asignar(anulada, virtual2, 120);
    expect((await pago(deal.id, "20", otra.id)).etapa).toBe("ganado_parcial");
  });

  // Falla si un closer, dueño del deal, le quita la marca de cortesía anulando o quitando su línea: la marca es de quien
  // administra (`esAdministrador`, igual que marcarla), en la app y en el MCP (ticket 552, segunda revisión; ADR 0117).
  it("un closer no anula ni quita la línea de una cortesía, y la marca sigue", async () => {
    const { deal } = await crearDeal();
    const linea = await asignar(deal, virtual1, 100);
    const [gerente] = await db.insert(users).values({ email: "gerente-cortesia-closer@retia.test", rol: "gerente" }).returning();
    await marcarCortesia(db, { userId: gerente.id, rol: "gerente" }, { dealId: deal.id });
    const cortesia = (await db.select().from(deals).where(eq(deals.id, deal.id)))[0];

    for (const quitar of [anularLinea, quitarLinea]) {
      await expect(db.transaction((tx) => quitar(tx as Db, { deal: cortesia, lineaId: linea.id, rol: "closer", ...contexto() })))
        .rejects.toMatchObject({ status: 403 });
    }

    expect((await db.select().from(deals).where(eq(deals.id, deal.id)))[0]).toMatchObject({ cortesia: true, etapa: "ganado_completo" });
    expect((await db.select().from(dealLineas).where(eq(dealLineas.id, linea.id)))[0].anuladaEn).toBeNull();
  });

  // Falla si cambiar el SKU de una cortesía, o reemplazar su línea, le quita la marca en silencio y sin camino de vuelta:
  // eso se hace deshaciendo la cortesía (ticket 552, punto 10).
  it("cambiar el SKU de una cortesía o reemplazar su línea se rechaza y la marca sigue", async () => {
    const { deal, correo } = await crearDeal();
    const linea = await asignar(deal, virtual1, 100);
    const [gerente] = await db.insert(users).values({ email: "gerente-sku@retia.test", rol: "gerente" }).returning();
    await marcarCortesia(db, { userId: gerente.id, rol: "gerente" }, { dealId: deal.id });
    const cortesia = (await db.select().from(deals).where(eq(deals.id, deal.id)))[0];

    await expect(db.transaction((tx) => cambiarSkuDeLinea(tx as Db, {
      deal: cortesia, lineaId: linea.id, skuId: virtual2, motivo: "Otro ciclo", abonos: "pasar", actorId: closerId, etiqueta: correo,
    }))).rejects.toMatchObject({ status: 409 });
    await expect(db.transaction((tx) => asignarLineaYRecalcular(tx as Db, {
      deal: cortesia, skuId: virtual2, reemplazaLineaId: linea.id, ...contexto(),
    }))).rejects.toMatchObject({ status: 409 });

    expect((await db.select().from(deals).where(eq(deals.id, deal.id)))[0]).toMatchObject({ cortesia: true, etapa: "ganado_completo" });
    expect((await db.select().from(dealLineas).where(eq(dealLineas.id, linea.id)))[0].anuladaEn).toBeNull();
  });

  it("cambiar SKU exige motivo antes de escribir", async () => {
    const { deal, correo } = await crearDeal();
    const vieja = await asignar(deal, virtual1);
    const antes = await db.select().from(dealLineas).where(eq(dealLineas.dealId, deal.id));

    await expect(db.transaction((tx) => cambiarSkuDeLinea(tx as Db, {
      deal, lineaId: vieja.id, skuId: virtual2, motivo: "   ", abonos: "pasar",
      actorId: closerId, etiqueta: correo,
    }))).rejects.toMatchObject({ status: 422 });
    expect(await db.select().from(dealLineas).where(eq(dealLineas.dealId, deal.id))).toEqual(antes);
  });

  it("cambiar SKU rechaza el mismo SKU antes de escribir", async () => {
    const { deal, correo } = await crearDeal();
    const vieja = await asignar(deal, virtual1);
    const antes = await db.select().from(dealLineas).where(eq(dealLineas.dealId, deal.id));

    await expect(db.transaction((tx) => cambiarSkuDeLinea(tx as Db, {
      deal, lineaId: vieja.id, skuId: virtual1, motivo: "No debe cambiar", abonos: "pasar",
      actorId: closerId, etiqueta: correo,
    }))).rejects.toMatchObject({ status: 422, message: "La línea ya tiene ese SKU." });
    expect(await db.select().from(dealLineas).where(eq(dealLineas.dealId, deal.id))).toEqual(antes);
  });

  describe("el lead vuelve cuando su SKU ya cerró ventas (ADR 0157)", () => {
    const enDiciembre = new Date("2026-12-05T15:00:00.000Z");
    const volver = (dealId: string, regreso = enDiciembre) => pasarAlSkuQueVende(db, { dealId, regreso, etiqueta: "vuelve@lineas.test" });
    const skusDelDeal = async (dealId: string) => (await db.select().from(dealLineas)
      .where(and(eq(dealLineas.dealId, dealId), vigente(dealLineas)))).map((linea) => linea.skuId);
    /** La propuesta que deja el sistema al nacer el deal, antes de que el SKU cierre. */
    const propuesta = (deal: typeof deals.$inferSelect, skuId: string) => db.transaction((tx) => asignarLinea(tx as Db, {
      deal, skuId, actorId: null, etiqueta: "sistema",
    }));

    beforeEach(async () => {
      await db.update(skus).set({ fechaInicioVentas: "2026-11-01", fechaCierreVentas: "2026-11-30" }).where(inArray(skus.id, [virtual1, unoAUno1]));
      await db.update(skus).set({ fechaInicioVentas: "2026-12-01", fechaCierreVentas: "2026-12-31", predeterminado: true }).where(eq(skus.id, virtual2));
    });

    // Falla si el deal se queda en la cohorte cerrada (el Hub filtrado por la activa pierde su cita), si conserva el precio
    // viejo, o si el segundo aviso del mismo regreso repite la nota. El cierre es inclusivo y del día de Bogotá.
    it("pasa la propuesta al SKU predeterminado con su precio y su ciclo, una sola vez", async () => {
      const { deal } = await crearDeal("registrado");
      const linea = await propuesta(deal, virtual1);

      expect(await volver(deal.id, new Date("2026-12-01T04:30:00.000Z"))).toBe(false);
      expect(await skusDelDeal(deal.id)).toEqual([virtual1]);

      expect(await volver(deal.id)).toBe(true);
      expect(await volver(deal.id)).toBe(false);
      expect(await db.select().from(dealLineas).where(eq(dealLineas.dealId, deal.id))).toMatchObject([
        { id: linea.id, skuId: virtual2, precioListaUsd: "120.00", valorVendidoUsd: "120.00" },
      ]);
      expect((await db.select().from(deals).where(eq(deals.id, deal.id)))[0].cohortId).toBe(cohort2Id);
      expect(await db.select().from(dealActividades).where(eq(dealActividades.dealId, deal.id))).toMatchObject([{ tipo: "nota", userId: null }]);
    });

    // Falla si de dos cupos del mismo SKU cerrado uno se queda en ese SKU.
    it("dos cupos del mismo SKU cerrado pasan los dos al SKU que vende", async () => {
      const { deal } = await crearDeal("registrado");
      await propuesta(deal, virtual1);
      await db.transaction((tx) => asignarLinea(tx as Db, { deal, skuId: virtual1, confirmarRepetido: true, actorId: null, etiqueta: "sistema" }));

      expect(await volver(deal.id)).toBe(true);
      expect(await skusDelDeal(deal.id)).toEqual([virtual2, virtual2]);
    });

    // Falla si el sistema mueve dinero de cohorte, pisa lo que decidió una persona o mete un adicional en el programa.
    it("no toca un deal con abonos, el SKU cerrado que eligió una persona, un adicional sin equivalente ni un precio pactado", async () => {
      const conAbono = (await crearDeal()).deal;
      await pago(conAbono.id, "40", (await propuesta(conAbono, virtual1)).id);
      // El abono lo sube a Ganado; con la etapa desfasada, lo único que protege el dinero es mirar los abonos.
      await db.update(deals).set({ etapa: "registrado" }).where(eq(deals.id, conAbono.id));
      const unoAUno = (await crearDeal("registrado")).deal;
      await propuesta(unoAUno, unoAUno1);
      const elegido = (await crearDeal("registrado")).deal;
      vi.setSystemTime(new Date("2026-12-03T17:00:00.000Z"));
      await db.transaction((tx) => asignarLinea(tx as Db, { deal: elegido, skuId: virtual1, asignadaEn: new Date(), ...contexto() }));

      for (const [deal, sku] of [[conAbono, virtual1], [unoAUno, unoAUno1], [elegido, virtual1]] as const) {
        expect(await volver(deal.id)).toBe(false);
        expect(await skusDelDeal(deal.id)).toEqual([sku]);
      }

      const pactado = (await crearDeal("registrado")).deal;
      const linea = await propuesta(pactado, virtual1);
      await db.transaction((tx) => editarValorDeLinea(tx as Db, { deal: pactado, lineaId: linea.id, valorVendidoUsd: 80, ...contexto() }));
      await volver(pactado.id);
      expect((await db.select().from(dealLineas).where(eq(dealLineas.id, linea.id)))[0]).toMatchObject({ skuId: virtual2, valorVendidoUsd: "80.00" });
    });

    // Falla si el SKU que puso el sistema en un deal abierto a mano se protege como si la persona lo hubiera elegido.
    it("un deal abierto a mano con el predeterminado ya cerrado también pasa", async () => {
      const marcar = (id: string, predeterminado: boolean) => db.update(skus).set({ predeterminado }).where(eq(skus.id, id));
      const { deal } = await crearDeal("registrado");
      await marcar(virtual2, false);
      await marcar(virtual1, true);
      const [linea] = await db.transaction((tx) => asignarLineasPredeterminadas(tx as Db, { deal, ...contexto() }));
      await db.update(dealLineas).set({ asignadaEn: new Date("2026-12-03T17:00:00.000Z") }).where(eq(dealLineas.id, linea.id));
      await marcar(virtual1, false);
      await marcar(virtual2, true);

      expect(await volver(deal.id)).toBe(true);
      expect(await skusDelDeal(deal.id)).toEqual([virtual2]);
    });

    // Falla si, con el predeterminado sin actualizar, el sistema asigna otro SKU cerrado.
    it("si el predeterminado también cerró ventas, el deal conserva su SKU", async () => {
      const { deal } = await crearDeal("registrado");
      await propuesta(deal, virtual1);
      expect(await volver(deal.id, new Date("2027-01-15T15:00:00.000Z"))).toBe(false);
      expect(await skusDelDeal(deal.id)).toEqual([virtual1]);
    });
  });

  it("el filtro Kanban incluye un deal en cada ciclo de sus líneas vigentes", async () => {
    const { deal } = await crearDeal("atendido");
    await asignar(deal, virtual1);
    const actual = (await db.select().from(deals).where(eq(deals.id, deal.id)))[0];
    await asignar(actual, virtual2);
    const ids = async (cohorteId: string) => (await tableroKanban(
      db, programId, { tipo: "todos" }, { cohorteId }, "2026-11-19",
    )).columnas.flatMap((columna) => columna.tarjetas.map((tarjeta) => tarjeta.dealId));

    expect(await ids(cohortId)).toContain(deal.id);
    expect(await ids(cohort2Id)).toContain(deal.id);
  });
  const ciclosDe = async (dealId: string) => {
    const leer = async (soloCupo: boolean) => {
      const delDeal = ciclosPorDeal(db, programId, { soloCupo });
      return (await db.select({ ciclos: delDeal.ciclos }).from(delDeal).where(eq(delDeal.dealId, dealId)))[0].ciclos;
    };
    return { todos: await leer(false), deCupo: await leer(true) };
  };

  it("un deal pertenece a cada ciclo de sus líneas, pero solo ocupa cupo donde su SKU es cupo", async () => {
    const { deal } = await crearDeal("atendido");
    await asignar(deal, virtual2);
    await asignar((await db.select().from(deals).where(eq(deals.id, deal.id)))[0], unoAUno1);
    const esta = async (cohorte: string, soloCupo = false) => (await db.select({ id: deals.id }).from(deals)
      .where(and(eq(deals.id, deal.id), dealEnCiclo(db, cohorte, { soloCupo })))).length === 1;

    expect(await esta(cohortId)).toBe(true);
    expect(await esta(cohort2Id)).toBe(true);
    expect(await esta(cohortId, true)).toBe(false);
    expect(await esta(cohort2Id, true)).toBe(true);
    // Falla si `ciclosPorDeal` (la lista que usan la meta del mes y la escalera en memoria) deja de decir lo mismo que
    // `dealEnCiclo`: serían dos definiciones de pertenencia (525 fase 1).
    const ciclos = await ciclosDe(deal.id);
    expect([...ciclos.todos].sort()).toEqual([cohortId, cohort2Id].sort());
    expect(ciclos.deCupo).toEqual([cohort2Id]);
  });

  // Falla si un deal que pasó a un SKU sin cupo sigue ocupando un cupo de su ciclo viejo: `escribirDerivados` conserva
  // la cohorte derivada cuando el deal se queda sin líneas de cupo, y con `soloCupo` esa derivada no debe contar
  // (revisión de Codex del PR #222, 525 fase 1).
  it("un deal que cambió su SKU con cupo por uno sin cupo deja de ocupar el cupo de ese ciclo", async () => {
    const { deal, correo } = await crearDeal("atendido");
    const virtual = await asignar(deal, virtual1);
    const actual = (await db.select().from(deals).where(eq(deals.id, deal.id)))[0];
    await db.transaction((tx) => cambiarSkuDeLinea(tx as Db, {
      deal: actual, lineaId: virtual.id, skuId: unoAUno1, motivo: "Prefiere el uno a uno",
      abonos: "descartar", actorId: closerId, etiqueta: correo,
    }));

    expect((await db.select().from(deals).where(eq(deals.id, deal.id)))[0].cohortId).toBe(cohortId);
    const esta = async (soloCupo: boolean) => (await db.select({ id: deals.id }).from(deals)
      .where(and(eq(deals.id, deal.id), dealEnCiclo(db, cohortId, { soloCupo })))).length === 1;
    expect(await esta(false)).toBe(true);
    expect(await esta(true)).toBe(false);
    const ciclos = await ciclosDe(deal.id);
    expect(ciclos).toEqual({ todos: [cohortId], deCupo: [] });
  });

  // Falla si la lista de la escalera vuelve a filtrar en memoria por la cohorte derivada: la cifra (SQL, `dealEnCiclo`)
  // contaba al deal de dos ciclos y su lista lo dejaba fuera del ciclo que no es el derivado (bug de Maru, ADR 0147).
  it("la lista de la escalera filtrada por cada ciclo trae al deal de dos ciclos", async () => {
    const { deal } = await crearDeal("atendido");
    await asignar(deal, virtual1);
    await asignar((await db.select().from(deals).where(eq(deals.id, deal.id)))[0], virtual2);
    const ids = async (cohorteId: string) => (await listaDeMetrica("escalera", {
      programId, rango: { desde: "2020-01-01", hasta: "2099-12-31" }, hoy: "2026-11-19", cohorteId,
    }, 1, db)).flatMap((lista) => lista.filas.map((fila) => fila.dealId));

    expect(await ids(cohortId)).toContain(deal.id);
    expect(await ids(cohort2Id)).toContain(deal.id);
  });

  // Atrapa: con el filtro de un ciclo, el dinero sumaba también las líneas y abonos de los otros ciclos del deal.
  it("filtrado por ciclo, el dinero cuenta solo las líneas y los abonos de ese ciclo", async () => {
    const { deal } = await crearDeal("ganado_parcial");
    const lineaC1 = await asignar(deal, virtual1, 100);
    const lineaC2 = await asignar((await db.select().from(deals).where(eq(deals.id, deal.id)))[0], virtual2, 120);
    await pago(deal.id, "30", lineaC1.id);
    await pago(deal.id, "40", lineaC2.id);
    const alcance = { programId, rango: { desde: "2026-11-01", hasta: "2026-11-30" }, claveCloser: null, cohorteId: cohort2Id };

    expect(await cajaRecaudada(alcance, db)).toEqual([{ moneda: "USD", total: 40 }]);
    expect(await dineroDelRango(alcance, db)).toMatchObject({ vendido: 120, recaudado: 40, porCobrar: 80, lineas: 1, ventas: 1 });

    // 525 fase 1, misma regla por las otras puertas. Falla si «Ventas por cohorte» vuelve a agrupar por la cohorte
    // derivada: el deal caía en una sola fila con las dos líneas, y la otra fila no lo contaba (bug de Maru, ADR 0147).
    const porCohorte = await ventasPorCohorte({ ...alcance, cohorteId: null }, db);
    expect(porCohorte.map((fila) => [fila.cohorteId, fila.ventas, fila.dinero.vendido, fila.dinero.recaudado])).toEqual([
      [cohortId, 1, 100, 30],
      [cohort2Id, 1, 120, 40],
    ]);
    // Falla si el abono de los hechos (MCP) vuelve a tomar la cohorte del deal: el abono de la línea C2 caía en la
    // cohorte derivada, y filtrar C2 sumaba los abonos de todas las líneas del deal.
    // `agrupar` de abonos no tipa sus dimensiones: la fila trae la cohorte pedida junto a la moneda y el monto.
    const abonosPorCiclo = await hechoAbono.agrupar<"cohorte">(db, { programId, rango: alcance.rango, agruparPor: ["cohorte"] }) as unknown as
      Array<{ cohorte: string | null; monto: number }>;
    expect(abonosPorCiclo.map((fila) => [fila.cohorte, fila.monto]).sort()).toEqual([[cohortId, 30], [cohort2Id, 40]].sort());
    const abonosDeC2 = await hechoAbono.agrupar<"cohorte">(db, { programId, rango: alcance.rango, agruparPor: [], filtros: { cohorte: [cohort2Id] } });
    expect(abonosDeC2.map((fila) => fila.monto)).toEqual([40]);
  });
});

describe("reglas de escritura de líneas (558)", () => {
  // Falla si bajar el valor por debajo de lo abonado crea un sobrepago sin confirmarlo, o si la confirmación no lo deja pasar.
  it("editar el valor por debajo de lo abonado exige confirmar el sobrepago y nombra el exceso", async () => {
    const { deal } = await crearDeal();
    const linea = await asignar(deal, virtual1, 100);
    await pago(deal.id, "100", linea.id);
    const editar = (confirmarSobrepago?: boolean) => db.transaction((tx) => editarValorDeLinea(tx as Db, {
      deal, lineaId: linea.id, valorVendidoUsd: 60, confirmarSobrepago, ...contexto(),
    }));

    await expect(editar()).rejects.toMatchObject({ status: 422, message: expect.stringContaining("sobrepago de USD 40") });
    expect((await db.select().from(dealLineas).where(eq(dealLineas.id, linea.id)))[0].valorVendidoUsd).toBe("100.00");

    await editar(true);
    expect((await db.select().from(dealLineas).where(eq(dealLineas.id, linea.id)))[0].valorVendidoUsd).toBe("60.00");
  });

  // Falla si el valor vendido de un SKU se duplica al asignar el mismo SKU otra vez.
  it("no se asigna un SKU que el deal ya tiene vigente, pero uno anulado sí se puede volver a asignar", async () => {
    const { deal } = await crearDeal();
    const linea = await asignar(deal, virtual1, 90);

    await expect(asignar(deal, virtual1)).rejects.toMatchObject({ status: 409, message: expect.stringContaining("sobrepago") });
    expect(await db.select().from(dealLineas).where(eq(dealLineas.dealId, deal.id))).toHaveLength(1);

    await db.transaction((tx) => quitarLinea(tx as Db, { deal, lineaId: linea.id, ...contexto() }));
    await asignar(deal, virtual1);
  });

  // Falla si una persona que compra dos cupos del mismo SKU no puede asignarlo otra vez confirmando, o si el valor
  // vendido del deal no suma las dos líneas.
  it("el mismo SKU se asigna otra vez solo con confirmación, y el valor vendido suma las dos líneas", async () => {
    const { deal } = await crearDeal("ganado_parcial");
    await asignar(deal, virtual1, 90);
    await expect(asignar(deal, virtual1, 90, false)).rejects.toMatchObject({ status: 409 });
    await asignar(deal, virtual1, 90, true);

    expect(await db.select().from(dealLineas).where(and(eq(dealLineas.dealId, deal.id), vigente(dealLineas)))).toHaveLength(2);
    expect((await db.select().from(deals).where(eq(deals.id, deal.id)))[0].valorVendidoUsd).toBe("180.00");
  });

  // Falla si, con dos cupos de un SKU, el segundo no puede pasar al mismo SKU nuevo aunque se confirme.
  it("dos cupos del mismo SKU pasan al mismo SKU nuevo, el segundo con confirmación", async () => {
    const { deal, correo } = await crearDeal();
    const primera = await asignar(deal, virtual1, 90);
    const segunda = await asignar(deal, virtual1, 90, true);
    const cambiar = (lineaId: string, confirmarRepetido?: boolean) => db.transaction((tx) => cambiarSkuDeLinea(tx as Db, {
      deal, lineaId, skuId: virtual2, motivo: "Pasan al ciclo siguiente", abonos: "pasar", confirmarRepetido, actorId: closerId, etiqueta: correo,
    }));

    await cambiar(primera.id);
    await expect(cambiar(segunda.id)).rejects.toMatchObject({ status: 409 });
    await cambiar(segunda.id, true);

    const vigentes = await db.select().from(dealLineas).where(and(eq(dealLineas.dealId, deal.id), vigente(dealLineas)));
    expect(vigentes.map((linea) => linea.skuId)).toEqual([virtual2, virtual2]);
  });

  // Falla si una venta a valor 0 entra por asignar o por editar: sin cobro es cortesía.
  it("el valor cero se rechaza al asignar y al editar, y apunta a la cortesía", async () => {
    const { deal } = await crearDeal();
    await expect(asignar(deal, virtual1, 0)).rejects.toMatchObject({ status: 422, message: expect.stringContaining("cortesía") });
    const linea = await asignar(deal, virtual1, 90);
    await expect(db.transaction((tx) => editarValorDeLinea(tx as Db, {
      deal, lineaId: linea.id, valorVendidoUsd: 0, ...contexto(),
    }))).rejects.toMatchObject({ status: 422, message: expect.stringContaining("cortesía") });
  });

  // Falla si un SKU con precio de lista 0 vende a valor 0 al asignarlo sin valor.
  it("asignar sin valor un SKU con precio 0 se rechaza y apunta a la cortesía", async () => {
    const { deal } = await crearDeal();
    const [gratis] = await db.insert(skus).values({
      programId, nombre: "Gratis", slug: "gratis", cohortId, codigo: "lineas_376_gratis_c1", precioListaUsd: "0",
    }).returning();
    await expect(asignar(deal, gratis.id)).rejects.toMatchObject({ status: 422, message: expect.stringContaining("cortesía") });
  });

  // Falla si reclasificar un cobro «Sin clasificar» a un SKU que el deal ya tiene da el error del SKU repetido
  // en vez de pasar los abonos a esa línea.
  it("reclasificar una línea sin clasificar a un SKU ya vigente pasa los abonos a esa línea", async () => {
    const { deal, correo } = await crearDeal();
    const propia = await asignar(deal, virtual1, 90);
    const comodin = await lineaSinClasificar(deal, 40);
    const cobro = await pago(deal.id, "40", comodin.id);
    const actual = (await db.select().from(deals).where(eq(deals.id, deal.id)))[0];

    const { linea } = await db.transaction((tx) => cambiarSkuDeLinea(tx as Db, {
      deal: actual, lineaId: comodin.id, skuId: virtual1, motivo: "Era el programa",
      abonos: "pasar", actorId: closerId, etiqueta: correo,
    }));

    expect(linea.id).toBe(propia.id);
    expect((await db.select().from(abonos).where(eq(abonos.id, cobro.abonoId)))[0]).toMatchObject({ lineaId: propia.id, anuladoEn: null });
    expect((await db.select().from(dealLineas).where(eq(dealLineas.id, comodin.id)))[0].anuladaEn).not.toBeNull();
  });

  // Falla si un cobro sin clasificar se rechaza por sobrepago porque cayó en la línea ya pagada mientras otra línea
  // del mismo SKU tiene saldo.
  it("reclasificar a un SKU con dos cupos pasa los abonos a la línea cuyo saldo los admite", async () => {
    const { deal, correo } = await crearDeal();
    const pagada = await asignar(deal, virtual1, 90);
    const conSaldo = await asignar(deal, virtual1, 90, true);
    await pago(deal.id, "90", pagada.id);
    const comodin = await lineaSinClasificar(deal, 40);
    const cobro = await pago(deal.id, "40", comodin.id);
    const actual = (await db.select().from(deals).where(eq(deals.id, deal.id)))[0];

    const { linea } = await db.transaction((tx) => cambiarSkuDeLinea(tx as Db, {
      deal: actual, lineaId: comodin.id, skuId: virtual1, motivo: "Era el programa",
      abonos: "pasar", actorId: closerId, etiqueta: correo,
    }));

    expect(linea.id).toBe(conSaldo.id);
    expect((await db.select().from(abonos).where(eq(abonos.id, cobro.abonoId)))[0].lineaId).toBe(conSaldo.id);
  });

  // Falla si pasar abonos sin clasificar a una línea que ya está casi pagada deja un sobrepago sin avisar.
  it("reclasificar a una línea existente rechaza si los abonos pasados dejarían un sobrepago", async () => {
    const { deal, correo } = await crearDeal();
    const propia = await asignar(deal, virtual1, 90);
    await pago(deal.id, "80", propia.id);
    const comodin = await lineaSinClasificar(deal, 40);
    await pago(deal.id, "40", comodin.id);
    const actual = (await db.select().from(deals).where(eq(deals.id, deal.id)))[0];

    await expect(db.transaction((tx) => cambiarSkuDeLinea(tx as Db, {
      deal: actual, lineaId: comodin.id, skuId: virtual1, motivo: "Era el programa",
      abonos: "pasar", actorId: closerId, etiqueta: correo,
    }))).rejects.toMatchObject({ status: 422, message: expect.stringContaining("sobrepago de USD 30") });
  });

  // Falla si un SKU predeterminado con precio 0 tumba el alta del deal en vez de quedar como propuesta.
  it("una propuesta por defecto con precio 0 no se rechaza", async () => {
    const { deal } = await crearDeal();
    const [gratis] = await db.insert(skus).values({
      programId, nombre: "Gratis", slug: "gratis", cohortId, codigo: "lineas_376_gratis_c1", precioListaUsd: "0",
    }).returning();
    const linea = await db.transaction((tx) => asignarLinea(tx as Db, { deal, skuId: gratis.id, porDefecto: true, ...contexto() }));
    expect(linea.valorVendidoUsd).toBe("0.00");
  });
});
