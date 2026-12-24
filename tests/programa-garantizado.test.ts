import { abonoDePrueba } from "./helpers/catalogo-de-prueba";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { calls, cohorts, cuentasPublicitarias, deals, eventosMeta, leadContactos, leads, planInversion, programs, pushes, pushPlantillas, archivos, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { esViolacionForanea, nombreDeConstraint } from "@/lib/db/errores";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

/**
 * Ticket 394, ADR 0125 — el programa de una fila hija lo garantiza la base (M4) y un programa con
 * historia no se borra (M5). Mordido en los dos sentidos: el hijo de OTRO programa choca con la FK
 * compuesta y el del MISMO programa convive. Sin esto, la frontera de programa vive solo en el
 * codigo y una cifra que cruza programas se ve creible, sin un solo error.
 */

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programaA: string;
let programaB: string;
let leadA: string;
let leadB: string;
let cohorteB: string;
let dealA: string;

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

afterAll(async () => {
  await cerrar();
});

beforeEach(async () => {
  await vaciar();
  const [a] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "programa-a", nombre: "A" }).returning();
  const [b] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "programa-b", nombre: "B" }).returning();
  programaA = a.id;
  programaB = b.id;
  [{ id: leadA }] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programaA, emailNormalizado: "a@correo.co" }).returning();
  [{ id: leadB }] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programaB, emailNormalizado: "b@correo.co" }).returning();
  [{ id: cohorteB }] = await insertarCiclosDePrueba(db, { programId: programaB, codigo: "CB", metaCupos: 1 });
  [{ id: dealA }] = await db.insert(deals).values({ programId: programaA, leadId: leadA, etapa: "en_gestion" }).returning();
});

async function choca(promesa: Promise<unknown>, constraint: string): Promise<void> {
  const error = await promesa.then(() => null, (e: unknown) => e);
  expect(error, `debia chocar con ${constraint}`).not.toBeNull();
  expect(esViolacionForanea(error)).toBe(true);
  expect(nombreDeConstraint(error)).toBe(constraint);
}

function eqId(id: string) {
  return eq(programs.id, id);
}

describe("FK compuestas (id, program_id): el hijo es del programa de su padre", () => {
  it("un deal sobre el lead de otro programa choca", async () => {
    await choca(db.insert(deals).values({ programId: programaA, leadId: leadB, etapa: "en_gestion" }), "deals_lead_programa_fk");
  });

  it("un deal con la cohorte de otro programa choca; sin cohorte y con la de su programa convive", async () => {
    await choca(
      db.insert(deals).values({ programId: programaA, leadId: leadA, cohortId: cohorteB, etapa: "cierre_perdido" }),
      "deals_cohorte_programa_fk",
    );
    const [sinCohorte] = await db.insert(deals).values({ programId: programaA, leadId: leadA, etapa: "cierre_perdido" }).returning();
    expect(sinCohorte.cohortId).toBeNull();
    const [enB] = await db.insert(deals).values({ programId: programaB, leadId: leadB, cohortId: cohorteB, etapa: "en_gestion" }).returning();
    expect(enB.cohortId).toBe(cohorteB);
  });

  it("un contacto cuyo programa no es el de su lead choca", async () => {
    await choca(db.insert(leadContactos).values({ leadId: leadA, programId: programaB, tipo: "telefono", valor: "3001112222" }), "lead_contactos_lead_programa_fk");
    await db.insert(leadContactos).values({ leadId: leadA, programId: programaA, tipo: "telefono", valor: "3001112222" });
  });

  it("una llamada de otro programa que su deal choca; sin deal convive", async () => {
    await choca(db.insert(calls).values({ programId: programaB, dealId: dealA, resultado: "agendada" }), "calls_deal_programa_fk");
    await db.insert(calls).values({ programId: programaB, resultado: "agendada", huellaFila: "sin-deal" });
    await db.insert(calls).values({ programId: programaA, dealId: dealA, resultado: "agendada" });
  });

  it("un abono de otro programa que su deal choca", async () => {
    const abono = { dealId: dealA, fecha: "2026-09-15", monto: "40", moneda: "USD" };
    await choca(abonoDePrueba(db, { ...abono, programId: programaB }), "abonos_deal_programa_fk");
    await abonoDePrueba(db, { ...abono, programId: programaA });
  });

  it("un evento de Meta de otro programa que su deal choca", async () => {
    const evento = { dealId: dealA, evento: "purchase", eventId: "e1", eventTime: new Date() } as const;
    await choca(db.insert(eventosMeta).values({ ...evento, programId: programaB }), "eventos_meta_deal_programa_fk");
  });

  it("un tramo del plan de inversión con la cuenta de otro programa choca (417)", async () => {
    const [cuentaA] = await db.insert(cuentasPublicitarias)
      .values({ programId: programaA, idMeta: "cuenta-a", nombre: "Cuenta A", moneda: "COP", zonaHoraria: "America/Bogota" })
      .returning();
    const tramo = { cuentaId: cuentaA.id, desde: "2026-11-01", hasta: "2026-11-30", montoDiario: "100000.00", moneda: "COP" };
    await choca(db.insert(planInversion).values({ ...tramo, programId: programaB }), "plan_inversion_cuenta_programa_fk");
    await db.insert(planInversion).values({ ...tramo, programId: programaA });
  });

  it("un mensaje sobre el push o con el archivo de otro programa choca", async () => {
    const [pushA] = await db.insert(pushes).values({ programId: programaA, nombre: "Al agendar", momento: "al_agendar" }).returning();
    const [autor] = await db.insert(users).values({ email: "archivo@retia.test", rol: "gerente" }).returning();
    const [archivoB] = await db.insert(archivos)
      .values({ programId: programaB, ruta: "b/imagen", tipoMime: "image/png", bytes: 1, subidoPorUserId: autor.id }).returning();
    const mensaje = { pushId: pushA.id, version: 1, cuerpo: "Hola.", botones: [], wabaId: "1", nombreMeta: "push_a_v1" };
    await choca(db.insert(pushPlantillas).values({ ...mensaje, programId: programaB }), "push_plantillas_push_programa_fk");
    await choca(db.insert(pushPlantillas).values({ ...mensaje, programId: programaA, archivoId: archivoB.id }), "push_plantillas_archivo_programa_fk");
    await db.insert(pushPlantillas).values({ ...mensaje, programId: programaA });
  });
});

describe("un programa con historia no se borra (restrict)", () => {
  it("borrar un programa con leads falla y no arrastra nada", async () => {
    const error = await db.delete(programs).where(eqId(programaA)).then(() => null, (e: unknown) => e);
    expect(esViolacionForanea(error)).toBe(true);
    expect(await db.select().from(leads)).toHaveLength(2);
    expect(await db.select().from(deals)).toHaveLength(1);
  });

  it("borrar un programa con solo una cohorte tambien falla", async () => {
    await db.delete(deals);
    await db.delete(leads);
    const error = await db.delete(programs).where(eqId(programaB)).then(() => null, (e: unknown) => e);
    expect(esViolacionForanea(error)).toBe(true); // queda la cohorte CB
    expect(await db.select().from(cohorts)).toHaveLength(1);
  });

  it("un programa sin nada se borra", async () => {
    const [vacio] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "vacio", nombre: "V" }).returning();
    await db.delete(programs).where(eqId(vacio.id));
    expect(await db.select().from(programs).where(eqId(vacio.id))).toHaveLength(0);
  });
});
