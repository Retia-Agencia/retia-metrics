/**
 * Datos de la migración 0201 (ticket 333, ADR 0164): el tipo que ya existe recibe su parte del UTM y su clase, y entran
 * los cinco con que arranca media. Es base porque es SQL que solo corre en Postgres sobre la forma vieja, y la base de
 * prueba normal ya trae 0201 aplicada.
 *
 * Bórralo cuando 0201 esté aplicada en producción: una migración ya aplicada no vuelve a correr (docs/agents/tests.md).
 */
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, it } from "vitest";

const CARPETA_MIGRACIONES = fileURLToPath(new URL("../drizzle", import.meta.url));

let cliente: PGlite;
let carpetaHasta0200: string;

beforeAll(async () => {
  carpetaHasta0200 = mkdtempSync(join(tmpdir(), "migracion-0201-"));
  cpSync(CARPETA_MIGRACIONES, carpetaHasta0200, { recursive: true });
  const rutaJournal = join(carpetaHasta0200, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(rutaJournal, "utf8")) as { entries: { idx: number }[] };
  journal.entries = journal.entries.filter((entrada) => entrada.idx < 201);
  writeFileSync(rutaJournal, JSON.stringify(journal));

  cliente = new PGlite({ extensions: { btree_gist } });
  await migrate(drizzle(cliente), { migrationsFolder: carpetaHasta0200 });
  await cliente.exec(`INSERT INTO tipos_pieza (nombre) VALUES ('Reel');`);
});

afterAll(async () => {
  await cliente?.close();
  if (carpetaHasta0200) rmSync(carpetaHasta0200, { recursive: true, force: true });
});

it("el tipo viejo conserva su parte del UTM y los cinco iniciales entran con su clase", async () => {
  // Falla si el NOT NULL llega antes que los datos (la migración se cae en producción) o si un tipo que se diseña o que
  // sube el creador entra como «se edita» y le suma trabajo a los editores.
  await cliente.transaction(async (tx) => {
    const sentencias = readFileSync(join(CARPETA_MIGRACIONES, "0201_piso_comun_media_333.sql"), "utf8");
    for (const sentencia of sentencias.split("--> statement-breakpoint")) await tx.exec(sentencia);
  });
  const { rows } = await cliente.query("SELECT parte_utm, clase FROM tipos_pieza ORDER BY parte_utm");
  expect(rows).toEqual([
    { parte_utm: "carrusel", clase: "se_disena" },
    { parte_utm: "carrusel_propio", clase: "la_sube_el_creador" },
    { parte_utm: "reel", clase: "se_edita" },
    { parte_utm: "reel_organico", clase: "se_edita" },
    { parte_utm: "reel_propio", clase: "la_sube_el_creador" },
    { parte_utm: "reel_venta", clase: "se_edita" },
  ]);
});
