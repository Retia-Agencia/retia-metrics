import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { cohortesVendiendo } from "@/lib/cohortes/vendiendo";
import { programs } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { skuVirtualDePrueba } from "./helpers/catalogo-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let otroProgramId: string;

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => {
  await vaciar();
  const [programa, otroPrograma] = await db
    .insert(programs)
    .values([
      { ...PROGRAMA_DE_PRUEBA, slug: "principal", nombre: "Principal" },
      { ...PROGRAMA_DE_PRUEBA, slug: "otro", nombre: "Otro" },
    ])
    .returning();
  programId = programa.id;
  otroProgramId = otroPrograma.id;
});

afterAll(async () => {
  await cerrar();
});

async function crearCohorte({
  codigo,
  inicio,
  cierre,
  programa = programId,
}: {
  codigo: string;
  inicio: string | null;
  cierre: string;
  programa?: string;
}) {
  const [cohorte] = await insertarCiclosDePrueba(db, {
      programId: programa,
      codigo,
      metaCupos: 20,
      fechaInicioClases: "2026-07-01",
      fechaInicioVentas: inicio,
      fechaCierreVentas: cierre,
    });
  await skuVirtualDePrueba(db, cohorte.id);
  return cohorte;
}


describe("cohortesVendiendo", () => {
  it("devuelve la que vende ese día y, sin solape (ticket 396), nunca dos", async () => {
    await crearCohorte({ codigo: "C3", inicio: "2026-06-01", cierre: "2026-06-14" });
    await crearCohorte({ codigo: "C4", inicio: "2026-06-15", cierre: "2026-06-30" });

    expect((await cohortesVendiendo(db, programId, "2026-06-10")).map((c) => c.codigo)).toEqual(["C3"]);
    expect((await cohortesVendiendo(db, programId, "2026-06-15")).map((c) => c.codigo)).toEqual(["C4"]);
  });

  it("excluye cohortes cerradas y las de otro programa", async () => {
    await crearCohorte({ codigo: "Cerrada", inicio: "2026-05-01", cierre: "2026-05-31" });
    await crearCohorte({ codigo: "C3", inicio: "2026-06-01", cierre: "2026-06-30" });
    await crearCohorte({ codigo: "Ajena", inicio: "2026-06-01", cierre: "2026-06-30", programa: otroProgramId });

    expect((await cohortesVendiendo(db, programId, "2026-06-15")).map((c) => c.codigo)).toEqual(["C3"]);
    // Cerrada = su ventana ya pasó (ADR 0137 punto 5): ya no existe cerrar a mano dentro de la ventana.
    expect((await cohortesVendiendo(db, programId, "2026-06-01")).map((c) => c.codigo)).toEqual(["C3"]);
  });

  it("incluye ambos limites de la ventana de ventas", async () => {
    await crearCohorte({ codigo: "C3", inicio: "2026-06-01", cierre: "2026-06-30" });

    expect((await cohortesVendiendo(db, programId, "2026-06-01")).map((c) => c.codigo)).toEqual(["C3"]);
    expect((await cohortesVendiendo(db, programId, "2026-06-30")).map((c) => c.codigo)).toEqual(["C3"]);
  });

  it("una cohorte 'por definir' (sin cierre, ni inicio de ventas) nunca vende (ticket 227)", async () => {
    // Futura sin inicio de ventas ni cierre: no se le puede casar ninguna fecha. El cierre nulo
    // no debe casar (gte sobre null da null, no true), igual que el inicio nulo.
    await insertarCiclosDePrueba(db, {
      programId,
      codigo: "PorDefinir",
      metaCupos: 20,
      fechaInicioClases: null,
      fechaInicioVentas: null,
      fechaCierreVentas: null,
    });
    expect(await cohortesVendiendo(db, programId, "2026-06-15")).toEqual([]);

    // Con inicio de ventas pero sin cierre tampoco vende: el cierre nulo no casa.
    await insertarCiclosDePrueba(db, {
      programId,
      codigo: "SinCierre",
      metaCupos: 20,
      fechaInicioClases: null,
      fechaInicioVentas: "2026-06-01",
      fechaCierreVentas: null,
    });
    expect(await cohortesVendiendo(db, programId, "2026-06-15")).toEqual([]);
  });
});
