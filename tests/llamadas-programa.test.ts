import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { llamadaVisiblePara } from "@/lib/auth/alcance-deals";
import { calls, deals, leads, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { filtroDeLlamadasDesdeUrl, llamadasDelPrograma, opcionesDeLlamadas, visibilidadDeLlamada } from "@/lib/queries/llamadas";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let closer: string;
let otroCloser: string;
let llamadaDealPropio: string;
let llamadaComoCloser: string;
let llamadaAjena: string;
let llamadaSuelta: string;
let llamadaOtroPrograma: string;
let dealPropio: string;
let cohorteId: string;
let cohorteOtroProgramaId: string;

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => {
  await vaciar();
  const [programa, otroPrograma] = await db.insert(programs).values([
    { ...PROGRAMA_DE_PRUEBA, slug: "calls", nombre: "Calls" },
    { ...PROGRAMA_DE_PRUEBA, slug: "calls-otro", nombre: "Calls otro" },
  ]).returning();
  programId = programa.id;

  const [ana, beto] = await db.insert(users).values([
    { email: "ana@retiagrowth.com", rol: "closer", nombre: "Ana" },
    { email: "beto@retiagrowth.com", rol: "closer", nombre: "Beto" },
  ]).returning();
  closer = ana.id;
  otroCloser = beto.id;

  const datosCohorte = {
    codigo: "C1",
    metaCupos: 10,
    fechaInicioClases: "2026-11-01",
    fechaInicioVentas: "2026-09-01",
    fechaCierreVentas: "2026-10-30",
  };
  const [cohorte, cohorteOtroPrograma] = await insertarCiclosDePrueba(db, [
    { programId, ...datosCohorte },
    { programId: otroPrograma.id, ...datosCohorte },
  ]);
  cohorteId = cohorte.id;
  cohorteOtroProgramaId = cohorteOtroPrograma.id;

  const [leadPropio, leadComoCloser, leadAjeno, leadOtroPrograma] = await db.insert(leads).values([
    { fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: "propio@correo.co", nombre: "Deal propio" },
    { fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: "como-closer@correo.co", nombre: "Como closer" },
    { fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: "ajeno@correo.co", nombre: "Ajeno" },
    { fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: otroPrograma.id, emailNormalizado: "otro-programa@correo.co", nombre: "Otro programa" },
  ]).returning();
  const [propio, comoCloser, ajeno, dealOtroPrograma] = await db.insert(deals).values([
    { programId, leadId: leadPropio.id, cohortId: cohorte.id, etapa: "agendado", ownerUserId: closer },
    { programId, leadId: leadComoCloser.id, cohortId: cohorte.id, etapa: "agendado", ownerUserId: otroCloser },
    { programId, leadId: leadAjeno.id, cohortId: cohorte.id, etapa: "agendado", ownerUserId: otroCloser },
    { programId: otroPrograma.id, leadId: leadOtroPrograma.id, cohortId: cohorteOtroPrograma.id, etapa: "agendado", ownerUserId: closer },
  ]).returning();
  dealPropio = propio.id;

  const [callPropio, callComoCloser, callAjena, callSuelta, callOtroPrograma] = await db.insert(calls).values([
    {
      programId, dealId: propio.id, closerUserId: otroCloser,
      emailLead: leadPropio.emailNormalizado, resultado: "show",
      fechaAgenda: new Date("2026-09-28T15:00:00-05:00"),
    },
    {
      programId, dealId: comoCloser.id, closerUserId: closer,
      emailLead: leadComoCloser.emailNormalizado, resultado: "show",
      fechaAgenda: new Date("2026-09-29T15:00:00-05:00"),
    },
    {
      programId, dealId: ajeno.id, closerUserId: otroCloser,
      emailLead: leadAjeno.emailNormalizado, resultado: "cancelada",
      fechaAgenda: new Date("2026-09-30T15:00:00-05:00"),
    },
    {
      programId, dealId: null, origen: "calendly", closerUserId: closer,
      emailLead: "suelta@correo.co", resultado: "agendada",
      fechaAgenda: new Date("2026-10-01T15:00:00-05:00"),
    },
    {
      programId: otroPrograma.id, dealId: dealOtroPrograma.id,
      closerUserId: closer, emailLead: leadOtroPrograma.emailNormalizado, resultado: "show",
    },
  ]).returning();
  llamadaDealPropio = callPropio.id;
  llamadaComoCloser = callComoCloser.id;
  llamadaAjena = callAjena.id;
  llamadaSuelta = callSuelta.id;
  llamadaOtroPrograma = callOtroPrograma.id;
});

afterAll(async () => {
  await cerrar();
});

describe("llamadaVisiblePara", () => {
  it("deja ver todo al alcance total", () => {
    expect(llamadaVisiblePara({ tipo: "todos" }, { ownerUserId: otroCloser, closerUserId: null })).toBe(true);
  });

  it("deja ver al dueño o al closer de la llamada, pero no a un tercero", () => {
    const alcance = { tipo: "dueno", userId: closer } as const;
    expect(llamadaVisiblePara(alcance, { ownerUserId: closer, closerUserId: otroCloser })).toBe(true);
    expect(llamadaVisiblePara(alcance, { ownerUserId: otroCloser, closerUserId: closer })).toBe(true);
    expect(llamadaVisiblePara(alcance, { ownerUserId: otroCloser, closerUserId: otroCloser })).toBe(false);
  });
});

describe("llamadasDelPrograma", () => {
  it("con alcance total incluye llamadas de todos los deals y nunca sueltas", async () => {
    const filas = await llamadasDelPrograma(db, programId, { tipo: "todos" });
    expect(filas.map((fila) => fila.callId).sort()).toEqual([llamadaDealPropio, llamadaComoCloser, llamadaAjena].sort());
    expect(filas.some((fila) => fila.callId === llamadaSuelta || fila.dealId == null)).toBe(false);
  });

  it("con alcance de dueño incluye lo propio por deal o llamada y excluye lo ajeno y lo suelto", async () => {
    const filas = await llamadasDelPrograma(db, programId, { tipo: "dueno", userId: closer });
    expect(filas.map((fila) => fila.callId).sort()).toEqual([llamadaDealPropio, llamadaComoCloser].sort());
  });

  it("el filtro de closer no puede ensanchar el alcance", async () => {
    const filas = await llamadasDelPrograma(
      db,
      programId,
      { tipo: "dueno", userId: closer },
      { closerUserId: otroCloser },
    );
    expect(filas.map((fila) => fila.callId)).toEqual([llamadaDealPropio]);
    expect(filas.some((fila) => fila.callId === llamadaAjena)).toBe(false);
  });

  it("filtra el día de Bogotá, no la zona de la máquina", async () => {
    const filas = await llamadasDelPrograma(db, programId, { tipo: "todos" }, {
      desde: "2026-09-29",
      hasta: "2026-09-29",
    });
    expect(filas.map((fila) => fila.callId)).toEqual([llamadaComoCloser]);
  });

  it("filtra por el día de la llamada (no el de la agenda), acepta un periodo sin `fecha` y ordena por la llamada", async () => {
    await db.update(calls).set({
      createdAt: new Date("2026-10-02T10:00:00-05:00"),
      fechaAgenda: new Date("2026-10-06T10:00:00-05:00"),
      fechaLlamada: new Date("2026-10-09T10:00:00-05:00"),
    }).where(eq(calls.id, llamadaDealPropio));

    const alcance = { tipo: "todos" as const };
    const delDia = await filtroDeLlamadasDesdeUrl(db, programId, alcance, {
      fecha: "desconocida",
      periodo: "custom",
      a_desde: "2026-10-09",
      a_hasta: "2026-10-09",
    });
    expect((await llamadasDelPrograma(db, programId, alcance, delDia)).map((fila) => fila.callId))
      .toContain(llamadaDealPropio);

    for (const dia of ["2026-10-06", "2026-10-02"]) {
      const otroDia = await llamadasDelPrograma(db, programId, alcance, { desde: dia, hasta: dia });
      expect(otroDia.map((fila) => fila.callId)).not.toContain(llamadaDealPropio);
    }

    await db.update(calls).set({
      fechaAgenda: new Date("2026-10-05T10:00:00-05:00"),
      fechaLlamada: new Date("2026-10-10T10:00:00-05:00"),
    }).where(eq(calls.id, llamadaComoCloser));
    const ordenadas = await llamadasDelPrograma(db, programId, alcance, {
      desde: "2026-10-01",
      orden: "llamada:asc",
    });
    expect(ordenadas.map((fila) => fila.callId)).toEqual([llamadaDealPropio, llamadaComoCloser]);
  });

  it("filtra por la cohorte del deal y una cohorte de otro programa no casa", async () => {
    const alcance = { tipo: "todos" as const };
    const propias = await llamadasDelPrograma(db, programId, alcance, { cohortId: cohorteId });
    expect(propias.map((fila) => fila.callId).sort()).toEqual(
      [llamadaDealPropio, llamadaComoCloser, llamadaAjena].sort(),
    );
    await expect(
      llamadasDelPrograma(db, programId, alcance, { cohortId: cohorteOtroProgramaId }),
    ).resolves.toEqual([]);
  });

  // falla si elegir varias cohortes deja de traer las llamadas de todas (o deja pasar las de una tercera).
  it("con varias cohortes trae las llamadas de cualquiera de ellas y ninguna de otra", async () => {
    const [c2, c3] = await insertarCiclosDePrueba(db, [
      { programId, codigo: "C2", fechaInicioVentas: "2026-10-31", fechaCierreVentas: "2026-11-30" },
      { programId, codigo: "C3", fechaInicioVentas: "2026-12-01", fechaCierreVentas: "2026-12-31" },
    ]);
    const llamadaEn = async (cohortId: string, correo: string) => {
      const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: correo, nombre: correo }).returning();
      const [deal] = await db.insert(deals).values({ programId, leadId: lead.id, cohortId, etapa: "agendado", ownerUserId: closer }).returning();
      const [llamada] = await db.insert(calls).values({ programId, dealId: deal.id, closerUserId: closer, emailLead: correo, resultado: "show" }).returning();
      return llamada.id;
    };
    const enC2 = await llamadaEn(c2.id, "c2@correo.co");
    const enC3 = await llamadaEn(c3.id, "c3@correo.co");

    const alcance = { tipo: "todos" as const };
    const filtro = await filtroDeLlamadasDesdeUrl(db, programId, alcance, { cohorte: `${cohorteId},${c2.id}` });
    const ids = (await llamadasDelPrograma(db, programId, alcance, filtro)).map((fila) => fila.callId);
    expect(ids.sort()).toEqual([llamadaDealPropio, llamadaComoCloser, llamadaAjena, enC2].sort());
    expect(ids).not.toContain(enC3);
  });

  it("mantiene las opciones de closer, incluidas las de llamadas sueltas", async () => {
    const opciones = await opcionesDeLlamadas(db, programId);
    expect(opciones.closers).toEqual([
      { id: closer, nombre: "Ana" },
      { id: otroCloser, nombre: "Beto" },
    ]);
  });
});

describe("visibilidadDeLlamada", () => {
  it("devuelve dueño, closer y deal de la llamada", async () => {
    await expect(visibilidadDeLlamada(db, programId, llamadaDealPropio)).resolves.toEqual({
      ownerUserId: closer,
      closerUserId: otroCloser,
      dealId: dealPropio,
    });
  });

  it("devuelve la suelta y no encuentra un id de otro programa", async () => {
    await expect(visibilidadDeLlamada(db, programId, llamadaSuelta)).resolves.toEqual({
      ownerUserId: null,
      closerUserId: closer,
      dealId: null,
    });
    await expect(visibilidadDeLlamada(db, programId, llamadaOtroPrograma)).resolves.toBeNull();
  });
});
