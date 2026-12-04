import { abonoDePrueba } from "./helpers/catalogo-de-prueba";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { calls, cohorts, dealEtapaHistorial, deals, leads, programs, sources, submissions, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { cajaPorOrigen, cajaRecaudada, type VistaDeCohorte } from "@/lib/queries/dashboard";
import { armarVistaDelDashboard, type VistaDelDashboard } from "@/lib/queries/vista-dashboard";
import { armarVistaDeHoy, contextoDelDia, horizontesDeCupos } from "@/lib/queries/vista-hoy";
import { detalleDeCifra } from "@/lib/queries/vista-metrica";
import { embudoDelRango } from "@/lib/queries/dashboard";
import { listaDeMetrica, resumenDeMetrica } from "@/lib/queries/metricas-con-filas";
import { grupoDeCitas } from "@/lib/queries/tasas-del-grupo";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { duenoDePrueba } from "./helpers/dueno-de-prueba";

/**
 * Hub › Hoy (ticket 252). Hoy no calcula métricas: ordena las de `armarVistaDelDashboard` con el periodo
 * de hoy. Lo que sí agrega (el contexto) se prueba aquí; la definición central de caja por origen también
 * vive en este archivo histórico y se compara con `cajaRecaudada`.
 */

const cohorte = (ventana: VistaDeCohorte["ventana"]): VistaDeCohorte => ({
  cohorteId: "c-1", codigo: "C3", meta: 50, vendidos: 20, vendidosDelCloser: null, faltan: 30, ventana,
});
const VENTANA = {
  inicio: "2026-09-25", cierre: "2026-11-06", dia: 13, total: 32, habilesRestantes: 20,
  metaDinamica: 1.5, metaLineal: 50 / 32, esperado: 20.3, cumplimiento: 0.985,
};

describe("la línea de contexto (252)", () => {
  it("el 14-oct-2026: semana día 3 de 5, octubre día 10 de 22, la cohorte en su día", () => {
    expect(contextoDelDia("2026-10-14", cohorte(VENTANA))).toEqual({
      semana: { dia: 3, total: 5 },
      mes: { mes: "2026-10", dia: 10, total: 22 },
      cohorte: { codigo: "C3", dia: 13, total: 32 },
    });
  });

  it("un sábado cuenta como el viernes y el lunes abre la semana", () => {
    expect(contextoDelDia("2026-10-17", null).semana).toEqual({ dia: 5, total: 5 });
    expect(contextoDelDia("2026-10-19", null).semana).toEqual({ dia: 1, total: 5 });
  });

  it("un domingo es el último día de su semana, no el primero de la siguiente", () => {
    expect(contextoDelDia("2026-10-18", null).semana).toEqual({ dia: 5, total: 5 });
  });

  it("cruza el fin de mes y de año sin moverse de día", () => {
    expect(contextoDelDia("2026-12-31", null).mes).toEqual({ mes: "2026-12", dia: 23, total: 23 });
    expect(contextoDelDia("2027-01-01", null).mes).toEqual({ mes: "2027-01", dia: 1, total: 21 });
  });

  it("sin cohorte o sin ventana declarada no inventa días", () => {
    expect(contextoDelDia("2026-10-14", null).cohorte).toBeNull();
    expect(contextoDelDia("2026-10-14", cohorte(null)).cohorte).toBeNull();
  });
});

describe("los cupos del día, la semana, la cohorte y el mes (252)", () => {
  const vista = (cambios: Partial<VistaDelDashboard>) => ({
    cohorte: cohorte(VENTANA),
    embudo: { cierres: 3 },
    metasDelMes: {
      mesSinVentana: false, metaCupos: 30, vendidos: 12, cumplimiento: 0.9,
      compensacionSemanal: { desde: "2026-10-12", hasta: "2026-10-18", meta: 8, vendidos: 4, faltan: 4, porDia: 2, diasHabilesRestantes: 2 },
    },
    ...cambios,
  }) as unknown as VistaDelDashboard;

  it("cada número sale tal cual de la vista: no se recalcula", () => {
    expect(horizontesDeCupos(vista({}))).toEqual([
      { clave: "dia", meta: 1.5, real: 3, cumplimiento: 2 },
      { clave: "semana", meta: 8, real: 4, cumplimiento: 0.5 },
      { clave: "cohorte", meta: 50, real: 20, cumplimiento: 0.985 },
      { clave: "mes", meta: 30, real: 12, cumplimiento: 0.9 },
    ]);
  });

  it("sin cohorte, sin semana o sin ventana en el mes: meta nula y cumplimiento nulo, nunca cero", () => {
    const sinNada = horizontesDeCupos(vista({
      cohorte: null,
      metasDelMes: { mesSinVentana: true, metaCupos: 0, vendidos: 0, cumplimiento: null, compensacionSemanal: null } as never,
    }));
    for (const h of sinNada) {
      expect(h.meta).toBeNull();
      expect(h.cumplimiento).toBeNull();
    }
  });

  it("con la meta del día ya cumplida (meta dinámica 0) el cumplimiento no divide por cero", () => {
    const [dia] = horizontesDeCupos(vista({ cohorte: cohorte({ ...VENTANA, metaDinamica: 0 }) }));
    expect(dia).toEqual({ clave: "dia", meta: 0, real: 3, cumplimiento: null });
  });
});

describe("la caja de hoy por origen (252)", () => {
  const HOY = "2026-10-14";
  let db: Db;
  let cerrar: () => Promise<void>;
  let vaciar: () => Promise<void>;

  beforeAll(async () => {
    ({ db, cerrar, vaciar } = await crearBaseReutilizable());
  });

  afterAll(async () => cerrar());

  async function sembrar() {
    const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "programa-a", nombre: "Programa A" }).returning();
    const [otro] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "programa-b", nombre: "Programa B" }).returning();
    const deal = async (programId: string, correo: string, vendidoEl: string) => {
      const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: correo }).returning();
      const [d] = await db.insert(deals).values({ programId, leadId: lead.id, etapa: "ganado_parcial", valorVendidoUsd: "797", ownerUserId: await duenoDePrueba(db, programId) }).returning();
      await db.insert(dealEtapaHistorial).values({ dealId: d.id, de: "atendido", a: "ganado_parcial", fecha: new Date(`${vendidoEl}T15:00:00Z`) });
      return d;
    };
    const deHoy = await deal(programa.id, "hoy@retia.co", HOY);
    const deAntes = await deal(programa.id, "antes@retia.co", "2026-10-02");
    const ajeno = await deal(otro.id, "ajeno@retia.co", HOY);
    const [gerente] = await db.insert(users).values({ email: "gerente@retia.co", rol: "gerente" }).returning();
    await abonoDePrueba(db, [
      { dealId: deHoy.id, programId: programa.id, fecha: HOY, monto: "300", moneda: "USD" },
      { dealId: deAntes.id, programId: programa.id, fecha: HOY, monto: "200", moneda: "USD" },
      { dealId: deAntes.id, programId: programa.id, fecha: HOY, monto: "400000", moneda: "COP" },
      // Fecha la venta anterior antes del rango que usa el caso de varios días.
      { dealId: deAntes.id, programId: programa.id, fecha: "2026-10-02", monto: "10", moneda: "USD" },
      // Ayer no es caja de hoy.
      { dealId: deAntes.id, programId: programa.id, fecha: "2026-10-13", monto: "100", moneda: "USD" },
      { dealId: deAntes.id, programId: programa.id, fecha: "2026-10-13", monto: "50", moneda: "USD", concepto: "adicional" },
      // Anulado: no cuenta en ninguna parte (ADR 0026).
      { dealId: deHoy.id, programId: programa.id, fecha: HOY, monto: "999", moneda: "USD", anuladoEn: new Date(), anuladoPor: gerente.id, motivoAnulacion: "tecleo" },
      // Otro programa: frontera (ADR 0043).
      { dealId: ajeno.id, programId: otro.id, fecha: HOY, monto: "1500", moneda: "USD" },
    ]);
    return programa;
  }

  // Estas lecturas (`cajaPorOrigen`, `cajaRecaudada`, la vista) no escriben: una siembra para todas.
  describe("lecturas sobre una misma siembra", () => {
    let programa: Awaited<ReturnType<typeof sembrar>>;

    beforeAll(async () => {
      await vaciar();
      programa = await sembrar();
    }, 60_000);

    it("separa lo de las ventas de hoy de lo que completa ventas anteriores", async () => {
      expect(await cajaPorOrigen({ programId: programa.id, rango: { desde: HOY, hasta: HOY }, claveCloser: null }, db)).toEqual([
        { moneda: "COP", total: 400000, deVentasDelPeriodo: 0, completanVentasAnteriores: 400000, adicionales: 0 },
        { moneda: "USD", total: 500, deVentasDelPeriodo: 300, completanVentasAnteriores: 200, adicionales: 0 },
      ]);
    });

    it("el total por moneda es la misma caja de Dinero (cajaRecaudada) y de la vista de hoy", async () => {
      const rango = { desde: HOY, hasta: HOY };
      const [porOrigen, deDinero, vista] = await Promise.all([
        cajaPorOrigen({ programId: programa.id, rango, claveCloser: null }, db),
        cajaRecaudada({ programId: programa.id, rango, claveCloser: null }, db),
        armarVistaDelDashboard({ programId: programa.id, hoy: HOY, preset: "hoy", periodo: { preset: "hoy" } }, db),
      ]);
      const ordenar = (filas: { moneda: string; total: number }[]) =>
        filas.map(({ moneda, total }) => ({ moneda, total })).sort((a, b) => a.moneda.localeCompare(b.moneda));
      expect(ordenar(porOrigen)).toEqual(ordenar(deDinero));
      expect(ordenar(porOrigen)).toEqual(ordenar(vista.caja));
      for (const fila of porOrigen) {
        expect(fila.deVentasDelPeriodo + fila.completanVentasAnteriores + fila.adicionales).toBeCloseTo(fila.total, 2);
      }
    });

    it("en varios días separa los adicionales antes de clasificar la fecha de la venta", async () => {
      expect(await cajaPorOrigen({
        programId: programa.id,
        rango: { desde: "2026-10-13", hasta: HOY },
        claveCloser: null,
      }, db)).toEqual([
        { moneda: "COP", total: 400000, deVentasDelPeriodo: 0, completanVentasAnteriores: 400000, adicionales: 0 },
        { moneda: "USD", total: 650, deVentasDelPeriodo: 300, completanVentasAnteriores: 300, adicionales: 50 },
      ]);
    });
  });

  describe("siembra por test", () => {
    beforeEach(async () => {
      await vaciar();
    }, 60_000);

    it("las ventas del día de Hoy son los cierres de hoy de Comercial", async () => {
      const programa = await sembrar();
      await db.insert(calls).values({ programId: programa.id, fechaAgenda: new Date(`${HOY}T14:00:00Z`), resultado: "show" });
      const vista = await armarVistaDelDashboard({ programId: programa.id, hoy: HOY, preset: "hoy", periodo: { preset: "hoy" } }, db);
      const [dia] = horizontesDeCupos(vista);
      expect(dia.real).toBe(vista.embudo.cierres);
      expect(dia.real).toBe(1);
    });

    it("sin abonos hoy la caja es 0 en la moneda del programa (D-3), no un vacío", async () => {
      const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "vacio", nombre: "Vacío" }).returning();
      expect(await cajaPorOrigen({ programId: programa.id, rango: { desde: HOY, hasta: HOY }, claveCloser: null }, db)).toEqual([
        { moneda: "USD", total: 0, deVentasDelPeriodo: 0, completanVentasAnteriores: 0, adicionales: 0 },
      ]);
    });

    it("arma un día pasado con ventas, metas y contexto como estaban al cierre", async () => {
      const dia = "2026-10-14";
      const [programa] = await db.insert(programs).values({
        ...PROGRAMA_DE_PRUEBA,
        slug: "dia-armado",
        nombre: "Día armado",
      }).returning();
      const [cohorteActiva] = await db.insert(cohorts).values({
        programId: programa.id,
        codigo: "C10",
        metaCupos: 10,
        fechaInicioClases: "2026-11-01",
        fechaInicioVentas: "2026-10-12",
        fechaCierreVentas: "2026-10-16",
      }).returning();
      let secuencia = 0;
      const venta = async (vendidoEl: string) => {
        secuencia += 1;
        const [lead] = await db.insert(leads).values({
          fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA,
          programId: programa.id,
          emailNormalizado: `venta-${secuencia}@retia.co`,
        }).returning();
        const [deal] = await db.insert(deals).values({
          programId: programa.id,
          leadId: lead.id,
          cohortId: cohorteActiva.id,
          ownerUserId: await duenoDePrueba(db, programa.id),
          etapa: "ganado_parcial",
        }).returning();
        await db.insert(dealEtapaHistorial).values({
          dealId: deal.id,
          a: "ganado_parcial",
          fecha: new Date(`${vendidoEl}T11:00:00-05:00`),
        });
      };
      await venta("2026-10-13");
      await venta(dia);
      await venta("2026-10-15");

      const resultado = await armarVistaDeHoy({ programId: programa.id, dia }, db);
      expect(resultado.vista.cohorte?.vendidos).toBe(2);
      expect(resultado.vista.cohorte?.ventana?.metaDinamica).toBeCloseTo(9 / 3); // meta de apertura del 14: faltaban 9 (la del 14 no se descuenta), 3 habiles (352)
      expect(resultado.horizontes.find((h) => h.clave === "dia")?.real).toBe(1);
      expect(resultado.horizontes.find((h) => h.clave === "semana")?.real).toBe(2);
      expect(resultado.vista.metasDelMes.vendidos).toBe(2);
      expect(resultado.contexto).toEqual({
        semana: { dia: 3, total: 5 },
        mes: { mes: "2026-10", dia: 10, total: 22 },
        cohorte: { codigo: "C10", dia: 3, total: 5 },
      });
    });

    it("cuenta solo las citas reagendadas vigentes del día", async () => {
      const dia = "2026-10-14";
      const [programa] = await db.insert(programs).values({
        ...PROGRAMA_DE_PRUEBA,
        slug: "reagendadas",
        nombre: "Reagendadas",
      }).returning();
      const [gerente] = await db.insert(users).values({ email: "anula@retia.co", rol: "gerente" }).returning();
      await db.insert(calls).values([
        { programId: programa.id, fechaAgenda: new Date(`${dia}T10:00:00-05:00`), resultado: "reagendada" },
        {
          programId: programa.id,
          fechaAgenda: new Date(`${dia}T11:00:00-05:00`),
          resultado: "reagendada",
          anuladoEn: new Date(`${dia}T12:00:00-05:00`),
          anuladoPor: gerente.id,
          motivoAnulacion: "Corrección",
        },
        { programId: programa.id, fechaAgenda: new Date("2026-10-15T10:00:00-05:00"), resultado: "reagendada" },
      ]);

      const resultado = await armarVistaDeHoy({ programId: programa.id, dia }, db);
      expect(resultado.vista.embudo.reagendadas).toBe(1);
    });

    it("agendasCreadas coincide con el resumen de la lista del mismo día", async () => {
      const dia = "2026-10-14";
      const [programa] = await db.insert(programs).values({
        ...PROGRAMA_DE_PRUEBA,
        slug: "agendas-creadas",
        nombre: "Agendas creadas",
      }).returning();
      await db.insert(calls).values([
        {
          programId: programa.id,
          fechaAgenda: new Date("2026-10-20T10:00:00-05:00"),
          createdAt: new Date(`${dia}T09:00:00-05:00`),
        },
        {
          programId: programa.id,
          fechaAgenda: new Date("2026-10-21T10:00:00-05:00"),
          createdAt: new Date(`${dia}T15:00:00-05:00`),
        },
        {
          programId: programa.id,
          fechaAgenda: new Date("2026-10-20T10:00:00-05:00"),
          createdAt: new Date("2026-10-13T15:00:00-05:00"),
        },
      ]);

      const resultado = await armarVistaDeHoy({ programId: programa.id, dia }, db);
      const detalle = await detalleDeCifra("agendas_creadas", {
        programId: programa.id,
        slug: programa.slug,
        hoy: dia,
        periodo: resultado.vista.periodo,
        claveCloser: null,
        origen: `/p/${programa.slug}/hub?seccion=hoy`,
      }, db);
      expect(resultado.agendasCreadas).toBe(2);
      expect(resultado.agendasCreadas).toBe(detalle.resumen.subtotal.cantidad);
    });

    it("registros cuenta completos y parciales sin completar del día y coincide con su lista", async () => {
      const dia = "2026-10-14";
      const [programa, otroPrograma] = await db.insert(programs).values([
        { ...PROGRAMA_DE_PRUEBA, slug: "registros", nombre: "Registros" },
        { ...PROGRAMA_DE_PRUEBA, slug: "registros-otro", nombre: "Registros otro" },
      ]).returning();
      const [fuente, fuenteAjena] = await db.insert(sources).values([
        { programId: programa.id, nombre: "Typeform" },
        { programId: otroPrograma.id, nombre: "Typeform otro" },
      ]).returning();
      const [persona, personaAjena] = await db.insert(leads).values([
        { fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programa.id, emailNormalizado: "repite@retia.co" },
        { fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: otroPrograma.id, emailNormalizado: "repite@retia.co" },
      ]).returning();
      await db.insert(submissions).values([
        { leadId: persona.id, sourceId: fuente.id, token: "completo-1", fechaEnvio: new Date(`${dia}T08:00:00-05:00`) },
        { leadId: persona.id, sourceId: fuente.id, token: "completo-2", fechaEnvio: new Date(`${dia}T23:30:00-05:00`) },
        { leadId: persona.id, sourceId: fuente.id, token: "parcial", esParcial: true, fechaEnvio: new Date(`${dia}T12:00:00-05:00`) },
        { leadId: persona.id, sourceId: fuente.id, token: "otro-dia", fechaEnvio: new Date("2026-10-13T12:00:00-05:00") },
        { leadId: personaAjena.id, sourceId: fuenteAjena.id, token: "otro-programa", fechaEnvio: new Date(`${dia}T12:00:00-05:00`) },
      ]);

      const resultado = await armarVistaDeHoy({ programId: programa.id, dia }, db);
      const detalle = await detalleDeCifra("registros", {
        programId: programa.id,
        slug: programa.slug,
        hoy: dia,
        periodo: resultado.vista.periodo,
        claveCloser: null,
        origen: `/p/${programa.slug}/hub?seccion=hoy`,
      }, db);

      // 2 completos + 1 parcial de quien nunca completó (429); antes el total era 2.
      expect(resultado.registros).toBe(3);
      expect(resultado.registrosParciales).toBe(1);
      expect(resultado.registros).toBe(detalle.resumen.subtotal.cantidad);
    });
  });
});

describe("367: citas vivas y canceladas aparte", () => {
  const DIA = "2026-11-03";
  const AHORA = new Date(`${DIA}T12:00:00-05:00`);
  let db: Db;
  let cerrar: () => Promise<void>;
  let vaciar: () => Promise<void>;

  beforeAll(async () => ({ db, cerrar, vaciar } = await crearBaseReutilizable()));
  beforeEach(async () => vaciar());
  afterAll(async () => cerrar());

  it("la cifra, todas las filas y el desglose conservan vigencia y programa", async () => {
    const [programa, otro] = await db.insert(programs).values([
      { ...PROGRAMA_DE_PRUEBA, slug: "citas-vivas", nombre: "Citas vivas" },
      { ...PROGRAMA_DE_PRUEBA, slug: "citas-ajenas", nombre: "Citas ajenas" },
    ]).returning();
    const [gerente] = await db.insert(users).values({ email: "gerente-citas@retia.co", rol: "gerente" }).returning();
    const [leadCancelado] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programa.id, emailNormalizado: "cancelado@retia.co" }).returning();
    const [dealCancelado] = await db.insert(deals).values({ programId: programa.id, leadId: leadCancelado.id, etapa: "agendado" }).returning();
    const base = { programId: programa.id };
    await db.insert(calls).values([
      { ...base, fechaAgenda: new Date(`${DIA}T09:00:00-05:00`), resultado: "agendada" },
      { ...base, fechaAgenda: new Date(`${DIA}T15:00:00-05:00`), resultado: "agendada" },
      { ...base, fechaAgenda: new Date(`${DIA}T10:00:00-05:00`), resultado: "show" },
      { ...base, fechaAgenda: new Date(`${DIA}T10:30:00-05:00`), resultado: "no_show" },
      { ...base, fechaAgenda: new Date(`${DIA}T11:00:00-05:00`), resultado: "reagendada" },
      { ...base, dealId: dealCancelado.id, fechaAgenda: new Date(`${DIA}T11:30:00-05:00`), resultado: "cancelada" },
      { ...base, fechaAgenda: new Date(`${DIA}T08:00:00-05:00`), resultado: "cancelada", anuladoEn: AHORA, anuladoPor: gerente.id, motivoAnulacion: "Corrección" },
      { programId: otro.id, fechaAgenda: new Date(`${DIA}T11:30:00-05:00`), resultado: "cancelada" },
    ]);
    const alcance = { programId: programa.id, rango: { desde: DIA, hasta: DIA }, claveCloser: null };
    const embudo = await embudoDelRango(alcance, db, AHORA);
    const [agendas, canceladas, resumenAgendas, resumenCanceladas] = await Promise.all([
      listaDeMetrica("agendas", { ...alcance, hoy: DIA, ahora: AHORA }, 1, db).then(([x]) => x),
      listaDeMetrica("canceladas", { ...alcance, hoy: DIA, ahora: AHORA }, 1, db).then(([x]) => x),
      resumenDeMetrica("agendas", { ...alcance, hoy: DIA, ahora: AHORA }, db).then(([x]) => x),
      resumenDeMetrica("canceladas", { ...alcance, hoy: DIA, ahora: AHORA }, db).then(([x]) => x),
    ]);

    // La reagendada ya no cuenta como cita: su reemplazo es otra fila (D-18).
    expect(embudo.agendas).toBe(4);
    expect(embudo.canceladas).toBe(1);
    expect(agendas.filas).toHaveLength(embudo.agendas);
    expect(canceladas.filas).toHaveLength(embudo.canceladas);
    expect(resumenAgendas.subtotal.cantidad).toBe(agendas.filas.length);
    expect(resumenCanceladas.subtotal.cantidad).toBe(canceladas.filas.length);
    expect(Object.values(embudo.estadosDeCitas).reduce((total, cantidad) => total + cantidad, 0)).toBe(embudo.agendas);

    const grupo = await grupoDeCitas(db, { programId: programa.id, rango: alcance.rango, ahora: new Date(`${DIA}T23:00:00-05:00`) });
    expect(grupo.tasas.deals).toBe(1);
    expect(grupo.tasas.conShow).toBe(0);
  });
});
