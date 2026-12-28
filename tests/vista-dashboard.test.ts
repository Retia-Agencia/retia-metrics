import { abonoDePrueba, skuVirtualDePrueba } from "./helpers/catalogo-de-prueba";
import { afterAll, beforeAll, beforeEach, describe, expect, it, afterEach, vi } from "vitest";
import { calls, deals, dealEtapaHistorial, leads, programs, reglasComision, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { armarVistaDelDashboard } from "@/lib/queries/vista-dashboard";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

// La cohorte activa se deduce de su ventana y del día de hoy (ADR 0137 punto 5): el test fija
// un día dentro de las ventanas que siembra, en vez de marcar la cohorte activa a mano.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-09-15T17:00:00.000Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

/**
 * Ticket 005 — el armado de la vista del dashboard.
 *
 * Esto NO vuelve a probar las consultas del 004 (eso es `tests/dashboard.test.ts`):
 * prueba el pegamento, que es donde se rompen las cosas. Que el closer elegido llegue
 * a todas las consultas menos al comparativo, que el preset que sale sea el que de
 * verdad se uso, y que el selector no pierda al closer que uno acaba de elegir.
 */

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programaA: string;

const HOY = "2026-09-15";

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => {
  await vaciar();
  const [p] = await db
    .insert(programs)
    .values({ ...PROGRAMA_DE_PRUEBA, slug: "programa-a", nombre: "Programa A" })
    .returning();
  programaA = p.id;
}, 60_000);

afterAll(async () => {
  await cerrar();
});

async function sembrarDosClosers() {
  const fecha = new Date("2026-09-15T14:00:00Z");
  const [ana, beto] = await db.insert(users).values([
    { email: "ana@vd.test", rol: "closer", closerId: "Ana" },
    { email: "beto@vd.test", rol: "closer", closerId: "Beto" },
  ]).returning();
  await db.insert(calls).values([
    { programId: programaA, closerUserId: ana.id, fechaAgenda: fecha, resultado: "cerrada" },
    { programId: programaA, closerUserId: beto.id, fechaAgenda: fecha, resultado: "no_show" },
  ]);
  const [lead] = await db
    .insert(leads)
    .values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programaA, emailNormalizado: "ana@correo.co" })
    .returning();
  const [deal] = await db
    .insert(deals)
    // Closer solo historico (texto "Ana", sin cuenta): una venta sin dueño solo existe como historia migrada (ADR 0122).
    .values({ leadId: lead.id, programId: programaA, etapa: "ganado_parcial", huellaMigracion: "hoja:vista-dashboard-ana" })
    .returning();
  await abonoDePrueba(db, {
    dealId: deal.id,
    programId: programaA,
    closerId: "Ana",
    fecha: HOY,
    monto: "100.00",
    moneda: "USD",
  });
  return { anaId: ana.id };
}

describe("el closer elegido acota la vista, menos el comparativo", () => {
  it("con closer, el embudo y la caja son suyos y el comparativo sigue mostrando a todos (ADR 0009)", async () => {
    const { anaId } = await sembrarDosClosers();

    const vista = await armarVistaDelDashboard(
      { programId: programaA, hoy: HOY, preset: "hoy", claveCloser: anaId },
      db,
    );

    expect(vista.embudo.agendas).toBe(1);
    expect(vista.caja).toEqual([{ moneda: "USD", total: 100 }]);
    // El comparativo es lo que garantiza "todos ven todo": nunca se acota.
    expect(vista.comparativo.map((c) => c.closerId).sort()).toEqual(["Ana", "Beto"]);
  });

  it("muestra las ventas sin dueño en una fila sin closer", async () => {
    const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programaA, emailNormalizado: "sin-closer@retia.co" }).returning();
    // Venta sin dueño: solo existe como historia migrada (ADR 0122).
    const [deal] = await db.insert(deals).values({ programId: programaA, leadId: lead.id, etapa: "ganado_parcial", huellaMigracion: "hoja:vista-dashboard-sin-dueno" }).returning();
    await db.insert(dealEtapaHistorial).values({
      dealId: deal.id,
      a: "ganado_parcial",
      fecha: new Date("2026-09-15T10:00:00-05:00"),
    });

    const vista = await armarVistaDelDashboard(
      { programId: programaA, hoy: HOY, preset: "hoy" },
      db,
    );

    expect(vista.comparativo).toContainEqual(expect.objectContaining({ closerId: null, cierres: 1 }));
  });
});

describe("el preset que sale es el que de verdad se uso", () => {
  it("pedir el rango de la cohorte sin cohorte activa devuelve hoy, no una ventana inventada", async () => {
    const vista = await armarVistaDelDashboard(
      { programId: programaA, hoy: HOY, preset: "cohorte" },
      db,
    );

    expect(vista.cohorte).toBeNull();
    expect(vista.seleccion.preset).toBe("hoy");
    expect(vista.seleccion.rango).toEqual({ desde: HOY, hasta: HOY });
  });

  it("con cohorte activa, el rango va del inicio de ventas a hoy (ADR 0022)", async () => {
    await insertarCiclosDePrueba(db, {
      programId: programaA,
      codigo: "C2",
      metaCupos: 30,
      fechaInicioClases: "2026-09-22",
      fechaInicioVentas: "2026-08-14",
      fechaCierreVentas: "2026-09-21",
    });

    const vista = await armarVistaDelDashboard(
      { programId: programaA, hoy: HOY, preset: "cohorte" },
      db,
    );

    // El enlace viejo `rango=cohorte` es "Desde el inicio" de la cohorte activa (377): ya no es un atajo propio.
    expect(vista.periodo.preset).toBe("desde_el_inicio");
    expect(vista.seleccion.rango).toEqual({ desde: "2026-08-14", hasta: HOY });
    expect(vista.cohorte!.codigo).toBe("C2");
  });
});

describe("el selector de closer", () => {
  it("ofrece a los closers CON CUENTA que tuvieron actividad, con su users.id como valor", async () => {
    // Un closer con cuenta que es dueño de un deal del programa: el selector lo ofrece
    // con su `users.id` como valor y su etiqueta visible (Decision 5, ticket 167). Los
    // closers solo históricos (texto sin cuenta) no se ofrecen; el comparativo los sigue
    // mostrando como filas.
    const [ana] = await db.insert(users).values({ email: "ana@retia.co", rol: "closer", closerId: "Ana" }).returning();
    const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programaA, emailNormalizado: "lead@retia.co" }).returning();
    await db.insert(deals).values({ programId: programaA, leadId: lead.id, ownerUserId: ana.id, etapa: "ganado_parcial" });

    const vista = await armarVistaDelDashboard(
      { programId: programaA, hoy: HOY, preset: "custom", desde: "2026-01-01", hasta: "2026-01-31", claveCloser: ana.id },
      db,
    );

    expect(vista.closers).toEqual([{ id: ana.id, label: "Ana" }]);
    expect(vista.claveCloser).toBe(ana.id);
  });
});


it("la anterior es del mismo programa y A nuevo alimenta las consultas existentes", async () => {
  await sembrarDosClosers();
  const [otro] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "otro", nombre: "Otro" }).returning();
  const base = { metaCupos: 30 };
  const ciclos = await insertarCiclosDePrueba(db, [
    { ...base, programId: programaA, codigo: "C2", fechaInicioClases: "2026-10-01", fechaInicioVentas: "2026-09-01", fechaCierreVentas: "2026-09-30" },
    { ...base, programId: programaA, codigo: "C1", fechaInicioClases: "2026-09-01", fechaInicioVentas: "2026-08-03", fechaCierreVentas: "2026-08-31" },
    { ...base, programId: otro.id, codigo: "AJENA", fechaInicioClases: "2026-09-20", fechaInicioVentas: "2026-09-01", fechaCierreVentas: "2026-09-19" },
  ]);
  // ADR 0151: el inicio de clases que ordena las anteriores es el de los SKUs de cada ciclo.
  for (const ciclo of ciclos) await skuVirtualDePrueba(db, ciclo.id);
  const vista = await armarVistaDelDashboard({ programId: programaA, hoy: HOY, preset: "hoy", periodo: { preset: "desde_el_inicio" } }, db);
  expect(vista.periodo.b).toEqual({ desde: "2026-08-03", hasta: "2026-08-17" });
  expect(vista.anterior).not.toBeNull();
  expect(vista.seleccion.rango).toEqual(vista.periodo.a);
  expect(vista.embudo.agendas).toBe(2);
  const previa = await armarVistaDelDashboard({ programId: programaA, hoy: HOY, preset: "hoy", periodo: { preset: "desde_el_inicio", cohorteVieja: "anterior" }, filtroDeCohorte: {} }, db);
  expect(previa.seleccion.rango).toEqual({ desde: "2026-08-03", hasta: HOY });
  expect(previa.embudo.agendas).toBe(0);
  expect(previa.periodo.b).toBeNull();
  expect(previa.anterior).toBeNull();
});

it("arma contratado, comisión, descuento, ventas por cohorte y las tres cifras del dinero", async () => {
  const [closer] = await db.insert(users).values({ email: "dinero@retia.co", rol: "closer", closerId: "Dinero" }).returning();
  const [cohorte] = await insertarCiclosDePrueba(db, {
    programId: programaA,
    codigo: "DIN",
    metaCupos: 10,
    fechaInicioClases: "2026-10-01",
    fechaInicioVentas: HOY,
    fechaCierreVentas: "2026-09-30",
  });
  await skuVirtualDePrueba(db, cohorte.id, "100");
  await db.insert(reglasComision).values({ programId: programaA, userId: closer.id, vigenteDesde: "2026-01-01", porcentaje: "10" });
  const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programaA, emailNormalizado: "dinero@lead.co" }).returning();
  const [deal] = await db.insert(deals).values({
    programId: programaA,
    leadId: lead.id,
    ownerUserId: closer.id,
    cohortId: cohorte.id,
    etapa: "ganado_parcial",
    valorVendidoUsd: "80",
    fechaLimitePago: "2026-09-01",
  }).returning();
  const [leadSinSaldo] = await db
    .insert(leads)
    .values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programaA, emailNormalizado: "sin-saldo@lead.co" })
    .returning();
  await db.insert(deals).values({
    programId: programaA,
    leadId: leadSinSaldo.id,
    ownerUserId: closer.id,
    cohortId: cohorte.id,
    etapa: "ganado_parcial",
    valorVendidoUsd: null,
  });
  await db.insert(dealEtapaHistorial).values({ dealId: deal.id, a: "ganado_parcial", fecha: new Date("2026-09-15T10:00:00-05:00") });
  await abonoDePrueba(db, { programId: programaA, dealId: deal.id, registradoPorUserId: closer.id, fecha: HOY, monto: "30", moneda: "USD" });

  const vista = await armarVistaDelDashboard({
    programId: programaA,
    hoy: HOY,
    preset: "hoy",
    periodo: { preset: "desde_el_inicio" },
    ahora: new Date("2026-09-15T12:00:00-05:00"),
  }, db);

  expect(vista.anterior).toBeNull();
  expect(vista.contratadoUsd).toBe(80);
  expect(vista.comision).toMatchObject({ variableUsd: 3, totalUsd: 3 });
  expect(vista.descuento).toEqual({ promedioPct: 0.2, promedioUsd: 20, ventas: 1 });
  // La venta sin valor vendido no entra a ninguna de las tres y se cuenta aparte (369).
  const dinero = { vendido: 80, recaudado: 30, porCobrar: 50, sobrepago: 0, ventas: 1, lineas: 1, sinSaldoCalculable: 0, sinValorVendido: 0 };
  expect(vista.ventasPorCohorte).toEqual([{ cohorteId: cohorte.id, codigo: "DIN", ventas: 1, contratadoUsd: 80, dinero }]);
  expect(vista.dinero).toEqual(dinero);
});
