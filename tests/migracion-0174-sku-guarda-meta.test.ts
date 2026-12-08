/**
 * Backfill de la migración 0174 (ticket 525 fase 2a, ADR 0151): la ventana, el inicio de clases y la meta de cupos
 * del ciclo bajan a sus SKUs, y la meta de leads por día sube al programa. Es base porque el backfill es SQL que solo
 * corre en Postgres, sobre una base migrada hasta 0173 con datos de la forma vieja (la base de prueba normal ya trae
 * 0174 aplicada y no tiene datos viejos que mover).
 *
 * Bórralo cuando 0174 esté aplicada en producción: una migración de datos ya aplicada no vuelve a correr
 * (docs/agents/tests.md).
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
const IDX_0174 = 174;
const SENTENCIAS_0174 = readFileSync(join(CARPETA_MIGRACIONES, "0174_sku_guarda_meta_y_ventana_525.sql"), "utf8")
  .split("--> statement-breakpoint");

let cliente: PGlite;
let carpetaHasta0173: string;

/** Igual que el migrador de drizzle: cada sentencia por separado y todas en una transacción. */
async function aplicar0174(tx: Pick<PGlite, "exec">) {
  for (const sentencia of SENTENCIAS_0174) await tx.exec(sentencia);
}

beforeAll(async () => {
  carpetaHasta0173 = mkdtempSync(join(tmpdir(), "migracion-0174-"));
  cpSync(CARPETA_MIGRACIONES, carpetaHasta0173, { recursive: true });
  const rutaJournal = join(carpetaHasta0173, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(rutaJournal, "utf8")) as { entries: { idx: number }[] };
  journal.entries = journal.entries.filter((entrada) => entrada.idx < IDX_0174);
  writeFileSync(rutaJournal, JSON.stringify(journal));

  cliente = new PGlite({ extensions: { btree_gist } });
  await migrate(drizzle(cliente), { migrationsFolder: carpetaHasta0173 });

  // Forma vieja: la ventana y las metas viven en el ciclo. Comunicarte C2 ya cerró y C3 vende hoy, con su programa
  // virtual (cupo) y su sesión 1:1 (sin cupo). Tactical no tiene ciclos.
  await cliente.exec(`
    INSERT INTO programs (slug, nombre) VALUES ('comunicarte', 'Comunicarte'), ('tactical', 'Tactical');
    INSERT INTO cohorts (program_id, codigo, meta_cupos, meta_leads_dia, fecha_inicio_ventas, fecha_cierre_ventas, fecha_inicio_clases)
    SELECT id, 'C2', 40, 30, current_date - 60, current_date - 30, current_date - 25 FROM programs WHERE slug = 'comunicarte';
    INSERT INTO cohorts (program_id, codigo, meta_cupos, meta_leads_dia, fecha_inicio_ventas, fecha_cierre_ventas, fecha_inicio_clases)
    SELECT id, 'C3', 50, 70, current_date - 5, current_date + 5, current_date + 10 FROM programs WHERE slug = 'comunicarte';
    INSERT INTO skus (program_id, cohort_id, nombre, slug, codigo, precio_lista_usd, cuenta_como_cupo)
    SELECT program_id, id, 'Programa virtual', 'programa-virtual', 'comunicarte_programa_virtual_c3', 797, true FROM cohorts WHERE codigo = 'C3';
    INSERT INTO skus (program_id, cohort_id, nombre, slug, codigo, precio_lista_usd, cuenta_como_cupo)
    SELECT program_id, id, 'Sesion 1:1', 'sesion-1-1', 'comunicarte_sesion_1_1_c3', 300, false FROM cohorts WHERE codigo = 'C3';
  `);
});

afterAll(async () => {
  await cliente?.close();
  if (carpetaHasta0173) rmSync(carpetaHasta0173, { recursive: true, force: true });
});

describe("migración 0174: la meta y la ventana bajan del ciclo a sus SKUs", () => {
  it("se cae entera si un ciclo tiene dos SKUs con cupo", async () => {
    // Falla si alguien quita el DO del paso (a): la meta del ciclo se copiaría completa a los dos SKUs y el espejo
    // del ciclo, que las suma, mediría contra el doble de cupos.
    await expect(cliente.transaction(async (tx) => {
      await tx.exec(`
        INSERT INTO skus (program_id, cohort_id, nombre, slug, codigo, precio_lista_usd, cuenta_como_cupo)
        SELECT program_id, id, 'Presencial', 'presencial', 'comunicarte_presencial_c3', 1500, true FROM cohorts WHERE codigo = 'C3';
      `);
      await aplicar0174(tx);
    })).rejects.toThrow("mas de un SKU con cupo");
  });

  it("se cae entera si hay un enlace de pago activo y vigente", async () => {
    // Falla si alguien quita el DO del paso (a2): el enlace quedaría sin SKU y cada compra que llegara por él caería
    // en revisión (`enlace_sin_sku`) sin que nadie lo hubiera decidido.
    await expect(cliente.transaction(async (tx) => {
      await tx.exec(`
        INSERT INTO plataformas_pago (nombre) VALUES ('Pasarela 0174') ON CONFLICT DO NOTHING;
        INSERT INTO enlaces_pago (program_id, plataforma_id, nombre, monto, url)
        SELECT p.id, pp.id, 'Programa virtual C3', 797, 'https://pago.example.test/c3'
        FROM programs p, plataformas_pago pp
        WHERE p.slug = 'comunicarte' AND lower(pp.nombre) = 'pasarela 0174';
      `);
      await aplicar0174(tx);
    })).rejects.toThrow("enlaces de pago activos y vigentes");
  });

  it("copia la ventana y las clases a todo SKU, la meta solo al SKU con cupo y la meta de leads del ciclo que vende hoy al programa", async () => {
    // Falla si el backfill le da la meta al 1:1 (el espejo sumaría 100 cupos en vez de 50), si un SKU queda sin
    // ventana (sincronizarCiclo dejaría de verla) o si el programa toma la meta de leads de un ciclo que ya cerró.
    await cliente.transaction(async (tx) => aplicar0174(tx));

    const { rows: [c3] } = await cliente.query<{ inicio: string; cierre: string; clases: string }>(`
      SELECT fecha_inicio_ventas::text AS inicio, fecha_cierre_ventas::text AS cierre, fecha_inicio_clases::text AS clases
      FROM cohorts WHERE codigo = 'C3'
    `);
    const { rows: delCiclo } = await cliente.query<{ nombre: string; meta: number | null; inicio: string; cierre: string; clases: string }>(`
      SELECT nombre, meta_cupos AS meta, fecha_inicio_ventas::text AS inicio, fecha_cierre_ventas::text AS cierre,
             fecha_inicio_clases::text AS clases
      FROM skus ORDER BY nombre
    `);
    expect(delCiclo).toEqual([
      { nombre: "Programa virtual", meta: 50, ...c3 },
      { nombre: "Sesion 1:1", meta: null, ...c3 },
    ]);

    const { rows: programas } = await cliente.query<{ slug: string; meta_leads_dia: number }>(
      "SELECT slug, meta_leads_dia FROM programs ORDER BY slug",
    );
    expect(programas).toEqual([
      { slug: "comunicarte", meta_leads_dia: 70 },
      { slug: "tactical", meta_leads_dia: 50 },
    ]);
  });
});
