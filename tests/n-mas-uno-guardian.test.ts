import { afterAll, describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Ticket 445, contratos "Consultar por conjunto" (438) y "Contar en SQL" (439): **ninguna consulta se hace una vez por
 * elemento, y ningun conteo baja todas las filas.**
 *
 * Bug que atrapa: una consulta dentro de `.map(async ...)` es una ida a la base por elemento. El Hub pasa de un numero
 * fijo de consultas a crecer con la cantidad de programas, y a diez programas satura el pool de conexiones sin lanzar
 * ningun error. Lo mismo con `porPagina: Number.MAX_SAFE_INTEGER`: baja todas las filas solo para contarlas.
 * La solucion es pasar la lista (`inArray`) o agrupar en SQL.
 *
 * Es un test y no una regla de ESLint porque Mani lo pidio asi el 7-dic, aunque `docs/agents/tests.md:58-59` prefiere
 * lint para lo que una regla puede ver. Los guardianes ESLint de este repo pasan por `eslint.config.mjs`; este vive aqui
 * a proposito y no debe moverse sin su decision.
 *
 * Limite: una expresion regular no ve una consulta escondida en una funcion llamada desde el bucle. Este guardian es la
 * alarma temprana; el contrato fuerte es la prueba de 3 contra 6 programas de `tests/consultas-por-pagina.test.ts`.
 *
 * Mismo molde que `tests/vigencia-centralizada.test.ts`: analisis de texto sobre el arbol real y una prueba aparte de
 * que el detector no es trivial (caza lo malo y no marca la solucion con `inArray`).
 */

const RAIZ = fileURLToPath(new URL("../", import.meta.url));

/** `tests/`, `scripts/` y `drizzle/` quedan fuera: el contrato es del codigo de la app. */
const DIRECTORIOS = ["lib", "app", "components"];

const EXTENSIONES = new Set([".ts", ".tsx"]);

/**
 * Excepciones por ruta relativa, cada una con su razon. Una excepcion sin hallazgos hace fallar el test: si el codigo
 * dejo de necesitarla, se borra de aqui para que no quede una puerta abierta.
 */
const EXCEPCIONES: Record<string, string> = {
  "lib/pauta/sincronizar.ts":
    "Cron que recorre las cuentas publicitarias llamando a la API de Meta con el token de cada programa: la iteracion es por la API externa y cada cuenta lee y escribe sus propios objetos entre llamadas.",
  "lib/pauta/cuadre.ts":
    "Cron que recorre las cuentas publicitarias llamando a la API de Meta con el token de cada programa: la iteracion es por la API externa y cada cuenta lee y escribe sus propios objetos entre llamadas.",
};

const CONSULTA_EN_BUCLE = /\b(db|tx)\s*\.\s*(select|selectDistinct|selectDistinctOn|execute|query)\b/;
const TODO_PARA_CONTAR = /\bporPagina\s*:\s*Number\s*\.\s*MAX_SAFE_INTEGER\b/;

/**
 * Reemplaza por espacios los comentarios, las cadenas ('' y "") y el texto plano de los templates, conservando saltos
 * de linea. Del template se conservan el backtick y las expresiones `${...}` (ahi si puede haber una consulta). El
 * texto plano se blanquea porque puede traer parentesis sueltos (`(`) que descuadran el conteo del cuerpo del
 * callback, o `db.select()` escrito como prosa.
 */
function limpiar(fuente: string): string {
  const salida: string[] = [];
  const pila: string[] = [];
  let estado: "codigo" | "linea" | "bloque" | "simple" | "doble" | "template" = "codigo";
  let i = 0;
  const blanco = (c: string) => (c === "\n" ? "\n" : " ");

  while (i < fuente.length) {
    const c = fuente[i];
    const par = fuente.slice(i, i + 2);

    if (estado === "codigo") {
      if (par === "//") { estado = "linea"; salida.push(" ", " "); i += 2; continue; }
      if (par === "/*") { estado = "bloque"; salida.push(" ", " "); i += 2; continue; }
      if (c === "'") { estado = "simple"; salida.push(" "); i += 1; continue; }
      if (c === '"') { estado = "doble"; salida.push(" "); i += 1; continue; }
      if (c === "`") { pila.push("`"); estado = "template"; }
      else if (c === "{") pila.push("{");
      else if (c === "}" && pila.pop() === "${") { estado = "template"; }
      salida.push(c); i += 1; continue;
    }
    if (estado === "linea") {
      if (c === "\n") estado = "codigo";
      salida.push(blanco(c)); i += 1; continue;
    }
    if (estado === "bloque") {
      if (par === "*/") { estado = "codigo"; salida.push(" ", " "); i += 2; continue; }
      salida.push(blanco(c)); i += 1; continue;
    }
    if (estado === "simple" || estado === "doble") {
      if (c === "\\") { salida.push(" ", " "); i += 2; continue; }
      if ((estado === "simple" && c === "'") || (estado === "doble" && c === '"')) estado = "codigo";
      salida.push(blanco(c)); i += 1; continue;
    }
    // template: el texto plano se blanquea; `${` devuelve a codigo.
    if (c === "\\") { salida.push(" ", blanco(fuente[i + 1] ?? "")); i += 2; continue; }
    if (par === "${") { pila.push("${"); estado = "codigo"; salida.push("$", "{"); i += 2; continue; }
    if (c === "`") { pila.pop(); estado = "codigo"; salida.push(c); i += 1; continue; }
    salida.push(blanco(c)); i += 1;
  }
  return salida.join("");
}

/** Indice del `)` que cierra el `(` en `abre`, o -1. */
function cierreDeParentesis(texto: string, abre: number): number {
  let nivel = 0;
  for (let i = abre; i < texto.length; i += 1) {
    if (texto[i] === "(") nivel += 1;
    else if (texto[i] === ")") {
      nivel -= 1;
      if (nivel === 0) return i;
    }
  }
  return -1;
}

/**
 * Hallazgos de una fuente: cada `.map(async ...)` cuyo propio cuerpo (hasta el parentesis que cierra `.map(`) llama a
 * `db.`/`tx.` con un metodo de consulta, y cada `porPagina: Number.MAX_SAFE_INTEGER`. Devuelve `linea: motivo`.
 */
function hallazgosDe(fuente: string): string[] {
  const limpio = limpiar(fuente);
  const lineaDe = (indice: number) => limpio.slice(0, indice).split("\n").length;
  const hallazgos: string[] = [];

  for (const m of limpio.matchAll(/\.\s*map\s*\(\s*(?=async\b)/g)) {
    const abre = m.index + m[0].lastIndexOf("(");
    const cierra = cierreDeParentesis(limpio, abre);
    if (cierra < 0) continue;
    const cuerpo = limpio.slice(abre, cierra + 1);
    const consulta = CONSULTA_EN_BUCLE.exec(cuerpo);
    if (consulta) {
      hallazgos.push(`${lineaDe(abre + consulta.index)}: ${consulta[0].replace(/\s+/g, "")} dentro de .map(async)`);
    }
  }
  for (const m of limpio.matchAll(new RegExp(TODO_PARA_CONTAR, "g"))) {
    hallazgos.push(`${lineaDe(m.index)}: porPagina: Number.MAX_SAFE_INTEGER`);
  }
  return hallazgos.sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
}

function archivosDeCodigo(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const encontrados: string[] = [];
  for (const entrada of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const completo = path.join(dir, entrada.name);
    if (entrada.isDirectory()) encontrados.push(...archivosDeCodigo(completo));
    else if (EXTENSIONES.has(path.extname(entrada.name))) encontrados.push(completo);
  }
  return encontrados;
}

/** Hallazgos por ruta relativa (con `/`), solo de archivos con alguno. */
function hallazgosPorArchivo(raiz: string): Map<string, string[]> {
  const porArchivo = new Map<string, string[]>();
  for (const dir of DIRECTORIOS) {
    for (const archivo of archivosDeCodigo(path.join(raiz, dir))) {
      const ruta = path.relative(raiz, archivo).split(path.sep).join("/");
      const hallazgos = hallazgosDe(fs.readFileSync(archivo, "utf8"));
      if (hallazgos.length > 0) porArchivo.set(ruta, hallazgos);
    }
  }
  return porArchivo;
}

describe("n-mas-uno: consultar por conjunto y contar en SQL (445)", () => {
  it("ninguna consulta va dentro de .map(async) y ningun conteo baja todas las filas, salvo las excepciones", () => {
    const porArchivo = hallazgosPorArchivo(RAIZ);
    const violaciones = [...porArchivo]
      .filter(([ruta]) => !(ruta in EXCEPCIONES))
      .flatMap(([ruta, hs]) => hs.map((h) => `${ruta}:${h}`));
    expect(
      violaciones,
      `Una consulta por elemento hace crecer las consultas del Hub con los programas. Pasa la lista con inArray ` +
        `o agrupa en SQL; cuenta en SQL en vez de bajar todas las filas:\n${violaciones.join("\n")}`,
    ).toEqual([]);
  });

  it("cada excepcion sigue teniendo un hallazgo que justificar", () => {
    const porArchivo = hallazgosPorArchivo(RAIZ);
    const muertas = Object.keys(EXCEPCIONES).filter((ruta) => !porArchivo.has(ruta));
    expect(muertas, `Excepciones sin hallazgos: borralas de EXCEPCIONES:\n${muertas.join("\n")}`).toEqual([]);
  });

  // Mordido en los dos sentidos: caza lo malo y NO marca la solucion con inArray.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "n-mas-uno-"));
  afterAll(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("caza un map async con consulta adentro y no marca la solucion con inArray", () => {
    const dir = path.join(tmp, "lib");
    fs.mkdirSync(dir, { recursive: true });

    const malo = `
      export async function malo(db: Db, ids: string[]) {
        return Promise.all(ids.map(async (id) => db.select().from(deals).where(eq(deals.id, id))));
      }
    `;
    const bueno = `
      // .map(async (id) => db.select()) en prosa no cuenta, ni "db.select()" en una cadena
      export async function bueno(db: Db, ids: string[]) {
        const filas = await db.select().from(deals).where(inArray(deals.id, ids));
        const aviso = "ids.map(async (id) => db.select())";
        return ids.map((id) => filas.filter((fila) => fila.id === id));
      }
    `;
    // Falso positivo del regex del ticket: el map async no consulta, la consulta esta DESPUES y fuera.
    const mapAsyncSinBase = `
      export async function f(db: Db, ids: string[]) {
        const urls = await Promise.all(ids.map(async (id) => fetch(id)));
        const filas = await db.select().from(deals);
        return { urls, filas };
      }
    `;
    const todoParaContar = `export const opciones = { porPagina: Number.MAX_SAFE_INTEGER };`;
    const conteoSql = `export const opciones = { porPagina: 50 };`;

    fs.writeFileSync(path.join(dir, "malo.ts"), malo);
    fs.writeFileSync(path.join(dir, "bueno.ts"), bueno);
    fs.writeFileSync(path.join(dir, "sin-base.ts"), mapAsyncSinBase);
    fs.writeFileSync(path.join(dir, "todo.ts"), todoParaContar);
    fs.writeFileSync(path.join(dir, "conteo.ts"), conteoSql);
    // Un parentesis suelto o un `db.select()` en el texto de un template no cuenta como codigo.
    const malTemplate = [
      "export async function f(db: Db, ids: string[]) {",
      "  return Promise.all(ids.map(async (id) => {",
      "    const etiqueta = `(`;",
      "    return db.select().from(deals).where(eq(deals.id, id));",
      "  }));",
      "}",
    ].join("\n");
    const buenoTemplate = "export const f = (ids: string[]) => ids.map(async (id) => `db.select() de ${id}`);";
    fs.writeFileSync(path.join(dir, "malo-template.ts"), malTemplate);
    fs.writeFileSync(path.join(dir, "bueno-template.ts"), buenoTemplate);

    const hallados = hallazgosPorArchivo(tmp);
    expect([...hallados.keys()].sort()).toEqual(["lib/malo-template.ts", "lib/malo.ts", "lib/todo.ts"]);
    expect(hallados.get("lib/malo.ts")?.[0]).toMatch(/db\.select dentro de \.map\(async\)/);
    expect(hallados.get("lib/todo.ts")?.[0]).toMatch(/porPagina: Number\.MAX_SAFE_INTEGER/);
  });
});
