/** Catálogo de SKUs: rol en servidor (solo gerencia escribe), atomicidad cohorte+SKU y ventana que choca. Es base porque verifica que nada queda escrito a medias. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { cohorts, programs, skus, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { codigoDeSku, crearSku, desactivarSku, esquemaSku, type EntradaSku } from "@/lib/catalogo/skus";
import { MENSAJE_CRUCE_DE_PERIODOS } from "@/lib/catalogo/ciclo";
import { ErrorDeApp } from "@/lib/errors";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { precioDeReferenciaDelCiclo } from "@/lib/cohortes/precio-de-referencia";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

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
    const [cohorte] = await insertarCiclosDePrueba(db, { programId, codigo: "C4", metaCupos: 10 });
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
    });

    const [otra] = await db.insert(programs).values({
      ...PROGRAMA_DE_PRUEBA,
      nombre: "Otro programa",
      slug: "otro-programa",
    }).returning();
    await insertarCiclosDePrueba(db, {
      programId: otra.id,
      codigo: "C1",
      metaCupos: 10,
      fechaInicioVentas: "2027-03-01",
      fechaCierreVentas: "2027-03-31",
    });
    await insertarCiclosDePrueba(db, {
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

  // Falla si la acción deja de decir junto a qué campo va el cruce de periodos (el popup lo mostraría al pie, lejos de las
  // fechas que lo causan) o si el choque deja el SKU o el espejo del ciclo a medias.
  it("editar la ventana de un SKU que cruza el periodo de otro ciclo devuelve el 400 con su campo y no mueve nada", async () => {
    await crearSku(db, actorId, entrada());
    const segundo = await crearSku(db, actorId, entrada({
      cohorteN: 5,
      fechaInicioVentas: "2027-03-01",
      fechaCierreVentas: "2027-03-31",
      metaCupos: 20,
    }));
    const [cicloAntes] = await db.select().from(cohorts).where(eq(cohorts.id, segundo.cohortId));
    const [skuAntes] = await db.select().from(skus).where(eq(skus.id, segundo.id));
    auth.mockResolvedValue({ user: { id: actorId, email: "gerente-459@example.test", rol: "gerente" } });
    const { editarSkuAccion } = await import("@/app/(app)/p/[programa]/programa/acciones-programa");

    const resultado = await editarSkuAccion("tactical-investor", segundo.id, entrada({
      cohorteN: 5, fechaInicioVentas: "2027-01-31", fechaCierreVentas: "2027-02-15", metaCupos: 20,
    }));

    expect(resultado).toEqual({ ok: false, error: MENSAJE_CRUCE_DE_PERIODOS, campo: "ventana" });
    expect((await db.select().from(cohorts).where(eq(cohorts.id, segundo.cohortId)))[0]).toEqual(cicloAntes);
    expect((await db.select().from(skus).where(eq(skus.id, segundo.id)))[0]).toEqual(skuAntes);
  });

  // Falla si la acción del popup deja pasar un SKU con cupo sin meta (la pantalla la pide, pero una petición forjada no):
  // el total del programa quedaría sin su parte. Además el error debe nombrar el campo para mostrarse junto a él.
  it("crear un SKU con cupo sin meta lo rechaza el servidor desde la acción, junto al campo, sin escribir nada", async () => {
    auth.mockResolvedValue({ user: { id: actorId, email: "gerente-459@example.test", rol: "gerente" } });
    const { crearSkuAccion } = await import("@/app/(app)/p/[programa]/programa/acciones-programa");

    const resultado = await crearSkuAccion("tactical-investor", entrada({ metaCupos: null }));

    expect(resultado).toMatchObject({ ok: false, campo: "metaCupos" });
    expect(await db.select().from(skus)).toHaveLength(0);
    expect(await db.select().from(cohorts)).toHaveLength(0);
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

  // Falla si un día que no existe (2027-02-30) vuelve a pasar el esquema: la base lo rechaza y la persona ve «Error interno.».
  it("rechaza un día que no existe en el calendario y acepta el bisiesto", () => {
    const inexistente = esquemaSku.safeParse(entrada({ fechaCierreVentas: "2027-02-30" }));
    expect(inexistente.success).toBe(false);
    expect(inexistente.error?.issues[0]).toMatchObject({ path: ["fechaCierreVentas"], message: expect.stringContaining("día que exista") });
    expect(esquemaSku.safeParse(entrada({ fechaCierreVentas: "2027-02-29" })).success).toBe(false);
    expect(esquemaSku.safeParse(entrada({ fechaCierreVentas: "2028-02-29", fechaInicioVentas: "2028-01-10" })).success).toBe(true);
  });
});

describe("el periodo del ciclo sale de sus SKUs (ADR 0151): sincronizarCiclo es su único escritor", () => {
  // Va en base y no puro: el choque entre periodos lo decide el EXCLUDE de `cohorts`, que solo existe en Postgres.
  it("el periodo va del primer inicio al último cierre y un ciclo que cruza ese periodo no queda", async () => {
    // Falla si el periodo toma la ventana de un solo SKU (C5 cabría en el hueco del 11 al 19 y dos ciclos venderían a la
    // vez) o si un SKU sin ventana (el 1:1) lo borra: la pauta de esos días se contaría en dos ciclos.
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
    expect(ciclo).toMatchObject({ fechaInicioVentas: "2027-01-01", fechaCierreVentas: "2027-01-30" });

    const error = await crearSku(db, actorId, entrada({
      cohorteN: 5, fechaInicioVentas: "2027-01-12", fechaCierreVentas: "2027-01-18", metaCupos: 10,
    })).catch((causa) => causa);
    expect(error).toBeInstanceOf(ErrorDeApp);
    expect((error as ErrorDeApp).status).toBe(400);
    expect((error as ErrorDeApp).message).toBe(MENSAJE_CRUCE_DE_PERIODOS);
    expect(await db.select().from(cohorts).where(and(eq(cohorts.programId, programId), eq(cohorts.codigo, "C5")))).toHaveLength(0);
    expect(await db.select().from(skus).where(eq(skus.codigo, "tactical_investor_virtual_c5"))).toHaveLength(0);
  });
});
