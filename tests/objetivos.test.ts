import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import {
  borrarObjetivo,
  copiarObjetivos,
  crearObjetivo,
  editarObjetivo,
  MENSAJE_CUPOS_ES_DEL_SKU,
} from "@/lib/catalogo/objetivos";
import { changeLog, objetivos, programs, users, usuariosProgramasAlcance } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let gerente: string;
let programId: string;
let cohortId: string;
const actor = () => ({ id: gerente, rol: "gerente" as const });

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => {
  await vaciar();
  const [programa] = await db
    .insert(programs)
    .values({ ...PROGRAMA_DE_PRUEBA, slug: "objetivos-a", nombre: "Objetivos A" })
    .returning();
  programId = programa.id;
  const [cohorte] = await insertarCiclosDePrueba(db, {
    programId,
    codigo: "A-1",
    metaCupos: 70,
  });
  cohortId = cohorte.id;
  const [usuario] = await db.insert(users).values({ email: "objetivos@retia.test", rol: "gerente" }).returning();
  gerente = usuario.id;
}, 60_000);

afterAll(async () => {
  await cerrar();
});

/** Un objetivo que solo administra gerencia y admite área. */
function conversion(area: "paid" | "organico" | "referidos", meta: number) {
  return { cohortId, area, metrica: "conversion_agenda_venta" as const, meta, aceptable: null, moneda: null };
}

describe("objetivos de la cohorte", () => {
  it("pauta crea y edita su objetivo, pero no mueve uno de gerencia ni lo disfraza como pauta", async () => {
    const pauta = { id: gerente, rol: "paid_trafficker" as const };
    const entradaPauta = {
      cohortId,
      area: null,
      metrica: "costo_por_agenda" as const,
      meta: 20,
      aceptable: 25,
    };
    const costo = await crearObjetivo(db, pauta, entradaPauta);
    await expect(editarObjetivo(db, pauta, costo.id, { ...entradaPauta, meta: 22, aceptable: 27 }))
      .resolves.toMatchObject({ meta: 22, aceptable: 27 });

    await expect(crearObjetivo(db, pauta, conversion("paid", 10))).rejects.toMatchObject({
      message: "Solo quien administra cambia este objetivo.",
      status: 403,
    });
    const deGerencia = await crearObjetivo(db, actor(), conversion("paid", 10));
    await expect(editarObjetivo(db, pauta, deGerencia.id, entradaPauta)).rejects.toMatchObject({
      message: "Solo quien administra cambia este objetivo.",
      status: 403,
    });
    const [sinMover] = await db.select().from(objetivos).where(eq(objetivos.id, deGerencia.id));
    expect(sinMover).toMatchObject({ metrica: "conversion_agenda_venta", meta: "10.00" });
  });

  it("pauta limitada a otro programa no toca objetivos de este (ADR 0094)", async () => {
    const [otro] = await db
      .insert(programs)
      .values({ ...PROGRAMA_DE_PRUEBA, slug: "objetivos-b", nombre: "Objetivos B" })
      .returning();
    const [usuario] = await db.insert(users).values({ email: "pauta@retia.test", rol: "paid_trafficker" }).returning();
    await db.insert(usuariosProgramasAlcance).values({ userId: usuario.id, programId: otro.id });
    const pauta = { id: usuario.id, rol: "paid_trafficker" as const };
    const entrada = { cohortId, area: null, metrica: "costo_por_agenda" as const, meta: 20, aceptable: 25 };

    await expect(crearObjetivo(db, pauta, entrada)).rejects.toMatchObject({ status: 403 });
    expect(await db.select().from(objetivos).where(eq(objetivos.cohortId, cohortId))).toHaveLength(0);

    await db.insert(usuariosProgramasAlcance).values({ userId: usuario.id, programId });
    await expect(crearObjetivo(db, pauta, entrada)).resolves.toMatchObject({ meta: 20 });
  });

  it("deriva moneda y área, y rechaza una métrica sin lector sin mover la tabla", async () => {
    const fila = await crearObjetivo(db, actor(), {
      cohortId,
      area: "paid",
      metrica: "costo_por_agenda",
      meta: 20,
      aceptable: 25,
      moneda: "USD",
    });
    expect(fila).toMatchObject({ moneda: "COP", area: null });

    // El ROAS ya tiene lector (la tabla semanal de Pauta lo colorea, 403): se guarda, sin moneda.
    await expect(crearObjetivo(db, actor(), {
      cohortId,
      area: null,
      metrica: "roas",
      meta: 3,
      aceptable: 2,
    })).resolves.toMatchObject({ metrica: "roas", moneda: null });
    expect(await db.select().from(objetivos).where(eq(objetivos.cohortId, cohortId))).toHaveLength(2);
  });

  it("guarda como nulo un aceptable vacío", async () => {
    const fila = await crearObjetivo(db, actor(), {
      cohortId,
      area: null,
      metrica: "costo_por_agenda",
      meta: 20,
      aceptable: "",
    });

    expect(fila.aceptable).toBeNull();
    const [guardada] = await db.select().from(objetivos).where(eq(objetivos.id, fila.id));
    expect(guardada.aceptable).toBeNull();
  });

  it("permite quitar y volver a crear el mismo objetivo", async () => {
    const fila = await crearObjetivo(db, actor(), conversion("paid", 20));

    await borrarObjetivo(db, actor(), fila.id);

    await expect(crearObjetivo(db, actor(), conversion("paid", 25))).resolves.toMatchObject({
      area: "paid",
      metrica: "conversion_agenda_venta",
      meta: 25,
    });
  });

  it("rechaza el aceptable del lado incorrecto", async () => {
    await expect(crearObjetivo(db, actor(), {
      cohortId,
      area: null,
      metrica: "costo_por_agenda",
      meta: 3,
      aceptable: 2,
    })).rejects.toMatchObject({
      message: "En una métrica de costo, el aceptable debe ser mayor o igual que la meta.",
      status: 400,
    });
  });

  // Falla si una conversión de 150 % se guarda: un porcentaje no pasa de 100, igual que el aceptable de un umbral.
  it("rechaza una métrica en porcentaje por encima de 100 al crear y al editar", async () => {
    await expect(crearObjetivo(db, actor(), conversion("paid", 150))).rejects.toMatchObject({ status: 400 });
    const creado = await crearObjetivo(db, actor(), conversion("paid", 30));
    await expect(editarObjetivo(db, actor(), creado.id, conversion("paid", 150))).rejects.toMatchObject({ status: 400 });
    expect((await db.select().from(objetivos).where(eq(objetivos.id, creado.id)))[0].meta).toBe("30.00");
  });

  // Bug que caza: si el escritor vuelve a aceptar `cupos`, una meta de cupos por objetivo compite con la de los SKUs
  // (ADR 0151 punto 6) y la pantalla mostraría dos metas para la misma cifra. Se rechaza al crear y al editar.
  it("rechaza el objetivo cupos: la meta de cupos es de cada SKU", async () => {
    const cupos = { cohortId, metrica: "cupos" as const, meta: 10, aceptable: null };
    for (const area of ["paid", null] as const) {
      await expect(crearObjetivo(db, actor(), { ...cupos, area })).rejects.toMatchObject({
        message: MENSAJE_CUPOS_ES_DEL_SKU,
        status: 400,
      });
    }
    const otro = await crearObjetivo(db, actor(), conversion("paid", 20));
    await expect(editarObjetivo(db, actor(), otro.id, { ...cupos, area: "paid" })).rejects.toMatchObject({
      message: MENSAJE_CUPOS_ES_DEL_SKU,
      status: 400,
    });
    const filas = await db.select().from(objetivos).where(eq(objetivos.cohortId, cohortId));
    expect(filas.map((fila) => fila.metrica)).toEqual(["conversion_agenda_venta"]);
  });

  it("deja change_log al crear y editar", async () => {
    const fila = await crearObjetivo(db, actor(), conversion("paid", 20));
    await editarObjetivo(db, actor(), fila.id, conversion("paid", 25));
    const cambios = await db.select().from(changeLog).where(eq(changeLog.registroId, fila.id));
    expect(cambios.some((cambio) => cambio.campo === "cohortId")).toBe(true);
    expect(cambios.some((cambio) => cambio.campo === "meta" && cambio.valorAnterior === "20.00")).toBe(true);
  });

  it("rechaza copiar entre programas y copia dentro del mismo programa", async () => {
    await crearObjetivo(db, actor(), conversion("paid", 36));
    const [programaB] = await db
      .insert(programs)
      .values({ ...PROGRAMA_DE_PRUEBA, slug: "objetivos-b", nombre: "Objetivos B" })
      .returning();
    const [ajena] = await insertarCiclosDePrueba(db, {
      programId: programaB.id,
      codigo: "B-1",
      metaCupos: 70,
    });
    await expect(copiarObjetivos(db, actor(), {
      desdeCohorteId: cohortId,
      haciaCohorteId: ajena.id,
    })).rejects.toEqual(expect.objectContaining<Partial<ErrorDeApp>>({ status: 400 }));

    const [destino] = await insertarCiclosDePrueba(db, {
      programId,
      codigo: "A-2",
      metaCupos: 70,
    });
    await copiarObjetivos(db, actor(), { desdeCohorteId: cohortId, haciaCohorteId: destino.id });
    const copiadas = await db.select().from(objetivos).where(eq(objetivos.cohortId, destino.id));
    expect(copiadas).toHaveLength(1);
    expect(Number(copiadas[0].meta)).toBe(36);
  });
});

describe("migración 0136: vuelve el costo por venta (415)", () => {
  it("se guarda con moneda, y el CHECK rechaza un costo por venta sin moneda", async () => {
    const cac = await crearObjetivo(db, actor(), {
      cohortId, area: null, metrica: "costo_por_venta" as const, meta: 1_500_000, aceptable: 2_000_000,
    });
    expect(cac).toMatchObject({ metrica: "costo_por_venta", moneda: "COP" });
    const sinMoneda = await db.execute(sql`insert into objetivos (cohort_id, metrica, meta) values (${cohortId}, 'costo_por_venta', 1)`)
      .then(() => null, (e: { cause?: { message?: string } }) => e.cause?.message ?? "");
    expect(sinMoneda).toMatch(/objetivos_moneda_de_costo_chk/);
  });
});
