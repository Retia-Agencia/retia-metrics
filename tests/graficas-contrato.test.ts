import { expect, it } from "vitest";
import {
  crearModeloGrafica,
  detalleDePunto,
  ejesDeGrafica,
  filasDeGrafica,
  filasDeTabla,
  franjasDeClic,
  puntoDeClic,
  trazosDeGrafica,
} from "@/components/graficas/contrato";

const RESUMEN = { metrica: "caja" as const, soloCupo: false, moneda: "USD", desde: "2026-11-01", hasta: "2026-11-01", cohorteId: null, nombreDeSku: null, claveCloser: null };

it("la tabla lleva cada valor, la meta y su formato, sin cambiar las cifras", () => {
  const modelo = crearModeloGrafica({
    unidad: "cupos",
    dias: ["2026-10-01", "2026-10-02"],
    etiquetas: ["Hábil 1", "Hábil 2"],
    series: [
      { clave: "Octubre", valores: [12, 15] },
      { clave: "Septiembre", valores: [10, 12], punteada: true },
    ],
    meta: { etiqueta: "Meta del mes", valores: [20, 20] },
    escribir: (valor) => `${valor} cupos`,
  });
  expect(modelo.meta).toEqual({ etiqueta: "Meta del mes", textos: ["20 cupos", "20 cupos"] });
  expect(filasDeTabla(modelo)[1]).toEqual({
    dia: "2026-10-02",
    etiqueta: "Hábil 2",
    celdas: [
      { clave: "Octubre", texto: "15 cupos", enlace: null },
      { clave: "Septiembre", texto: "12 cupos", enlace: null },
      { clave: "Meta del mes", texto: "20 cupos", enlace: null },
    ],
  });
});

// Falla si un día sin dato se dibuja (o se dice) como cero: gerencia leería «no hubo inversión» donde no se sabe.
it("un punto sin dato es un hueco y un cero es un cero, en el dibujo y en el tooltip", () => {
  const modelo = crearModeloGrafica({
    unidad: "COP", dias: ["a", "b", "c"], etiquetas: ["a", "b", "c"],
    series: [{ clave: "Inversión v1.0", valores: [5, null, 0] }, { clave: "Ventas", valores: [1, 2] }],
    escribir: String,
  });
  expect(filasDeGrafica(modelo)).toEqual([{ punto: 0, s0: 5, s1: 1 }, { punto: 1, s0: null, s1: 2 }, { punto: 2, s0: 0, s1: null }]);
  expect(detalleDePunto(modelo, 1, [0, 1]).series.map((s) => s.clave)).toEqual(["Ventas"]);
  expect(detalleDePunto(modelo, 2, [0, 1]).series.map((s) => s.valor)).toEqual(["0 COP"]);
});

// Falla si COP y USD quedan en el mismo eje: un peso y un dólar tendrían la misma altura.
it("dos unidades van en dos ejes, aunque a la gráfica se le olvide nombrar la segunda", () => {
  const entrada = {
    unidad: "COP", dias: ["a"], etiquetas: ["a"],
    series: [{ clave: "Inversión", valores: [900000], eje: 0 as const }, { clave: "Vendido", valores: [500], eje: 1 as const }],
    escribir: String,
  };
  expect(ejesDeGrafica(crearModeloGrafica({ ...entrada, unidadSecundaria: "USD" }))).toEqual([
    { id: 0, unidad: "COP", series: [0] },
    { id: 1, unidad: "USD", series: [1] },
  ]);
  expect(ejesDeGrafica(crearModeloGrafica(entrada)).map((eje) => eje.series)).toEqual([[0], [1]]);
  expect(ejesDeGrafica(crearModeloGrafica({ ...entrada, series: entrada.series.slice(0, 1) }))).toHaveLength(1);
});

// Falla si el clic abre el tramo de al lado o la otra serie: el resumen mostraría los registros de otro día.
it("el clic abre la serie y el punto de su fila, también con la gráfica acercada", () => {
  const modelo = crearModeloGrafica({
    unidad: "deals", dias: ["a", "b", "c"], etiquetas: ["a", "b", "c"],
    series: [
      { clave: "Noviembre", valores: [1, 2, null], resumenes: [RESUMEN, RESUMEN, null] },
      { clave: "Octubre", valores: [3, 4, 5], resumenes: [RESUMEN, RESUMEN, null], punteada: true },
      { clave: "Agendadas", valores: [6, 7, 8] },
      { clave: "Agendadas antes", valores: [6, 7, 8], punteada: true },
      { clave: "Ritmo esperado", valores: [1, 2, 3], esperado: true },
    ],
    escribir: String,
  });
  const acercada = filasDeGrafica(modelo).slice(1);
  expect(puntoDeClic(modelo, "s0", acercada[0])).toEqual({ serie: 0, punto: 1 });
  expect(puntoDeClic(modelo, "s1", acercada[0])).toEqual({ serie: 1, punto: 1 });
  expect(puntoDeClic(modelo, "s2", acercada[1])).toEqual({ serie: 2, punto: 2 });
  // Sin valor, sin resumen o una comparación que no tiene qué abrir: nada.
  expect(puntoDeClic(modelo, "s0", acercada[1])).toBeNull();
  expect(puntoDeClic(modelo, "s1", acercada[1])).toBeNull();
  expect(puntoDeClic(modelo, "s3", acercada[0])).toBeNull();
  // Lo esperado no es un registro.
  expect(puntoDeClic(modelo, "s4", acercada[0])).toBeNull();
});

// Falla si el cambio sale al revés, en la serie equivocada, o si una serie apagada sigue en el tooltip.
it("el tooltip dice el cambio en la línea de la referencia y solo si hay comparación", () => {
  const entrada = {
    unidad: "cupos", dias: ["2026-10-02"], etiquetas: ["Hábil 2"],
    series: [{ clave: "Octubre", valores: [15] }, { clave: "Septiembre", valores: [12] }],
    escribir: String,
  };
  const modelo = crearModeloGrafica({ ...entrada, comparacion: { texto: "", pares: [{ actual: "Octubre", referencia: "Septiembre" }] } });
  expect(detalleDePunto(modelo, 0, [0, 1])).toEqual({
    titulo: "Hábil 2",
    series: [
      { serie: 0, clave: "Octubre", valor: "15 cupos", cambio: null, extras: [] },
      { serie: 1, clave: "Septiembre", valor: "12 cupos", cambio: "+3, +25 %", extras: [] },
    ],
  });
  expect(detalleDePunto(modelo, 0, [0]).series.map((s) => s.clave)).toEqual(["Octubre"]);
  expect(detalleDePunto(crearModeloGrafica(entrada), 0, [0, 1]).series.map((s) => s.cambio)).toEqual([null, null]);
});

// Falla si un valor sale con la unidad de la otra serie («900.000 agendas») o pierde los extras de su punto.
it("cada serie escribe su valor con su formato, su unidad y sus extras", () => {
  const modelo = crearModeloGrafica({
    unidad: "COP", unidadSecundaria: "agendas", dias: ["1 nov", "2 nov"], etiquetas: ["1 nov", "2 nov"],
    series: [
      { clave: "Inversión", valores: [900000, null], tipo: "barra", unidad: "" },
      { clave: "Agendadas", valores: [4, 2], eje: 1, extras: [[{ etiqueta: "Vendido", texto: "USD 1.500,00" }], []] },
    ],
    escribir: String,
    formatos: { "Inversión": (v) => `COP ${v}` },
  });
  expect(detalleDePunto(modelo, 0, [0, 1]).series.map((s) => [s.valor, s.extras])).toEqual([
    ["COP 900000", []],
    ["4 agendas", [{ etiqueta: "Vendido", texto: "USD 1.500,00" }]],
  ]);
});

// Falla si en una gráfica mixta los valores se escriben unos sobre otros, o si la comparación o el ritmo esperado compiten con la serie que se mira.
it("escribe los valores solo donde se leen", () => {
  const dias = Array.from({ length: 9 }, (_, i) => String(i));
  const escritos = (series: Parameters<typeof crearModeloGrafica>[0]["series"], cuantos = 9) =>
    trazosDeGrafica(crearModeloGrafica({ unidad: "u", dias: dias.slice(0, cuantos), etiquetas: dias.slice(0, cuantos), series, escribir: String }))
      .map((trazo) => trazo.escritos.filter((texto) => texto !== null));
  const valores = [1, 2, 3, 4, 5, 6, 7, 8, null];
  expect(escritos([{ clave: "a", valores }, { clave: "b", valores, punteada: true }])).toEqual([["8"], []]);
  expect(escritos([{ clave: "a", valores }, { clave: "ritmo", valores, esperado: true }])).toEqual([["8"], []]);
  expect(escritos([{ clave: "a", valores: [1, 2] }], 2)).toEqual([["1", "2"]]);
  expect(escritos([{ clave: "a", valores, tipo: "barra" }, { clave: "b", valores }])).toEqual([[], []]);
});

// Falla si una línea en cero tapa la barra baja del mismo día, o si de dos series empatadas solo se puede abrir una.
it.each([
  ["dos empatadas", [100, 100]],
  ["barra baja con dos líneas en cero", [95, 100, 100]],
  ["líneas primero y barra después", [100, 100, 95]],
  ["una pegada a un empate", [80, 81, 81, 120]],
])("cada serie que abre algo tiene su franja de clic: %s", (_, posiciones) => {
  const franjas = franjasDeClic(posiciones, 14);
  expect(franjas).toHaveLength(posiciones.length);
  for (const { desde, hasta } of franjas) expect(hasta - desde).toBeGreaterThanOrEqual(8);
  const enOrden = franjas.toSorted((a, b) => a.desde - b.desde);
  enOrden.slice(1).forEach(({ desde }, i) => expect(desde).toBeGreaterThanOrEqual(enOrden[i].hasta));
  // La de más arriba se abre desde su propio sitio.
  const primera = posiciones.indexOf(Math.min(...posiciones));
  expect(franjas[primera].desde).toBeLessThan(posiciones[primera]);
  expect(franjas[primera].hasta).toBeGreaterThan(posiciones[primera]);
});
