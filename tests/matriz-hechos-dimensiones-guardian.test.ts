import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Contrato de métricas y datos §8 (3) y §7.2 (matriz de bus de Kimball): una tabla hechos × dimensiones
 * conformes. Cada celda dice una de tres cosas: `si` (la dimensión es de la lista blanca del hecho), `no:<razón>`
 * (no aplica y la razón está escrita) o `aun` (no aplica todavía: es deuda a la vista, no un olvido).
 *
 * Qué verifica contra el código de `lib/queries/hechos/`:
 *   - la rejilla está completa: todo hecho trae TODAS las dimensiones del catálogo, ninguna se queda sin clasificar;
 *   - los `si` son EXACTAMENTE la lista blanca (`export type Dimension<Hecho> = ...`) de cada módulo, en los dos
 *     sentidos: agregar una dimensión al código obliga a clasificarla aquí, y marcar `si` sin que el código la admita falla;
 *   - toda razón de un `no:` existe;
 *   - el programa es frontera y no filtro (AGENTS.md, ADR 0043): ningún hecho admite `programa` como dimensión.
 *
 * Límites honestos: no prueba que la dimensión CALCULE bien (eso es la paridad por métrica); la tabla vive aquí
 * hasta que el registro tipado de F4 la absorba y `docs/metricas.md` la muestre.
 */
const RAIZ = process.cwd();

/** Dimensiones conformes: una definición con un módulo (`hechos/fechas.ts`, `hechos/origen.ts`, ...). */
const DIMENSIONES = [
  "dia", "semana", "mes", "hora", "tipo",
  "area", "canal", "cuenta", "campana", "fuente", "utm_source", "utm_medium", "conjunto", "anuncio", "categoria", "tiene_envio",
  "dueno", "cohorte", "etapa", "ocurrio", "resultado", "grupo_de_cierre",
  "moneda", "plataforma", "registrado_por", "objeto_de_pauta", "cuenta_meta",
] as const;
type DimensionConforme = (typeof DIMENSIONES)[number];
type Celda = "si" | "aun" | `no:${string}`;

const SOLO_DIA = "no:el hecho se ancla por día de negocio; no tiene hora";
const SOLO_DE_LA_CITA = "no:el resultado es de la cita";
const DEL_DEAL = "no:es del deal, no del hecho";
const ORIGEN_DE_LA_VENTA = "no:la línea mide el Vendido por SKU; el origen del lead es de la venta";
const CUENTA_POR_CORTE = "no:la pantalla corta por cuenta con «Ver solo › Cuenta de Meta» (420): los deals que heredan el envío de las campañas de la cuenta (`perteneceAlCorte`); el hecho no la agrupa";

const MATRIZ: Record<string, Record<DimensionConforme, Celda>> = {
  Envio: {
    tipo: "si",
    dia: "si", semana: "si", mes: "si", hora: SOLO_DIA,
    area: "si", canal: "si", cuenta: "si", campana: "si", fuente: "si", utm_source: "si", utm_medium: "si", conjunto: "si", anuncio: "si",
    categoria: "si", tiene_envio: "no:todo envío es un envío",
    dueno: DEL_DEAL, cohorte: DEL_DEAL, etapa: DEL_DEAL,
    ocurrio: "no:solo las citas ocurren", resultado: SOLO_DE_LA_CITA,
    moneda: "no:el envío no es un hecho de dinero",
    plataforma: "no:la plataforma de pago pertenece al abono",
    registrado_por: "no:quien registra pertenece al abono, no al envío",
    objeto_de_pauta: "no:el objeto de pauta pertenece al gasto",
    grupo_de_cierre: "no:el grupo de cierre clasifica la venta (ADR 0109); este hecho no es una venta",
    cuenta_meta: CUENTA_POR_CORTE,
  },
  Agenda: {
    tipo: "no:solo el envío tiene parcialidad (429)",
    dia: "si", semana: "si", mes: "si", hora: "si",
    area: "si", canal: "si", cuenta: "si", campana: "si", fuente: "aun", utm_source: "si", utm_medium: "si", conjunto: "si", anuncio: "si",
    categoria: "si", tiene_envio: "si",
    dueno: "si", cohorte: "si", etapa: "si",
    ocurrio: "no:la agenda es la cita creada, no la ocurrida", resultado: SOLO_DE_LA_CITA,
    moneda: "no:la agenda no es un hecho de dinero",
    plataforma: "no:la plataforma de pago pertenece al abono",
    registrado_por: "no:quien registra pertenece al abono, no a la agenda",
    objeto_de_pauta: "no:el objeto de pauta pertenece al gasto",
    grupo_de_cierre: "no:el grupo de cierre clasifica la venta (ADR 0109); este hecho no es una venta",
    cuenta_meta: CUENTA_POR_CORTE,
  },
  Cita: {
    tipo: "si",
    dia: "si", semana: "si", mes: "si", hora: "aun",
    area: "si", canal: "si", cuenta: "si", campana: "aun", fuente: "aun", utm_source: "aun", utm_medium: "aun", conjunto: "aun", anuncio: "aun",
    categoria: "aun", tiene_envio: "aun",
    dueno: "si", cohorte: "si", etapa: "si",
    ocurrio: "si", resultado: "si",
    moneda: "no:la cita no es un hecho de dinero",
    plataforma: "no:la plataforma de pago pertenece al abono",
    registrado_por: "no:quien registra pertenece al abono, no a la cita",
    objeto_de_pauta: "no:el objeto de pauta pertenece al gasto",
    grupo_de_cierre: "no:el grupo de cierre clasifica la venta (ADR 0109); este hecho no es una venta",
    cuenta_meta: CUENTA_POR_CORTE,
  },
  Deal: {
    tipo: "no:solo el envío tiene parcialidad (429)",
    dia: "si", semana: "si", mes: "si", hora: SOLO_DIA,
    area: "si", canal: "si", cuenta: "si", campana: "aun", fuente: "aun", utm_source: "aun", utm_medium: "aun", conjunto: "aun", anuncio: "aun",
    categoria: "aun", tiene_envio: "no:el canal ya separa el deal sin envío («sin_envio_origen»)",
    dueno: "si", cohorte: "si", etapa: "si",
    ocurrio: "no:solo las citas ocurren", resultado: SOLO_DE_LA_CITA,
    moneda: "no:este hecho cuenta deals; no mide su valor",
    plataforma: "no:la plataforma de pago pertenece al abono",
    registrado_por: "no:quien registra pertenece al abono, no al deal",
    objeto_de_pauta: "no:el objeto de pauta pertenece al gasto",
    grupo_de_cierre: "no:el grupo de cierre clasifica la venta (ADR 0109); este hecho no es una venta",
    cuenta_meta: CUENTA_POR_CORTE,
  },
  Venta: {
    tipo: "no:solo el envío tiene parcialidad (429)",
    dia: "si", semana: "si", mes: "si", hora: SOLO_DIA,
    area: "si", canal: "si", cuenta: "si", campana: "si", fuente: "aun", utm_source: "aun", utm_medium: "aun", conjunto: "si", anuncio: "si",
    categoria: "aun", tiene_envio: "aun",
    dueno: "si", cohorte: "si", etapa: "no:una venta ya es Abonado o Completo; la etapa no la separa",
    ocurrio: "no:solo las citas ocurren", resultado: SOLO_DE_LA_CITA,
    moneda: "no:este hecho cuenta ventas; no mide su valor",
    plataforma: "no:la plataforma de pago pertenece al abono",
    registrado_por: "no:quien registra pertenece al abono, no a la venta",
    objeto_de_pauta: "no:el objeto de pauta pertenece al gasto",
    grupo_de_cierre: "si",
    cuenta_meta: CUENTA_POR_CORTE,
  },
  Linea: {
    tipo: "no:solo el envío tiene parcialidad (429)",
    dia: "si", semana: "si", mes: "si", hora: SOLO_DIA,
    area: ORIGEN_DE_LA_VENTA, canal: ORIGEN_DE_LA_VENTA, cuenta: ORIGEN_DE_LA_VENTA, campana: ORIGEN_DE_LA_VENTA,
    fuente: ORIGEN_DE_LA_VENTA, utm_source: ORIGEN_DE_LA_VENTA, utm_medium: ORIGEN_DE_LA_VENTA, conjunto: ORIGEN_DE_LA_VENTA,
    anuncio: ORIGEN_DE_LA_VENTA, categoria: ORIGEN_DE_LA_VENTA, tiene_envio: ORIGEN_DE_LA_VENTA,
    dueno: "si", cohorte: "si",
    etapa: "no:una línea vendida ya es de un deal Abonado o Completo; la etapa no la separa",
    ocurrio: "no:solo las citas ocurren", resultado: SOLO_DE_LA_CITA,
    moneda: "no:la línea vale USD siempre; la moneda pertenece al abono",
    plataforma: "no:la plataforma de pago pertenece al abono",
    registrado_por: "no:quien registra pertenece al abono, no a la línea",
    objeto_de_pauta: "no:el objeto de pauta pertenece al gasto",
    grupo_de_cierre: "no:el grupo de cierre clasifica la venta (ADR 0109); este hecho no es una venta",
    cuenta_meta: CUENTA_POR_CORTE,
  },
  Abono: {
    tipo: "no:solo el envío tiene parcialidad (429)",
    dia: "si", semana: "si", mes: "si", hora: SOLO_DIA,
    area: "no:el abono mide caja, no el origen del lead",
    canal: "no:el abono mide caja, no el origen del lead",
    cuenta: "no:el abono mide caja, no el origen del lead",
    campana: "no:el abono mide caja, no el origen del lead",
    fuente: "no:el abono mide caja, no el origen del lead",
    utm_source: "no:el abono mide caja, no el origen del lead",
    utm_medium: "no:el abono mide caja, no el origen del lead",
    conjunto: "no:el abono mide caja, no el origen del lead",
    anuncio: "no:el abono mide caja, no el origen del lead",
    categoria: "no:el abono mide caja, no la categoría del envío",
    tiene_envio: "no:el abono mide caja, no la existencia de un envío",
    dueno: "si", cohorte: "si",
    etapa: "no:el abono no conserva la etapa vigente cuando se registró",
    ocurrio: "no:solo las citas ocurren", resultado: SOLO_DE_LA_CITA,
    moneda: "si", plataforma: "si", registrado_por: "si",
    objeto_de_pauta: "no:el objeto de pauta pertenece al gasto",
    grupo_de_cierre: "no:el grupo de cierre clasifica la venta (ADR 0109); este hecho no es una venta",
    cuenta_meta: "no:el abono mide caja, no el origen del lead",
  },
  Gasto: {
    tipo: "no:solo el envío tiene parcialidad (429)",
    dia: "si", semana: "si", mes: "si", hora: SOLO_DIA,
    area: "no:todo gasto incluido pertenece al área de pauta",
    canal: "no:el gasto se identifica por su objeto de pauta",
    cuenta: "no:el gasto se identifica por su objeto de pauta",
    campana: "no:el gasto se identifica por su objeto de pauta",
    fuente: "no:el gasto no proviene de una fuente de leads",
    utm_source: "no:el gasto no lleva atributos del envío",
    utm_medium: "no:el gasto no lleva atributos del envío",
    conjunto: "no:el gasto no lleva atributos del envío",
    anuncio: "no:el gasto no lleva atributos del envío",
    categoria: "no:el gasto no lleva categoría del envío",
    tiene_envio: "no:el gasto existe aunque no haya envíos",
    dueno: "no:el gasto es de la pauta, no de un deal",
    cohorte: "aun",
    etapa: "no:el gasto es de la pauta, no de un deal",
    ocurrio: "no:solo las citas ocurren", resultado: SOLO_DE_LA_CITA,
    moneda: "si",
    grupo_de_cierre: "no:el grupo de cierre clasifica la venta (ADR 0109); este hecho no es una venta",
    cuenta_meta: "si",
    plataforma: "no:la plataforma es la del pago de un abono",
    registrado_por: "no:el gasto no registra al autor como dimensión",
    objeto_de_pauta: "si",
  },
};

/** Lista blanca de cada hecho tal como la declara su módulo. */
export function dimensionesDelCodigo(fuente: string, hecho: string): string[] | null {
  const m = fuente.match(new RegExp(`export type Dimension${hecho}\\s*=\\s*([^;]+);`));
  return m ? [...m[1].matchAll(/"([a-z_]+)"/g)].map((x) => x[1]) : null;
}

function listaBlancaDe(hecho: string): string[] {
  const archivo = path.join(RAIZ, "lib/queries/hechos", `${hecho.toLowerCase()}.ts`);
  const lista = dimensionesDelCodigo(fs.readFileSync(archivo, "utf8"), hecho);
  if (!lista) throw new Error(`${archivo} no declara Dimension${hecho}`);
  return lista;
}

describe("guardián: matriz hechos × dimensiones conformes (§7.2)", () => {
  it("la rejilla está completa: cada hecho clasifica cada dimensión del catálogo", () => {
    for (const [hecho, celdas] of Object.entries(MATRIZ)) {
      expect({ hecho, dimensiones: Object.keys(celdas).sort() }).toEqual({ hecho, dimensiones: [...DIMENSIONES].sort() });
    }
  });

  it("los `si` son exactamente la lista blanca de cada módulo, en los dos sentidos", () => {
    for (const [hecho, celdas] of Object.entries(MATRIZ)) {
      const declaradas = Object.entries(celdas).filter(([, c]) => c === "si").map(([d]) => d).sort();
      expect({ hecho, lista: listaBlancaDe(hecho).sort() }).toEqual({ hecho, lista: declaradas });
    }
  });

  it("toda dimensión del código está en el catálogo y toda del catálogo la usa algún hecho", () => {
    const usadas = new Set(Object.keys(MATRIZ).flatMap(listaBlancaDe));
    expect([...usadas].filter((d) => !(DIMENSIONES as readonly string[]).includes(d))).toEqual([]);
    expect(DIMENSIONES.filter((d) => !usadas.has(d))).toEqual([]);
  });

  it("todo `no:` trae su razón escrita", () => {
    const sinRazon = Object.entries(MATRIZ).flatMap(([hecho, celdas]) =>
      Object.entries(celdas).filter(([, c]) => c.startsWith("no:") && c.slice(3).trim().length < 10).map(([d]) => `${hecho}.${d}`));
    expect(sinRazon).toEqual([]);
  });

  it("todo hecho de hechos/ tiene fila (un módulo nuevo obliga a clasificarlo)", () => {
    const conTipo = fs.readdirSync(path.join(RAIZ, "lib/queries/hechos"))
      .filter((f) => /^[a-z]+\.ts$/.test(f))
      .filter((f) => /export type Dimension[A-Z]\w*\s*=/.test(fs.readFileSync(path.join(RAIZ, "lib/queries/hechos", f), "utf8")))
      .map((f) => f.replace(".ts", "").replace(/^./, (c) => c.toUpperCase()));
    expect(conTipo.sort()).toEqual(Object.keys(MATRIZ).sort());
  });

  it("el programa es frontera: ningún hecho lo admite como dimensión", () => {
    const todas = Object.keys(MATRIZ).flatMap(listaBlancaDe);
    expect(todas.filter((d) => /^program/.test(d))).toEqual([]);
  });

  it("muerde: caza una dimensión nueva sin clasificar y un `si` que el código no admite", () => {
    const fuente = 'export type DimensionEnvio = "dia" | "semana" | "campana_nueva";';
    expect(dimensionesDelCodigo(fuente, "Envio")).toEqual(["dia", "semana", "campana_nueva"]);
    expect(dimensionesDelCodigo(fuente, "Envio")?.filter((d) => !(DIMENSIONES as readonly string[]).includes(d))).toEqual(["campana_nueva"]);
    expect(dimensionesDelCodigo(fuente, "Venta")).toBeNull();
  });

  it("no marca lo bueno: lo que el código y la matriz comparten no sobra ni falta", () => {
    const fuente = 'export type DimensionVenta = "dia" | "semana" | "mes" | "area" | "canal" | "cuenta" | "campana" | "conjunto" | "anuncio" | "dueno" | "cohorte" | "grupo_de_cierre";';
    const celdas = MATRIZ.Venta;
    const si = Object.entries(celdas).filter(([, c]) => c === "si").map(([d]) => d).sort();
    expect(dimensionesDelCodigo(fuente, "Venta")?.sort()).toEqual(si);
  });
});
