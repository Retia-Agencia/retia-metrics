import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { changeLog, cohorts, miembrosPrograma, objetivos, programs, users, usuariosProgramasAlcance } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

/**
 * Ticket 014: las server actions de programas (en la tab Programa). Cada accion envuelve la
 * logica pura de `lib/catalogo/{programas,cohortes}` y devuelve un resultado
 * serializable (`{ ok }` | `{ ok:false, error }`), igual que las acciones de
 * catalogos (013) y usuarios (015): una excepcion no viaja al cliente con su tipo.
 *
 * `auth` se mockea para simular la sesion; la base es PGlite en memoria, inyectada
 * en las acciones via un mock de `@/lib/db`. Un closer NUNCA pasa (ADR 0003).
 */

const auth = vi.fn();
vi.mock("@/lib/auth", () => ({ auth }));

let db: Db;
vi.mock("@/lib/db", () => ({
  get db() {
    return db;
  },
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
// El developer pasa por `rolDeVista`, que lee la cookie de vista.
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

let cerrar: () => Promise<void>;

let vaciar: () => Promise<void>;
let gerenteId: string;
let programId: string;
let programaAjenoId: string;
let developerId: string;

const sesionGerente = {
  user: { id: "", email: "gerente@retiagrowth.com", rol: "gerente", closerId: null, alcanceLimitado: false },
};
const sesionGerenteLimitado = {
  user: { ...sesionGerente.user, alcanceLimitado: true },
};
const sesionDeveloper = {
  user: { id: "", email: "developer@retiagrowth.com", rol: "developer", closerId: null, alcanceLimitado: false },
};
const sesionCloser = {
  user: { id: "u-2", email: "closer@retiagrowth.com", rol: "closer", closerId: "andrea" },
};

const UUID = "00000000-0000-0000-0000-000000000000";

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => {
  await vaciar();
  auth.mockReset();
  const [g] = await db
    .insert(users)
    .values({ email: "gerente@retiagrowth.com", rol: "gerente", nombre: "Gerencia" })
    .returning();
  gerenteId = g.id;
  sesionGerente.user.id = gerenteId;
  sesionGerenteLimitado.user.id = gerenteId;
  const [p] = await db
    .insert(programs)
    .values({ ...PROGRAMA_DE_PRUEBA, slug: "programa-a", nombre: "Programa A" })
    .returning();
  programId = p.id;
  const [ajeno] = await db
    .insert(programs)
    .values({ ...PROGRAMA_DE_PRUEBA, slug: "programa-ajeno", nombre: "Programa Ajeno" })
    .returning();
  programaAjenoId = ajeno.id;
  const [developer] = await db
    .insert(users)
    .values({ email: sesionDeveloper.user.email, rol: "developer", nombre: "Developer" })
    .returning();
  developerId = developer.id;
  sesionDeveloper.user.id = developerId;
});

afterAll(async () => {
  await cerrar();
});

async function acciones() {
  return import("@/app/(app)/p/[programa]/programa/acciones-programa");
}

const programaValido = {
  nombre: "Programa Beta",
  slug: "programa-beta",
  webUrl: "",
  calendlyUrl: "",
};

const cohorteValida = {
  programId: "",
  codigo: "C1",
  metaCupos: 30,
  metaLeadsDia: 10,
  fechaInicioClases: "2026-08-11",
  fechaInicioVentas: "2026-08-11",
  fechaCierreVentas: "2026-08-11",
};

const skuValido = (programa = programId, cohorteN = 1) => ({
  programId: programa,
  nombre: "Programa virtual",
  cohorteN,
  precioListaUsd: "797.00",
  comisionPorcentaje: 10,
  cuentaComoCupo: true,
  fechaInicioVentas: "2026-08-11",
  fechaCierreVentas: "2026-08-11",
  metaCupos: 30,
});

describe("acciones de programas — barrera de rol (ADR 0003)", () => {
  it("un closer es rechazado en todas las acciones de programa", async () => {
    auth.mockResolvedValue(sesionCloser);
    const {
      editarProgramaAccion,
      desactivarProgramaAccion,
      activarProgramaDesdeFichaAccion,
      crearProgramaInactivoAccion,
      agregarAlProgramaAccion,
      quitarDelProgramaAccion,
    } = await acciones();

    for (const llamada of [
      () => editarProgramaAccion(UUID, programaValido),
      () => desactivarProgramaAccion(UUID),
      () => activarProgramaDesdeFichaAccion(programId),
      () => crearProgramaInactivoAccion({ nombre: "Forjado", slug: "forjado" }),
      () => agregarAlProgramaAccion({ userId: UUID, programId }),
      () => quitarDelProgramaAccion({ userId: UUID, programId }),
    ]) {
      const res = await llamada();
      expect(res.ok).toBe(false);
    }
    // Los dos programas del beforeEach, ninguno más.
    expect(await db.select().from(programs)).toHaveLength(2);
    expect(await db.select().from(miembrosPrograma)).toHaveLength(0);
  });

  it("un closer es rechazado en todas las acciones de cohorte", async () => {
    auth.mockResolvedValue(sesionCloser);
    const {
      crearSkuAccion,
      editarCohorteAccion,
    } = await acciones();

    for (const llamada of [
      () => crearSkuAccion("programa-a", skuValido()),
      () => editarCohorteAccion("programa-a", UUID, { notas: "forjada" }),
    ]) {
      const res = await llamada();
      expect(res.ok).toBe(false);
    }
  });
});

describe("acciones de programas — el gerente administra", () => {
  beforeEach(() => auth.mockResolvedValue(sesionGerente));

  it("un slug invalido devuelve ok:false con mensaje", async () => {
    const { crearProgramaInactivoAccion } = await acciones();
    const res = await crearProgramaInactivoAccion({ nombre: "Inválido", slug: "Con Mayusculas" });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.length).toBeGreaterThan(0);
  });

  it("crea un programa inactivo sin token ni activacion", async () => {
    const { crearProgramaInactivoAccion } = await acciones();
    const resultado = await crearProgramaInactivoAccion({
      nombre: "Programa incompleto",
      slug: "programa-incompleto",
    });
    expect(resultado).toEqual({ ok: true, slug: "programa-incompleto" });
    const [creado] = await db.select().from(programs).where(eq(programs.slug, "programa-incompleto"));
    expect(creado.activo).toBe(false);
  });

  it("activar desde la ficha rechaza faltantes y deja el programa inactivo", async () => {
    const { activarProgramaDesdeFichaAccion } = await acciones();
    await db
      .update(programs)
      .set({ activo: false })
      .where(eq(programs.id, programId));
    const resultado = await activarProgramaDesdeFichaAccion(programId);
    expect(resultado.ok).toBe(false);
    const [programa] = await db.select().from(programs).where(eq(programs.id, programId));
    expect(programa.activo).toBe(false);
  });

  it("un programa INACTIVO se sigue configurando: la reja de alcance no mira si esta activo (ADR 0094)", async () => {
    const { crearSkuAccion } = await acciones();
    await db.update(programs).set({ activo: false }).where(eq(programs.id, programId));
    const resultado = await crearSkuAccion("programa-a", skuValido());
    expect(resultado).toEqual({ ok: true });
  });

  it("esquemaPrograma acepta diasSinActividad y rechaza cero", async () => {
    const { esquemaPrograma } = await import("@/lib/catalogo/programas");
    expect(esquemaPrograma.parse({ ...programaValido, diasSinActividad: "9" }).diasSinActividad).toBe(9);
    expect(() => esquemaPrograma.parse({ ...programaValido, diasSinActividad: 0 })).toThrow();
  });

  it("la muestra mínima de conversión se valida, persiste y deja rastro", async () => {
    const { esquemaPrograma } = await import("@/lib/catalogo/programas");
    const { editarProgramaAccion } = await acciones();
    expect(esquemaPrograma.parse({ ...programaValido, muestraMinimaConversion: "25" }).muestraMinimaConversion).toBe(25);
    expect(() => esquemaPrograma.parse({ ...programaValido, muestraMinimaConversion: 0 })).toThrow();

    const [actual] = await db.select().from(programs).where(eq(programs.id, programId));
    const entrada = {
      nombre: actual.nombre,
      slug: actual.slug,
      webUrl: actual.webUrl,
      calendlyUrl: actual.calendlyUrl,
      muestraMinimaConversion: 25,
    };
    expect(await editarProgramaAccion(programId, entrada)).toEqual({ ok: true });
    expect((await db.select().from(programs).where(eq(programs.id, programId)))[0].muestraMinimaConversion).toBe(25);
    expect(await db.select().from(changeLog).where(eq(changeLog.campo, "muestraMinimaConversion"))).toMatchObject([
      { tabla: "programs", registroId: programId, valorAnterior: "20", valorNuevo: "25", userId: gerenteId },
    ]);
  });

  it("el objetivo agenda a venta usa la acción existente y una petición sin administración no lo mueve", async () => {
    const { crearSkuAccion } = await acciones();
    expect(await crearSkuAccion("programa-a", skuValido())).toEqual({ ok: true });
    const [cohorte] = await db.select().from(cohorts).where(eq(cohorts.programId, programId));
    const { guardarObjetivoAccion } = await import("@/app/(app)/p/[programa]/programa/acciones-objetivos");
    expect(await guardarObjetivoAccion({
      cohortId: cohorte.id, area: null, metrica: "conversion_agenda_venta", meta: "25", aceptable: null,
    })).toEqual({ ok: true });
    const [creado] = await db.select().from(objetivos).where(eq(objetivos.cohortId, cohorte.id));
    expect(Number(creado.meta)).toBe(25);
    expect((await db.select().from(changeLog).where(eq(changeLog.registroId, creado.id))).length).toBeGreaterThan(0);

    auth.mockResolvedValue(sesionCloser);
    const rechazado = await guardarObjetivoAccion({
      id: creado.id, cohortId: cohorte.id, area: null, metrica: "conversion_agenda_venta", meta: "40", aceptable: null,
    });
    expect(rechazado.ok).toBe(false);
    expect(Number((await db.select().from(objetivos).where(eq(objetivos.id, creado.id)))[0].meta)).toBe(25);
  });

  it("el corte de la escalera (319) se edita por quien administra, con rastro; vacio lo borra y cero se rechaza", async () => {
    const { editarProgramaAccion } = await acciones();
    auth.mockResolvedValue({ user: { ...sesionGerente.user, id: gerenteId } });
    const [actual] = await db.select().from(programs).where(eq(programs.id, programId));
    const entrada = { nombre: actual.nombre, slug: actual.slug, webUrl: "", calendlyUrl: "" };
    const filasDelCorte = () => db.select().from(changeLog).where(eq(changeLog.campo, "cortePagoRapidoDias"));

    expect(await editarProgramaAccion(programId, { ...entrada, cortePagoRapidoDias: "3" })).toEqual({ ok: true });
    expect((await db.select().from(programs).where(eq(programs.id, programId)))[0].cortePagoRapidoDias).toBe(3);
    expect(await filasDelCorte()).toMatchObject([{ valorAnterior: null, valorNuevo: "3", userId: gerenteId, tabla: "programs" }]);

    // Reenviar el mismo valor no escribe rastro; omitir el campo no lo toca.
    await editarProgramaAccion(programId, { ...entrada, cortePagoRapidoDias: "3" });
    await editarProgramaAccion(programId, entrada);
    expect(await filasDelCorte()).toHaveLength(1);
    expect((await db.select().from(programs).where(eq(programs.id, programId)))[0].cortePagoRapidoDias).toBe(3);

    expect(await editarProgramaAccion(programId, { ...entrada, cortePagoRapidoDias: "" })).toEqual({ ok: true });
    expect((await db.select().from(programs).where(eq(programs.id, programId)))[0].cortePagoRapidoDias).toBeNull();
    expect(await filasDelCorte()).toHaveLength(2);

    expect((await editarProgramaAccion(programId, { ...entrada, cortePagoRapidoDias: "0" })).ok).toBe(false);
  });

  // Falla si la meta de leads del programa (ADR 0151 punto 5) la mueve una petición forjada de quien no configura el
  // programa (el servidor es la reja, no el botón), si el gerente no la puede cambiar o quitar, o si el cambio no deja rastro.
  it("la meta de leads por día del programa: solo quien configura la edita, con rastro; vacío la quita", async () => {
    const { editarProgramaAccion } = await acciones();
    const [actual] = await db.select().from(programs).where(eq(programs.id, programId));
    const entrada = { nombre: actual.nombre, slug: actual.slug, webUrl: "", calendlyUrl: "" };
    const meta = async () => (await db.select().from(programs).where(eq(programs.id, programId)))[0].metaLeadsDia;
    const antes = await meta();

    const [paid] = await db.insert(users).values({ email: "paid@retiagrowth.com", rol: "paid_trafficker", nombre: "Paid" }).returning();
    for (const sesion of [sesionCloser, { user: { id: paid.id, email: paid.email, rol: "paid_trafficker", closerId: null, alcanceLimitado: false } }]) {
      auth.mockResolvedValue(sesion);
      expect((await editarProgramaAccion(programId, { ...entrada, metaLeadsDia: "99" })).ok).toBe(false);
    }
    expect(await meta()).toBe(antes);
    expect(await db.select().from(changeLog).where(eq(changeLog.campo, "metaLeadsDia"))).toHaveLength(0);

    auth.mockResolvedValue(sesionGerente);
    expect(await editarProgramaAccion(programId, { ...entrada, metaLeadsDia: "80" })).toEqual({ ok: true });
    expect(await meta()).toBe(80);
    expect(await editarProgramaAccion(programId, { ...entrada, metaLeadsDia: "" })).toEqual({ ok: true });
    expect(await meta()).toBeNull();
    expect((await editarProgramaAccion(programId, { ...entrada, metaLeadsDia: "-3" })).ok).toBe(false);
    const rastro = await db.select().from(changeLog).where(eq(changeLog.campo, "metaLeadsDia"));
    expect(rastro).toHaveLength(2);
    expect(rastro).toEqual(expect.arrayContaining([
      expect.objectContaining({ tabla: "programs", registroId: programId, valorNuevo: "80", userId: gerenteId }),
      expect.objectContaining({ tabla: "programs", registroId: programId, valorAnterior: "80", valorNuevo: null, userId: gerenteId }),
    ]));
  });

});

describe("acciones de Programa respetan el alcance de la fila objetivo (ADR 0094)", () => {
  beforeEach(async () => {
    await db.insert(usuariosProgramasAlcance).values({ userId: gerenteId, programId });
    auth.mockResolvedValue(sesionGerenteLimitado);
  });

  it("un gerente limitado no crea programas", async () => {
    const { crearProgramaInactivoAccion } = await acciones();
    expect((await crearProgramaInactivoAccion({ nombre: "Forjado", slug: "forjado" })).ok).toBe(false);
    expect(await db.select().from(programs).where(eq(programs.slug, "forjado"))).toHaveLength(0);
  });

  it("rechaza programa, cohorte, membresía y plantilla ajenos sin cambiar la base", async () => {
    const [miembro] = await db
      .insert(users)
      .values({ email: "miembro@retiagrowth.com", rol: "closer", nombre: "Miembro" })
      .returning();
    const [membresia] = await db
      .insert(miembrosPrograma)
      .values({ userId: miembro.id, programId: programaAjenoId })
      .returning();
    const [cohorte] = await insertarCiclosDePrueba(db, { ...cohorteValida, programId: programaAjenoId, codigo: "AJENA" });
    const { editarProgramaAccion, editarCohorteAccion, quitarDelProgramaAccion } = await acciones();
    const { editarPlantillaLeadAccion } = await import("@/app/(app)/p/[programa]/programa/acciones-fuentes");

    expect((await editarProgramaAccion(programaAjenoId, { ...programaValido, slug: "programa-ajeno" })).ok).toBe(false);
    expect((await editarCohorteAccion("slug-forjado", cohorte.id, { notas: "forjada" })).ok).toBe(false);
    expect((await quitarDelProgramaAccion({ userId: miembro.id, programId: programaAjenoId })).ok).toBe(false);
    expect((await editarPlantillaLeadAccion(programaAjenoId, { correo: "Email forjado" })).ok).toBe(false);

    const [programa] = await db.select().from(programs).where(eq(programs.id, programaAjenoId));
    const [cohorteDespues] = await db.select().from(cohorts).where(eq(cohorts.id, cohorte.id));
    const [membresiaDespues] = await db.select().from(miembrosPrograma).where(eq(miembrosPrograma.id, membresia.id));
    expect(programa.nombre).toBe("Programa Ajeno");
    expect(programa.plantillaLead).toEqual(PROGRAMA_DE_PRUEBA.plantillaLead);
    expect(cohorteDespues.notas).toBeNull();
    expect(membresiaDespues.activo).toBe(true);
  });

  it("el developer conserva la creación global", async () => {
    auth.mockResolvedValue(sesionDeveloper);
    const { crearProgramaInactivoAccion } = await acciones();
    expect((await crearProgramaInactivoAccion({ nombre: "Dev", slug: "dev" })).ok).toBe(true);
  });
});
