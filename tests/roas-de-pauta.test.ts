import { abonoDePrueba, lineaConCupoDePrueba } from "./helpers/catalogo-de-prueba";
import type { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as porSolicitud from "@/lib/db/por-solicitud";
import { calls, cuentasPublicitarias, deals, dealEtapaHistorial, gastoPauta, leads, pautaObjetos, programs, sources, submissions, tasasCambio, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { listaDeMetrica, proyectarParaPauta } from "@/lib/queries/metricas-con-filas";
import { estadoDeCobertura } from "@/lib/cobertura";
import { cargarRoasDePauta, cargarRoasDeRangos, filtrarEnviosDePauta, MOTIVO_GASTO_POR_CANAL, MOTIVO_LANZAMIENTO_SIN_REGISTROS, type PedidoDeRoas } from "@/lib/queries/roas-de-pauta";
import { abrirSolicitud, moduloConMemoria } from "./helpers/memoria-por-solicitud";
import { cifrasDeSinOrigen, filasDeQueTraeVentas, listaDeOrigen, type ContextoDeOrigen } from "@/lib/pauta/cifras-de-origen";
import { COLUMNAS_CSV_CITAS_PAUTA, csvDeCitasPauta } from "@/lib/pauta/csv-citas";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { esAdministrador, veLeadsDePauta } from "@/lib/auth/roles";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { duenoDePrueba } from "./helpers/dueno-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let otroProgramId: string;
let sourceId: string;
let sourceOtro: string;
let actor: string;
let anuncioDbId: string;
let secuencia = 0;
const RANGO = { desde: "2026-10-01", hasta: "2026-10-02" };
const HOY = "2026-10-02";

beforeAll(async () => ({ db, cerrar, vaciar } = await crearBaseReutilizable()));

// Base común de los dos describe: el uno la siembra una vez y solo lee; el otro la rehace por test porque escribe.
async function sembrarBase() {
  programId = (await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "roas", nombre: "ROAS" }).returning())[0].id;
  otroProgramId = (await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "otro-roas", nombre: "Otro" }).returning())[0].id;
  sourceId = (await db.insert(sources).values({ programId, nombre: "Formulario" }).returning())[0].id;
  sourceOtro = (await db.insert(sources).values({ programId: otroProgramId, nombre: "Formulario" }).returning())[0].id;
  actor = (await db.insert(users).values({ email: "dev-roas@retia.test", rol: "developer" }).returning())[0].id;
  const cuenta = (await db.insert(cuentasPublicitarias).values({ programId, idMeta: "cuenta-roas", nombre: "Cuenta", moneda: "COP", zonaHoraria: "America/Bogota" }).returning())[0];
  const objetos = await db.insert(pautaObjetos).values([
    { cuentaId: cuenta.id, programId, idMeta: "camp1", nivel: "campana", nombre: "Campaña 1", estado: "ACTIVE" },
    { cuentaId: cuenta.id, programId, idMeta: "set1", nivel: "conjunto", padreIdMeta: "camp1", nombre: "Conjunto 1", estado: "ACTIVE" },
    { cuentaId: cuenta.id, programId, idMeta: "ad1", nivel: "anuncio", padreIdMeta: "set1", nombre: "Anuncio 1", estado: "ACTIVE" },
    { cuentaId: cuenta.id, programId, idMeta: "camp-vacia", nivel: "campana", nombre: "Campaña vacía", estado: "ACTIVE" },
    { cuentaId: cuenta.id, programId, idMeta: "set-vacio", nivel: "conjunto", padreIdMeta: "camp-vacia", nombre: "Conjunto vacío", estado: "ACTIVE" },
    { cuentaId: cuenta.id, programId, idMeta: "ad-vacio", nivel: "anuncio", padreIdMeta: "set-vacio", nombre: "Anuncio vacío", estado: "ACTIVE" },
  ]).returning();
  anuncioDbId = objetos.find((o) => o.idMeta === "ad1")!.id;
  await db.insert(tasasCambio).values([
    { vigenteDesde: "2026-10-01", vigenteHasta: "2026-10-01", pesosPorDolar: "4000", fuente: "prueba" },
    { vigenteDesde: "2026-10-02", vigenteHasta: "2026-10-02", pesosPorDolar: "4200", fuente: "prueba" },
  ]);
  await db.insert(gastoPauta).values([
    { programId, fecha: "2026-10-01", monto: "400000", moneda: "COP", origen: "meta_api", pautaObjetoId: anuncioDbId },
    { programId, fecha: "2026-10-02", monto: "210000", moneda: "COP", origen: "meta_api", pautaObjetoId: anuncioDbId },
  ]);
}
afterAll(async () => cerrar());

async function envio(opts: { dia?: string; anuncio?: boolean; programa?: "otro"; parcial?: boolean; token?: string;
  fechaEnvioNull?: boolean; createdAt?: string; campanaId?: boolean; campanaNombre?: boolean; anuncioId?: string } = {}) {
  const programa = opts.programa ? otroProgramId : programId;
  const fuente = opts.programa ? sourceOtro : sourceId;
  const lead = (await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programa, emailNormalizado: `roas-${++secuencia}@test.co`, nombre: `Lead ${secuencia}` }).returning())[0];
  const fila = (await db.insert(submissions).values({ leadId: lead.id, sourceId: fuente, token: opts.token ?? crypto.randomUUID(),
    esParcial: opts.parcial ?? false,
    fechaEnvio: opts.fechaEnvioNull ? null : new Date(`${opts.dia ?? "2026-10-02"}T10:00:00-05:00`),
    createdAt: new Date(opts.createdAt ?? `${opts.dia ?? "2026-10-02"}T10:00:00-05:00`),
    utmSource: "facebook", utmMedium: "cpc", utmCampaign: opts.campanaNombre ? "Campaña 1" : null,
    utmId: opts.anuncioId ? opts.anuncioId : opts.campanaId ? "camp1" : opts.anuncio === false ? null : "ad1" }).returning())[0];
  return { leadId: lead.id, envioId: fila.id, programa };
}

async function vender(e: Awaited<ReturnType<typeof envio>>, valor: string, diaVenta: string, anulada = false) {
  const deal = (await db.insert(deals).values({ programId: e.programa, leadId: e.leadId, submissionOrigenId: e.envioId,
    ownerUserId: await duenoDePrueba(db, e.programa), etapa: "ganado_completo", valorVendidoUsd: valor, anuladoEn: anulada ? new Date(`${diaVenta}T14:00:00-05:00`) : null,
    anuladoPor: anulada ? actor : null, motivoAnulacion: anulada ? "Duplicado" : null }).returning())[0];
  await lineaConCupoDePrueba(db, deal.id);
  await db.insert(dealEtapaHistorial).values({ dealId: deal.id, a: "ganado_completo", fecha: new Date(`${diaVenta}T12:00:00-05:00`) });
  return deal;
}

async function escenario() {
  const conAnuncio = await envio({ token: "mismo-token" });
  const parcial = (await db.insert(submissions).values({ leadId: conAnuncio.leadId, sourceId, token: "mismo-token", esParcial: true,
    fechaEnvio: null, createdAt: new Date("2026-10-02T09:00:00-05:00"),
    utmSource: "facebook", utmMedium: "cpc", utmId: "ad1" }).returning())[0];
  const venta = await vender({ ...conAnuncio, envioId: parcial.id }, "300", "2026-10-05");
  await db.insert(calls).values([
    { programId, dealId: venta.id, resultado: "show", fechaAgenda: new Date("2026-10-06T10:00:00-05:00"), createdAt: new Date("2026-10-06T09:00:00-05:00") },
    { programId, dealId: venta.id, resultado: "no_show", createdAt: new Date("2026-10-07T10:00:00-05:00") },
  ]);
  await abonoDePrueba(db, { programId, dealId: venta.id, fecha: "2026-10-06", monto: "300", moneda: "USD" });
  const sinAnuncio = await envio({ anuncio: false, dia: "2026-10-01" });
  await vender(sinAnuncio, "100", "2026-10-08");
  await vender(await envio({ dia: "2026-10-01" }), "999", "2026-10-03", true);
  await vender(await envio({ programa: "otro", dia: "2026-10-01" }), "800", "2026-10-03");
}

async function contexto(): Promise<ContextoDeOrigen> {
  const vista = await cargarRoasDePauta(db, programId, RANGO, HOY);
  return { vista, enlace: (nivel, id, paso) => `/lista?nivel=${nivel}&id=${id ?? ""}&paso=${paso}`, programa: "ROAS", periodo: "del 1 al 2 oct" };
}

// Estos tests solo LEEN (`cargarRoasDePauta`, las listas y los presentadores no escriben): un escenario, una siembra.
describe("ROAS de Pauta: lecturas sobre un escenario compartido", () => {
  beforeAll(async () => {
    await vaciar();
    await sembrarBase();
    await escenario();
  }, 60_000);

  it("el paid trafficker ve el lead de Pauta pero no gana capacidad administrativa", () => {
    expect(veLeadsDePauta("paid_trafficker")).toBe(true);
    expect(esAdministrador("paid_trafficker")).toBe(false);
  });

  it("ancla ventas al registro, convierte gasto por día y no redistribuye Sin anuncio", async () => {
    const vista = await cargarRoasDePauta(db, programId, RANGO, HOY);
    const campana = vista.campanas.find((f) => f.id === "camp1")!;
    expect(campana).toMatchObject({ registros: 2, ventas: 1, valorVendidoUsd: 300, gastoUsd: 150, agendas: 2, shows: 1, noShows: 1 });
    expect(campana.valorVendidoUsd / campana.gastoUsd!).toBe(2);
    expect(vista.total).toMatchObject({ registros: 3, ventas: 2, valorVendidoUsd: 400, gastoUsd: 150 });
    expect(vista.total.roas.valor).toBe(vista.total.valorVendidoUsd / vista.total.gastoUsd!);
    expect(vista.sinAnuncio).toMatchObject({ ventas: 1, valorVendidoUsd: 100 });
    expect(vista.campanas.some((fila) => fila.id === "camp-vacia")).toBe(false);
    const permitidas = new Set(["fecha_hora_bogota", "resultado", "campana", "conjunto", "anuncio", "canal"]);
    expect(COLUMNAS_CSV_CITAS_PAUTA.every((columna) => permitidas.has(columna))).toBe(true);
    expect(csvDeCitasPauta(vista).trim().split("\r\n")).toHaveLength(vista.total.agendas + 1);
  });

  it("355: la suma de ventas por campaña y por canal da lo mismo que el total de la cohorte", async () => {
    const vista = await cargarRoasDePauta(db, programId, RANGO, HOY);
    const sumarVentas = (filas: typeof vista.canales) => filas.reduce((n, f) => n + f.ventas, 0);
    // Campaña (jerarquía de Meta) y canal (par UTM) agrupan el MISMO universo: su suma es el total.
    expect(sumarVentas(vista.campanas) + vista.sinAnuncio.ventas).toBe(vista.total.ventas);
    expect(sumarVentas(vista.canales)).toBe(vista.total.ventas);
    // La vista por canal también ancla la venta a la cohorte de registro (el valor vendido coincide).
    const vendidoCanal = vista.canales.reduce((n, f) => n + f.valorVendidoUsd, 0);
    expect(vendidoCanal).toBe(vista.total.valorVendidoUsd);
  });

  it("355 y 420: por canal el gasto y el ROAS son NO DISPONIBLES (null con motivo), nunca 0 ni «Sin pauta», también en «¿Qué trae ventas?»", async () => {
    const vista = await cargarRoasDePauta(db, programId, RANGO, HOY);
    expect(vista.canales.length).toBeGreaterThan(0);
    for (const canal of vista.canales) {
      expect(canal.gastoUsd).toBeNull();
      expect(canal.roas).toMatchObject({ valor: null, motivo: MOTIVO_GASTO_POR_CANAL });
    }
      // El presentador de «¿Qué trae ventas?» respeta lo mismo: por canal no hay inversión, costo ni ROAS, «—» y nunca 0.
    const filas = filasDeQueTraeVentas(await contexto(), "canal").filter((f) => f.nivel === "canal");
    expect(filas.length).toBeGreaterThan(0);
    for (const fila of filas) {
      expect(fila.inversion.valor).toBeNull();
      expect(fila.costo.valor).toBeNull();
      expect(fila.roas.valor).toBeNull();
    }
  });
  it("cada celda es la del renglón, y la lista de Agendadas y Ventas cuenta lo mismo que la celda", async () => {
    const c = await contexto();
    const v = c.vista;
    const renglones = [v.total, ...v.campanas, ...v.conjuntos, ...v.anuncios, ...v.anunciosSinIdentificar, v.sinAnuncio, ...v.canales];
    for (const r of renglones) {
      expect(listaDeOrigen(v, r, "agenda", c.enlace!).total).toBe(r.agendas);
      expect(listaDeOrigen(v, r, "venta", c.enlace!).total).toBe(r.ventas);
    }
    for (const verPor of ["campana", "anuncio", "canal"] as const) {
      for (const fila of filasDeQueTraeVentas(c, verPor)) {
        expect(fila.agendas.explicacion.evidencia?.filas.length ?? 0).toBeLessThanOrEqual(5);
        expect(fila.agendas.explicacion.evidencia?.href).toContain("paso=agenda");
      }
    }
    const [total, campana] = filasDeQueTraeVentas(c, "campana");
    expect(total.nivel).toBe("total");
    expect(campana).toMatchObject({ id: "camp1", conDetalle: true, revisar: false });
    // Inversión en COP (400.000 + 210.000) y costo por agenda = inversión ÷ agendadas.
    expect(campana.inversion.valor).toBe(610000);
    expect(campana.agendas.valor).toBe(2);
    expect(campana.costo.valor).toBe(305000);
    expect(campana.roas.valor).toBe(2);
    // La lista es la de los mismos envíos que filtra la página de la lista.
    const envios = filtrarEnviosDePauta(c.vista.envios, "campana", "camp1");
    expect(campana.agendas.valor).toBe(envios.reduce((n, e) => n + e.citas.length, 0));
  });

  it("sin la sesión que abre listas, ninguna celda trae evidencia; sin origen suma lo que no llega al anuncio", async () => {
    const c = { ...(await contexto()), enlace: undefined };
    for (const fila of filasDeQueTraeVentas(c, "campana")) expect(fila.agendas.explicacion.evidencia).toBeNull();
    const [sinAnuncio, ventasSinAnuncio] = cifrasDeSinOrigen(c);
    expect(sinAnuncio.valor).toBe(c.vista.cobertura.soloCampanaOConjunto + c.vista.cobertura.sinCampana);
    expect(ventasSinAnuncio.valor).toBe(1);
  });
});

// Estos tests escriben lo suyo encima de la base: se rehace por test.
describe("ROAS de Pauta: casos que siembran sus propias ventas y citas", () => {
  beforeEach(async () => {
    await vaciar();
    await sembrarBase();
  });

  it("no calcula el ROAS cuando una venta queda antes del primer día de gasto", async () => {
    await db.delete(gastoPauta).where(eq(gastoPauta.fecha, "2026-10-01"));
    await vender(await envio({ dia: "2026-10-01" }), "100", "2026-10-03");

    const vista = await cargarRoasDePauta(db, programId, RANGO, HOY);

    expect(vista.total.roas.valor).toBeNull();
    expect(vista.total.roas.faltan).toBe(1);
    expect(vista.total.roas.motivo).toContain("desde");
  });

  it("conserva ventas y citas de parciales, plegando por huella sin inflar registros", async () => {
    const completo = await envio({ token: "plegado" });
    const parcial = (await db.insert(submissions).values({ leadId: completo.leadId, sourceId, token: "plegado", esParcial: true,
      fechaEnvio: null, createdAt: new Date("2026-10-01T09:00:00-05:00"),
      utmSource: "facebook", utmMedium: "cpc", utmId: "ad1" }).returning())[0];
    const plegado = await vender({ ...completo, envioId: parcial.id }, "200", "2026-10-03");
    await db.insert(calls).values({ programId, dealId: plegado.id, resultado: "show" });
    const parcialSolo = await envio({ parcial: true, token: "solo-parcial", fechaEnvioNull: true,
      createdAt: "2026-10-02T08:00:00-05:00" });
    await vender(parcialSolo, "150", "2026-10-04");

    const vista = await cargarRoasDePauta(db, programId, RANGO, HOY);
    expect(vista.total).toMatchObject({ registros: 1, agendas: 1, shows: 1, ventas: 2, valorVendidoUsd: 350 });
    expect(vista.envios).toHaveLength(2);
    expect(vista.envios.find((fila) => fila.envioId === completo.envioId)?.venta?.dealId).toBe(plegado.id);
    expect(vista.envios.some((fila) => !fila.cuentaComoRegistro && fila.venta?.valorVendidoUsd === 150)).toBe(true);
  });

  it("atribuye por campaña id o nombre exacto y separa el anuncio sin identificar", async () => {
    await envio({ campanaId: true });
    await envio({ anuncio: false, campanaNombre: true });
    const sinMeta = await envio({ anuncio: false });
    const deal = await vender(sinMeta, "100", "2026-10-03");
    await db.insert(calls).values([
      { programId, dealId: deal.id, resultado: "agendada", fechaAgenda: new Date("2026-10-03T08:00:00-05:00") },
      { programId, dealId: deal.id, resultado: "agendada", fechaAgenda: new Date("2026-10-04T08:00:00-05:00") },
    ]);

    const vista = await cargarRoasDePauta(db, programId, RANGO, HOY, new Date("2026-10-03T12:00:00-05:00"));
    expect(vista.campanas.find((fila) => fila.id === "camp1")).toMatchObject({ registros: 2 });
    expect(vista.anunciosSinIdentificar.find((fila) => fila.padreId === "camp1")).toMatchObject({ registros: 2 });
    expect(vista.cobertura).toEqual({ anuncio: 0, soloCampanaOConjunto: 2, sinCampana: 1 });
    expect(vista.citasSinMarcar).toBe(1);
  });

  it("calcula la madurez histórica para el detalle y la lista cuadra por paso", async () => {
    await escenario();
    for (let i = 0; i < 3; i++) await vender(await envio({ dia: `2026-09-0${i + 1}` }), "50", `2026-09-1${i + 1}`);
    const vista = await cargarRoasDePauta(db, programId, RANGO, HOY);
    expect(vista.ventanaCierreDias).not.toBeNull();
    expect(vista.total.desdeDias).toBeLessThan(vista.ventanaCierreDias!);
    const esperado = { registro: vista.total.registros, agenda: vista.total.agendas, show: vista.total.shows,
      no_show: vista.total.noShows, venta: vista.total.ventas } as const;
    for (const paso of Object.keys(esperado) as Array<keyof typeof esperado>) {
      const [lista] = await listaDeMetrica("pauta_meta", { programId, rango: RANGO, hoy: HOY, nivel: "total", paso }, 1, db);
      expect(lista.subtotal.cantidad, paso).toBe(esperado[paso]);
      expect(lista.filas).toHaveLength(esperado[paso]);
      const proyectada = proyectarParaPauta(lista, false);
      expect(proyectada.filas.every((fila) => fila.persona !== null && fila.closer === null && fila.dealId === null && fila.monto === null)).toBe(true);
    }
  });

  it("355 (AJUSTE 3-nov): cita futura de un deal ABIERTO = 1 pendiente, y el ROAS de la tarjeta queda parcial", async () => {
    const e = await envio({ dia: "2026-10-01" });
    await db.insert(deals).values({ programId, leadId: e.leadId, submissionOrigenId: e.envioId,
      ownerUserId: await duenoDePrueba(db, programId), etapa: "agendado" });
    const [deal] = await db.select().from(deals).where(eq(deals.leadId, e.leadId));
    await db.insert(calls).values({ programId, dealId: deal.id, resultado: "agendada",
      fechaAgenda: new Date("2026-10-20T10:00:00-05:00"), createdAt: new Date("2026-10-02T09:00:00-05:00") });
    const vista = await cargarRoasDePauta(db, programId, RANGO, HOY, new Date("2026-10-02T12:00:00-05:00"));
    expect(vista.agendasPendientes).toBe(1);
    expect(vista.total.roas.agendasPendientes).toBe(1);
  });

  it("355 (AJUSTE 3-nov): cita futura de un deal ya VENDIDO = 0 pendientes y el ROAS no se marca parcial", async () => {
    const e = await envio({ dia: "2026-10-01" });
    await vender(e, "300", "2026-10-02");
    const [deal] = await db.select().from(deals).where(eq(deals.leadId, e.leadId));
    await db.insert(calls).values({ programId, dealId: deal.id, resultado: "agendada",
      fechaAgenda: new Date("2026-10-20T10:00:00-05:00"), createdAt: new Date("2026-10-02T09:00:00-05:00") });
    const vista = await cargarRoasDePauta(db, programId, RANGO, HOY, new Date("2026-10-02T12:00:00-05:00"));
    expect(vista.agendasPendientes).toBe(0);
    expect(estadoDeCobertura(vista.total.roas)).toBe("completa");
  });

  /** Una campaña con su propósito, su anuncio `ad-<proposito>` y su gasto del 1-oct en COP (TRM 4.000). */
  async function campanaConGasto(proposito: "agenda" | "lanzamiento" | "otro", monto: string) {
    const [cuenta] = await db.select().from(cuentasPublicitarias);
    const comun = { cuentaId: cuenta.id, programId, estado: "ACTIVE" };
    const objetos = await db.insert(pautaObjetos).values([
      { ...comun, idMeta: `camp-${proposito}`, nivel: "campana", nombre: `Campaña ${proposito}`, proposito },
      { ...comun, idMeta: `set-${proposito}`, nivel: "conjunto", padreIdMeta: `camp-${proposito}`, nombre: `Conjunto ${proposito}` },
      { ...comun, idMeta: `ad-${proposito}`, nivel: "anuncio", padreIdMeta: `set-${proposito}`, nombre: `Anuncio ${proposito}` },
    ]).returning();
    await db.insert(gastoPauta).values({ programId, fecha: "2026-10-01", monto, moneda: "COP", origen: "meta_api",
      pautaObjetoId: objetos.find((o) => o.nivel === "anuncio")!.id });
  }

  it("por propósito, el gasto se mueve con sus registros, citas y ventas, y los grupos suman el total", async () => {
    // Falla si el gasto del reto se separa pero su venta se queda en agenda, o si un grupo pierde el gasto a mano: el ROAS
    // de agenda sale inflado y los grupos dejan de sumar el total.
    await campanaConGasto("agenda", "400000");
    await campanaConGasto("lanzamiento", "200000");
    await campanaConGasto("otro", "40000");
    await db.insert(gastoPauta).values({ programId, fecha: "2026-10-01", monto: "80000", moneda: "COP", origen: "manual", area: "paid" });
    const deAgenda = await vender(await envio({ anuncioId: "ad-agenda" }), "500", "2026-10-05");
    await db.insert(calls).values({ programId, dealId: deAgenda.id, resultado: "show" });
    await vender(await envio({ anuncioId: "ad-lanzamiento" }), "100", "2026-10-05");
    await envio();
    await vender(await envio({ anuncio: false }), "30", "2026-10-05");

    const c = await contexto();
    const { propositos, total } = c.vista;
    expect(propositos.map((r) => [r.id, r.registros, r.agendas, r.ventas, r.valorVendidoUsd, r.gastoUsd, r.roas.valor])).toEqual([
      ["agenda", 1, 1, 1, 500, 100, 5],
      ["lanzamiento", 1, 0, 1, 100, 50, 2],
      ["otro", 0, 0, 0, 0, 10, 0],
      ["sin_clasificar", 1, 0, 0, 0, 150, 0],
      ["sin_campana", 1, 0, 1, 30, 20, 1.5],
    ]);
    for (const campo of ["registros", "agendas", "ventas", "valorVendidoUsd", "gastoUsd", "gastoCop"] as const) {
      expect(propositos.reduce((n, r) => n + r[campo]!, 0), campo).toBeCloseTo(total[campo]!);
    }
    // El ROAS de agenda va justo debajo del total en la vista por defecto, y su lista cuenta lo mismo que la celda.
    const [filaTotal, filaAgenda] = filasDeQueTraeVentas(c, "campana");
    expect(filaTotal.roas.valor).toBeCloseTo(630 / 330);
    expect(filaAgenda).toMatchObject({ nivel: "proposito", id: "agenda", roas: { valor: 5 } });
    const [lista] = await listaDeMetrica("pauta_meta", { programId, rango: RANGO, hoy: HOY, nivel: "proposito", idMeta: "agenda", paso: "venta" }, 1, db);
    expect(lista.subtotal.cantidad).toBe(1);
  });

  it("un lanzamiento con gasto y sin registros en el CRM no tiene retorno: «—» con motivo, nunca 0", async () => {
    // Falla si el reto, que vende por fuera del CRM, vuelve a mostrar ROAS 0 en su grupo o en su campaña.
    await campanaConGasto("lanzamiento", "200000");
    const c = await contexto();
    const sinRetorno = { valor: null, motivo: MOTIVO_LANZAMIENTO_SIN_REGISTROS };
    expect(c.vista.propositos.find((r) => r.id === "lanzamiento")).toMatchObject({ gastoUsd: 50, registros: 0, roas: sinRetorno });
    expect(c.vista.campanas.find((r) => r.id === "camp-lanzamiento")!.roas).toMatchObject(sinRetorno);
    expect(filasDeQueTraeVentas(c, "proposito").find((f) => f.id === "lanzamiento")!.roas.valor).toBeNull();
  });

  it("«Revisar» marca el anuncio que gastó sin traer agendas, y solo ese", async () => {
    await escenario();
    const sinAgendas = (await db.select().from(pautaObjetos).where(eq(pautaObjetos.idMeta, "ad-vacio")))[0];
    await db.insert(gastoPauta).values({ programId, fecha: "2026-10-02", monto: "50000", moneda: "COP", origen: "meta_api", pautaObjetoId: sinAgendas.id });
    const filas = filasDeQueTraeVentas(await contexto(), "anuncio");
    const vacio = filas.find((f) => f.id === "ad-vacio");
    expect(vacio).toMatchObject({ revisar: true });
    expect(vacio!.costo.valor).toBeNull();
    expect(filas.find((f) => f.id === "ad1")).toMatchObject({ revisar: false });
  });
});

// 438: la tabla de Pauta pide el ROAS de varias columnas y programas a la vez. Escribe cohortes y pares: se rehace por test.
describe("ROAS de Pauta por conjunto: cada pedido igual que leído solo", () => {
  const AHORA = new Date("2026-10-03T12:00:00-05:00");
  let cruce: { parcial: string; completo: string; deal: string };
  let envioAjeno: string;

  beforeEach(async () => {
    await vaciar();
    await sembrarBase();
  });

  /** Dos programas con rangos solapados (total y semanas), cohortes distintas, uno vacío y uno ajeno que nadie pide. */
  async function sembrarConjunto(): Promise<PedidoDeRoas[]> {
    await escenario();
    // Un parcial del 1-oct cuyo completo llega el 2-oct: la pareja cruza de la columna de la semana 1 a la de la 2.
    const completo = await envio({ token: "cruza", dia: "2026-10-02" });
    const parcial = (await db.insert(submissions).values({ leadId: completo.leadId, sourceId, token: "cruza", esParcial: true,
      fechaEnvio: null, createdAt: new Date("2026-10-01T09:00:00-05:00"),
      utmSource: "facebook", utmMedium: "cpc", utmId: "ad1" }).returning())[0];
    const dealCruce = await vender({ ...completo, envioId: parcial.id }, "250", "2026-10-02");
    await db.insert(calls).values({ programId, dealId: dealCruce.id, resultado: "show",
      fechaAgenda: new Date("2026-10-02T15:00:00-05:00"), createdAt: new Date("2026-10-02T09:00:00-05:00") });
    cruce = { parcial: parcial.id, completo: completo.envioId, deal: dealCruce.id };
    await envio({ programa: "otro", dia: "2026-09-30" });
    // El ajeno tiene envío, venta y gasto en los mismos días, pero ningún pedido es suyo.
    const ajeno = (await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "ajeno-roas", nombre: "Ajeno" }).returning())[0].id;
    const fuenteAjena = (await db.insert(sources).values({ programId: ajeno, nombre: "Formulario" }).returning())[0].id;
    const leadAjeno = (await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: ajeno,
      emailNormalizado: "roas-ajeno@test.co", nombre: "Ajeno" }).returning())[0];
    envioAjeno = (await db.insert(submissions).values({ leadId: leadAjeno.id, sourceId: fuenteAjena, token: "ajeno", esParcial: false,
      fechaEnvio: new Date("2026-10-01T10:00:00-05:00"), createdAt: new Date("2026-10-01T10:00:00-05:00"),
      utmSource: "facebook", utmMedium: "cpc", utmId: "ad1" }).returning())[0].id;
    await vender({ leadId: leadAjeno.id, envioId: envioAjeno, programa: ajeno }, "500", "2026-10-02");
    const vacio = (await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "vacio-roas", nombre: "Vacío" }).returning())[0].id;
    // Las cohortes van al final: las líneas de prueba ya quedaron en la C0 de cada programa, así que solo los deals que se
    // marcan abajo son de estas.
    const [cohorteA, cohorteB] = await insertarCiclosDePrueba(db, [
      { programId, codigo: "C-A", metaCupos: 10 },
      { programId: otroProgramId, codigo: "C-B", metaCupos: 10 },
    ]);
    await db.update(deals).set({ cohortId: cohorteA.id }).where(eq(deals.id, dealCruce.id));
    await db.update(deals).set({ cohortId: cohorteB.id }).where(eq(deals.programId, otroProgramId));
    await db.insert(gastoPauta).values([
      { programId: otroProgramId, fecha: "2026-10-01", monto: "50", moneda: "USD", origen: "manual", area: "paid" },
      { programId: otroProgramId, fecha: "2026-09-30", monto: "84000", moneda: "COP", origen: "manual", area: "paid" },
      { programId: ajeno, fecha: "2026-10-01", monto: "999999", moneda: "COP", origen: "manual", area: "paid" },
    ]);
    const pedido = (programa: string, desde: string, hasta: string, cohorteId: string | null = null): PedidoDeRoas =>
      ({ programId: programa, rango: { desde, hasta }, hoy: HOY, ahora: AHORA, cohorteId });
    return [
      pedido(programId, "2026-10-01", "2026-10-02"),
      pedido(programId, "2026-10-01", "2026-10-01"),
      pedido(programId, "2026-10-02", "2026-10-02"),
      pedido(programId, "2026-10-01", "2026-10-02", cohorteA.id),
      pedido(otroProgramId, "2026-09-30", "2026-10-02"),
      pedido(otroProgramId, "2026-10-01", "2026-10-01", cohorteB.id),
      pedido(vacio, "2026-10-01", "2026-10-02"),
    ];
  }

  it("cada pedido leído por conjunto da la misma vista que leído solo, sin cruzar rangos, cohortes ni programas", async () => {
    // Falla si cargarRoasDeRangos reparte mal una lectura del superconjunto (envíos, parejas, extras, deals, citas,
    // ventas por fecha, escalera o gasto): una columna de la tabla de Pauta toma filas de otra semana, otra cohorte u
    // otro programa y deja de mostrar lo mismo que la página de ese programa con ese rango.
    const pedidos = await sembrarConjunto();
    const conjunto = await cargarRoasDeRangos(db, pedidos);
    const sueltos = [];
    for (const p of pedidos) sueltos.push(await cargarRoasDePauta(db, p.programId, p.rango, p.hoy, p.ahora, p.cohorteId));
    expect(conjunto).toEqual(sueltos);
    // El ancla: la pareja que cruza de semana cuenta solo donde cae el completo, con su venta; la cohorte se queda con su
    // deal; el programa vacío no tiene nada y el envío del ajeno no aparece en ningún pedido.
    expect(conjunto[1].envios.some((e) => e.envioId === cruce.completo || e.envioId === cruce.parcial)).toBe(false);
    expect(conjunto[2].envios.find((e) => e.envioId === cruce.completo)?.venta?.dealId).toBe(cruce.deal);
    expect(conjunto[3].envios.map((e) => e.envioId)).toEqual([cruce.completo]);
    expect(conjunto[6]).toMatchObject({ envios: [], total: { registros: 0, ventas: 0 } });
    expect(conjunto.flatMap((vista) => vista.envios.map((e) => e.envioId))).not.toContain(envioAjeno);
  });

  it("después del conjunto, el ROAS de uno de sus pedidos pedido solo no vuelve a la base", async () => {
    // Falla si cargarRoasDePauta y cargarRoasDeRangos dejan de guardar cada pedido con la misma clave: la página que pide
    // una columna que la tabla de Pauta ya leyó en la misma solicitud repetiría todas sus consultas.
    const pedidos = await sembrarConjunto();
    // La memoria por solicitud solo existe para la base de la app; aquí se activa sobre PGlite, solo en este test.
    const conMemoria = await moduloConMemoria(async () => porSolicitud);
    abrirSolicitud();
    const espias = [
      vi.spyOn(porSolicitud, "unaVezPorSolicitud").mockImplementation(conMemoria.unaVezPorSolicitud),
      vi.spyOn(porSolicitud, "unaVezPorElemento").mockImplementation(conMemoria.unaVezPorElemento),
    ];
    const consultas = vi.spyOn((db as Db & { $client: PGlite }).$client, "query");
    try {
      const conjunto = await cargarRoasDeRangos(db, pedidos);
      expect(consultas).toHaveBeenCalled();
      consultas.mockClear();
      const semana = pedidos[1];
      const suelto = await cargarRoasDePauta(db, semana.programId, semana.rango, semana.hoy, semana.ahora, semana.cohorteId);
      expect(consultas).not.toHaveBeenCalled();
      expect(suelto).toBe(conjunto[1]);
    } finally {
      consultas.mockRestore();
      for (const espia of espias) espia.mockRestore();
    }
  });
});
