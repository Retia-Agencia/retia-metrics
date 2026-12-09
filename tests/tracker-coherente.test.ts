import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import path from "node:path";

/**
 * N9 del ADR 0115: terminado es con evidencia. `docs/tasks/` tiene solo tickets abiertos y su README lista exactamente esos;
 * los cerrados viven en `docs/_archivo/tasks/`, y un `done` no tiene casillas `[ ]` en su "Done cuando". Atrapa lo del 30-oct:
 * un ticket `done` con sus cinco casillas vacías, y tickets cuyo estado decía una cosa en el tracker y otra en su archivo.
 */
const ABIERTOS = fileURLToPath(new URL("../docs/tasks/", import.meta.url));
const ARCHIVADOS = fileURLToPath(new URL("../docs/_archivo/tasks/", import.meta.url));

const ESTADOS = ["todo", "en curso", "en main", "done", "bloqueado", "reemplazado", "descartado", "por grill", "idea"] as const;
type Estado = (typeof ESTADOS)[number];
const CERRADOS: readonly Estado[] = ["done", "reemplazado", "descartado"];

/** Lo que el archivo escribe distinto para el mismo estado; nada más se traduce. */
const SINONIMOS: Record<string, Estado> = {
  in_progress: "en curso",
  "in-progress": "en curso",
  doing: "en curso",
  "por-grill": "por grill",
};

/**
 * 30-oct: tickets cerrados ANTES de la N9 con casillas vacías en su "Done cuando" (la costumbre era marcar el
 * tracker y no el archivo). Lista congelada: no crece; si uno se arregla y sobra aquí, el test falla.
 */
const CERRADOS_ANTES_DE_N9_SIN_CASILLAS = new Set([
  "007", "016", "036", "037", "038", "039", "040", "041", "043", "044", "045", "046", "047", "048",
  "049", "050", "051", "061", "062", "065", "066", "068", "069", "070", "071", "072", "074", "076",
  "077", "079", "086", "088", "092", "094", "098", "103", "108", "110", "112", "113", "117", "119",
  "122", "133", "169", "207", "209", "210", "211", "215", "216", "217", "218", "219", "220", "221",
  "222", "223", "225", "226", "227", "228", "229", "230", "231", "234", "235", "238", "239", "240",
  "241", "244", "245", "246", "255", "259", "260", "264", "265", "269", "310",
]);

export interface Ticket {
  archivo: string;
  texto: string;
}

/** Los archivos que enlazan las filas `| 082 | [Título](./082-x.md) |` del README. */
export function archivosDelTracker(texto: string): string[] {
  return texto.split("\n").flatMap((linea) => /^\|\s*\d{3}\s*\|\s*\[.*\]\(\.\/([^)]+\.md)\)/.exec(linea)?.[1] ?? []);
}

export function normalizarStatus(status: string): string {
  const limpio = status.replace(/#.*$/, "").trim().toLowerCase();
  return SINONIMOS[limpio] ?? limpio;
}

export function statusDelArchivo(texto: string): string | null {
  const m = /^status:\s*(.*)$/m.exec(texto);
  return m ? normalizarStatus(m[1]) : null;
}

/** Las casillas vacías de la sección "Done cuando", hasta el siguiente encabezado. */
export function casillasVaciasDelDoneCuando(texto: string): number {
  let dentro = false;
  let vacias = 0;
  for (const linea of texto.split("\n")) {
    if (/^#{1,6}\s/.test(linea)) {
      dentro = /done cuando/i.test(linea);
      continue;
    }
    if (dentro && /^\s*[-*]\s+\[ \]/.test(linea)) vacias++;
  }
  return vacias;
}

/** Lo que está mal en la carpeta de abiertos: estado cerrado o desconocido, o README y carpeta distintos. */
export function desajustesDeAbiertos(tracker: string, tickets: readonly Ticket[]): string[] {
  const filas = archivosDelTracker(tracker);
  const archivos = new Set(tickets.map((t) => t.archivo));
  return [
    ...tickets.flatMap(({ archivo, texto }) => {
      const status = statusDelArchivo(texto);
      if (!ESTADOS.some((estado) => estado === status)) return [`${archivo}: status "${status}" no existe`];
      return CERRADOS.some((estado) => estado === status) ? [`${archivo}: "${status}" va en docs/_archivo/tasks/`] : [];
    }),
    ...[...archivos].filter((a) => !filas.includes(a)).map((a) => `${a}: sin fila en el README`),
    ...filas.filter((a) => !archivos.has(a)).map((a) => `${a}: fila sin archivo`),
    ...filas.filter((a, i) => filas.indexOf(a) !== i).map((a) => `${a}: fila repetida`),
  ];
}

/** Lo que está mal en un ticket archivado: sigue abierto, o es `done` sin evidencia. */
export function desajustesDeArchivado({ archivo, texto }: Ticket): string[] {
  const status = statusDelArchivo(texto);
  if (!CERRADOS.some((estado) => estado === status)) return [`${archivo}: "${status}" no está cerrado`];
  const vacias = status === "done" ? casillasVaciasDelDoneCuando(texto) : 0;
  return vacias > 0 ? [`${archivo}: ${vacias} casillas vacías`] : [];
}

const ARCHIVO_DONE = "---\nstatus: done\n---\n# X\n## Done cuando\n- [x] uno\n- [x] dos\n## Después\n- [ ] no cuenta\n";

describe("tracker coherente: las reglas (mordidas en los dos sentidos)", () => {
  const fila = "| # | Ticket |\n|---|---|\n| 999 | [X [con corchetes]](./999-x.md) |\n";
  const abierto = (status: string): Ticket => ({ archivo: "999-x.md", texto: `status: ${status}\n## Done cuando\n- [ ] falta\n` });

  it("un ticket abierto con su fila pasa, aunque tenga casillas vacías y razón al lado del estado", () => {
    expect(desajustesDeAbiertos(fila, [abierto("en main  # falta el p95")])).toEqual([]);
    expect(desajustesDeAbiertos(fila, [abierto("in_progress")])).toEqual([]);
  });

  it("un cerrado o un estado inventado en la carpeta de abiertos falla", () => {
    expect(desajustesDeAbiertos(fila, [abierto("done")])).toEqual(['999-x.md: "done" va en docs/_archivo/tasks/']);
    expect(desajustesDeAbiertos(fila, [abierto("casi")])).toEqual(['999-x.md: status "casi" no existe']);
  });

  it("README y carpeta distintos fallan en los dos sentidos, y una fila repetida también", () => {
    expect(desajustesDeAbiertos("", [abierto("todo")])).toEqual(["999-x.md: sin fila en el README"]);
    expect(desajustesDeAbiertos(fila, [])).toEqual(["999-x.md: fila sin archivo"]);
    expect(desajustesDeAbiertos(fila + fila, [abierto("todo")])).toEqual(["999-x.md: fila repetida"]);
  });

  it("un archivado sigue cerrado y con evidencia; fuera de su Done cuando las casillas no cuentan", () => {
    const archivado = (texto: string) => desajustesDeArchivado({ archivo: "999-x.md", texto });
    expect(archivado(ARCHIVO_DONE)).toEqual([]);
    expect(archivado("status: descartado\n## Done cuando\n- [ ] ya no\n")).toEqual([]);
    expect(archivado("status: en main\n")).toEqual(['999-x.md: "en main" no está cerrado']);
    expect(archivado(ARCHIVO_DONE.replace("- [x] dos", "- [ ] dos"))).toEqual(["999-x.md: 1 casillas vacías"]);
  });
});

describe("tracker coherente: docs/tasks y docs/_archivo/tasks (N9)", () => {
  // Los briefs de Codex del 142 y el 151 son anexos, no tickets.
  const leer = (carpeta: string): Ticket[] => fs.readdirSync(carpeta)
    .filter((archivo) => archivo.endsWith(".md") && archivo !== "README.md" && !archivo.includes("-brief-codex"))
    .map((archivo) => ({ archivo, texto: fs.readFileSync(path.join(carpeta, archivo), "utf8") }));
  const archivados = leer(ARCHIVADOS);
  const malos = archivados.flatMap((ticket) => desajustesDeArchivado(ticket));
  const conCasillas = new Set(malos.filter((m) => m.endsWith("casillas vacías")).map((m) => m.slice(0, 3)));

  it("la carpeta y el README de abiertos dicen lo mismo", () => {
    expect(desajustesDeAbiertos(fs.readFileSync(path.join(ABIERTOS, "README.md"), "utf8"), leer(ABIERTOS))).toEqual([]);
  });

  it("ningún ticket está en las dos carpetas", () => {
    const cerrados = new Set(archivados.map((t) => t.archivo.slice(0, 3)));
    expect(leer(ABIERTOS).filter((t) => cerrados.has(t.archivo.slice(0, 3))).map((t) => t.archivo)).toEqual([]);
  });

  it("todo archivado está cerrado con evidencia, salvo la lista congelada", () => {
    expect(archivados.length).toBeGreaterThan(400);
    expect(malos.filter((m) => !(m.endsWith("casillas vacías") && CERRADOS_ANTES_DE_N9_SIN_CASILLAS.has(m.slice(0, 3))))).toEqual([]);
  });

  it("ninguna excepción sobra", () => {
    expect([...CERRADOS_ANTES_DE_N9_SIN_CASILLAS].filter((id) => !conCasillas.has(id))).toEqual([]);
  });
});
