import "./load-env";
import { eq, and } from "drizzle-orm";
import { db } from "../lib/db";
import { programs, sources } from "../lib/db/schema";
import { MAPEO_FORMULARIO } from "../lib/sheets/mapeo";

/**
 * Siembra programas y fuentes con los datos reales (los ciclos nacen con su primer SKU, ver abajo).
 * Idempotente: correrlo dos veces no duplica nada.
 *
 * SOLO ES LA SEMILLA INICIAL (ADR 0012, ticket 014). El dia a dia —crear un
 * programa, editar sus URLs, abrir o cerrar una cohorte, cambiar la meta o la TRM—
 * se hace desde la tab Programa sin tocar codigo ni correr este script. Este
 * archivo existe para arrancar una base vacia (local, `dev` o produccion la primera
 * vez), no para administrar el catalogo despues.
 *
 * Los programas nacen INACTIVOS (migracion 0031, ADR 0057): se activan desde
 * la tab Programa cuando tengan token de Calendly y fuente principal (ADR 0068).
 */

/**
 * Los IDs de las hojas van por variable de entorno, no escritos aca.
 *
 * No son credenciales —quien tenga el ID sigue necesitando permiso de Google— pero
 * son la direccion exacta de las dos BBDD con todos los leads, y el permiso de una
 * hoja es una casilla que alguien puede cambiar a "cualquiera con el enlace" sin
 * enterarse de que el enlace ya esta publicado en un repo.
 */
function idDeHoja(variable: string): string {
  const v = process.env[variable];
  if (!v) {
    throw new Error(
      `Falta ${variable} en .env.local. Los IDs de las hojas ya no estan en el codigo: ` +
        `copialos de la URL de cada Google Sheet (la parte entre /d/ y /edit).`,
    );
  }
  return v;
}

const SHEET_COMUNICARTE = idDeHoja("SHEET_ID_COMUNICARTE");
const SHEET_TACTICAL = idDeHoja("SHEET_ID_TACTICAL");

async function main() {
  // ── Programas ───────────────────────────────────────────────
  const defsProgramas = [
    {
      slug: "comunicarte",
      nombre: "Comunicarte",
    },
    {
      slug: "tactical-investor",
      nombre: "Tactical Investor",
    },
  ];

  const idPrograma: Record<string, string> = {};
  for (const d of defsProgramas) {
    const [existe] = await db.select().from(programs).where(eq(programs.slug, d.slug)).limit(1);
    if (existe) {
      await db.update(programs).set(d).where(eq(programs.id, existe.id));
      idPrograma[d.slug] = existe.id;
      console.log(`  = programa ${d.slug}`);
    } else {
      const [nuevo] = await db.insert(programs).values(d).returning();
      idPrograma[d.slug] = nuevo.id;
      console.log(`  + programa ${d.slug}`);
    }
  }

  // ── Ciclos: no se siembran ─────────────────────────────────────
  // Un ciclo nace con su primer SKU en `crearSku` (ADR 0139, 0151): el SKU trae la ventana, la meta y el inicio de clases,
  // y el ciclo solo guarda el periodo que deriva de ellos. Sembrar filas de `cohorts` sin SKU dejaba ciclos que ninguna
  // puerta de la app crea. Tampoco se siembran por `crearSku`: los ciclos de aquí eran históricos y cerrados (C1 sin
  // inicio de ventas, que el esquema del SKU con cupo rechaza), y su precio y su comisión habría que inventarlos. Un
  // entorno nuevo crea su primer SKU desde la pestaña Programa.

  // ── Fuentes ─────────────────────────────────────────────────
  // Una fuente es el INTAKE DE LEADS del programa y nada mas (ADR 0039). Las filas
  // de llamadas, ventas y pauta se fueron con la columna `destino`: en el modelo v2
  // esos hechos NACEN en el CRM (ADR 0037) y no entran de una hoja.
  //
  // ⚠️ `Formulario anterior` nace INACTIVA. No es un detalle de siembra: el indice
  // `sources_una_activa_por_programa_idx` deja UNA sola fuente activa por programa,
  // asi que sembrarla activa haria fallar el seed. Se conserva como fila porque la
  // etapa 7 recupera sus 55 personas con sus envios, y esos `submissions.source_id`
  // necesitan apuntar a algo que diga la verdad.
  const defsFuentes = [
    // Comunicarte
    { programa: "comunicarte", nombre: "Formulario actual", sheetId: SHEET_COMUNICARTE, tab: "New form", orden: 2, activo: true, mapeoColumnas: MAPEO_FORMULARIO },
    { programa: "comunicarte", nombre: "Formulario anterior", sheetId: SHEET_COMUNICARTE, tab: "Forms viejo", orden: 1, activo: false, mapeoColumnas: MAPEO_FORMULARIO },

    // Tactical Investor
    { programa: "tactical-investor", nombre: "Formulario", sheetId: SHEET_TACTICAL, tab: "De Cero a Tactical Investor", orden: 1, activo: true, mapeoColumnas: MAPEO_FORMULARIO },
  ];

  for (const { programa, ...d } of defsFuentes) {
    const programId = idPrograma[programa];
    const [existe] = await db
      .select().from(sources)
      .where(and(eq(sources.programId, programId), eq(sources.tab, d.tab!))).limit(1);
    if (existe) {
      await db.update(sources).set({ ...d, programId }).where(eq(sources.id, existe.id));
      console.log(`  = fuente ${programa} / ${d.tab}${d.activo ? "" : "  (inactiva)"}`);
    } else {
      await db.insert(sources).values({ ...d, programId });
      console.log(`  + fuente ${programa} / ${d.tab}${d.activo ? "" : "  (inactiva)"}`);
    }
  }

  console.log("\nSiembra completa.\n");
}

main().then(() => process.exit(0)).catch((e) => { console.error("Fallo:", e); process.exit(1); });
