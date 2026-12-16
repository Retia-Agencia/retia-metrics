import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { dealEtapaHistorial, dealLineas, deals, leads, programs } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { EtapaDeal } from "@/lib/deals/etapas";
import { metaDeHoy } from "@/lib/dias-habiles";
import { listaDeMetrica } from "@/lib/queries/metricas-con-filas";
import { vistaDeCohorteActiva } from "@/lib/queries/dashboard";
import { embudoPorEtapas } from "@/lib/queries/embudo-etapas";
import { ventasDelPrograma } from "@/lib/queries/escalera";
import { leerMetasDelMes } from "@/lib/queries/metas";
import { and, eq } from "drizzle-orm";
import { filtroCierres, idsDeVentasEn, ventasDelAlcance } from "@/lib/queries/metricas-filtros";
import { leerProyeccion } from "@/lib/queries/proyeccion";
import { cuposDeLaCohorte, cuposPorSku } from "@/lib/queries/ventas-de-la-cohorte";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { duenoDePrueba } from "./helpers/dueno-de-prueba";
import { ASIGNADA_ANTES_DE_LA_VENTA, lineaConCupoDePrueba, skuVirtualDePrueba } from "./helpers/catalogo-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

/**
 * Ticket 352 (ADR 0115 N1, N2): la venta tiene UNA definicion (deal hoy en Abonado o Completo, dia de su
 * primera entrada) y la cohorte UNA cuenta, la de cupos (`cuposDeLaCohorte`, sin limite inferior).
 */

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let cohortId: string;
let n = 0;

const SIEMPRE = { desde: "2000-01-01", hasta: "2100-12-31" };
const HOY = "2026-10-21"; // miercoles; la cohorte vende del 12-oct al 4-nov (18 habiles)

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});
afterAll(async () => {
  await cerrar();
});

beforeEach(async () => {
  await vaciar();
  const [p] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "p352", nombre: "P352" }).returning();
  programId = p.id;
  const [c] = await insertarCiclosDePrueba(db, {
    programId, codigo: "C1", metaCupos: 20,
    fechaInicioClases: "2026-12-01", fechaInicioVentas: "2026-10-12", fechaCierreVentas: "2026-11-04", });
  cohortId = c.id;
  // ADR 0151: la meta de cupos del ciclo es la de su SKU con cupo.
  await skuVirtualDePrueba(db, cohortId);
});

async function venta(etapa: EtapaDeal, dia: string, historialExtra: Array<{ de: EtapaDeal; a: EtapaDeal; dia: string }> = []) {
  const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: `l${++n}@t352.test` }).returning();
  const [deal] = await db.insert(deals).values({ programId, leadId: lead.id, cohortId, etapa, ownerUserId: await duenoDePrueba(db, programId) }).returning();
  await db.insert(dealEtapaHistorial).values([
    { dealId: deal.id, a: "ganado_parcial" as EtapaDeal, fecha: new Date(`${dia}T11:00:00-05:00`) },
    ...historialExtra.map((h) => ({ dealId: deal.id, de: h.de, a: h.a, fecha: new Date(`${h.dia}T12:00:00-05:00`) })),
  ]);
  await lineaConCupoDePrueba(db, deal.id);
  return deal.id;
}

describe("DA-1: Abonado que pasa a Cierre Perdido deja de ser venta en toda metrica a la vez", () => {
  it("Mes, Cohorte, Proyeccion, embudo y escalera/ROAS coinciden", async () => {
    const buena = await venta("ganado_parcial", "2026-10-14");
    const perdida = await venta("cierre_perdido", "2026-10-14", [{ de: "ganado_parcial", a: "cierre_perdido", dia: "2026-10-16" }]);

    expect((await idsDeVentasEn(db, SIEMPRE)).map((f) => f.dealId)).toEqual([buena]);
    expect((await leerMetasDelMes(programId, "2026-10", HOY, db)).vendidos).toBe(1);
    expect((await vistaDeCohorteActiva({ programId }, HOY, db))!.vendidos).toBe(1);
    expect((await cuposDeLaCohorte(db, cohortId, HOY)).map((v) => v.dealId)).toEqual([buena]);
    expect((await leerProyeccion({ programId, hoy: HOY }, db)).vendidos).toBe(1);
    const embudo = await embudoPorEtapas(db, { programId, rango: SIEMPRE });
    expect(embudo.conversion.todas.pasos.find((p) => p.paso === "vendido")!.dealIds).toEqual([buena]);
    expect((await ventasDelPrograma(db, programId)).map((v) => v.dealId)).toEqual([buena]);
    expect(perdida).toBeTruthy();
  });
});

describe("ADR 0159: cada puesto es un cupo y el deal sigue siendo una venta", () => {
  // Falla si algun lector de la meta cuenta deals en vez de lineas: quien paga cinco puestos movia la meta en uno.
  it("cinco puestos del mismo SKU en un deal son cinco cupos en cohorte, mes, semana, hoy, SKU y lista, y una venta", async () => {
    const dealId = await venta("ganado_parcial", HOY);
    const sku = await skuVirtualDePrueba(db, cohortId);
    await db.insert(dealLineas).values(Array.from({ length: 4 }, () => ({
      dealId, programId, skuId: sku.id, precioListaUsd: "1000", valorVendidoUsd: "1000", asignadaEn: ASIGNADA_ANTES_DE_LA_VENTA,
    })));

    const metas = await leerMetasDelMes(programId, "2026-10", HOY, db);
    const [desglose] = await cuposPorSku(db, cohortId, HOY);
    const [lista] = await listaDeMetrica("skus_vendidos", {
      programId, rango: { desde: HOY, hasta: HOY }, cohorteId: cohortId, hoy: HOY, soloCupo: true,
    }, 1, db);
    expect({
      cohorte: (await cuposDeLaCohorte(db, cohortId, HOY)).length,
      mes: metas.vendidos,
      semana: metas.compensacionSemanal?.vendidos,
      hoy: metas.compensacionSemanal?.vendidosHoy,
      sku: desglose.cuposPorDia,
      lista: [lista.subtotal.cantidad, lista.filas.length],
    }).toEqual({ cohorte: 5, mes: 5, semana: 5, hoy: 5, sku: [{ dia: HOY, cantidad: 5 }], lista: [5, 5] });
    expect((await idsDeVentasEn(db, SIEMPRE)).map((f) => f.dealId)).toEqual([dealId]);
  });
});

describe("392: la serie diaria y la cifra salen del mismo recorrido", () => {
  it("ventasDelAlcance trae los mismos deals que filtroCierres, con su dia, con y sin cohorte", async () => {
    const a = await venta("ganado_parcial", "2026-10-14");
    const b = await venta("ganado_completo", "2026-10-15");
    await venta("cierre_perdido", "2026-10-14", [{ de: "ganado_parcial", a: "cierre_perdido", dia: "2026-10-16" }]);
    const rango = { desde: "2026-10-01", hasta: "2026-10-31" };
    for (const cohorteId of [null, cohortId]) {
      const alcance = { programId, rango, claveCloser: null, cohorteId };
      const cifra = (await db.select({ id: deals.id }).from(deals).where(and(filtroCierres(alcance, db), eq(deals.programId, programId)))).map((f) => f.id).sort();
      const serie = await ventasDelAlcance(alcance, db);
      expect(serie.map((f) => f.dealId).sort()).toEqual(cifra);
      expect(Object.fromEntries(serie.map((f) => [f.dealId, f.dia]))).toEqual({ [a]: "2026-10-14", [b]: "2026-10-15" });
    }
  });
});

describe("DA-2: las ventas anteriores al inicio de ventas cuentan para la cohorte", () => {
  it("Cupos y Proyeccion dan la misma cifra", async () => {
    await venta("ganado_parcial", "2026-10-02"); // antes del 12-oct
    await venta("ganado_parcial", "2026-10-14");
    const cupos = (await vistaDeCohorteActiva({ programId }, HOY, db))!.vendidos;
    const proyeccion = (await leerProyeccion({ programId, hoy: HOY }, db)).vendidos;
    expect(cupos).toBe(2);
    expect(proyeccion).toBe(cupos);
  });
});

describe("R-09: el borde de la meta de hoy es uno", () => {
  it("el ultimo dia habil, meta de hoy y ventas requeridas por dia dan lo mismo", async () => {
    const hoy = "2026-11-04";
    for (let i = 0; i < 16; i++) await venta("ganado_parcial", "2026-10-14");
    const meta = (await vistaDeCohorteActiva({ programId }, hoy, db))!.ventana!.metaDinamica;
    const requeridas = (await leerProyeccion({ programId, hoy }, db)).ventasRequeridasDia.valor;
    expect(meta).toBe(4);
    expect(requeridas).toBe(meta);
    expect(metaDeHoy({ meta: 20, vendidosAntesDeHoy: 16, hoy, cierre: "2026-11-04" })).toBe(meta);
  });
});

describe("guardian (N1): nadie cuenta ventas con su propia lista de etapas", () => {
  const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const PATRON = /inArray\(\s*deals\.etapa,\s*(?:\[\s*\.\.\.\s*)?(?:ETAPAS_VENDIDAS|ETAPAS_DE_CIERRE|\[\s*"ganado_)/;
  // Solo el modulo de la venta.
  const PERMITIDOS = ["lib/queries/metricas-filtros.ts"];

  function archivos(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const ruta = path.join(dir, e.name);
      if (e.isDirectory()) return e.name === "node_modules" ? [] : archivos(ruta);
      return /\.(ts|tsx)$/.test(e.name) ? [ruta] : [];
    });
  }
  const fuera = (texto: string) => PATRON.test(texto);

  it("el patron muerde lo malo y no marca la solucion", () => {
    expect(fuera("db.select().from(deals).where(inArray(deals.etapa, [...ETAPAS_VENDIDAS]))")).toBe(true);
    expect(fuera('inArray(deals.etapa, ["ganado_parcial", "ganado_completo"])')).toBe(true);
    expect(fuera("db.select().from(deals).where(and(etapaVendida(), vigente(deals)))")).toBe(false);
  });

  it("fuera del modulo de la venta, ningun archivo lo escribe", () => {
    const infractores = ["lib", "app", "components", "scripts"]
      .flatMap((d) => archivos(path.join(RAIZ, d)))
      .map((f) => path.relative(RAIZ, f))
      .filter((rel) => !PERMITIDOS.includes(rel))
      .filter((rel) => fuera(fs.readFileSync(path.join(RAIZ, rel), "utf8")));
    expect(infractores).toEqual([]);
  });
});
