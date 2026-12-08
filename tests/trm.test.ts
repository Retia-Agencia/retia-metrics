import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import fixture from "./fixtures/trm/datos-gov-2026-10-01-a-15.json";
import { deals, gastoPauta, programs, tasasCambio } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { tasasDelRango, trmDeHoy } from "@/lib/trm/consultar";
import { leerTrmPublicada } from "@/lib/trm/fuente";
import { leerTrm } from "@/lib/trm/registrar";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { abonoDePrueba } from "./helpers/catalogo-de-prueba";
import { crearLeadDePrueba } from "./helpers/crear-lead-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;

function fetchGrabado(datos: unknown = fixture): ReturnType<typeof vi.fn> & typeof fetch {
  return vi.fn(async () => Response.json(datos)) as unknown as ReturnType<typeof vi.fn> & typeof fetch;
}

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => vaciar());
afterAll(async () => cerrar());

describe("TRM oficial", () => {
  it("registra dos lecturas sin duplicar publicaciones", async () => {
    const fetchImpl = fetchGrabado();
    const primera = await leerTrm(db, { hoy: "2026-10-14", fetchImpl });
    const segunda = await leerTrm(db, { hoy: "2026-10-14", fetchImpl });

    expect(primera).toEqual({ leidas: 10, desde: "2026-09-14", hasta: "2026-10-15" });
    expect(segunda).toEqual({ leidas: 10, desde: "2026-10-08", hasta: "2026-10-15" });
    expect(await db.select().from(tasasCambio)).toHaveLength(10);
    const primeraUrl = new URL(String(fetchImpl.mock.calls[0][0]));
    expect(primeraUrl.searchParams.get("$where")).toBe(
      "vigenciadesde between '2026-09-14T00:00:00' and '2026-10-15T00:00:00'",
    );
    expect(primeraUrl.searchParams.get("$order")).toBe("vigenciadesde");
    expect(primeraUrl.searchParams.get("$limit")).toBe("5000");
  });

  it("un gasto cargado tarde, anterior a la primera tasa, baja el relleno hasta su fecha", async () => {
    const fetchImpl = fetchGrabado();
    await db.insert(tasasCambio).values({
      vigenteDesde: "2026-10-08", vigenteHasta: "2026-10-08", pesosPorDolar: "3238.88", fuente: "prueba",
    });
    const [programa] = await db.insert(programs).values({
      ...PROGRAMA_DE_PRUEBA, slug: "trm", nombre: "TRM",
    }).returning();
    await db.insert(gastoPauta).values({
      programId: programa.id, fecha: "2026-10-02", monto: "1000", moneda: "COP", origen: "manual", area: "paid",
    });
    const lectura = await leerTrm(db, { hoy: "2026-10-14", fetchImpl });
    expect(lectura.desde).toBe("2026-10-02");
    expect((await tasasDelRango(db, "2026-10-02", "2026-10-02")).porDia.get("2026-10-02")).toBe(3307.73);
  });

  it("expande rangos, reporta faltantes y construye ambas etiquetas", async () => {
    await leerTrm(db, { hoy: "2026-10-14", fetchImpl: fetchGrabado() });
    const una = await tasasDelRango(db, "2026-10-11", "2026-10-12");
    expect([...una.porDia]).toEqual([["2026-10-11", 3194.44], ["2026-10-12", 3194.44]]);
    expect(una).toMatchObject({ faltantes: [], etiqueta: "TRM 3.194 (10 oct 2026)" });

    const varias = await tasasDelRango(db, "2026-09-30", "2026-10-02");
    expect(varias.faltantes).toEqual(["2026-09-30"]);
    expect(varias.etiqueta).toBe("TRM 3.308 a 3.313");
  });

  it("lee la última TRM publicada y distingue si cubre hoy", async () => {
    await db.insert(tasasCambio).values([
      { vigenteDesde: "2026-11-27", vigenteHasta: "2026-11-30", pesosPorDolar: "3495.77", fuente: "prueba" },
      { vigenteDesde: "2026-12-01", vigenteHasta: "2026-12-01", pesosPorDolar: "3501.20", fuente: "prueba" },
    ]);
    const trm = await trmDeHoy(db);
    expect(trm?.pesosPorDolar).toBeGreaterThan(0);
    expect(trm?.vigenteDesde).toMatch(/^2026-/);
    expect(typeof trm?.cubreHoy).toBe("boolean");
  });

  it("un abono anterior a la primera tasa baja el relleno hasta su fecha", async () => {
    await db.insert(tasasCambio).values({
      vigenteDesde: "2026-10-08", vigenteHasta: "2026-10-08", pesosPorDolar: "3238.88", fuente: "prueba",
    });
    const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "trm-abono", nombre: "TRM abono" }).returning();
    const [cohorte] = await insertarCiclosDePrueba(db, { programId: programa.id, codigo: "C1", metaCupos: 1 });
    const lead = await crearLeadDePrueba(db, { programId: programa.id, emailNormalizado: "trm-abono@retia.test" });
    const [deal] = await db.insert(deals).values({ programId: programa.id, leadId: lead.id, cohortId: cohorte.id }).returning();
    await abonoDePrueba(db, { programId: programa.id, dealId: deal.id, fecha: "2026-10-01", monto: "50" });
    const lectura = await leerTrm(db, { hoy: "2026-10-14", fetchImpl: fetchGrabado() });
    expect(lectura.desde).toBe("2026-10-01");
  });

  it.each([
    [{ ...fixture[0], unidad: "USD" }],
    [{ ...fixture[0], valor: "0" }],
  ])("rechaza una publicación inválida", async (datos) => {
    await expect(leerTrmPublicada("2026-10-01", "2026-10-15", fetchGrabado(datos))).rejects.toThrow();
  });
});
