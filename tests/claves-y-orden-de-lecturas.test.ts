import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { claveDeAlcance, type Alcance } from "@/lib/queries/dashboard";
import { ordenDeGrupos } from "@/lib/queries/hechos/consultar";

// 528. Dos reglas puras de las lecturas memorizadas y paginadas; no necesitan base.
describe("claveDeAlcance", () => {
  // Falla si la clave de memoria de un alcance olvida un campo que cambia el SQL: `embudoPorCloser` dejaba fuera
  // `soloDealsDe` y `showsSinGrain` el SKU, y la segunda lectura de la solicitud devolvía la cifra de otro alcance.
  it("cambia con cada campo del alcance", () => {
    const base: Alcance = { programId: "p", rango: { desde: "2026-11-01", hasta: "2026-11-30" } };
    const variantes: Array<Partial<Alcance>> = [
      { programId: "q" },
      { rango: { desde: "2026-11-02", hasta: "2026-11-30" } },
      { rango: { desde: "2026-11-01", hasta: "2026-11-29" } },
      { claveCloser: "c" },
      { cohorteId: "ciclo" },
      { nombreDeSku: "virtual" },
      { skuId: "sku" },
      { soloDealsDe: { area: "paid" } },
      { soloDealsDe: { ids: [] } },
      { soloCupo: true },
    ];
    const claves = new Set([claveDeAlcance(base), ...variantes.map((cambio) => claveDeAlcance({ ...base, ...cambio }))]);
    expect(claves.size).toBe(variantes.length + 1);
  });
});

describe("ordenDeGrupos", () => {
  const a = sql.raw('"a"');
  const b = sql.raw('"b"');
  const cuenta = sql.raw("count(*)");
  const texto = (partes: ReturnType<typeof ordenDeGrupos>) => partes.map((parte) => new PgDialect().sqlToQuery(parte).sql);

  // Falla si una consulta agrupada con página no desempata por todo su GROUP BY: dos grupos empatados en lo pedido
  // podían cambiar de página entre una llamada y la siguiente.
  it("pone el orden pedido primero y desempata por cada expresión del grupo que no nombra", () => {
    expect(texto(ordenDeGrupos<"a" | "b" | "cuenta">({ a, b, cuenta }, [a, b], { campo: "cuenta", sentido: "desc" }))).toEqual(["count(*) desc", '"a" asc', '"b" asc']);
    expect(texto(ordenDeGrupos<"a" | "b" | "cuenta">({ a, b, cuenta }, [a, b], { campo: "b", sentido: "desc" }))).toEqual(['"b" desc', '"a" asc']);
    expect(texto(ordenDeGrupos<"a" | "b" | "cuenta">({ a, b, cuenta }, [a, b], undefined))).toEqual(['"a" asc', '"b" asc']);
  });
});
