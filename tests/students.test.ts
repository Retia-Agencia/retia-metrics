import { abonoDePrueba } from "./helpers/catalogo-de-prueba";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { deals, leads, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { EtapaDeal } from "@/lib/deals/etapas";
import { resolverFiltroStudents, studentsDelPrograma } from "@/lib/queries/estudiantes";
import { totalesDeStudents } from "@/lib/queries/estudiantes-totales";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

/**
 * Ticket 099 — la tab Students: la lista por cohorte cuadra con los deals vigentes en Abonado o
 * Completo de esa cohorte, con el saldo del módulo y la cartera vencida de `carteraVencida`.
 */

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let otroPrograma: string;
let c1: string;
let c2: string;
let closer: string;
let n = 0;

const HOY = "2026-10-20";

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => {
  await vaciar();
  const [p, q] = await db
    .insert(programs)
    .values([
      { ...PROGRAMA_DE_PRUEBA, slug: "p", nombre: "P" },
      { ...PROGRAMA_DE_PRUEBA, slug: "q", nombre: "Q" },
    ])
    .returning();
  programId = p.id;
  otroPrograma = q.id;
  const cohorte = (codigo: string, estado: "activo" | "cerrado", inicio: string) => ({
    programId,
    codigo,
    metaCupos: 10,
    // Ventanas contiguas: dos cohortes del programa no venden el mismo dia (0122).
    fechaInicioVentas: codigo === "C1" ? "2026-08-01" : "2026-09-02",
    fechaCierreVentas: codigo === "C1" ? "2026-09-01" : "2026-10-01",
    fechaInicioClases: inicio,
    estado,
  });
  const [a, b] = await insertarCiclosDePrueba(db, [cohorte("C1", "cerrado", "2026-09-05"), cohorte("C2", "activo", "2026-11-01")]);
  c1 = a.id;
  c2 = b.id;
  const [u] = await db.insert(users).values({ email: "maru@retiagrowth.com", nombre: "Maru", rol: "closer", closerId: "Maru" }).returning();
  closer = u.id;
});

afterAll(async () => {
  await cerrar();
});

async function deal(etapa: EtapaDeal, pagado: string, extra: Partial<typeof deals.$inferInsert> = {}, programa = programId) {
  const [l] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programa, emailNormalizado: `l${++n}@correo.co`, nombre: `Lead ${n}` }).returning();
  const [d] = await db
    .insert(deals)
    .values({ leadId: l.id, programId: programa, cohortId: c2, etapa, ownerUserId: closer,valorVendidoUsd: "1000.00", ...extra })
    .returning();
  if (Number(pagado) > 0) await abonoDePrueba(db, { dealId: d.id, programId: programa, fecha: "2026-10-01", monto: pagado });
  return d;
}

describe("studentsDelPrograma", () => {
  it("la lista de una cohorte son sus deals vigentes en Abonado o Completo, y nada más", async () => {
    const abonado = await deal("ganado_parcial", "400");
    const completo = await deal("ganado_completo", "1000");
    await deal("compromiso_verbal", "0");
    await deal("ganado_completo", "1000", { cohortId: c1 });
    await deal("ganado_parcial", "400", { anuladoEn: new Date(), anuladoPor: closer, motivoAnulacion: "error" });

    const filas = await studentsDelPrograma(db, programId, { cicloId: c2 }, HOY);

    expect(filas.map((f) => f.dealId).sort()).toEqual([abonado.id, completo.id].sort());
    expect((await studentsDelPrograma(db, programId, {}, HOY)).length).toBe(3);
    expect(resolverFiltroStudents({ cohortes: [{ id: c1 }, { id: c2 }] }).filtro.cicloId).toBeNull();
    expect(resolverFiltroStudents({ cohortes: [{ id: c1 }, { id: c2 }], cohorte: c1 }).filtro.cicloId).toBe(c1);
    expect(resolverFiltroStudents({ cohortes: [{ id: c1 }, { id: c2 }], cohorte: "todas" }).filtro.cicloId).toBeNull();
    // falla si elegir dos cohortes pierde una, o si un id que no es del programa vuelve a filtrar.
    expect(resolverFiltroStudents({ cohortes: [{ id: c1 }, { id: c2 }], cohorte: `${c1},${c2}` }).filtro.cicloId).toEqual([c1, c2]);
    expect(resolverFiltroStudents({ cohortes: [{ id: c1 }, { id: c2 }], cohorte: `${c2},ajena` }).filtro.cicloId).toBe(c2);
  });

  it("trae el saldo del módulo, el dueño y la cartera vencida con su fecha y días", async () => {
    const vencido = await deal("ganado_parcial", "400", { fechaLimitePago: "2026-10-10", acuerdoPago: "el resto el 10" });
    const alDia = await deal("ganado_parcial", "400", { fechaLimitePago: "2026-10-30" });

    const filas = await studentsDelPrograma(db, programId, { cicloId: c2 }, HOY);
    const v = filas.find((f) => f.dealId === vencido.id)!;
    expect(v.saldo?.saldo).toBe(600);
    expect(v.ownerNombre).toBe("Maru");
    expect(v.acuerdoPago).toBe("el resto el 10");
    expect(v.vencido).toEqual({ fechaLimite: "2026-10-10", fechaPropia: true, diasDeAtraso: 10 });
    expect(filas.find((f) => f.dealId === alDia.id)!.vencido).toBeNull();
  });

  it("filtra por onboarding", async () => {
    const hecho = await deal("ganado_completo", "1000", { onboardedAt: new Date("2026-10-02T15:00:00Z") });
    const falta = await deal("ganado_completo", "1000");

    expect((await studentsDelPrograma(db, programId, { onboarded: "si" }, HOY)).map((f) => f.dealId)).toEqual([hecho.id]);
    expect((await studentsDelPrograma(db, programId, { onboarded: "no" }, HOY)).map((f) => f.dealId)).toEqual([falta.id]);
  });

  it("los totales del pie cuadran con las filas de la cohorte filtrada", async () => {
    await deal("ganado_parcial", "400");
    await deal("ganado_completo", "1000");
    await deal("ganado_completo", "750", { cohortId: c1 });

    const filas = await studentsDelPrograma(db, programId, { cicloId: c2 }, HOY);

    expect(totalesDeStudents(filas)).toEqual({
      porMoneda: [{ moneda: "USD", recaudado: 1400, porCobrar: 600 }],
      sinValorVendido: 0,
    });
  });

  it("el programa es frontera: los estudiantes de otro programa no aparecen", async () => {
    await deal("ganado_completo", "1000", { cohortId: null }, otroPrograma);
    expect(await studentsDelPrograma(db, programId, {}, HOY)).toEqual([]);
  });
});
