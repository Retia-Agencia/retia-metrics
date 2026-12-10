import { describe, expect, it } from "vitest";
import { conNombresVigentes, queryConNombresVigentes, traeNombresViejos } from "@/lib/filtros-alias";
import { parsearFiltros } from "@/lib/queries/kanban";
import { filtroDeLaUrl } from "@/lib/queries/bitacora";

describe("360: los enlaces viejos de Deals siguen filtrando", () => {
  it("?owner= y ?leadQuality= y ?leadValue= llegan a los filtros vigentes", () => {
    const viejo = parsearFiltros({ owner: "u1", leadQuality: "High", leadValue: "Alto" });
    const nuevo = parsearFiltros({ closer: "u1", calidad: "High", valor: "Alto" });
    expect(viejo).toEqual(nuevo);
    expect(nuevo.ownerUserId).toBe("u1");
    expect(nuevo.leadQuality).toBe("High");
    expect(nuevo.leadValue).toBe("Alto");
  });

  it("si vienen ambos nombres gana el vigente", () => {
    expect(conNombresVigentes({ owner: "viejo", closer: "nuevo" })).toEqual({ closer: "nuevo" });
    expect(conNombresVigentes({ owner: "viejo", closer: "" })).toEqual({ closer: "viejo" });
  });

  it("la pagina redirige a la query con nombres vigentes y conserva el resto", () => {
    expect(traeNombresViejos({ owner: "u1" })).toBe(true);
    expect(traeNombresViejos({ closer: "u1" })).toBe(false);
    expect(queryConNombresVigentes({ owner: "u1", leadQuality: "High", q: "ana", cohorte: ["a", "b"] }))
      .toBe("q=ana&cohorte=a&cohorte=b&closer=u1&calidad=High");
  });
});

describe("360: la bitacora usa el filtro de fecha de las listas", () => {
  it("campo + periodo acota igual que desde/hasta, y los sueltos de antes siguen valiendo", () => {
    const nuevo = filtroDeLaUrl({ fecha: "escritura", periodo: "custom", a_desde: "2026-10-01", a_hasta: "2026-10-05" }, "2026-10-10");
    expect([nuevo.desde, nuevo.hasta]).toEqual(["2026-10-01", "2026-10-05"]);
    const viejo = filtroDeLaUrl({ desde: "2026-10-01", hasta: "2026-10-05" }, "2026-10-10");
    expect([viejo.desde, viejo.hasta]).toEqual(["2026-10-01", "2026-10-05"]);
  });
});

describe("360: Calls filtra la fecha de la llamada con un periodo", () => {
  it("el periodo acota sin `fecha`, un `fecha=agenda` viejo cae al día de la llamada y desde/hasta sigue valiendo", async () => {
    const { filtroDeLlamadasDesdeUrl } = await import("@/lib/queries/llamadas");
    const alcance = { tipo: "todos" as const };
    const db = {} as never;
    const nuevo = await filtroDeLlamadasDesdeUrl(db, "p", alcance, { periodo: "custom", a_desde: "2026-10-01", a_hasta: "2026-10-05" }, "2026-10-10");
    expect([nuevo.desde, nuevo.hasta]).toEqual(["2026-10-01", "2026-10-05"]);
    const conAgenda = await filtroDeLlamadasDesdeUrl(db, "p", alcance, { fecha: "agenda", periodo: "custom", a_desde: "2026-10-01", a_hasta: "2026-10-05" }, "2026-10-10");
    expect([conAgenda.desde, conAgenda.hasta]).toEqual(["2026-10-01", "2026-10-05"]);
    const viejo = await filtroDeLlamadasDesdeUrl(db, "p", alcance, { fecha: "agenda", desde: "2026-10-01", hasta: "2026-10-05" }, "2026-10-10");
    expect([viejo.desde, viejo.hasta]).toEqual(["2026-10-01", "2026-10-05"]);
    const sin = await filtroDeLlamadasDesdeUrl(db, "p", alcance, {}, "2026-10-10");
    expect([sin.desde, sin.hasta, sin.filtroDeFecha]).toEqual([null, null, null]);
  });
});
