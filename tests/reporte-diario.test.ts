import { abonoDePrueba } from "./helpers/catalogo-de-prueba";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { dealEtapaHistorial, deals, leads, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import {
  armarReporteDiario, desgloseDeCaja, resolverDiaDelReporte, resultadosPorCloser, totalDeConteos,
} from "@/lib/queries/reporte-diario";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";

/** Hub › Hoy como el reporte diario de Michael (373). */

describe("el día del reporte (?fecha=)", () => {
  it("ausente es hoy, ayer se respeta, una fecha futura o mal escrita se rechaza", () => {
    expect(resolverDiaDelReporte(undefined, "2026-11-03")).toBe("2026-11-03");
    expect(resolverDiaDelReporte("2026-11-02", "2026-11-03")).toBe("2026-11-02");
    expect(resolverDiaDelReporte("2026-11-04", "2026-11-03")).toBeNull();
    expect(resolverDiaDelReporte("2026-02-31", "2026-11-03")).toBeNull();
    expect(resolverDiaDelReporte("ayer", "2026-11-03")).toBeNull();
  });
});

describe("qué pasó con cada agenda", () => {
  it("cuenta por closer, con el motivo de cada perdida, y las canceladas aparte", () => {
    const f = (resultado: string, motivo?: string) => ({ claveCloser: "a", closer: "Andrea", resultado, motivo });
    const [andrea] = resultadosPorCloser([
      f("cerrada"), f("no_show"), f("no_show"), f("reagendada"), f("reagendada"), f("perdida", "Precio"),
      f("agendada"), f("agendada"), f("agendada"), f("cancelada"),
    ]);
    expect(andrea).toMatchObject({ agendas: 9, cierre: 1, noShow: 2, reagendada: 2, pendiente: 3, canceladas: 1 });
    expect(andrea.perdidas).toEqual([{ motivo: "Precio", cantidad: 1 }]);
  });
});

describe("el total de todos los programas", () => {
  it("lleva solo conteos y caja por moneda, nunca una tasa", () => {
    const reporte = (registros: number, agendas: number, llamadasConShow: number, ventas: number, caja: number) => ({
      registros, ventas: Array(ventas).fill({}), caja: [{ moneda: "USD", total: caja }], vista: { embudo: { agendas, llamadasConShow } },
    });
    const total = totalDeConteos([reporte(10, 5, 2, 1, 100), reporte(20, 4, 1, 2, 50)]);
    expect(total).toEqual({ registros: 30, agendas: 9, realizadas: 3, ventas: 3, caja: [{ moneda: "USD", total: 150 }] });
    expect(Object.keys(total).some((k) => /pct|tasa|show$|cierre/i.test(k))).toBe(false);
  });
});

describe("el reporte contra la base", () => {
  const DIA = "2026-11-03";
  let db: Db;
  let cerrar: () => Promise<void>;
  let vaciar: () => Promise<void>;

  beforeAll(async () => { ({ db, cerrar, vaciar } = await crearBaseReutilizable()); });
  beforeEach(async () => { await vaciar(); }, 60_000);
  afterAll(async () => cerrar());

  async function sembrar() {
    const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "p-a", nombre: "Programa A" }).returning();
    const [closer] = await db.insert(users).values({ email: "closer@retia.co", rol: "closer", nombre: "Jerónimo", closerId: "Jero" }).returning();
    const venta = async (correo: string, dia: string, valor: string, nombre: string) => {
      const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programa.id, emailNormalizado: correo, nombre }).returning();
      const [d] = await db.insert(deals).values({ programId: programa.id, leadId: lead.id, etapa: "ganado_parcial", valorVendidoUsd: valor, ownerUserId: closer.id }).returning();
      await db.insert(dealEtapaHistorial).values({ dealId: d.id, de: "atendido", a: "ganado_parcial", fecha: new Date(`${dia}T15:00:00Z`) });
      return d;
    };
    return { programa, closer, venta };
  }

  it("un abono de saldo de una venta de otro día entra a caja, no suma cupo y dice la venta y el closer", async () => {
    const { programa, venta } = await sembrar();
    const anterior = await venta("d@x.co", "2026-08-31", "1500", "Maryce");
    // El primer pago fecha la venta (ADR 0136): el del 31-ago la deja en agosto y el de hoy es saldo.
    await abonoDePrueba(db, { dealId: anterior.id, programId: programa.id, fecha: "2026-08-31", monto: "750", moneda: "USD" });
    await abonoDePrueba(db, { dealId: anterior.id, programId: programa.id, fecha: DIA, monto: "750", moneda: "USD" });
    const desglose = await desgloseDeCaja({ programId: programa.id, dia: DIA }, db);
    expect(desglose).toHaveLength(1);
    expect(desglose[0]).toMatchObject({ persona: "Maryce", origen: "saldo_anterior", ventaDelDia: "2026-08-31", closerDeLaVenta: "Jero", monto: 750 });
    const reporte = await armarReporteDiario({ programId: programa.id, dia: DIA }, db);
    expect(reporte.ventas).toHaveLength(0);
    expect(reporte.vista.embudo.cierres).toBe(0);
    expect(reporte.caja).toEqual([{ moneda: "USD", total: 750, deVentasDeHoy: 0, deVentasAnteriores: 750 }]);
  });

  it("el día pedido manda: ayer da las cifras de ayer", async () => {
    const { programa, venta } = await sembrar();
    await venta("e@x.co", "2026-11-02", "797", "De ayer");
    const ayer = await armarReporteDiario({ programId: programa.id, dia: "2026-11-02" }, db);
    const hoy = await armarReporteDiario({ programId: programa.id, dia: DIA }, db);
    expect(ayer.ventas.map((v) => v.persona)).toEqual(["De ayer"]);
    expect(hoy.ventas).toHaveLength(0);
  });
});
