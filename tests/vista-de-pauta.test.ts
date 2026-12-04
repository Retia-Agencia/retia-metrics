import { describe, expect, it } from "vitest";
import { queryDeComercialDesdeHoy, queryDePautaDesdeOrigen } from "@/lib/nav";
import { vistaDePauta } from "@/lib/pauta/vista-de-pauta";

describe("las dos vistas de Pauta (420)", () => {
  it("Resultados por defecto; un valor raro o repetido también vuelve a Resultados", () => {
    expect(vistaDePauta(undefined)).toBe("resultados");
    expect(vistaDePauta("calidad")).toBe("calidad");
    expect(vistaDePauta("origen")).toBe("resultados");
    expect(vistaDePauta(["calidad", "calidad"])).toBe("resultados");
  });

  it("la URL vieja de Origen cae en Origen y calidad, vista Canal, sin pisar lo que traía", () => {
    expect(queryDePautaDesdeOrigen({ seccion: "origen" })).toBe("?seccion=pauta&ver_por=canal&vista=calidad");
    expect(queryDePautaDesdeOrigen({ seccion: "origen", vista: "resultados" })).toBe("?seccion=pauta&vista=resultados&ver_por=canal");
  });

  it("la URL retirada de Hoy abre Comercial en Hoy, sin la fecha del reporte", () => {
    expect(queryDeComercialDesdeHoy({ seccion: "comercial" })).toBeNull();
    expect(queryDeComercialDesdeHoy({ seccion: "hoy", fecha: "2026-11-01", closer: "ana" })).toBe("?seccion=comercial&closer=ana&periodo=hoy");
    expect(queryDeComercialDesdeHoy({ seccion: "hoy", rango: "semana", fecha: "2026-11-01" })).toBe("?seccion=comercial&rango=semana");
  });
});
