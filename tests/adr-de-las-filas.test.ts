import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

/**
 * Ticket 358 (enmienda 13-nov), punto 3 de los pendientes de `docs/contrato-metricas-y-datos.md`: todo "ADR NNNN" que
 * cite `docs/metricas.md` existe en `docs/adr/` y no está en el índice de retirados. Hoy una cita a un ADR retirado es
 * revisión manual y se ve igual que una buena.
 */
const RAIZ = fileURLToPath(new URL("../", import.meta.url));

/** Números de ADR citados como "ADR 0088", "ADR 0088 y 0109" o "ADR 0088, 0109". */
export function adrCitados(texto: string): string[] {
  const citados = new Set<string>();
  for (const m of texto.matchAll(/ADRs?\s+((?:\d{4})(?:\s*(?:,|y|e|\/)\s*\d{4})*)/g)) {
    for (const n of m[1].match(/\d{4}/g) ?? []) citados.add(n);
  }
  return [...citados].sort();
}

/** Números de las tablas "## Retirados ..." del índice. */
export function adrRetirados(indice: string): string[] {
  const retirados = new Set<string>();
  let enRetirados = false;
  for (const linea of indice.split("\n")) {
    if (linea.startsWith("## ")) enRetirados = linea.startsWith("## Retirados");
    const fila = enRetirados ? linea.match(/^\|\s*(\d{4})\s*\|/) : null;
    if (fila) retirados.add(fila[1]);
  }
  return [...retirados].sort();
}

export function citasMalas(texto: string, existentes: ReadonlySet<string>, retirados: ReadonlySet<string>) {
  const citados = adrCitados(texto);
  return {
    inexistentes: citados.filter((n) => !existentes.has(n)),
    retirados: citados.filter((n) => retirados.has(n)),
  };
}

/** Números de las filas con enlace fuera de "## Retirados ...": los vigentes. */
export function adrVigentes(indice: string): string[] {
  let enRetirados = false;
  return indice.split("\n").flatMap((linea) => {
    if (linea.startsWith("## ")) enRetirados = linea.startsWith("## Retirados");
    const fila = enRetirados ? null : linea.match(/^\|\s*\[(\d{4})\]\(\.\/\1-/);
    return fila ? [fila[1]] : [];
  });
}

/** Un ADR deja de regir cuando su estado EMPIEZA por reemplazado o retirado; "reemplazado en parte" más abajo no cuenta. */
export function yaNoRige(texto: string): boolean {
  return /\*\*Estado:\*\*\s*(?:reemplazad|retirad)[oa]/i.test(texto.split("\n").slice(0, 10).join("\n"));
}

export function indiceMalo(indice: string, archivos: ReadonlyMap<string, string>): string[] {
  const vigentes = adrVigentes(indice);
  const retirados = adrRetirados(indice);
  return [
    ...[...archivos].flatMap(([n, texto]) => {
      const esperado = yaNoRige(texto) ? retirados : vigentes;
      const otro = yaNoRige(texto) ? vigentes : retirados;
      return [...(esperado.includes(n) ? [] : [`${n} sin fila`]), ...(otro.includes(n) ? [`${n} en la tabla equivocada`] : [])];
    }),
    ...vigentes.filter((n) => !archivos.has(n)).map((n) => `${n} sin archivo`),
    ...vigentes.filter((n, i) => vigentes.indexOf(n) !== i).map((n) => `${n} repetido`),
  ];
}

/** Citas que ya estaban rotas cuando se escribió el guardián; solo puede bajar. */
const CITAS_POR_ARREGLAR: Record<string, string> = {};
const TOPE_DE_CITAS_POR_ARREGLAR = 0;

describe("los ADR que cita el diccionario de métricas", () => {
  const existentes = new Set(readdirSync(join(RAIZ, "docs/adr")).flatMap((f) => f.match(/^(\d{4})-/)?.[1] ?? []));
  const retirados = new Set(adrRetirados(readFileSync(join(RAIZ, "docs/adr/README.md"), "utf8")));
  const metricas = readFileSync(join(RAIZ, "docs/metricas.md"), "utf8");

  it("existen y no están retirados", () => {
    const { inexistentes, retirados: citadosRetirados } = citasMalas(metricas, existentes, retirados);
    const malos = [...inexistentes.map((n) => `${n} no existe`), ...citadosRetirados.map((n) => `${n} está retirado`)]
      .filter((m) => !(m.slice(0, 4) in CITAS_POR_ARREGLAR));
    expect(malos).toEqual([]);
    expect(Object.keys(CITAS_POR_ARREGLAR).length).toBeLessThanOrEqual(TOPE_DE_CITAS_POR_ARREGLAR);
  });

  it("el guardián ve citas de verdad: el diccionario cita ADR y el índice tiene retirados", () => {
    expect(adrCitados(metricas).length).toBeGreaterThan(10);
    expect(retirados.size).toBeGreaterThan(0);
  });

  it("muerde: caza un ADR inexistente y uno retirado, deja pasar uno vigente", () => {
    const e = new Set(["0088", "0007"]);
    const r = new Set(["0007"]);
    expect(citasMalas("ver ADR 0088", e, r)).toEqual({ inexistentes: [], retirados: [] });
    expect(citasMalas("ver ADR 0007 y 0999", e, r)).toEqual({ inexistentes: ["0999"], retirados: ["0007"] });
    expect(adrRetirados("## Vigentes\n| 0001 | x |\n## Retirados el 1\n| 0007 | x |\n")).toEqual(["0007"]);
  });
});

// Atrapa lo del 9-dic: el 0137, el 0141 y el 0142 sin fila, y cuatro ADR reemplazados o retirados listados como vigentes.
describe("el índice de ADR dice la verdad", () => {
  it("cada archivo tiene su fila, y lo que ya no rige está en Retirados", () => {
    const carpeta = join(RAIZ, "docs/adr");
    const archivos = new Map(readdirSync(carpeta).flatMap((f) => {
      const n = f.match(/^(\d{4})-/)?.[1];
      return n ? [[n, readFileSync(join(carpeta, f), "utf8")] as const] : [];
    }));
    expect(archivos.size).toBeGreaterThan(100);
    expect(indiceMalo(readFileSync(join(carpeta, "README.md"), "utf8"), archivos)).toEqual([]);
  });

  it("muerde: sin fila, en la tabla equivocada, sin archivo y repetido", () => {
    const vigente = "- **Estado:** aceptado\n- **Parcialmente reemplazado por ADR 0002**";
    const retirado = "- **Estado:** reemplazado por el ADR 0001";
    const fila = (n: string) => `| [${n}](./${n}-x.md) | x |\n`;
    const bueno = `## Vigentes\n${fila("0001")}## Retirados el 1\n| 0002 | x |\n`;
    const archivos = new Map([["0001", vigente], ["0002", retirado]]);
    expect(indiceMalo(bueno, archivos)).toEqual([]);
    expect(indiceMalo("## Vigentes\n## Retirados el 1\n| 0002 | x |\n", archivos)).toEqual(["0001 sin fila"]);
    expect(indiceMalo(`${fila("0001")}${fila("0002")}`, archivos)).toEqual(["0002 sin fila", "0002 en la tabla equivocada"]);
    expect(indiceMalo(fila("0003") + bueno, archivos)).toEqual(["0003 sin archivo"]);
    expect(indiceMalo(fila("0001") + bueno, archivos)).toEqual(["0001 repetido"]);
  });
});
