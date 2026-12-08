import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { archivos, cadenasVisibles } from "./helpers/codigo-fuente";

/**
 * Ticket 359 punto 7 (ADR 0115 N5): quien usa el CRM no es técnico, así que ninguna cadena VISIBLE de `app/` ni de
 * `components/` habla como el código. Es el hermano grande de `hub-vocabulario-guardian.test.ts`, que sigue
 * cuidando el Hub con su propia lista (`JERGA_PROHIBIDA_EN_EL_HUB`, más estricta: Monto, Meta, etc.).
 *
 * Qué caza (en cadenas visibles, no en comentarios ni en códigos de una palabra): `utm_`, `ad_id`, `ADR ` seguido de
 * número, `ticket` seguido de número (la palabra "Ticket" sola es el precio y no cae), `macro`, `periodo A`,
 * `periodo B` y `Webhook`. Límite honesto: no ve jerga armada en tiempo de ejecución ni en `lib/` (los textos que
 * `lib/` entrega a la pantalla los cuidan el guardián del Hub y su vocabulario).
 *
 * Las excepciones son `archivo:palabra` con la razón. Sin excepciones zombi: si una deja de ser verdad se borra.
 */
const RAIZ = process.cwd();
const CARPETAS = ["app", "components"];

const JERGA: Record<string, RegExp> = {
  "utm_": /utm_/,
  "ad_id": /\bad_id\b/,
  "ADR": /\bADR \d/,
  "ticket": /\btickets?\s*\d/i,
  "macro": /\bmacros?\b/i,
  "periodo A": /periodo A\b/,
  "periodo B": /periodo B\b/,
  "Webhook": /\bWebhooks?\b/,
};

export function jergaVisibleEn(fuente: string): string[] {
  const textos = cadenasVisibles(fuente);
  return Object.entries(JERGA).filter(([, caso]) => textos.some((t) => caso.test(t))).map(([palabra]) => palabra);
}

/** `archivo:palabra` → por qué ese texto SÍ se queda así. */
const EXCEPCIONES: Record<string, string> = {
  "app/(app)/nerd-stats/page.tsx:ticket": "pantalla exclusiva del developer (`paginaDeAccesoTotal`, ADR 0025): nadie más la abre",
  "app/(app)/nerd-stats/page.tsx:ADR": "pantalla exclusiva del developer (`paginaDeAccesoTotal`, ADR 0025): nadie más la abre",
  "app/(app)/ajustes/salud/page.tsx:utm_": "tabla de plantillas de URL: solo se pinta si `veDetalleTecnico(rol)` (developer); el vocabulario de la URL es su dominio",
  "app/(app)/ajustes/salud/page.tsx:ad_id": "tabla de plantillas de URL: solo se pinta si `veDetalleTecnico(rol)` (developer); el vocabulario de la URL es su dominio",
  "app/(app)/ajustes/salud/page.tsx:ADR": "tabla de plantillas de URL: solo se pinta si `veDetalleTecnico(rol)` (developer); cita la plantilla oficial",
  "components/media/formulario-de-pieza.tsx:utm_": "el equipo de media arma links con UTM: `utm_source`, `utm_medium`, `utm_campaign` y `utm_content` son su vocabulario real, no jerga",
};

function hallazgosDelRepo(): string[] {
  return CARPETAS.flatMap((c) => archivos(path.join(RAIZ, c))).flatMap((f) => {
    const rel = path.relative(RAIZ, f).split(path.sep).join("/");
    return jergaVisibleEn(fs.readFileSync(f, "utf8")).map((palabra) => `${rel}:${palabra}`);
  });
}

describe("guardián: la pantalla no habla como el código (359)", () => {
  const hallazgos = [...new Set(hallazgosDelRepo())].sort();

  it("ninguna cadena visible nueva trae jerga", () => {
    expect(hallazgos.filter((h) => !(h in EXCEPCIONES))).toEqual([]);
  });

  it("sin excepciones zombi: cada excepción nombrada sigue siendo un hallazgo", () => {
    expect(Object.keys(EXCEPCIONES).filter((e) => !hallazgos.includes(e))).toEqual([]);
  });

  it("muerde: caza cada palabra en texto visible", () => {
    expect(jergaVisibleEn(`<code>utm_source=</code>`)).toEqual(["utm_"]);
    expect(jergaVisibleEn(`const t = "Trae ad_id en la URL";`)).toEqual(["ad_id"]);
    expect(jergaVisibleEn(`<p>Se decidió en el ADR 0068</p>`)).toEqual(["ADR"]);
    expect(jergaVisibleEn(`const t = "Llega con el ticket 326";`)).toEqual(["ticket"]);
    expect(jergaVisibleEn(`const t = "Llega con los tickets 324 y 325";`)).toEqual(["ticket"]);
    expect(jergaVisibleEn(`<p>Macro sin expandir</p>`)).toEqual(["macro"]);
    expect(jergaVisibleEn(`<p>No depende del periodo A</p>`)).toEqual(["periodo A"]);
    expect(jergaVisibleEn(`<p>Compara con el periodo B</p>`)).toEqual(["periodo B"]);
    expect(jergaVisibleEn(`<h2>Webhook Health</h2>`)).toEqual(["Webhook"]);
  });

  it("no marca lo bueno: Ticket es el precio, los códigos internos, los comentarios y los nombres de código", () => {
    expect(jergaVisibleEn(`<span>Ticket base</span><th>Ticket</th>`)).toEqual([]);
    expect(jergaVisibleEn(`const c = "macro"; const k = "utm_id"; const w = "webhook"; // utm_ y ADR 0068 en un comentario`)).toEqual([]);
    expect(jergaVisibleEn(`export function EntregasWebhook() { conectarWebhook(); }`)).toEqual([]);
    expect(jergaVisibleEn(`<p>Conexión de formularios al día</p>`)).toEqual([]);
  });
});
