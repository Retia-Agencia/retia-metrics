import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { changeLog, cohorts, objetivos, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { leadsDelRango } from "@/lib/queries/dashboard";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

/**
 * Ticket 378: el panel «Configuración» de Hoy y la sección de objetivos del ciclo guardan por las acciones de siempre
 * (`guardarObjetivoAccion`/`quitarObjetivoAccion`, `editarProgramaAccion` y, para las notas del ciclo,
 * `editarCohorteAccion`). Desde la fase 4a del ticket 525 ninguno escribe la ventana ni las metas del ciclo: son de cada
 * SKU y la meta de leads es del programa (ADR 0151). Cada campo deja su `change_log`, y una petición forjada sin
 * administración responde error sin mover la base.
 */

const auth = vi.fn();
vi.mock("@/lib/auth", () => ({ auth }));
let db: Db;
vi.mock("@/lib/db", () => ({ get db() { return db; } }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let gerenteId: string;
let programId: string;
let cohortId: string;

const sesion = (rol: string, id: string) => ({ user: { id, email: `${rol}@retia.test`, rol, closerId: null, alcanceLimitado: false } });

beforeAll(async () => { ({ db, cerrar, vaciar } = await crearBaseReutilizable()); });
afterAll(async () => { await cerrar(); });

beforeEach(async () => {
  await vaciar();
  auth.mockReset();
  const [g] = await db.insert(users).values({ email: "gerente@retia.test", rol: "gerente", nombre: "G" }).returning();
  gerenteId = g.id;
  const [p] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "hoy-a", nombre: "Hoy A" }).returning();
  programId = p.id;
  const [c] = await db.insert(cohorts).values({
    programId, codigo: "C1", metaCupos: 50, metaLeadsDia: null,
    fechaInicioClases: "2026-11-20", fechaInicioVentas: "2026-10-01", fechaCierreVentas: "2026-11-06", }).returning();
  cohortId = c.id;
});

const objetivoDelPanel = (extra: Record<string, unknown> = {}) => ({
  cohortId, area: null, metrica: "conversion_agenda_venta" as const, meta: "25", aceptable: null, ...extra,
});
const rastro = (campo: string) => db.select().from(changeLog).where(and(eq(changeLog.tabla, "cohorts"), eq(changeLog.campo, campo)));

describe("378: guardar los supuestos de Hoy", () => {
  // Falla si las notas del ciclo dejan de guardarse con rastro o si vaciarlas guarda "" en vez de quitarlas.
  it("las notas del ciclo se guardan con rastro y vaciarlas las quita", async () => {
    auth.mockResolvedValue(sesion("gerente", gerenteId));
    const { editarCohorteAccion } = await import("@/app/(app)/p/[programa]/programa/acciones-programa");
    expect(await editarCohorteAccion("hoy-a", cohortId, { notas: "Cierre con webinar" })).toEqual({ ok: true });
    expect(await editarCohorteAccion("hoy-a", cohortId, { notas: "" })).toEqual({ ok: true });
    const [c] = await db.select().from(cohorts).where(eq(cohorts.id, cohortId));
    expect(c.notas).toBeNull();
    const filas = await rastro("notas");
    expect(filas).toHaveLength(2);
    expect(filas).toEqual(expect.arrayContaining([
      expect.objectContaining({ valorAnterior: null, valorNuevo: "Cierre con webinar", userId: gerenteId }),
      expect.objectContaining({ valorAnterior: "Cierre con webinar", valorNuevo: null, userId: gerenteId }),
    ]));
  });

  // Falla si el Hub deja de leer la meta de leads del programa (fase 2b) o si, al vaciarla en la pestaña Programa
  // (fase 4a), muestra 0 o la meta vieja en vez de «—». El ciclo ya no la escribe: un 80 viejo en su espejo no cuenta.
  it("vaciar la meta de leads en el programa deja el Hub en «—», y fijarla lo devuelve", async () => {
    auth.mockResolvedValue(sesion("gerente", gerenteId));
    const { editarProgramaAccion } = await import("@/app/(app)/p/[programa]/programa/acciones-programa");
    await db.update(cohorts).set({ metaLeadsDia: 80 }).where(eq(cohorts.id, cohortId));
    const [p] = await db.select().from(programs).where(eq(programs.id, programId));
    const entrada = { nombre: p.nombre, slug: p.slug, webUrl: "", calendlyUrl: "" };
    const hub = () => leadsDelRango({ programId, rango: { desde: "2026-10-05", hasta: "2026-10-09" } }, db);

    expect(await editarProgramaAccion(programId, { ...entrada, metaLeadsDia: "" })).toEqual({ ok: true });
    expect(await hub()).toMatchObject({ metaLeadsDia: null, metaDelRango: null, cumplimiento: null });

    expect(await editarProgramaAccion(programId, { ...entrada, metaLeadsDia: "50" })).toEqual({ ok: true });
    expect((await hub()).metaLeadsDia).toBe(50);
  });

  it("el objetivo se crea, se edita y se quita (vacío en el panel), siempre con rastro", async () => {
    auth.mockResolvedValue(sesion("gerente", gerenteId));
    const { guardarObjetivoAccion, quitarObjetivoAccion } = await import("@/app/(app)/p/[programa]/programa/acciones-objetivos");
    expect(await guardarObjetivoAccion(objetivoDelPanel())).toEqual({ ok: true });
    const [creado] = await db.select().from(objetivos).where(eq(objetivos.cohortId, cohortId));
    expect(await guardarObjetivoAccion(objetivoDelPanel({ id: creado.id, meta: "30" }))).toEqual({ ok: true });
    expect(Number((await db.select().from(objetivos).where(eq(objetivos.id, creado.id)))[0].meta)).toBe(30);
    expect(await quitarObjetivoAccion(creado.id)).toEqual({ ok: true });
    expect(await db.select().from(objetivos).where(eq(objetivos.cohortId, cohortId))).toHaveLength(0);
    expect((await db.select().from(changeLog).where(eq(changeLog.registroId, creado.id))).length).toBeGreaterThanOrEqual(3);
  });
});

describe("378: una petición forjada sin administración no mueve nada", () => {
  it.each(["closer", "paid_trafficker", "customer_success"])("%s es rechazado en cohorte, objetivo y programa", async (rol) => {
    auth.mockResolvedValue(sesion(rol, "u-forjado"));
    const { editarCohorteAccion, editarProgramaAccion } = await import("@/app/(app)/p/[programa]/programa/acciones-programa");
    const { guardarObjetivoAccion } = await import("@/app/(app)/p/[programa]/programa/acciones-objetivos");
    const [p] = await db.select().from(programs).where(eq(programs.id, programId));

    expect((await editarCohorteAccion("hoy-a", cohortId, { notas: "forjada" })).ok).toBe(false);
    expect((await guardarObjetivoAccion(objetivoDelPanel({ metrica: "conversion_agenda_venta", meta: "99" }))).ok).toBe(false);
    expect((await editarProgramaAccion(programId, {
      nombre: p.nombre, slug: p.slug, webUrl: "", calendlyUrl: "", muestraMinimaConversion: 99,
    })).ok).toBe(false);

    const [c] = await db.select().from(cohorts).where(eq(cohorts.id, cohortId));
    expect(c.notas).toBeNull();
    expect(await db.select().from(objetivos).where(eq(objetivos.cohortId, cohortId))).toHaveLength(0);
    expect((await db.select().from(programs).where(eq(programs.id, programId)))[0].muestraMinimaConversion).toBe(p.muestraMinimaConversion);
  });
});

describe("378: la meta de leads del día y de la semana sale de UNA función (N1)", () => {
  it("los datos de Objetivos la toman con metaDeLeads y las tarjetas no leen metaLeadsDia por su cuenta", async () => {
    const { readFileSync } = await import("node:fs");
    expect(readFileSync("lib/queries/objetivos.ts", "utf8")).toContain("metaDeLeads(");
    for (const archivo of ["components/dashboard/objetivos.tsx", "lib/hub-programa/cifras-del-programa.ts"]) {
      expect(readFileSync(archivo, "utf8"), archivo).not.toMatch(/\.metaLeadsDia/);
    }
  });

  // Bug que caza: las tarjetas «Hoy > Leads» y «La semana > Leads» leían la meta de la cohorte activa. Sin cohorte
  // vendiendo hoy decían «Sin objetivo de leads por día» aunque el programa tuviera 40 (ADR 0151 punto 5, 525).
  it("sin cohorte vendiendo hoy, con el programa en 40, Objetivos da 40 por día y 40 × hábiles en la semana", async () => {
    const { armarDatosDeObjetivos, rangoDeLaSemana } = await import("@/lib/queries/objetivos");
    const { cifrasDeObjetivosDelPrograma } = await import("@/lib/hub-programa/cifras-del-programa");
    await db.update(programs).set({ metaLeadsDia: 40 }).where(eq(programs.id, programId));
    // Jueves 10-dic: C1 cerró ventas el 6-nov y no hay otra cohorte vendiendo.
    const hoy = "2026-12-10";
    const objetivos = await armarDatosDeObjetivos({ programId, hoy }, db);
    expect(objetivos.proyeccion.cohorte).toBeNull();
    expect(objetivos.semana.total).toBe(5);

    const cifras = cifrasDeObjetivosDelPrograma({ objetivos, programa: "Hoy A", lunes: rangoDeLaSemana(hoy).desde });
    expect(cifras.leads.linea).toMatchObject({ antes: "Objetivo de leads: ", cifra: "40 por día" });
    expect(cifras.semana.leads.deMeta).toBe("de 200");

    // El panel de Configuración también la muestra sin cohorte activa: viaja con el programa, no con la cohorte.
    const { leerConfiguracionDeHoy } = await import("@/lib/queries/configuracion-de-hoy");
    const configuracion = await leerConfiguracionDeHoy(programId, db);
    expect(configuracion?.cohorte).toBeNull();
    expect(configuracion?.programa.metaLeadsDia).toBe(40);
  });
});
