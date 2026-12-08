import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { archivos, sinComentarios } from "./helpers/codigo-fuente";

/**
 * Ticket 358: `lib/format.ts` es la única forma de escribir %, dinero, razón, fecha y hora en la pantalla. Una pantalla
 * que arma su propio `${n}%`, su `.toFixed(` o su `Intl.NumberFormat` vuelve a contestar la misma pregunta en dos sitios
 * (ADR 0024) y, con el tiempo, dos pantallas muestran el mismo dato con distinto aspecto.
 *
 * Qué caza, en `app/`, `components/` y `lib/reporte-whatsapp/` (sin contar `lib/format.ts`, que es el dueño):
 *  - `intl`: `Intl.NumberFormat` o `Intl.DateTimeFormat` construido fuera de `lib/format.ts`.
 *  - `to-locale`: `toLocaleString`, `toLocaleDateString` o `toLocaleTimeString` (la zona del proceso no es Bogotá).
 *  - `to-fixed`: `.toFixed(`.
 *  - `plantilla-porcentaje`: una plantilla que cierra un número con `%` pegado (`${x}%`). Las líneas de estilo (`width:`,
 *    `left:`, `calc(`, `style=`) no cuentan: ahí el `%` es CSS, no texto para una persona.
 *  - `plantilla-moneda`: una plantilla que cierra un número con ` COP` o ` USD` (la moneda va DELANTE: `cop()`, `usd()`).
 * Y, en `app/`, `components/` y `lib/`, un segundo `Record<…Resultado…, string>` fuera de `lib/deals/estado-de-llamada.ts`
 * (`resultado-duplicado`): las etiquetas del resultado de una llamada tienen un solo mapa.
 *
 * Límite honesto: el `%` con espacio de una variación ("+25 %", `lib/metricas/cifra.ts`) es otra convención, pinneada por
 * sus tests, y no se caza. Tampoco ve un formato armado con `String(...)` y `.replace(".", ",")`.
 *
 * Las excepciones son una lista NOMBRADA `archivo:regla` con su razón. Solo puede encoger. Sin excepciones zombi.
 */
const RAIZ = process.cwd();
const RAIZ_FORMATO = ["app", "components", "lib/reporte-whatsapp"];
const RAIZ_RESULTADO = ["app", "components", "lib"];
const DUENO_DE_FORMATO = "lib/format.ts";
const DUENO_DE_RESULTADO = "lib/deals/estado-de-llamada.ts";
const LINEA_DE_ESTILO = /style=|width:|left:|top:|height:|calc\(/;

const REGLAS_DE_FORMATO: { nombre: string; patron: RegExp; sinEstilo?: boolean }[] = [
  { nombre: "intl", patron: /\bIntl\.(NumberFormat|DateTimeFormat)\b/ },
  { nombre: "to-locale", patron: /\.toLocale(String|DateString|TimeString)\(/ },
  { nombre: "to-fixed", patron: /\.toFixed\(/ },
  { nombre: "plantilla-porcentaje", patron: /\$\{[^}]*\}%/, sinEstilo: true },
  { nombre: "plantilla-moneda", patron: /\$\{[^}]*\} (COP|USD)\b/ },
];
const RESULTADO_DUPLICADO = /Record<[^>]*Resultado[^>]*,\s*string>/;

/** Reglas de formato que rompe un texto de código (una vez por regla, sin comentarios). */
export function formatoLocal(fuente: string): string[] {
  const lineas = sinComentarios(fuente).split("\n");
  return REGLAS_DE_FORMATO
    .filter((r) => lineas.some((l) => r.patron.test(l) && !(r.sinEstilo && LINEA_DE_ESTILO.test(l))))
    .map((r) => r.nombre);
}

/** Si el texto declara su propio mapa de etiquetas de resultado. */
export function resultadoDuplicado(fuente: string): boolean {
  return sinComentarios(fuente).split("\n").some((l) => RESULTADO_DUPLICADO.test(l));
}

/** `archivo:regla` → por qué se acepta hoy. */
const EXCEPCIONES: Record<string, string> = {
  "lib/reporte-whatsapp/mensaje.ts:intl": "espera DM-1: arma el día del mensaje de WhatsApp ('martes 8-dic'); cambiar su texto pide el ok de Mani y coordinar con Juanito",
  "lib/reporte-whatsapp/que-toca.ts:intl": "espera DM-1: decide qué reporte toca en la hora de Bogotá; vive con el contrato de Juanito y no se toca sin su coordinación",
};

function rel(f: string): string {
  return path.relative(RAIZ, f).split(path.sep).join("/");
}

function hallazgosDelRepo(): string[] {
  const formato = RAIZ_FORMATO.flatMap((d) => archivos(path.join(RAIZ, d))).flatMap((f) =>
    rel(f) === DUENO_DE_FORMATO ? [] : formatoLocal(fs.readFileSync(f, "utf8")).map((r) => `${rel(f)}:${r}`));
  const resultado = RAIZ_RESULTADO.flatMap((d) => archivos(path.join(RAIZ, d))).flatMap((f) =>
    rel(f) === DUENO_DE_RESULTADO || !resultadoDuplicado(fs.readFileSync(f, "utf8")) ? [] : [`${rel(f)}:resultado-duplicado`]);
  return [...new Set([...formato, ...resultado])].sort();
}

describe("guardián: un solo formato para %, dinero, razón, fecha y hora (358)", () => {
  const hallazgos = hallazgosDelRepo();

  it("ninguna pantalla arma su propio formato", () => {
    expect(hallazgos.filter((h) => !(h in EXCEPCIONES))).toEqual([]);
  });

  it("sin excepciones zombi: cada excepción nombrada sigue siendo una violación", () => {
    expect(Object.keys(EXCEPCIONES).filter((e) => !hallazgos.includes(e))).toEqual([]);
  });

  it("muerde: caza cada forma de formato local", () => {
    expect(formatoLocal("const f = new Intl.NumberFormat('es-CO');")).toEqual(["intl"]);
    expect(formatoLocal("const f = new Intl.DateTimeFormat('es-CO', {});")).toEqual(["intl"]);
    expect(formatoLocal("x.toLocaleString('es-CO')")).toEqual(["to-locale"]);
    expect(formatoLocal("x.toLocaleDateString('es-CO')")).toEqual(["to-locale"]);
    expect(formatoLocal("x.toLocaleTimeString('es-CO')")).toEqual(["to-locale"]);
    expect(formatoLocal("const t = v.toFixed(2);")).toEqual(["to-fixed"]);
    expect(formatoLocal("const t = `${num(v)}%`;")).toEqual(["plantilla-porcentaje"]);
    expect(formatoLocal("const t = `${num(v)} COP`;")).toEqual(["plantilla-moneda"]);
    expect(formatoLocal("const t = `${num(v, 2)} USD`;")).toEqual(["plantilla-moneda"]);
    expect(resultadoDuplicado("const E: Record<ResultadoDeLlamada, string> = {};")).toBe(true);
    expect(resultadoDuplicado("const E: Record<Resultado, string> = {};")).toBe(true);
  });

  it("no marca lo bueno: lo de format, el CSS, los comentarios y lo que no es etiqueta", () => {
    expect(formatoLocal("const t = pct(v) + cop(v) + usd(v) + razon(v);")).toEqual([]);
    expect(formatoLocal('<div style={{ width: `${ancho}%` }} />')).toEqual([]);
    expect(formatoLocal("const t = `calc(${x * 100}% - 1px)`;")).toEqual([]);
    expect(formatoLocal("// x.toFixed(2) y `${v}%`\nconst a = 1;")).toEqual([]);
    expect(formatoLocal("a.toLocaleLowerCase('es')")).toEqual([]);
    expect(formatoLocal("const t = `${v} dólares`;")).toEqual([]);
    expect(resultadoDuplicado("const T: Record<Resultado, 'neutro' | 'info'> = {};")).toBe(false);
    expect(resultadoDuplicado("const E: Record<EstadoDePieza, string> = {};")).toBe(false);
  });
});
