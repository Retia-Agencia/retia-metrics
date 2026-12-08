/**
 * Guarda de la migración 0176 (ticket 525 fase 5, ADR 0151): antes de borrar `cohorts.meta_cupos` y
 * `cohorts.fecha_inicio_clases`, se cae si un ciclo sin ningún SKU declara alguna de las dos (el dato se perdería). Es
 * base porque la guarda es un bloque DO que solo corre en Postgres, sobre una base migrada hasta 0175 con la forma vieja
 * (la base de prueba normal ya trae 0176 aplicada y esas columnas no existen).
 *
 * Bórralo cuando 0176 esté aplicada en producción: una migración ya aplicada no vuelve a correr (docs/agents/tests.md).
 */
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const CARPETA_MIGRACIONES = fileURLToPath(new URL("../drizzle", import.meta.url));
const IDX_0176 = 176;
const SENTENCIAS_0176 = readFileSync(join(CARPETA_MIGRACIONES, "0176_ciclo_sin_meta_ni_clases_525.sql"), "utf8")
  .split("--> statement-breakpoint");

let cliente: PGlite;
let carpetaHasta0175: string;

/** Igual que el migrador de drizzle: cada sentencia por separado y todas en una transacción. */
async function aplicar0176(tx: Pick<PGlite, "exec">) {
  for (const sentencia of SENTENCIAS_0176) await tx.exec(sentencia);
}

beforeAll(async () => {
  carpetaHasta0175 = mkdtempSync(join(tmpdir(), "migracion-0176-"));
  cpSync(CARPETA_MIGRACIONES, carpetaHasta0175, { recursive: true });
  const rutaJournal = join(carpetaHasta0175, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(rutaJournal, "utf8")) as { entries: { idx: number }[] };
  journal.entries = journal.entries.filter((entrada) => entrada.idx < IDX_0176);
  writeFileSync(rutaJournal, JSON.stringify(journal));

  cliente = new PGlite({ extensions: { btree_gist } });
  await migrate(drizzle(cliente), { migrationsFolder: carpetaHasta0175 });

  // C3 tiene su SKU con cupo; su espejo puede estar desfasado (meta 999) sin que importe: el dato ya vive en el SKU.
  await cliente.exec(`
    INSERT INTO programs (slug, nombre) VALUES ('comunicarte', 'Comunicarte');
    INSERT INTO cohorts (program_id, codigo, meta_cupos, fecha_inicio_clases)
    SELECT id, 'C3', 999, '2026-12-01' FROM programs;
    INSERT INTO skus (program_id, cohort_id, nombre, slug, codigo, precio_lista_usd, cuenta_como_cupo, meta_cupos)
    SELECT program_id, id, 'Programa virtual', 'programa-virtual', 'comunicarte_programa_virtual_c3', 797, true, 50 FROM cohorts;
  `);
});

afterAll(async () => {
  await cliente?.close();
  if (carpetaHasta0175) rmSync(carpetaHasta0175, { recursive: true, force: true });
});

describe("migración 0176: la guarda no deja perder la meta ni el inicio de clases de un ciclo sin SKUs", () => {
  it("se cae entera si un ciclo sin ningún SKU declara meta o inicio de clases", async () => {
    // Falla si alguien quita la guarda o invierte su condición: el DROP borraría la única copia de esa meta.
    await expect(cliente.transaction(async (tx) => {
      await tx.exec(`
        INSERT INTO cohorts (program_id, codigo, meta_cupos, fecha_inicio_clases) SELECT id, 'C4', 30, NULL FROM programs;
      `);
      await aplicar0176(tx);
    })).rejects.toThrow("ciclos sin ningun SKU");
  });

  it("pasa con ciclos sin SKUs vacíos y con el espejo desfasado de un ciclo que sí tiene SKUs", async () => {
    // Falla si la guarda compara la meta del ciclo con la de sus SKUs: tras el deploy nadie escribe el espejo y se
    // desfasa a propósito, así que la migración se caería sin razón.
    await cliente.transaction(async (tx) => {
      await tx.exec(`
        INSERT INTO cohorts (program_id, codigo, meta_cupos, fecha_inicio_clases) SELECT id, 'C5', 0, NULL FROM programs;
      `);
      await aplicar0176(tx);
    });
    const { rows } = await cliente.query<{ column_name: string }>(`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'cohorts' AND column_name IN ('meta_cupos', 'meta_leads_dia', 'fecha_inicio_clases')
    `);
    expect(rows).toEqual([]);
  });
});
