import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { dealEtapaHistorial, dealLineas, deals, leads, programs, skus } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { leerVamosALlegar } from "@/lib/queries/vamos-a-llegar";
import { listaDeMetrica } from "@/lib/queries/metricas-con-filas";
import { leerEvidencia } from "@/lib/metas/cumplimiento-de-cohorte";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { duenoDePrueba } from "./helpers/dueno-de-prueba";
import { abonoDePrueba, lineaConCupoDePrueba } from "./helpers/catalogo-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

vi.mock("@/lib/db", () => ({ db: new Proxy({}, { get() { throw new Error("Este test solo admite PGlite explícito"); } }) }));

describe("419: paridad del norte con la lista de cupos del mes y de la cohorte", () => {
  let db: Db;
  let cerrar: () => Promise<void>;
  beforeAll(async () => ({ db, cerrar } = await crearBaseReutilizable()));
  afterAll(async () => cerrar());

  it("excluye anuladas, otro programa y futuras; la cohorte incluye ventas anteriores a su apertura", async () => {
    const [p, otro] = await db.insert(programs).values([
      { ...PROGRAMA_DE_PRUEBA, slug: "norte", nombre: "Norte" },
      { ...PROGRAMA_DE_PRUEBA, slug: "otro-norte", nombre: "Otro" },
    ]).returning();
    const [c] = await insertarCiclosDePrueba(db, {
      programId: p.id, codigo: "C1", metaCupos: 20, fechaInicioVentas: "2026-11-02", fechaCierreVentas: "2026-11-30", fechaInicioClases: "2026-12-01",
    });
    let n = 0;
    async function venta(programId: string, dia: string, anulada = false) {
      const dueno = await duenoDePrueba(db, programId);
      const [lead] = await db.insert(leads).values({ programId, emailNormalizado: `n${++n}@test.invalid`, fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA }).returning();
      const [deal] = await db.insert(deals).values({
        programId, leadId: lead.id, cohortId: programId === p.id ? c.id : null,
        ownerUserId: dueno, etapa: "ganado_parcial", valorVendidoUsd: "900",
        ...(anulada ? { anuladoEn: new Date("2026-11-10T15:00:00Z"), anuladoPor: dueno, motivoAnulacion: "Error de captura" } : {}),
      }).returning();
      await lineaConCupoDePrueba(db, deal.id);
      await db.insert(dealEtapaHistorial).values({ dealId: deal.id, a: "ganado_parcial", fecha: new Date(`${dia}T10:00:00-05:00`) });
    }
    await venta(p.id, "2026-10-28");
    await venta(p.id, "2026-11-03");
    await venta(p.id, "2026-11-16");
    await venta(p.id, "2026-11-04", true);
    await venta(otro.id, "2026-11-04");
    await venta(p.id, "2026-11-17");
    const hoy = "2026-11-16";
    const datos = await leerVamosALlegar(p.id, hoy, db);
    expect(datos.cohorte?.desdeLista).toBe("2026-10-28");
    for (const [desde, cohorteId, cuadrante, esperado] of [
      [`${datos.mes.clave}-01`, null, datos.mes.cuadrante, 2],
      [datos.cohorte!.desdeLista, c.id, datos.cohorte!.cuadrante, 3],
    ] as const) {
      const [lista] = await listaDeMetrica("skus_vendidos", { programId: p.id, rango: { desde, hasta: hoy }, cohorteId, hoy, soloCupo: true }, 1, db);
      expect(cuadrante.cupos.llevamos).toBe(esperado);
      expect(lista.subtotal.cantidad).toBe(cuadrante.cupos.llevamos);
      expect(lista.filas).toHaveLength(esperado);
      expect(cuadrante.usd.llevamos).toBe(esperado * 900);
    }
  });
  // Falla si la lista de Llevamos olvida `soloCupo`: el 1:1 vendido saldría en sus filas y su total diría 3 mientras
  // Llevamos dice 2. La otra mitad falla si el 1:1 deja de ser un SKU vendido de su cohorte en el resto del Hub.
  it("un 1:1 vendido no aparece en la lista del Llevamos de la cohorte, y el total de la lista es Llevamos", async () => {
    const [p] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "norte-cupo", nombre: "Norte cupo" }).returning();
    const [c] = await insertarCiclosDePrueba(db, {
      programId: p.id, codigo: "C2", metaCupos: 20, fechaInicioVentas: "2026-11-02", fechaCierreVentas: "2026-11-30", fechaInicioClases: "2026-12-01",
    });
    const [unoAUno] = await db.insert(skus).values({
      programId: p.id, cohortId: c.id, nombre: "1:1", slug: "uno_a_uno", codigo: "norte_cupo_uno_a_uno", precioListaUsd: "500", cuentaComoCupo: false,
    }).returning();
    let m = 0;
    async function venta(dia: string, conCupo: boolean) {
      const [lead] = await db.insert(leads).values({ programId: p.id, emailNormalizado: `cupo${++m}@test.invalid`, fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA }).returning();
      const [deal] = await db.insert(deals).values({
        programId: p.id, leadId: lead.id, cohortId: c.id, ownerUserId: await duenoDePrueba(db, p.id), etapa: "ganado_parcial", valorVendidoUsd: "900",
      }).returning();
      if (conCupo) await lineaConCupoDePrueba(db, deal.id);
      else {
        const [linea] = await db.insert(dealLineas).values({ dealId: deal.id, programId: p.id, skuId: unoAUno.id, precioListaUsd: "500", valorVendidoUsd: "500" }).returning();
        await abonoDePrueba(db, { programId: p.id, dealId: deal.id, lineaId: linea.id, fecha: dia, monto: "500", moneda: "USD" });
      }
      await db.insert(dealEtapaHistorial).values({ dealId: deal.id, a: "ganado_parcial", fecha: new Date(`${dia}T10:00:00-05:00`) });
      return deal.id;
    }
    await venta("2026-11-03", true);
    const delUnoAUno = await venta("2026-11-04", false);
    await venta("2026-11-05", true);
    const hoy = "2026-11-06";
    const datos = await leerVamosALlegar(p.id, hoy, db);
    const llevamos = datos.cohorte!.cuadrante.cupos.llevamos;
    const desde = datos.cohorte!.desdeLista;
    const lista = await leerEvidencia("skus_vendidos", { programId: p.id, cohorteId: c.id, desde, hoy, soloCupo: true }, db);
    expect(llevamos).toBe(2);
    // Falla si el 1:1 mueve la meta del mes: no ocupa cupo, aunque su venta sea de este mes.
    expect(datos.mes.cuadrante.cupos.llevamos).toBe(2);
    expect(lista.subtotal.cantidad).toBe(llevamos);
    expect(lista.filas.map((fila) => fila.dealId)).not.toContain(delUnoAUno);
    const todosLosSkus = await leerEvidencia("skus_vendidos", { programId: p.id, cohorteId: c.id, desde, hoy }, db);
    expect(todosLosSkus.subtotal.cantidad).toBe(3);
  });
});
