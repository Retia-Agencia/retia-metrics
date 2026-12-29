import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { archivos, sinComentarios } from "./helpers/codigo-fuente";

/**
 * ADR 0165: la comisión se calcula en `lib/comision/regla.ts` y se lee en `lib/queries/comision.ts`. Una segunda copia de la
 * cuenta no lanza ningún error: dos pantallas empiezan a mostrar comisiones distintas del mismo closer.
 */
const RAIZ = process.cwd();

/** La tabla, por su nombre de Drizzle o de SQL. El esquema la declara y el diccionario la clasifica; ninguno la lee. */
const TABLA = /(?<![\w$])reglasComision(?![\w$])|\b(from|join|into|update)\s+"?reglas_comision\b/i;
const DUENOS_DE_LA_TABLA = [
  "lib/comision/fijar-regla.ts", "lib/comision/regla-para-accion.ts", "lib/crm/columnas.ts", "lib/db/schema.ts", "lib/queries/comision.ts",
];

/** Usar el % como factor, en cualquiera de los dos lados: `x * porcentaje`, `regla.porcentaje / 100`. */
const CUENTA = /[*/]\s*(Number\()?[\w$.?!]*\b(porcentaje|comisionPorcentaje|porcentajeDeComision)\b|\b(porcentaje|comisionPorcentaje|porcentajeDeComision)\b[)!]*\s*[*/]\s*[\w(]/;

const fuentes = ["lib", "app", "components", "scripts"].flatMap((carpeta) => archivos(path.join(RAIZ, carpeta))).map((archivo) => ({
  ruta: path.relative(RAIZ, archivo).split(path.sep).join("/"),
  texto: sinComentarios(fs.readFileSync(archivo, "utf8")),
}));
const conPatron = (patron: RegExp) => fuentes.filter(({ texto }) => patron.test(texto)).map(({ ruta }) => ruta).sort();

describe("guardián: la comisión tiene una sola cuenta y un solo lector", () => {
  it("nadie más toca `reglas_comision`", () => {
    expect(conPatron(TABLA)).toEqual(DUENOS_DE_LA_TABLA);
  });

  it("nadie más multiplica por el porcentaje", () => {
    expect(conPatron(CUENTA)).toEqual(["lib/comision/regla.ts"]);
  });

  it("muerde", () => {
    for (const copia of ["recaudado * regla.porcentaje", "monto * Number(fila.porcentaje) / 100", "(regla.porcentaje! / 100) * monto"]) {
      expect(copia).toMatch(CUENTA);
    }
    expect("db.select().from(reglasComision)").toMatch(TABLA);
    expect("sql`select * from reglas_comision`").toMatch(TABLA);
  });
});
