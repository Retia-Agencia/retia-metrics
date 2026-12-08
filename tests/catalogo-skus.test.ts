/** Catálogo de SKUs: rol en servidor (solo gerencia escribe), atomicidad cohorte+SKU y ventana que choca. Es base porque verifica que nada queda escrito a medias. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { changeLog, cohorts, programs, skus, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { codigoDeSku, crearSku, desactivarSku, editarSku, esquemaSku, type EntradaSku } from "@/lib/catalogo/skus";
import { MENSAJE_CRUCE_DE_PERIODOS } from "@/lib/catalogo/ciclo";
import { editarVentanaDeCohorte } from "@/lib/catalogo/cohortes";
import { ErrorDeApp } from "@/lib/errors";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { precioDeReferenciaDelCiclo } from "@/lib/cohortes/precio-de-referencia";

const auth = vi.fn();
vi.mock("@/lib/auth", () => ({ auth }));

let db: Db;
vi.mock("@/lib/db", () => ({
  get db() {
    return db;
  },
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => ({ get: () => null }),
}));
vi.mock("next/server", () => ({ after: vi.fn() }));

let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let actorId: string;
let programId: string;

const entrada = (cambios: Partial<EntradaSku> = {}): EntradaSku => ({
  programId,
  nombre: "Virtual",
  cohorteN: 4,
  precioListaUsd: "797.00",
  comisionPorcentaje: 10,
  cuentaComoCupo: true,
  predeterminado: false,
  fechaInicioVentas: "2027-01-01",
  fechaCierreVentas: "2027-01-31",
  metaCupos: 30,
  ...cambios,
});

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => {
  await vaciar();
  auth.mockReset();
  const [actor] = await db.insert(users).values({
    email: "gerente-459@example.test",
    rol: "gerente",
    nombre: "Gerencia 459",
  }).returning();
  actorId = actor.id;
  const [programa] = await db.insert(programs).values({
    ...PROGRAMA_DE_PRUEBA,
    nombre: "Tactical Investor",
    slug: "tactical-investor",
  }).returning();
  programId = programa.id;
});

afterAll(async () => cerrar());

describe("catálogo de SKUs: solo gerencia lo escribe y una ventana que choca no deja nada a medias", () => {
  it("rechaza que un closer forje Predeterminado y no mueve la base", async () => {
    const [cohorte] = await db.insert(cohorts).values({ programId, codigo: "C4", metaCupos: 10 }).returning();
    const [sku] = await db.insert(skus).values({ programId, nombre: "Virtual", slug: "virtual", cohortId: cohorte.id, codigo: "TACTICAL-VIRTUAL-C4", precioListaUsd: "797", cuentaComoCupo: true, predeterminado: false }).returning();
    auth.mockResolvedValue({ user: { id: crypto.randomUUID(), email: "closer@example.test", rol: "closer", closerId: "Closer" } });
    const { editarSkuAccion } = await import("@/app/(app)/p/[programa]/programa/acciones-programa");
    const resultado = await editarSkuAccion("tactical-investor", sku.id, entrada({ predeterminado: true }));
    expect(resultado.ok).toBe(false);
    expect((await db.select().from(skus).where(eq(skus.id, sku.id)))[0].predeterminado).toBe(false);
  });

  it("rechaza una creación forjada por un closer sin dejar SKU ni cohorte", async () => {
    auth.mockResolvedValue({
      user: { id: crypto.randomUUID(), email: "closer@example.test", rol: "closer", closerId: "Closer" },
    });
    const { crearSkuAccion } = await import("@/app/(app)/p/[programa]/programa/acciones-programa");

    const resultado = await crearSkuAccion("tactical-investor", entrada());

    expect(resultado.ok).toBe(false);
    if (!resultado.ok) expect(resultado.error).toContain("solo para");
    expect(await db.select().from(skus)).toHaveLength(0);
    expect(await db.select().from(cohorts)).toHaveLength(0);
  });

  it("crea C4 y revierte cohorte y SKU si su ventana se solapa", async () => {
    const creado = await crearSku(db, actorId, entrada());
    const [cohorte] = await db.select().from(cohorts).where(eq(cohorts.id, creado.cohortId));
    expect(cohorte).toMatchObject({
      codigo: "C4",
      fechaInicioVentas: "2027-01-01",
      fechaCierreVentas: "2027-01-31",
      metaCupos: 30,
    });

    const [otra] = await db.insert(programs).values({
      ...PROGRAMA_DE_PRUEBA,
      nombre: "Otro programa",
      slug: "otro-programa",
    }).returning();
    await db.insert(cohorts).values({
      programId: otra.id,
      codigo: "C1",
      metaCupos: 10,
      fechaInicioVentas: "2027-03-01",
      fechaCierreVentas: "2027-03-31",
    });
    await db.insert(cohorts).values({
      programId,
      codigo: "C5",
      metaCupos: 10,
      fechaInicioVentas: "2027-03-01",
      fechaCierreVentas: "2027-03-31",
    });

    const error = await crearSku(db, actorId, entrada({
      cohorteN: 6,
      fechaInicioVentas: "2027-03-31",
      fechaCierreVentas: "2027-04-15",
      metaCupos: 12,
    })).catch((causa) => causa);

    expect(error).toBeInstanceOf(ErrorDeApp);
    expect((error as ErrorDeApp).status).toBe(400);
    expect((error as ErrorDeApp).message).toContain("se solapan");
    expect(await db.select().from(cohorts).where(and(
      eq(cohorts.programId, programId), eq(cohorts.codigo, "C6"),
    ))).toHaveLength(0);
    expect(await db.select().from(skus).where(eq(skus.codigo, "tactical_investor_virtual_c6"))).toHaveLength(0);
  });

  it("normaliza el código anticipado", () => {
    expect(codigoDeSku("tactical-investor", "Uno a Uno", 3)).toBe("tactical_investor_uno_a_uno_c3");
    expect(codigoDeSku("tactical-investor", "uno a uno", 3)).toBe("tactical_investor_uno_a_uno_c3");
  });

  it("permite dejar el ciclo sin SKU activo de cupo y su precio queda nulo", async () => {
    const creado = await crearSku(db, actorId, entrada());
    await desactivarSku(db, actorId, creado.id);
    const [sku] = await db.select().from(skus).where(eq(skus.id, creado.id));
    expect(sku.activo).toBe(false);
    expect(await precioDeReferenciaDelCiclo(db, creado.cohortId)).toBeNull();
  });

  it("un closer no edita la ventana y la cohorte no cambia", async () => {
    const creado = await crearSku(db, actorId, entrada());
    const [antes] = await db.select().from(cohorts).where(eq(cohorts.id, creado.cohortId));
    auth.mockResolvedValue({
      user: { id: crypto.randomUUID(), email: "closer@example.test", rol: "closer", closerId: "Closer" },
    });
    const { editarVentanaDeCohorteAccion } = await import("@/app/(app)/p/[programa]/programa/acciones-programa");

    const resultado = await editarVentanaDeCohorteAccion("tactical-investor", creado.cohortId, {
      fechaInicioVentas: "2027-02-01",
      fechaCierreVentas: "2027-02-28",
      metaCupos: 40,
      metaLeadsDia: 60,
      fechaInicioClases: "2027-03-01",
      notas: "No debe persistir",
    });

    expect(resultado.ok).toBe(false);
    if (!resultado.ok) expect(resultado.error).toContain("solo para");
    const [despues] = await db.select().from(cohorts).where(eq(cohorts.id, creado.cohortId));
    expect(despues).toEqual(antes);
  });

  it("editar la ventana que choca devuelve el error 400 y no cambia la cohorte", async () => {
    await crearSku(db, actorId, entrada());
    const segundo = await crearSku(db, actorId, entrada({
      cohorteN: 5,
      fechaInicioVentas: "2027-03-01",
      fechaCierreVentas: "2027-03-31",
      metaCupos: 20,
    }));
    const [antes] = await db.select().from(cohorts).where(eq(cohorts.id, segundo.cohortId));
    auth.mockResolvedValue({ user: { id: actorId, email: "gerente-459@example.test", rol: "gerente" } });
    const { editarVentanaDeCohorteAccion } = await import("@/app/(app)/p/[programa]/programa/acciones-programa");

    const resultado = await editarVentanaDeCohorteAccion("tactical-investor", segundo.cohortId, {
      fechaInicioVentas: "2027-01-31",
      fechaCierreVentas: "2027-02-15",
      metaCupos: 25,
      metaLeadsDia: 50,
      fechaInicioClases: null,
      notas: "Choque",
    });

    expect(resultado).toEqual({ ok: false, error: MENSAJE_CRUCE_DE_PERIODOS });
    const [despues] = await db.select().from(cohorts).where(eq(cohorts.id, segundo.cohortId));
    expect(despues).toEqual(antes);
  });
});

describe("esquema del SKU: la meta de cupos va con el cupo (ADR 0151 punto 1)", () => {
  // Falla si alguien quita la regla: un SKU con cupo sin meta deja el total del programa sin su parte, y uno sin cupo
  // con meta (el 1:1) suma cupos que no ocupa y el Hub mide contra una meta inflada.
  it("con cupo exige la meta y sin cupo la prohíbe", () => {
    const sinMeta = esquemaSku.safeParse(entrada({ metaCupos: null }));
    expect(sinMeta.success).toBe(false);
    expect(sinMeta.error?.issues.map((issue) => issue.path.join("."))).toContain("metaCupos");

    const unoAUnoConMeta = esquemaSku.safeParse(entrada({ cuentaComoCupo: false, metaCupos: 10 }));
    expect(unoAUnoConMeta.success).toBe(false);
    expect(unoAUnoConMeta.error?.issues.map((issue) => issue.path.join("."))).toContain("metaCupos");

    expect(esquemaSku.safeParse(entrada({ cuentaComoCupo: false, metaCupos: null, fechaInicioVentas: null, fechaCierreVentas: null })).success).toBe(true);
  });
});

describe("el ciclo es espejo de sus SKUs (ADR 0151): sincronizarCiclo es su único escritor", () => {
  // Va en base y no puro: el choque entre periodos lo decide el EXCLUDE de `cohorts`, que solo existe en Postgres.
  it("el periodo va del primer inicio al último cierre, la meta suma solo los SKUs con cupo y un ciclo que cruza ese periodo no queda", async () => {
    // Falla si el espejo toma la ventana de un solo SKU (C5 cabría en el hueco del 11 al 19 y dos ciclos venderían a la
    // vez) o si el 1:1 suma cupos que no ocupa: el Hub mediría contra una meta o una ventana que nadie declaró.
    const virtual = await crearSku(db, actorId, entrada({
      fechaInicioVentas: "2027-01-01", fechaCierreVentas: "2027-01-10", metaCupos: 30,
    }));
    await crearSku(db, actorId, entrada({
      nombre: "Presencial", fechaInicioVentas: "2027-01-20", fechaCierreVentas: "2027-01-30", metaCupos: 20,
    }));
    await crearSku(db, actorId, entrada({
      nombre: "Uno a uno", cuentaComoCupo: false, metaCupos: null, fechaInicioVentas: null, fechaCierreVentas: null,
    }));

    const [ciclo] = await db.select().from(cohorts).where(eq(cohorts.id, virtual.cohortId));
    expect(ciclo).toMatchObject({ fechaInicioVentas: "2027-01-01", fechaCierreVentas: "2027-01-30", metaCupos: 50 });

    const error = await crearSku(db, actorId, entrada({
      cohorteN: 5, fechaInicioVentas: "2027-01-12", fechaCierreVentas: "2027-01-18", metaCupos: 10,
    })).catch((causa) => causa);
    expect(error).toBeInstanceOf(ErrorDeApp);
    expect((error as ErrorDeApp).status).toBe(400);
    expect((error as ErrorDeApp).message).toBe(MENSAJE_CRUCE_DE_PERIODOS);
    expect(await db.select().from(cohorts).where(and(eq(cohorts.programId, programId), eq(cohorts.codigo, "C5")))).toHaveLength(0);
    expect(await db.select().from(skus).where(eq(skus.codigo, "tactical_investor_virtual_c5"))).toHaveLength(0);
  });

  it("un ciclo cuyo único SKU con cupo deja de contar como cupo queda con meta 0", async () => {
    // Falla si el espejo conserva la meta cuando ningún SKU cuenta como cupo: un ciclo sin SKUs con cupo seguiría
    // mostrando la meta vieja y el Hub mediría contra una meta de cupos que ningún SKU declara.
    const virtual = await crearSku(db, actorId, entrada({ metaCupos: 30 }));

    await editarSku(db, actorId, virtual.id, entrada({ cuentaComoCupo: false, metaCupos: null }));

    const [ciclo] = await db.select().from(cohorts).where(eq(cohorts.id, virtual.cohortId));
    expect(ciclo.metaCupos).toBe(0);
  });

  it("editar la ventana del ciclo la escribe en sus SKUs y el espejo queda igual a lo editado", async () => {
    // Falla si la edición del ciclo vuelve a escribir solo `cohorts`: el siguiente cambio de un SKU recalcularía el
    // espejo desde los SKUs y la ventana y la meta que gerencia acaba de fijar desaparecerían sin rastro.
    const virtual = await crearSku(db, actorId, entrada());
    const unoAUno = await crearSku(db, actorId, entrada({
      nombre: "Uno a uno", cuentaComoCupo: false, metaCupos: null, fechaInicioVentas: null, fechaCierreVentas: null,
    }));

    await editarVentanaDeCohorte(db, actorId, virtual.cohortId, {
      fechaInicioVentas: "2027-02-01",
      fechaCierreVentas: "2027-02-28",
      metaCupos: 40,
      metaLeadsDia: 60,
      fechaInicioClases: "2027-03-01",
    });

    const [skuVirtual] = await db.select().from(skus).where(eq(skus.id, virtual.id));
    expect(skuVirtual).toMatchObject({
      fechaInicioVentas: "2027-02-01", fechaCierreVentas: "2027-02-28", metaCupos: 40, fechaInicioClases: "2027-03-01",
    });
    const [skuUnoAUno] = await db.select().from(skus).where(eq(skus.id, unoAUno.id));
    expect(skuUnoAUno).toMatchObject({
      fechaInicioVentas: null, fechaCierreVentas: null, metaCupos: null, fechaInicioClases: "2027-03-01",
    });
    const [ciclo] = await db.select().from(cohorts).where(eq(cohorts.id, virtual.cohortId));
    expect(ciclo).toMatchObject({
      fechaInicioVentas: "2027-02-01", fechaCierreVentas: "2027-02-28", metaCupos: 40, fechaInicioClases: "2027-03-01",
    });
    const [programa] = await db.select().from(programs).where(eq(programs.id, programId));
    expect(programa.metaLeadsDia).toBe(60);
  });

  it("editar la meta de leads desde un ciclo la cambia en el programa y en todos sus ciclos con meta", async () => {
    // Falla si la meta de leads vuelve a tener dos fuentes: el Hub, que hasta la fase 2b la lee del ciclo, mostraría
    // 50 en C5 y 65 en el programa aunque gerencia fijó una sola. Un ciclo cerrado sin meta se queda sin ella.
    const [cerrado] = await db.insert(cohorts).values({
      programId, codigo: "C3", metaCupos: 20, metaLeadsDia: null,
      fechaInicioVentas: "2026-10-01", fechaCierreVentas: "2026-10-31",
    }).returning();
    const c4 = await crearSku(db, actorId, entrada());
    const c5 = await crearSku(db, actorId, entrada({ cohorteN: 5, fechaInicioVentas: "2027-03-01", fechaCierreVentas: "2027-03-31" }));

    await editarVentanaDeCohorte(db, actorId, c4.cohortId, {
      fechaInicioVentas: "2027-01-01",
      fechaCierreVentas: "2027-01-31",
      metaCupos: 30,
      metaLeadsDia: 65,
      fechaInicioClases: null,
    });

    const [programa] = await db.select().from(programs).where(eq(programs.id, programId));
    expect(programa.metaLeadsDia).toBe(65);
    const metas = Object.fromEntries((await db.select().from(cohorts).where(eq(cohorts.programId, programId)))
      .map((ciclo) => [ciclo.id, ciclo.metaLeadsDia]));
    expect(metas).toEqual({ [cerrado.id]: null, [c4.cohortId]: 65, [c5.cohortId]: 65 });
    expect(await db.select().from(changeLog).where(and(
      eq(changeLog.registroId, c5.cohortId), eq(changeLog.campo, "metaLeadsDia"), eq(changeLog.valorNuevo, "65"),
    ))).toMatchObject([{ valorAnterior: "50", userId: actorId }]);
  });
});
