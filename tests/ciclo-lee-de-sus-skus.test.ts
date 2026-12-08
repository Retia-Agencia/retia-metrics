import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { cohorts, programs, skus } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { cohorteActiva } from "@/lib/queries/cohortes";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

/**
 * 525 fase 2b (ADR 0151 puntos 1 y 5): la meta de cupos y el inicio de clases del ciclo se derivan de sus SKUs
 * (`lib/cohortes/del-sku.ts`), y la meta de leads es del programa. Se lee por `cohorteActiva`, que pasa por
 * `columnasCohorteConEstado`: el punto único que alimenta Hub, metas, proyección y alertas. El espejo del ciclo se
 * siembra con valores falsos a propósito: si un lector vuelve a la columna, la cifra sale del espejo y el test lo ve.
 */

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;

beforeAll(async () => ({ db, cerrar, vaciar } = await crearBaseReutilizable()));
afterAll(async () => cerrar());
beforeEach(async () => vaciar());

// Bug que caza: sumar el SKU sin cupo (el 1:1) a la meta, tomar el inicio de un SKU cualquiera en vez del más
// temprano, o leer `cohorts.meta_cupos` / `fecha_inicio_clases` / `meta_leads_dia` en lugar de sus dueños.
it("la meta del ciclo suma sus SKUs con cupo (40 + 20 = 60, el 1:1 no suma) y su inicio es el más temprano", async () => {
  const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "meta-sku", nombre: "Meta SKU", metaLeadsDia: 35 }).returning();
  const [ciclo] = await db.insert(cohorts).values({
    programId: programa.id, codigo: "C4", metaCupos: 999, metaLeadsDia: 999, fechaInicioClases: "2027-01-31",
    fechaInicioVentas: "2026-11-01", fechaCierreVentas: "2026-11-30",
  }).returning();
  await db.insert(skus).values([
    { programId: programa.id, cohortId: ciclo.id, nombre: "Virtual", slug: "virtual", codigo: "meta_virtual", precioListaUsd: "1000", cuentaComoCupo: true, metaCupos: 40, fechaInicioClases: "2026-12-10" },
    { programId: programa.id, cohortId: ciclo.id, nombre: "Presencial", slug: "presencial", codigo: "meta_presencial", precioListaUsd: "2000", cuentaComoCupo: true, metaCupos: 20, fechaInicioClases: "2026-12-03" },
    { programId: programa.id, cohortId: ciclo.id, nombre: "1:1", slug: "uno_a_uno", codigo: "meta_uno_a_uno", precioListaUsd: "500", cuentaComoCupo: false, fechaInicioClases: "2026-12-20" },
  ]);

  const activa = await cohorteActiva(programa.id, db, "2026-11-15");
  expect(activa).toMatchObject({ id: ciclo.id, metaCupos: 60, fechaInicioClases: "2026-12-03", metaLeadsDia: 35 });
});
