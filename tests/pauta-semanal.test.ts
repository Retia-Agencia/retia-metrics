import { abonoDePrueba, lineaConCupoDePrueba } from "./helpers/catalogo-de-prueba";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import {
  calls,
  cuentasPublicitarias,
  deals,
  dealEtapaHistorial,
  gastoPauta,
  leads,
  pautaObjetos,
  planInversion,
  programs,
  sources,
  submissions,
  tasasCambio,
  users,
} from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import {
  CLAVES_POR_CUENTA,
  cargarPautaSemanal,
  cargarPautasSemanales,
  type CeldaPautaSemanal,
  type ClavePautaSemanal,
  type EntradaPautaSemanal,
  type VistaPautaSemanal,
} from "@/lib/queries/hechos/pauta-semanal";
import { EVIDENCIA_DE_CELDA_SEMANAL } from "@/lib/pauta/evidencia-de-celda-semanal";
import type { Metrica } from "@/lib/queries/metricas-con-filas";
import { cargarRoasDePauta, type NivelPauta, type PasoPauta } from "@/lib/queries/roas-de-pauta";
import { leerEvidencia } from "@/lib/metas/cumplimiento-de-cohorte";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { duenoDePrueba } from "./helpers/dueno-de-prueba";
import { cifrasDelDia } from "@/lib/hub/cifras-de-comercial";
import { explicacionesDeComercial } from "@/lib/hub/explicaciones-de-comercial";
import { embudoDelRango } from "@/lib/queries/dashboard";
import { showPorCitaDelRango } from "@/lib/queries/tasa-show-por-cita";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let otroProgramId: string;
let sourceId: string;
let sourceOtroId: string;
let anuncioId: string;
let anuncioOtroId: string;
let actorId: string;
let secuencia = 0;

const RANGO = { desde: "2026-10-05", hasta: "2026-10-18" };
const HOY = "2026-10-18";

beforeAll(async () => ({ db, cerrar, vaciar } = await crearBaseReutilizable()));
beforeEach(async () => {
  await vaciar();
  const programas = await db.insert(programs).values([
    { ...PROGRAMA_DE_PRUEBA, slug: "pauta-semanal", nombre: "Pauta semanal" },
    { ...PROGRAMA_DE_PRUEBA, slug: "otro-pauta-semanal", nombre: "Otro" },
  ]).returning();
  programId = programas[0].id;
  otroProgramId = programas[1].id;
  sourceId = (await db.insert(sources).values({ programId, nombre: "Formulario" }).returning())[0].id;
  sourceOtroId = (await db.insert(sources).values({ programId: otroProgramId, nombre: "Formulario otro" }).returning())[0].id;
  actorId = (await db.insert(users).values({ email: `pauta-${++secuencia}@retia.test`, rol: "developer" }).returning())[0].id;
  anuncioId = await crearArbol(programId, "pauta");
  anuncioOtroId = await crearArbol(otroProgramId, "otro");
  await db.insert(tasasCambio).values([
    { vigenteDesde: "2026-10-05", vigenteHasta: "2026-10-11", pesosPorDolar: "4000", fuente: "prueba" },
    { vigenteDesde: "2026-10-12", vigenteHasta: "2026-10-18", pesosPorDolar: "4000", fuente: "prueba" },
  ]);
});
afterAll(async () => cerrar());

async function crearArbol(programa: string, prefijo: string): Promise<string> {
  const cuenta = (await db.insert(cuentasPublicitarias).values({
    programId: programa,
    idMeta: `${prefijo}-cuenta`,
    nombre: `Cuenta ${prefijo}`,
    moneda: "COP",
    zonaHoraria: "America/Bogota",
  }).returning())[0];
  const objetos = await db.insert(pautaObjetos).values([
    { cuentaId: cuenta.id, programId: programa, idMeta: `${prefijo}-campana`, nivel: "campana", nombre: "Campaña", estado: "ACTIVE", proposito: "agenda" },
    { cuentaId: cuenta.id, programId: programa, idMeta: `${prefijo}-conjunto`, nivel: "conjunto", padreIdMeta: `${prefijo}-campana`, nombre: "Conjunto", estado: "ACTIVE" },
    { cuentaId: cuenta.id, programId: programa, idMeta: `${prefijo}-anuncio`, nivel: "anuncio", padreIdMeta: `${prefijo}-conjunto`, nombre: "Anuncio", estado: "ACTIVE" },
  ]).returning();
  return objetos.find((objeto) => objeto.nivel === "anuncio")!.id;
}

async function crearEnvio(programa = programId, dia = "2026-10-05", fuente?: string) {
  const otro = programa === otroProgramId;
  const lead = (await db.insert(leads).values({
    programId: programa,
    fechaPrimeraAplicacion: new Date(`${dia}T10:00:00-05:00`),
    emailNormalizado: `pauta-semanal-${++secuencia}@test.co`,
    nombre: `Lead ${secuencia}`,
  }).returning())[0];
  const envio = (await db.insert(submissions).values({
    sourceId: fuente ?? (otro ? sourceOtroId : sourceId),
    leadId: lead.id,
    token: crypto.randomUUID(),
    esParcial: false,
    fechaEnvio: new Date(`${dia}T10:00:00-05:00`),
    createdAt: new Date(`${dia}T10:00:00-05:00`),
    utmSource: "facebook",
    utmMedium: "cpc",
    utmId: otro ? "otro-anuncio" : "pauta-anuncio",
  }).returning())[0];
  return { programa, leadId: lead.id, envioId: envio.id };
}

async function crearDeal(
  envio: Awaited<ReturnType<typeof crearEnvio>>,
  opciones: { venta?: boolean; valor?: string; diaVenta?: string; anulado?: boolean; cohorte?: string } = {},
) {
  const anulado = opciones.anulado ?? false;
  const deal = (await db.insert(deals).values({
    programId: envio.programa,
    leadId: envio.leadId,
    submissionOrigenId: envio.envioId,
    cohortId: opciones.cohorte ?? null,
    ownerUserId: opciones.venta ? await duenoDePrueba(db, envio.programa) : null,
    etapa: opciones.venta ? "ganado_completo" : "agendado",
    valorVendidoUsd: opciones.venta ? opciones.valor ?? "200" : null,
    anuladoEn: anulado ? new Date("2026-10-06T12:00:00-05:00") : null,
    anuladoPor: anulado ? actorId : null,
    motivoAnulacion: anulado ? "Duplicado" : null,
  }).returning())[0];
  if (opciones.venta) {
    await lineaConCupoDePrueba(db, deal.id);
    await db.insert(dealEtapaHistorial).values({
      dealId: deal.id,
      a: "ganado_completo",
      fecha: new Date(`${opciones.diaVenta ?? "2026-10-05"}T12:00:00-05:00`),
    });
  }
  return deal;
}

async function crearCita(dealId: string, dia: string, resultado: "show" | "no_show" = "show", anulada = false, programa = programId) {
  return (await db.insert(calls).values({
    programId: programa,
    dealId,
    resultado,
    fechaAgenda: new Date(`${dia}T11:00:00-05:00`),
    createdAt: new Date(`${dia}T09:00:00-05:00`),
    anuladoEn: anulada ? new Date(`${dia}T13:00:00-05:00`) : null,
    anuladoPor: anulada ? actorId : null,
    motivoAnulacion: anulada ? "Duplicada" : null,
  }).returning())[0];
}

async function gasto(args: {
  programa?: string;
  dia: string;
  monto: string;
  moneda?: "COP" | "USD";
  impresiones?: number | null;
  clics?: number | null;
  landing?: number | null;
  alcance?: number | null;
  agendasMeta?: number | null;
  manual?: boolean;
}) {
  const otro = args.programa === otroProgramId;
  await db.insert(gastoPauta).values({
    programId: args.programa ?? programId,
    fecha: args.dia,
    monto: args.monto,
    moneda: args.moneda ?? "COP",
    origen: args.manual ? "manual" : "meta_api",
    pautaObjetoId: args.manual ? null : otro ? anuncioOtroId : anuncioId,
    area: args.manual ? "paid" : null,
    impresiones: args.impresiones,
    clicsEnlace: args.clics,
    vistasLanding: args.landing,
    alcance: args.alcance,
    agendasMeta: args.agendasMeta,
  });
}

const fila = (vista: VistaPautaSemanal, clave: ClavePautaSemanal) => vista.filas.find((f) => f.clave === clave)!;
const total = (vista: VistaPautaSemanal, clave: ClavePautaSemanal) => fila(vista, clave).celdas.total.valor;

async function escenarioManual() {
  await gasto({ dia: "2026-10-05", monto: "400000", impresiones: 10_000, clics: 200, landing: 100, alcance: 5_000, agendasMeta: 4 });
  const envioVenta = await crearEnvio(programId, "2026-10-05");
  const venta = await crearDeal(envioVenta, { venta: true, valor: "200", diaVenta: "2026-10-05" });
  const envioAbierto = await crearEnvio(programId, "2026-10-05");
  const abierto = await crearDeal(envioAbierto);
  await crearCita(venta.id, "2026-10-05", "show");
  await crearCita(abierto.id, "2026-10-05", "no_show");
}

describe("tabla semanal de Paid Media", () => {
  it("cuadra una semana hecha a mano y deja la semana sin gasto con costos no calculables", async () => {
    await escenarioManual();
    const dia = { desde: "2026-10-05", hasta: "2026-10-05" };
    const vista = await cargarPautaSemanal(db, { programId, rango: dia, hoy: HOY, cohorteId: null });

    expect(vista.columnas).toEqual([dia]);
    expect(total(vista, "inversion")).toBe(400_000);
    expect(total(vista, "agendas")).toBe(2);
    expect(total(vista, "ventas")).toBe(1);
    expect(total(vista, "facturacion")).toBe(200);
    expect(total(vista, "roas")).toBe(2);
    expect(total(vista, "profit")).toBe(100);
    expect(total(vista, "show_por_cita")).toBe(0.5);
    expect(total(vista, "ventas_sobre_llamadas")).toBe(1);
    expect(total(vista, "ventas_sobre_citas")).toBe(0.5);
    expect(total(vista, "cpm")).toBe(40_000);
    expect(total(vista, "ctr")).toBe(0.02);
    expect(total(vista, "llegada_landing")).toBe(0.5);
    expect(total(vista, "conversion_landing")).toBe(0.02);
    expect(total(vista, "costo_agenda_meta")).toBe(100_000);
    expect(total(vista, "frecuencia")).toBe(2);

    const dosSemanas = await cargarPautaSemanal(db, { programId, rango: RANGO, hoy: HOY, cohorteId: null });
    expect(dosSemanas.columnas).toEqual([
      { desde: "2026-10-05", hasta: "2026-10-11" },
      { desde: "2026-10-12", hasta: "2026-10-18" },
    ]);
    expect(fila(dosSemanas, "agendas").celdas.porColumna[1].valor).toBe(0);
    expect(fila(dosSemanas, "costo_agenda_meta").celdas.porColumna[1].valor).toBeNull();
  });

  it("las filas aditivas suman sus semanas y Total recalcula las razones", async () => {
    await escenarioManual();
    await gasto({ dia: "2026-10-12", monto: "200000", impresiones: 4_000, clics: 80, landing: 40, alcance: 2_000, agendasMeta: 2 });
    const envio = await crearEnvio(programId, "2026-10-12");
    const venta = await crearDeal(envio, { venta: true, valor: "100", diaVenta: "2026-10-12" });
    await crearCita(venta.id, "2026-10-12", "show");
    const vista = await cargarPautaSemanal(db, { programId, rango: RANGO, hoy: HOY, cohorteId: null });

    for (const clave of ["inversion", "agendas", "ventas", "facturacion"] as const) {
      expect(fila(vista, clave).celdas.porColumna.reduce((n, celda) => n + (celda.valor ?? 0), 0)).toBe(total(vista, clave));
    }
    expect(total(vista, "roas")).toBeCloseTo(2);
  });

  it("no mezcla dos monedas cuando falta la TRM", async () => {
    await db.delete(tasasCambio);
    await gasto({ dia: "2026-10-05", monto: "100000", moneda: "COP" });
    await gasto({ dia: "2026-10-05", monto: "25", moneda: "USD", manual: true });

    const vista = await cargarPautaSemanal(db, { programId, rango: RANGO, hoy: HOY, cohorteId: null });
    expect(fila(vista, "inversion").celdas.total).toMatchObject({
      valor: null,
      cobertura: { estado: "sin_dato" },
    });
    expect(fila(vista, "inversion").celdas.total.cobertura.razon).toContain("TRM");
  });

  it("mantiene el programa como frontera y excluye llamada, deal y abono anulados", async () => {
    await escenarioManual();
    await gasto({ programa: otroProgramId, dia: "2026-10-05", monto: "999999", impresiones: 1, clics: 1, landing: 1, alcance: 1, agendasMeta: 1 });
    const envioOtro = await crearEnvio(otroProgramId, "2026-10-05");
    await crearDeal(envioOtro, { venta: true, valor: "999", diaVenta: "2026-10-05" });
    const envioAnulado = await crearEnvio(programId, "2026-10-05");
    const dealAnulado = await crearDeal(envioAnulado, { venta: true, valor: "500", diaVenta: "2026-10-05", anulado: true });
    await crearCita(dealAnulado.id, "2026-10-05", "show", true);
    await abonoDePrueba(db, {
      programId,
      dealId: dealAnulado.id,
      fecha: "2026-10-05",
      monto: "500",
      moneda: "USD",
      anuladoEn: new Date("2026-10-06T12:00:00-05:00"),
      anuladoPor: actorId,
      motivoAnulacion: "Duplicado",
    });

    const vista = await cargarPautaSemanal(db, { programId, rango: RANGO, hoy: HOY, cohorteId: null });
    expect(total(vista, "inversion")).toBe(400_000);
    expect(total(vista, "agendas")).toBe(2);
    expect(total(vista, "ventas")).toBe(1);
    expect(total(vista, "facturacion")).toBe(200);
  });

  it("reconcilia inversión, ventas y ROAS con cargarRoasDePauta", async () => {
    await escenarioManual();
    const [semanal, roas] = await Promise.all([
      cargarPautaSemanal(db, { programId, rango: RANGO, hoy: HOY, cohorteId: null }),
      cargarRoasDePauta(db, programId, RANGO, HOY, new Date("2026-10-18T23:59:59-05:00")),
    ]);

    expect(total(semanal, "inversion")! / 4_000).toBe(roas.total.gastoUsd);
    expect(total(semanal, "ventas")).toBe(roas.total.ventas);
    expect(total(semanal, "roas")).toBe(roas.total.roas.valor);
  });
  it("419: cada razón trae las partes de su fórmula, y las partes dan el valor de la celda", async () => {
    await escenarioManual();
    const dia = { desde: "2026-10-05", hasta: "2026-10-05" };
    const vista = await cargarPautaSemanal(db, { programId, rango: dia, hoy: HOY, cohorteId: null });
    const partes = (clave: ClavePautaSemanal) => fila(vista, clave).celdas.total.partes;

    expect(partes("show_por_cita")).toEqual([1, 2]);
    expect(partes("ventas_sobre_llamadas")).toEqual([1, 1]);
    expect(partes("ventas_sobre_citas")).toEqual([1, 2]);
    expect(partes("roas")).toEqual([200, 100]);
    expect(partes("profit")).toEqual([200, 100]);
    expect(partes("cpm")).toEqual([400_000, 10_000]);
    expect(partes("ctr")).toEqual([200, 10_000]);
    expect(partes("llegada_landing")).toEqual([100, 200]);
    expect(partes("frecuencia")).toEqual([10_000, 5_000]);
    expect(partes("costo_agenda_meta")).toEqual([400_000, 4]);
    // Las partes reproducen la celda: si una consulta cambia una y no la otra, esto se pone rojo.
    for (const clave of ["show_por_cita", "ventas_sobre_llamadas", "ventas_sobre_citas", "roas", "ctr", "llegada_landing", "conversion_landing", "frecuencia", "costo_agenda_meta", "costo_agenda_crm"] as const) {
      const c = fila(vista, clave).celdas.total;
      if (c.valor === null) continue;
      const [a, b] = c.partes!;
      expect(a! / b!, clave).toBeCloseTo(c.valor, 10);
    }
    const cpm = fila(vista, "cpm").celdas.total;
    expect(cpm.partes![0]! / cpm.partes![1]! * 1_000).toBeCloseTo(cpm.valor!, 10);
    const profit = fila(vista, "profit").celdas.total;
    expect(profit.partes![0]! - profit.partes![1]!).toBe(profit.valor);
    // Una fila de conteo no lleva partes.
    expect(partes("ventas")).toBeUndefined();
  });

  /**
   * 414 H-3: toda celda que abre una lista cuenta lo mismo que su lista, y toda fila que no la abre lo dice con su razón.
   * Falla si: una celda cuenta con una regla y su lista con otra (11-nov: la barra de agendas decía 4 con una lista de
   * 3, y Asistencia abría un 404); o si alguien agrega una fila sin decidir si enlaza. Reemplaza al test de 419 que
   * solo cubría Ventas y Vendido, y al renglón de 507 que solo cubría la lista de shows.
   */
  const MIDE_LA_LISTA = {
    /** El valor de la celda es el total de la lista. */
    valor: (celda: CeldaPautaSemanal, lista: ListaLeida) => [celda.valor, lista.subtotal.cantidad],
    /** El valor de la celda es la suma del monto de las filas de la lista. */
    monto: (celda: CeldaPautaSemanal, lista: ListaLeida) => [celda.valor, lista.filas.reduce((n, f) => n + (f.monto ?? 0), 0)],
    /** La razón enlaza la parte de arriba de su fórmula: la lista es el numerador. */
    numerador: (celda: CeldaPautaSemanal, lista: ListaLeida) => [celda.partes?.[0], lista.subtotal.cantidad],
  } as const;
  type ListaLeida = Awaited<ReturnType<typeof leerEvidencia>>;
  const CON_LISTA = (metrica: Metrica, mide: keyof typeof MIDE_LA_LISTA, pauta?: { nivel: NivelPauta; paso: PasoPauta }) => ({ metrica, mide, pauta });
  const SIN_LISTA = (razon: string) => ({ razon });
  const CELDA_Y_SU_LISTA: Record<ClavePautaSemanal, ReturnType<typeof CON_LISTA> | ReturnType<typeof SIN_LISTA>> = {
    agendas: CON_LISTA("agendas_creadas", "valor"),
    ventas: CON_LISTA("cierres", "valor"),
    facturacion: CON_LISTA("cierres", "monto"),
    show_por_cita: CON_LISTA("shows", "numerador"),
    ventas_sobre_llamadas: CON_LISTA("cierres", "numerador"),
    ventas_sobre_citas: CON_LISTA("cierres", "numerador"),
    inversion: SIN_LISTA("dinero de Meta y manual: no hay personas que listar"),
    inversion_planeada: SIN_LISTA("dinero que Pauta planea por cuenta: no hay personas que listar"),
    diferencia_plan: SIN_LISTA("resta de dinero real menos planeado: no hay personas que listar"),
    costo_agenda_crm: SIN_LISTA("razón de dinero entre agendas: sus personas ya están en la fila Agendadas"),
    cac: SIN_LISTA("razón de dinero entre ventas: sus personas ya están en la fila Ventas"),
    roas: SIN_LISTA("razón de dinero de la cohorte; sus ventas ya están en la fila Ventas"),
    profit: SIN_LISTA("resta de dinero de la cohorte, sin personas propias"),
    vendido_cohorte: SIN_LISTA("lectura por cohorte del ROAS, no por el rango de la columna"),
    // Las ventas de las personas registradas en la columna: la lista de Pauta en el paso «venta» del Total Paid.
    ventas_cohorte: CON_LISTA("pauta_meta", "valor", { nivel: "total", paso: "venta" }),
    cpm: SIN_LISTA("cifra de Meta: no hay personas que listar"),
    ctr: SIN_LISTA("cifra de Meta: no hay personas que listar"),
    llegada_landing: SIN_LISTA("cifra de Meta: no hay personas que listar"),
    conversion_landing: SIN_LISTA("cifra de Meta: no hay personas que listar"),
    agendas_meta: SIN_LISTA("agendas según Meta: no son personas del CRM"),
    costo_agenda_meta: SIN_LISTA("cifra de Meta: no hay personas que listar"),
    frecuencia: SIN_LISTA("cifra de Meta: no hay personas que listar"),
  };

  it("414 H-3: toda celda que abre una lista cuenta lo mismo que su lista (semana, día y Total); las demás no enlazan", async () => {
    // Semana 1: una venta de pauta con llamada, una cita abierta, una orgánica (no cuenta), un deal anulado con
    // llamada vigente (ADR 0038: no cuenta) y una venta de otro programa (no se cuela).
    const venta1 = await crearDeal(await crearEnvio(programId, "2026-10-05"), { venta: true, valor: "200", diaVenta: "2026-10-06" });
    await crearCita(venta1.id, "2026-10-06", "show");
    await crearCita((await crearDeal(await crearEnvio(programId, "2026-10-06"))).id, "2026-10-06", "no_show");
    const organico = await crearEnvio(programId, "2026-10-05");
    await db.update(submissions).set({ utmSource: "instagram", utmMedium: "organic", utmId: null }).where(eq(submissions.id, organico.envioId));
    await crearCita((await crearDeal(organico, { venta: true, valor: "900", diaVenta: "2026-10-06" })).id, "2026-10-06", "show");
    const anulado = await crearDeal(await crearEnvio(programId, "2026-10-05"), { venta: true, valor: "500", diaVenta: "2026-10-07", anulado: true });
    await crearCita(anulado.id, "2026-10-07", "show");
    await crearDeal(await crearEnvio(otroProgramId, "2026-10-05"), { venta: true, valor: "700", diaVenta: "2026-10-07" });
    // Semana 2: una venta de un envío de la semana 1, una venta sin llamada y una cita realizada sin venta.
    const venta2 = await crearDeal(await crearEnvio(programId, "2026-10-05"), { venta: true, valor: "300", diaVenta: "2026-10-13" });
    await crearCita(venta2.id, "2026-10-13", "show");
    await crearDeal(await crearEnvio(programId, "2026-10-12"), { venta: true, valor: "400", diaVenta: "2026-10-14" });
    await crearCita((await crearDeal(await crearEnvio(programId, "2026-10-12"))).id, "2026-10-14", "show");
    await gasto({ dia: "2026-10-05", monto: "400000", impresiones: 10_000, clics: 200, landing: 100, alcance: 5_000, agendasMeta: 4 });

    // El mapa de producción dice lo mismo que esta tabla: lista de la misma métrica, o ninguna.
    for (const clave of Object.keys(CELDA_Y_SU_LISTA) as ClavePautaSemanal[]) {
      const esperado = CELDA_Y_SU_LISTA[clave];
      expect(EVIDENCIA_DE_CELDA_SEMANAL[clave]?.metrica, clave).toBe("metrica" in esperado ? esperado.metrica : undefined);
      expect(EVIDENCIA_DE_CELDA_SEMANAL[clave]?.pauta, clave).toEqual("metrica" in esperado ? esperado.pauta : undefined);
    }
    // Las subfilas «Por cuenta» (416) son todas de filas sin lista: no enlazan a nada.
    for (const clave of CLAVES_POR_CUENTA) expect(CELDA_Y_SU_LISTA[clave], clave).toHaveProperty("razon");

    const verificadas = new Set<ClavePautaSemanal>();
    const comparadas = new Map<ClavePautaSemanal, number>();
    for (const paso of ["semana", "dia"] as const) {
      const vista = await cargarPautaSemanal(db, { programId, rango: RANGO, hoy: HOY, cohorteId: null, paso });
      const columnas = [RANGO, ...vista.columnas];
      for (const f of vista.filas) {
        const esperado = CELDA_Y_SU_LISTA[f.clave];
        if (!("metrica" in esperado)) continue;
        for (const [i, rango] of columnas.entries()) {
          const lista = await leerEvidencia(esperado.metrica, { programId, cohorteId: null, desde: rango.desde, hasta: rango.hasta, hoy: HOY, ...(esperado.pauta ? { pauta: esperado.pauta } : { area: "paid" as const }) }, db);
          const celda = i === 0 ? f.celdas.total : f.celdas.porColumna[i - 1];
          // Una razón sin valor («—») no trae partes: no afirma ninguna cuenta, no hay nada que comparar con su lista.
          if (esperado.mide === "numerador" && celda.valor === null) continue;
          const [enCelda, enLista] = MIDE_LA_LISTA[esperado.mide](celda, lista);
          expect(enCelda, `${f.clave} ${paso} ${rango.desde}..${rango.hasta}`).toBe(enLista);
          comparadas.set(f.clave, (comparadas.get(f.clave) ?? 0) + 1);
        }
        verificadas.add(f.clave);
      }
    }
    // La base sembrada distingue las reglas: el Total de Ventas es 3 (no 5, 4 ni 6) y el de Vendido, 900 USD.
    const total = await cargarPautaSemanal(db, { programId, rango: RANGO, hoy: HOY, cohorteId: null });
    expect(fila(total, "ventas").celdas.total.valor).toBe(3);
    expect(fila(total, "facturacion").celdas.total.valor).toBe(900);
    // Todas las claves con lista se recorrieron: una fila con lista que la tabla no trae no pasa en silencio.
    expect([...verificadas].sort()).toEqual(Object.keys(EVIDENCIA_DE_CELDA_SEMANAL).sort());
    // Y cada una se comparó de verdad en las 3 columnas (Total, semanas y días) y no solo contra «—».
    for (const clave of verificadas) expect(comparadas.get(clave), clave).toBeGreaterThan(3);
  });
  it("507: las tres tasas del día son las de Comercial recortadas a Paid", async () => {
    const dia = { desde: "2026-10-06", hasta: "2026-10-06" };
    const vendido = await crearDeal(await crearEnvio(programId, dia.desde), { venta: true, valor: "200", diaVenta: dia.desde });
    await crearCita(vendido.id, dia.desde, "show");
    await crearCita((await crearDeal(await crearEnvio(programId, dia.desde))).id, dia.desde, "no_show");
    const organico = await crearEnvio(programId, dia.desde);
    await db.update(submissions).set({ utmSource: "instagram", utmMedium: "organic", utmId: null }).where(eq(submissions.id, organico.envioId));
    const ventaOrganica = await crearDeal(organico, { venta: true, valor: "900", diaVenta: dia.desde });
    await crearCita(ventaOrganica.id, dia.desde, "show");

    const ahora = new Date(`${dia.desde}T23:59:59-05:00`);
    const soloDealsDe = { area: "paid" } as const;
    const [vista, showPorCita, embudo] = await Promise.all([
      cargarPautaSemanal(db, { programId, rango: dia, hoy: HOY, cohorteId: null, paso: "dia" }),
      showPorCitaDelRango({ programId, rango: dia, cohorteId: null, claveCloser: null, soloDealsDe }, ahora, db),
      embudoDelRango({ programId, rango: dia, cohorteId: null, claveCloser: null, soloDealsDe }, db, ahora),
    ]);
    const ventas = total(vista, "ventas")!;
    const comercial = cifrasDelDia({
      embudo: { ...embudo, cierres: ventas },
      showPorCita,
      explicaciones: explicacionesDeComercial(),
      contexto: { programa: "Pauta semanal", cohorte: null, rango: dia, hoy: HOY, closer: null },
    });

    expect(total(vista, "show_por_cita")).toBe(comercial.showPorCita.valor);
    expect(total(vista, "ventas_sobre_llamadas")).toBe(comercial.ventasSobreLlamadas.valor);
    expect(total(vista, "ventas_sobre_citas")).toBe(comercial.ventasSobreCitas.valor);
  });
});

describe("414: la tabla de Pauta por día", () => {
  const SEMANA = { desde: "2026-10-05", hasta: "2026-10-11" };

  /**
   * Gasto todos los días (un día sin gasto cargado deja el costo de la semana en «—», 412 F), pero agendas y ventas
   * solo en tres, con días de cero en medio.
   */
  async function semanaDeVariosDias() {
    await gasto({ dia: "2026-10-05", monto: "400000", impresiones: 10_000, clics: 200, landing: 100, alcance: 5_000, agendasMeta: 4 });
    await gasto({ dia: "2026-10-07", monto: "100000", impresiones: 5_000, clics: 50, landing: 20, alcance: 3_000, agendasMeta: 1 });
    await gasto({ dia: "2026-10-09", monto: "60000", impresiones: 3_000, clics: 30, landing: 10, alcance: 2_000, agendasMeta: 2 });
    for (const dia of ["2026-10-06", "2026-10-08", "2026-10-10", "2026-10-11"]) {
      await gasto({ dia, monto: "10000", impresiones: 1_000, clics: 10, landing: 5, alcance: 800, agendasMeta: 0 });
    }
    const v1 = await crearDeal(await crearEnvio(programId, "2026-10-05"), { venta: true, valor: "200", diaVenta: "2026-10-05" });
    await crearCita(v1.id, "2026-10-05", "show");
    await crearCita((await crearDeal(await crearEnvio(programId, "2026-10-07"))).id, "2026-10-07", "no_show");
    const v3 = await crearDeal(await crearEnvio(programId, "2026-10-09"), { venta: true, valor: "150", diaVenta: "2026-10-09" });
    await crearCita(v3.id, "2026-10-09", "show");
  }

  it("una columna por día del periodo, y la suma de los días es la semana (conteos, dinero y las partes de cada razón)", async () => {
    await semanaDeVariosDias();
    const [porSemana, porDia] = await Promise.all([
      cargarPautaSemanal(db, { programId, rango: SEMANA, hoy: HOY, cohorteId: null }),
      cargarPautaSemanal(db, { programId, rango: SEMANA, hoy: HOY, cohorteId: null, paso: "dia" }),
    ]);
    expect(porDia.paso).toBe("dia");
    expect(porDia.columnas.map((c) => c.desde)).toEqual(
      ["2026-10-05", "2026-10-06", "2026-10-07", "2026-10-08", "2026-10-09", "2026-10-10", "2026-10-11"],
    );
    expect(porDia.columnas.every((c) => c.desde === c.hasta)).toBe(true);
    const semana = (clave: ClavePautaSemanal) => fila(porSemana, clave).celdas.porColumna[0];
    const dias = (clave: ClavePautaSemanal) => fila(porDia, clave).celdas.porColumna;

    // Conteos y dinero: la suma de los días es la semana, y el Total no depende del paso.
    for (const clave of ["inversion", "agendas", "agendas_meta", "ventas", "facturacion"] as const) {
      expect(dias(clave).reduce((n, c) => n + (c.valor ?? 0), 0), clave).toBe(semana(clave).valor);
      expect(fila(porDia, clave).celdas.total.valor, clave).toBe(fila(porSemana, clave).celdas.total.valor);
    }
    expect(semana("agendas_meta").valor).toBe(7);
    // Las razones no se suman: se suman sus partes y la razón de la semana sale de ellas.
    for (const clave of ["cpm", "ctr", "llegada_landing"] as const) {
      const sumaDe = (i: 0 | 1) => dias(clave).reduce((n, c) => n + (c.partes?.[i] ?? 0), 0);
      expect([sumaDe(0), sumaDe(1)], clave).toEqual(semana(clave).partes);
    }
    // Un día con 0 agendas no tiene costo (ni partes): el costo de la semana es el gasto de los días entre sus agendas.
    const suma = (clave: ClavePautaSemanal) => dias(clave).reduce((n, c) => n + (c.valor ?? 0), 0);
    expect(semana("costo_agenda_meta").partes).toEqual([suma("inversion"), suma("agendas_meta")]);
    expect(semana("costo_agenda_crm").partes).toEqual([suma("inversion"), suma("agendas")]);
    // Un día sin una sola agenda es cero, no «—»; un día sin gasto cargado sí es «—» con su motivo.
    expect(dias("agendas")[1].valor).toBe(0);
    const sinGasto = await cargarPautaSemanal(db, { programId, rango: { desde: "2026-10-12", hasta: "2026-10-13" }, hoy: HOY, cohorteId: null, paso: "dia" });
    expect(fila(sinGasto, "inversion").celdas.porColumna[0]).toMatchObject({ valor: null, cobertura: { estado: "sin_dato" } });
  });

  it("la columna en curso marca Parcial las tasas de Comercial, también cuando cuadran", async () => {
    await semanaDeVariosDias();
    const hoy = "2026-10-09";
    const vista = await cargarPautaSemanal(db, { programId, rango: SEMANA, hoy, cohorteId: null, paso: "dia" });
    const enCurso = vista.columnas.findIndex((c) => c.hasta === hoy);
    for (const clave of ["show_por_cita", "ventas_sobre_llamadas", "ventas_sobre_citas"] as const) {
      const celda = fila(vista, clave).celdas.porColumna[enCurso];
      expect(celda.valor, clave).not.toBeNull();
      expect(celda.cobertura.estado, clave).toBe("parcial");
      // Un día ya cerrado no lleva la marca.
      expect(fila(vista, clave).celdas.porColumna[0].cobertura.estado, clave).toBe("ok");
    }
  });
});

describe("438: varias tablas de Pauta en una lectura por conjunto", () => {
  it("cada tabla leída en tanda es la misma que leída sola (falla si la lectura por conjunto cruza programas, pierde el rango o la cohorte de un programa, cuenta un anulado o reparte mal las columnas de dos entradas del mismo programa)", async () => {
    // Pedidos: A dos veces (otra cohorte, otro rango y por día), B con su rango y su cohorte, y un programa vacío.
    // Nadie pide al tercero, que tiene gasto, ventas y citas en los mismos días.
    const [tercero, vacio] = (await db.insert(programs).values([
      { ...PROGRAMA_DE_PRUEBA, slug: "tercero-pauta-semanal", nombre: "Tercero" },
      { ...PROGRAMA_DE_PRUEBA, slug: "vacio-pauta-semanal", nombre: "Vacío" },
    ]).returning()).map((programa) => programa.id);
    const fuenteTercero = (await db.insert(sources).values({ programId: tercero, nombre: "Formulario tercero" }).returning())[0].id;
    const [cohorteA, otraCohorteA, cohorteB] = (await insertarCiclosDePrueba(db, [
      { programId, codigo: "A1", metaCupos: 10 },
      { programId, codigo: "A2", metaCupos: 10 },
      { programId: otroProgramId, codigo: "B1", metaCupos: 10 },
    ])).map((cohorte) => cohorte.id);

    await gasto({ dia: "2026-10-05", monto: "400000", impresiones: 10_000, clics: 200, landing: 100, alcance: 5_000, agendasMeta: 4 });
    await gasto({ dia: "2026-10-13", monto: "150000", impresiones: 3_000, clics: 60, landing: 30, alcance: 1_500, agendasMeta: 1 });
    const ventaA = await crearDeal(await crearEnvio(programId, "2026-10-06"), { venta: true, valor: "200", diaVenta: "2026-10-06", cohorte: cohorteA });
    await crearCita(ventaA.id, "2026-10-06", "show");
    const ventaOtraCohorte = await crearDeal(await crearEnvio(programId, "2026-10-07"), { venta: true, valor: "250", diaVenta: "2026-10-07", cohorte: otraCohorteA });
    await crearCita(ventaOtraCohorte.id, "2026-10-07", "no_show");
    const ventaSegundaSemana = await crearDeal(await crearEnvio(programId, "2026-10-12"), { venta: true, valor: "300", diaVenta: "2026-10-13", cohorte: cohorteA });
    await crearCita(ventaSegundaSemana.id, "2026-10-12", "show");
    const anuladoA = await crearDeal(await crearEnvio(programId, "2026-10-06"), { venta: true, valor: "500", diaVenta: "2026-10-06", cohorte: cohorteA, anulado: true });
    await crearCita(anuladoA.id, "2026-10-06", "show", true);

    await gasto({ programa: otroProgramId, dia: "2026-10-07", monto: "250000", impresiones: 5_000, clics: 100, landing: 50, alcance: 2_500, agendasMeta: 2 });
    await gasto({ programa: otroProgramId, dia: "2026-10-05", monto: "999999" });
    const ventaB = await crearDeal(await crearEnvio(otroProgramId, "2026-10-07"), { venta: true, valor: "700", diaVenta: "2026-10-08", cohorte: cohorteB });
    await crearCita(ventaB.id, "2026-10-07", "show", false, otroProgramId);
    await crearDeal(await crearEnvio(otroProgramId, "2026-10-05"), { venta: true, valor: "800", diaVenta: "2026-10-05", cohorte: cohorteB });

    await gasto({ programa: tercero, dia: "2026-10-06", monto: "800000", manual: true });
    const ventaTercero = await crearDeal(await crearEnvio(tercero, "2026-10-06", fuenteTercero), { venta: true, valor: "900", diaVenta: "2026-10-06" });
    await crearCita(ventaTercero.id, "2026-10-06", "show", false, tercero);

    const entradas: EntradaPautaSemanal[] = [
      { programId, rango: RANGO, hoy: HOY, cohorteId: null, porCuenta: true },
      { programId, rango: { desde: "2026-10-05", hasta: "2026-10-11" }, hoy: HOY, cohorteId: cohorteA, paso: "dia" },
      { programId: otroProgramId, rango: { desde: "2026-10-06", hasta: "2026-10-18" }, hoy: HOY, cohorteId: cohorteB },
      { programId: vacio, rango: RANGO, hoy: HOY, cohorteId: null },
    ];
    const enTanda = await cargarPautasSemanales(db, entradas);
    const solas: VistaPautaSemanal[] = [];
    for (const entrada of entradas) solas.push(await cargarPautaSemanal(db, entrada));

    expect(enTanda).toEqual(solas);
    // La tanda no es trivial: cada entrada ve sus ventas y B solo el gasto de su rango.
    expect(enTanda.map((vista) => total(vista, "ventas"))).toEqual([3, 1, 1, 0]);
    expect(total(enTanda[2], "inversion")).toBe(250_000);
  });
});

describe("417: inversión planeada y diferencia contra el plan", () => {
  const SEMANA = { desde: "2026-10-05", hasta: "2026-10-11" };
  const cuentaDe = async (idMeta: string) =>
    (await db.select({ id: cuentasPublicitarias.id }).from(cuentasPublicitarias).where(eq(cuentasPublicitarias.idMeta, idMeta)))[0].id;
  const tramo = (cuentaId: string, desde: string, hasta: string, montoDiario: string, moneda: "COP" | "USD" = "COP", activo = true) =>
    db.insert(planInversion).values({ cuentaId, programId, desde, hasta, montoDiario, moneda, activo });

  /** Una segunda cuenta del programa que gasta en dólares, con su anuncio. */
  async function cuentaEnDolares(): Promise<{ cuentaId: string; anuncio: string }> {
    const [cuenta] = await db.insert(cuentasPublicitarias).values({
      programId, idMeta: "usd-cuenta", nombre: "Cuenta USD", moneda: "USD", zonaHoraria: "America/Bogota",
    }).returning();
    const objetos = await db.insert(pautaObjetos).values([
      { cuentaId: cuenta.id, programId, idMeta: "usd-campana", nivel: "campana", nombre: "Campaña USD", estado: "ACTIVE", proposito: "agenda" },
      { cuentaId: cuenta.id, programId, idMeta: "usd-conjunto", nivel: "conjunto", padreIdMeta: "usd-campana", nombre: "Conjunto USD", estado: "ACTIVE" },
      { cuentaId: cuenta.id, programId, idMeta: "usd-anuncio", nivel: "anuncio", padreIdMeta: "usd-conjunto", nombre: "Anuncio USD", estado: "ACTIVE" },
    ]).returning();
    return { cuentaId: cuenta.id, anuncio: objetos.find((o) => o.nivel === "anuncio")!.id };
  }

  /**
   * Falla si un día con gasto sin tramo se suma como 0 (la planeada saldría menor y la diferencia diría que se gastó de
   * más), si un tramo desactivado cuenta, o si una columna sin plan ni gasto muestra 0 en vez de «—» (Excel fila 24).
   */
  it("sin plan no es cero: un día con gasto sin tramo deja la columna en «—» y dice cuántos días faltan", async () => {
    const cuenta = await cuentaDe("pauta-cuenta");
    await gasto({ dia: "2026-10-05", monto: "150000" });
    await gasto({ dia: "2026-10-06", monto: "80000" });
    await tramo(cuenta, "2026-10-05", "2026-10-05", "100000");
    // Un tramo desactivado no es plan: el 6 sigue sin plan.
    await tramo(cuenta, "2026-10-06", "2026-10-06", "70000", "COP", false);

    const porSemana = await cargarPautaSemanal(db, { programId, rango: RANGO, hoy: HOY, cohorteId: null });
    for (const clave of ["inversion_planeada", "diferencia_plan"] as const) {
      for (const c of [fila(porSemana, clave).celdas.total, fila(porSemana, clave).celdas.porColumna[0]]) {
        expect(c.valor, clave).toBeNull();
        expect(c.cobertura.razon, clave).toContain("Sin plan para 1 día");
      }
    }
    // La segunda semana no tiene gasto ni plan: tampoco es 0.
    expect(fila(porSemana, "inversion_planeada").celdas.porColumna[1].valor).toBeNull();

    const porDia = await cargarPautaSemanal(db, { programId, rango: { desde: "2026-10-05", hasta: "2026-10-06" }, hoy: HOY, cohorteId: null, paso: "dia" });
    expect(fila(porDia, "inversion_planeada").celdas.porColumna[0].valor).toBe(100_000);
    expect(fila(porDia, "diferencia_plan").celdas.porColumna[0]).toMatchObject({ valor: 50_000, partes: [150_000, 100_000] });
    expect(fila(porDia, "inversion_planeada").celdas.porColumna[1].valor).toBeNull();
  });

  /**
   * Falla si el plan de una cuenta en dólares se suma sin convertir (o con otra conversión que la de Inversión), si la
   * semana no es la suma de sus días, si la diferencia no es real − planeada, o si las cuentas de «Por cuenta» no suman
   * la fila.
   */
  it("la suma de los días es la semana, la cuenta en USD pasa a pesos con la TRM del día y la diferencia es real − planeada", async () => {
    const cop = await cuentaDe("pauta-cuenta");
    const usd = await cuentaEnDolares();
    await tramo(cop, SEMANA.desde, SEMANA.hasta, "50000");
    await tramo(usd.cuentaId, SEMANA.desde, SEMANA.hasta, "10", "USD");
    for (let d = 5; d <= 11; d++) {
      const dia = `2026-10-${String(d).padStart(2, "0")}`;
      await gasto({ dia, monto: "60000" });
      await db.insert(gastoPauta).values({ programId, fecha: dia, monto: "12", moneda: "USD", origen: "meta_api", pautaObjetoId: usd.anuncio });
    }

    const [porSemana, porDia] = await Promise.all([
      cargarPautaSemanal(db, { programId, rango: SEMANA, hoy: HOY, cohorteId: null, porCuenta: true }),
      cargarPautaSemanal(db, { programId, rango: SEMANA, hoy: HOY, cohorteId: null, paso: "dia" }),
    ]);
    // 50.000 COP + 10 USD × 4.000 por día.
    expect(fila(porDia, "inversion_planeada").celdas.porColumna.map((c) => c.valor)).toEqual(Array(7).fill(90_000));
    const semana = (clave: ClavePautaSemanal) => fila(porSemana, clave).celdas.porColumna[0];
    for (const clave of ["inversion_planeada", "diferencia_plan"] as const) {
      expect(fila(porDia, clave).celdas.porColumna.reduce((n, c) => n + c.valor!, 0), clave).toBe(semana(clave).valor);
    }
    expect(semana("inversion_planeada").valor).toBe(630_000);
    expect(semana("diferencia_plan")).toMatchObject({ valor: 756_000 - 630_000, partes: [756_000, 630_000] });
    expect(semana("diferencia_plan").partes![0]).toBe(semana("inversion").valor);
    // «Por cuenta»: cada cuenta su plan en pesos, y juntas dan la fila.
    const subfilas = fila(porSemana, "inversion_planeada").subfilas!;
    expect(subfilas.map((sub) => [sub.cuentaId, sub.celdas.total.valor])).toEqual(expect.arrayContaining([[cop, 350_000], [usd.cuentaId, 280_000]]));
    expect(subfilas.reduce((n, sub) => n + (sub.celdas.total.valor ?? 0), 0)).toBe(fila(porSemana, "inversion_planeada").celdas.total.valor);
  });
});
