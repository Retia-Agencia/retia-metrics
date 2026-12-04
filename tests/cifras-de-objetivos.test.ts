import { describe, expect, it } from "vitest";
import {
  CONCEPTOS_DE_OBJETIVOS,
  cifrasDeObjetivos,
  type DatosParaCifrasDeObjetivos,
  type EntradaDeCifrasDeObjetivos,
  type ExplicacionesDeObjetivos,
} from "@/lib/hub/cifras-de-objetivos";
import type { ExplicacionDeConcepto } from "@/lib/metricas/cifra";

const explicaciones = Object.fromEntries(CONCEPTOS_DE_OBJETIVOS.map((clave): [string, ExplicacionDeConcepto] => [clave, {
  rotulo: `Rótulo de ${clave.replaceAll("_", " ")}`,
  universo: "todas",
  unidad: clave === "leads_que_hacen_falta" ? "decimal" : "conteo",
  que: "Qué mide esta cifra.",
  formula: { forma: "conteo", terminos: ["lo que se cuenta"] },
  variables: [],
}])) as ExplicacionesDeObjetivos;

const datos = (cambios: Partial<DatosParaCifrasDeObjetivos> = {}): DatosParaCifrasDeObjetivos => ({
  leadsDeHoy: 12,
  dia: { real: 2, meta: 2.5 },
  semana: { real: 6, meta: 10 },
  diasDeLaSemana: { dia: 4, total: 5 },
  objetivoDeLeads: 20,
  leadsQueHacenFalta: { valor: 31.4, razon: null },
  leadsDeLaSemana: 70,
  ...cambios,
});

const entrada = (cambios: Partial<DatosParaCifrasDeObjetivos> = {}, extra: Partial<EntradaDeCifrasDeObjetivos> = {}): EntradaDeCifrasDeObjetivos => ({
  datos: datos(cambios),
  explicaciones,
  programa: "Programa de prueba",
  lunes: "2026-11-09",
  ...extra,
});

describe("las cifras de Objetivos", () => {
  it("conserva las cifras del día y sus objetivos", () => {
    const cifras = cifrasDeObjetivos(entrada());
    expect(cifras.cuposVendidos.textoDelValor).toBe("2");
    expect(cifras.cuposVendidos.linea).toEqual({ antes: "Objetivo del día: ", cifra: "2,5", despues: " · llevas el 80,0%" });
    expect(cifras.leads.linea).toEqual({ antes: "Objetivo de leads: ", cifra: "20 por día", despues: " · llevas el 60,0%" });
    expect(cifras.leadsQueHacenFalta.textoDelValor).toBe("31,4");
    expect(cifras.cuposVendidos.explicacion.filtros).toEqual([["Programa", "Programa de prueba"], ["Día", "Hoy"]]);
  });

  it("conserva el avance de cupos y leads de la semana", () => {
    const cifras = cifrasDeObjetivos(entrada()).semana;
    expect(cifras.cupos.deMeta).toBe("de 10");
    expect(cifras.cupos.barra).toMatchObject({ rotuloDeMarca: "a hoy 8", lectura: { antes: "Vamos ", cifra: "2", despues: " atrás" } });
    expect(cifras.leads.deMeta).toBe("de 100");
    expect(cifras.leads.barra?.rotuloDeMarca).toBe("a hoy 80");
  });

  it("no inventa metas ni valores cuando faltan", () => {
    const cifras = cifrasDeObjetivos(entrada({
      dia: { real: 2, meta: null },
      semana: { real: 6, meta: null },
      objetivoDeLeads: null,
      leadsDeHoy: null,
      leadsDeLaSemana: null,
      leadsQueHacenFalta: { valor: null, razon: "Falta medir." },
    }));
    expect(cifras.cuposVendidos.estado).toBeNull();
    expect(cifras.leads.textoDelValor).toBe("0");
    expect(cifras.leadsQueHacenFalta.textoDelValor).toBe("—");
    expect(cifras.semana.cupos.barra).toBeNull();
    expect(cifras.semana.leads.textoDelValor).toBe("—");
  });
});
