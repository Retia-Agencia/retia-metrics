import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { desactivarTramoDePlan, guardarTramoDePlan, planDelPrograma } from "@/lib/catalogo/plan-inversion";
import { changeLog, cuentasPublicitarias, planInversion, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { Rol } from "@/lib/auth/roles";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

/**
 * El catálogo del plan de inversión diario (417). Es de base y no puro: lo que se prueba es el EXCLUDE de la 0177 y su
 * traducción a un mensaje de negocio, la moneda que sale de la cuenta guardada y el rastro en `change_log`; nada de eso
 * existe sin Postgres.
 */
let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let otroProgramId: string;
let cuentaUsd: string;
let cuentaAjena: string;
let actorId: string;

beforeAll(async () => ({ db, cerrar, vaciar } = await crearBaseReutilizable()));
beforeEach(async () => {
  await vaciar();
  const [programa, otro] = await db.insert(programs).values([
    { ...PROGRAMA_DE_PRUEBA, slug: "plan-inversion", nombre: "Plan" },
    { ...PROGRAMA_DE_PRUEBA, slug: "plan-inversion-otro", nombre: "Otro" },
  ]).returning();
  programId = programa.id;
  otroProgramId = otro.id;
  const [usd, ajena] = await db.insert(cuentasPublicitarias).values([
    { programId, idMeta: "plan-usd", nombre: "Cuenta USD", moneda: "USD", zonaHoraria: "America/Bogota" },
    { programId: otroProgramId, idMeta: "plan-ajena", nombre: "Ajena", moneda: "COP", zonaHoraria: "America/Bogota" },
  ]).returning();
  cuentaUsd = usd.id;
  cuentaAjena = ajena.id;
  actorId = (await db.insert(users).values({ email: "plan-inversion@retia.test", rol: "paid_trafficker" }).returning())[0].id;
});
afterAll(async () => cerrar());

const actor = (rol: Rol = "paid_trafficker") => ({ id: actorId, rol });
const tramo = (desde: string, hasta: string, montoDiario: number | string = 100) => ({ cuentaId: cuentaUsd, desde, hasta, montoDiario });

describe("plan de inversión diario (417)", () => {
  /**
   * Falla si dos tramos activos de la misma cuenta pueden compartir un día (la tabla sumaría dos planes ese día), si el
   * choque sale como error crudo de Postgres en vez de un mensaje con las fechas, o si un tramo desactivado sigue
   * bloqueando las fechas.
   */
  it("rechaza un tramo que se cruza con otro activo de la cuenta, con un mensaje claro; uno desactivado ya no estorba", async () => {
    const primero = await guardarTramoDePlan(db, actor(), programId, tramo("2026-12-01", "2026-12-15"));
    await expect(guardarTramoDePlan(db, actor(), programId, tramo("2026-12-15", "2026-12-31")))
      .rejects.toMatchObject({ status: 409, message: expect.stringContaining("se cruza con otro tramo activo") });
    // La base sola también lo impide (la carrera que el prechequeo no ve).
    await expect(db.insert(planInversion).values({ cuentaId: cuentaUsd, programId, desde: "2026-12-10", hasta: "2026-12-20", montoDiario: "1", moneda: "USD" }))
      .rejects.toThrow();

    await desactivarTramoDePlan(db, actor(), programId, primero.id);
    const segundo = await guardarTramoDePlan(db, actor(), programId, tramo("2026-12-15", "2026-12-31", "250.5"));
    // La moneda es la de la cuenta, sin conversión; el rastro queda con quien lo hizo.
    expect(segundo).toMatchObject({ moneda: "USD", montoDiario: 250.5 });
    expect((await planDelPrograma(db, programId)).map((t) => t.id)).toEqual([segundo.id]);
    const rastro = await db.select().from(changeLog).where(and(eq(changeLog.tabla, "plan_inversion"), eq(changeLog.registroId, primero.id)));
    expect(rastro.some((fila) => fila.campo === "activo" && fila.valorNuevo === "false" && fila.userId === actorId)).toBe(true);
  });

  /**
   * Falla si alguien sin `manejaPauta` (un closer) escribe el plan, o si una cuenta de otro programa se cuela por el id
   * (el programa es frontera).
   */
  it("solo quien maneja pauta escribe, y solo con cuentas de su programa", async () => {
    await expect(guardarTramoDePlan(db, actor("closer"), programId, tramo("2026-12-01", "2026-12-02")))
      .rejects.toMatchObject({ status: 403 });
    await expect(guardarTramoDePlan(db, actor("gerente"), programId, { ...tramo("2026-12-01", "2026-12-02"), cuentaId: cuentaAjena }))
      .rejects.toMatchObject({ status: 404 });
    expect(await db.select().from(planInversion)).toHaveLength(0);
  });
});
