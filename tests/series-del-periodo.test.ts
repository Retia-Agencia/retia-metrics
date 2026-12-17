import { describe, expect, it } from "vitest";
import { graficaDelPeriodo, type FiltrosDeGrafica } from "@/components/graficas/series-del-periodo";
import { objetivoDe, serieDelRitmo } from "@/components/hub/graficas-del-hub";
import { tramosDe } from "@/lib/series-pasos";

const HOY = "2026-11-30";
const A = { desde: "2026-10-07", hasta: "2026-10-20" };
// Un día más corta que A: su última semana queda a medias.
const B = { desde: "2026-09-02", hasta: "2026-09-14" };

describe("los registros que abre cada punto", () => {
  const puntos = (forma: "paso" | "acum") => {
    const filtros = {
      slug: "p", origen: `/p/p/hub?seccion=graficas&g_cupos=semana,${forma}`, hoy: HOY, conListas: true, claveCloser: null, filtrosDeSku: {},
      periodo: { preset: "custom", a: A, b: B },
      filtroDeCohorte: { cohorteId: "c-2", cohorteIdDeB: "c-1", codigo: "C2", opciones: [{ id: "c-1", codigo: "C1" }] },
    } as unknown as FiltrosDeGrafica;
    const series = graficaDelPeriodo(filtros, "cupos").series({
      ventanas: { a: new Map<string, number>(), b: new Map<string, number>() },
      porDia: (ventana) => ventana,
      detalles: [{ etiqueta: "Vendido", porDia: (ventana) => ventana, escribir: String }],
      registros: { metrica: "contratado", soloCupo: false, moneda: null },
    });
    return series.map((serie) => serie.resumenes?.map((punto) => punto && [punto.desde, punto.hasta, punto.cohorteId]));
  };

  // Falla si un punto de la comparación abre las fechas o la cohorte de la serie actual, o días que su valor no cuenta.
  it("por paso, cada semana abre la suya, y la comparación la misma semana desde su inicio", () => {
    expect(puntos("paso")).toEqual([
      [["2026-10-07", "2026-10-11", "c-2"], ["2026-10-12", "2026-10-18", "c-2"], ["2026-10-19", "2026-10-20", "c-2"]],
      [["2026-09-02", "2026-09-06", "c-1"], ["2026-09-07", "2026-09-13", "c-1"], null],
    ]);
  });

  // Falla si el acumulado abre solo su última semana: la lista no sumaría lo que dice el punto.
  it("en acumulado, cada punto abre desde el inicio de su propia ventana", () => {
    expect(puntos("acum")).toEqual([
      [["2026-10-07", "2026-10-11", "c-2"], ["2026-10-07", "2026-10-18", "c-2"], ["2026-10-07", "2026-10-20", "c-2"]],
      [["2026-09-02", "2026-09-06", "c-1"], ["2026-09-02", "2026-09-13", "c-1"], null],
    ]);
  });
});

// Falla si un punto abre su lista sin el canal elegido (mostraría todos los canales), o si una serie de un canal abre el de la barra.
it("con canal elegido, cada punto y su lista conservan el canal; la serie de un canal abre el suyo", () => {
  const filtros = {
    slug: "p", origen: "/p/p/hub?seccion=graficas&canal=__null__", hoy: HOY, conListas: true, claveCloser: null, filtrosDeSku: {}, canal: null,
    periodo: { preset: "custom", a: A, b: null }, filtroDeCohorte: { cohorteId: null, cohorteIdDeB: null, codigo: null, opciones: [] },
  } as unknown as FiltrosDeGrafica;
  const { series } = graficaDelPeriodo(filtros, "canales");
  const abre = (registros: { metrica: "deals_creados"; soloCupo: false; moneda: null; canal?: string | null }) => {
    const [serie] = series({ ventanas: { a: new Map([["2026-10-08", 1]]), b: null }, porDia: (ventana) => ventana, detalles: [], registros });
    return { canal: serie.resumenes?.[0]?.canal, enlace: new URL(serie.enlaces?.[0] ?? "", "http://x").searchParams.get("canal") };
  };
  expect(abre({ metrica: "deals_creados", soloCupo: false, moneda: null })).toEqual({ canal: null, enlace: "__null__" });
  expect(abre({ metrica: "deals_creados", soloCupo: false, moneda: null, canal: "sin_envio_origen" })).toEqual({ canal: "sin_envio_origen", enlace: "sin_envio_origen" });
});

// Falla si por paso se dibuja el ritmo acumulado, o si un tramo pierde lo esperado en su primer día.
it("el ritmo por paso es lo que suma cada semana, y todo junto es el acumulado", () => {
  const tramos = tramosDe(A, "semana", HOY);
  const porDia = new Map(Array.from({ length: 14 }, (_, i) => [`2026-10-${String(7 + i).padStart(2, "0")}`, i + 1]));
  const valores = (forma: "paso" | "acum") => serieDelRitmo({ porDia, razon: null }, tramos, { forma })[0].valores;
  expect(valores("paso")).toEqual([5, 7, 2]);
  expect(valores("acum")).toEqual([5, 12, 14]);
});

// Falla si el objetivo de un mes sale junto a varios meses, o el del programa junto a un closer o un SKU.
it.each([
  ["un periodo dentro de un mes", {}, true],
  ["varios meses", { periodo: { a: { desde: "2026-09-28", hasta: "2026-10-20" } } }, false],
  ["varios meses con una cohorte", { periodo: { a: { desde: "2026-09-28", hasta: "2026-10-20" } }, filtroDeCohorte: { cohorteId: "c-2" } }, true],
  ["un closer", { claveCloser: "u-ana" }, false],
  ["un SKU", { filtrosDeSku: { nombreDeSku: "Grupal" } }, false],
])("el objetivo junto al título con %s", (_caso, cambio, seMuestra) => {
  const filtros = { periodo: { a: A }, filtroDeCohorte: { cohorteId: null }, claveCloser: null, filtrosDeSku: {}, ...cambio } as unknown as FiltrosDeGrafica;
  const objetivo = objetivoDe(filtros, { meta: { etiqueta: "Meta de octubre", cupos: 9, usd: null } }, 9, { forma: "acum" }, tramosDe(A, "semana", HOY));
  expect(objetivo !== undefined).toBe(seMuestra);
});
