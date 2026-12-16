import { abonoDePrueba } from "./helpers/catalogo-de-prueba";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "next-auth";
import { eq } from "drizzle-orm";
import { calls, cohorts, dealEtapaHistorial, dealLineas, deals, leads, miembrosPrograma, programs, skus, sources, submissions, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { conMemoriaDeLlamada } from "@/lib/db/por-solicitud";
import { hoyEnBogota } from "@/lib/format";
import { cifrasDelDia } from "@/lib/hub/cifras-de-comercial";
import { explicacionesDeComercial } from "@/lib/hub/explicaciones-de-comercial";
import { consultarHechosMcp } from "@/lib/mcp/herramientas/hechos";
import { consultarMetricaMcp, periodoAnteriorDe, resumenDelHubMcp } from "@/lib/mcp/herramientas/metricas";
import type { ContextoMcp } from "@/lib/mcp/herramientas";
import { METRICAS_DE_LISTA } from "@/lib/queries/filtros-de-lista";
import { vistaDeLista } from "@/lib/queries/vista-metrica";
import { armarVistaDelDashboard, resolverContextoDeVista } from "@/lib/queries/vista-dashboard";
import { showPorCitaDelRango } from "@/lib/queries/tasa-show-por-cita";
import { cajaRecaudada, dineroDelRango, ventasDelRangoConValor } from "@/lib/queries/dashboard";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";
import { ejecutarHerramienta } from "@/lib/mcp/herramientas";

// 407 fase 2: la cifra de cada metrica registrada es la misma por las tres puertas (la lista del Hub, consultar_metrica y
// consultar_hechos / resumen_del_hub). Este archivo ata esa igualdad: si una definicion se mueve (p. ej. cuando
// `lib/queries/hechos` lea las vistas de `mcp_lectura`), ningun numero cambia sin que esto se ponga rojo.

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let gerenteId: string;
const slug = "paridad-a";
const RANGO = { desde: "2026-11-01", hasta: "2026-11-30" };
const periodo = { periodo: "custom" as const, ...RANGO };

// Escenario de noviembre: sin reloj fijo, la cohorte de noviembre dejó de estar activa el 1-dic y el test se rompió solo.
beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-20T17:00:00.000Z"));
});
afterAll(() => vi.useRealTimers());
beforeAll(async () => ({ db, cerrar, vaciar } = await crearBaseReutilizable()));
afterAll(async () => cerrar());

beforeEach(async () => {
  await vaciar();
  const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug, nombre: "Paridad A" }).returning();
  const [gerente, closer] = await db.insert(users).values([
    { email: "gerente-paridad@retia.test", nombre: "Gerente", rol: "gerente" },
    { email: "closer-paridad@retia.test", nombre: "Nicolás", rol: "closer", closerId: "Nicolás" },
  ]).returning();
  gerenteId = gerente.id;
  await db.insert(miembrosPrograma).values({ userId: closer.id, programId: programa.id });
  const [cohorte] = await insertarCiclosDePrueba(db, { programId: programa.id, codigo: "P-1", metaCupos: 10, fechaInicioVentas: "2026-11-01", fechaCierreVentas: "2026-11-30", fechaInicioClases: "2026-12-01" });
  const [fuente] = await db.insert(sources).values({ programId: programa.id, nombre: "Formulario" }).returning();
  const [lead] = await db.insert(leads).values({ programId: programa.id, emailNormalizado: "paridad@retia.test", nombre: "Paridad", fechaPrimeraAplicacion: new Date("2026-11-01T12:00:00-05:00") }).returning();
  const [envio] = await db.insert(submissions).values({ leadId: lead.id, sourceId: fuente.id, token: "paridad", fechaEnvio: new Date("2026-11-05T10:00:00-05:00"), utmSource: "instagram", utmMedium: "paid_social" }).returning();
  const [deal] = await db.insert(deals).values({ programId: programa.id, leadId: lead.id, submissionOrigenId: envio.id, cohortId: cohorte.id, ownerUserId: closer.id, etapa: "ganado_parcial", valorVendidoUsd: "797" }).returning();
  await db.insert(dealEtapaHistorial).values({ dealId: deal.id, de: "agendado", a: "ganado_parcial", userId: closer.id, fecha: new Date("2026-11-06T12:00:00-05:00") });
  await db.insert(calls).values({ programId: programa.id, dealId: deal.id, closerUserId: closer.id, resultado: "show", fechaAgenda: new Date("2026-11-06T09:00:00-05:00"), fechaLlamada: new Date("2026-11-06T09:00:00-05:00"), origen: "app" });
  await abonoDePrueba(db, [
    { programId: programa.id, dealId: deal.id, fecha: "2026-11-07", monto: "100", moneda: "USD", registradoPorUserId: closer.id },
    { programId: programa.id, dealId: deal.id, fecha: "2026-11-08", monto: "200000", moneda: "COP", registradoPorUserId: closer.id },
  ]);
}, 60_000);

function contexto(): ContextoMcp {
  const session = { user: { id: gerenteId, email: "gerente@retia.test", name: "gerente", rol: "gerente", operaComoCloser: false, closerId: null, alcanceLimitado: false } } as Session;
  return { db, session, rol: "gerente", tokenId: crypto.randomUUID(), escritura: false };
}

async function programaId(): Promise<string> {
  const [fila] = await db.select({ id: programs.id }).from(programs);
  return fila.id;
}

describe("paridad de cifras por las tres puertas (407 fase 2)", () => {
  it("cada metrica registrada que consultar_metrica acepta devuelve el total de la lista del Hub", async () => {
    const id = await programaId();
    const busqueda = { periodo: "custom", a_desde: RANGO.desde, a_hasta: RANGO.hasta, comparar: "no" };
    let comparadas = 0;
    for (const metrica of METRICAS_DE_LISTA) {
      let salida;
      try {
        salida = await ejecutarHerramienta(consultarMetricaMcp, contexto(), consultarMetricaMcp.entrada.parse({ programa: slug, metrica, ...periodo }));
      } catch (error) {
        // Una metrica que pide un filtro obligatorio (escalon, nivel...) se rechaza igual por la pantalla.
        if (error instanceof ErrorDeApp) continue;
        throw error;
      }
      const hub = await vistaDeLista({ programId: id, metrica, busqueda, hoy: hoyEnBogota(), pagina: 1 }, db);
      expect(hub, metrica).not.toBeNull();
      const resumen = salida.estructurado.resumen as { total: number };
      expect(resumen.total, `${metrica}: consultar_metrica contra la lista del Hub`).toBe(hub!.lista.subtotal.cantidad);
      comparadas += 1;
    }
    expect(comparadas).toBeGreaterThan(10);
  });

  it("las ventas son la misma cifra en resumen_del_hub, consultar_metrica y consultar_hechos", async () => {
    const [resumen, metrica, hechos] = await Promise.all([
      ejecutarHerramienta(resumenDelHubMcp, contexto(), { programa: slug, ...periodo }),
      ejecutarHerramienta(consultarMetricaMcp, contexto(), consultarMetricaMcp.entrada.parse({ programa: slug, metrica: "cierres", ...periodo })),
      ejecutarHerramienta(consultarHechosMcp, contexto(), consultarHechosMcp.entrada.parse({ programa: slug, hecho: "venta", ...periodo, agrupar_por: ["dia"], tamano_de_pagina: 200 })),
    ]);
    const delHub = (resumen.estructurado as { cifras: { ventas: { valor: number } } }).cifras.ventas.valor;
    const deMetrica = (metrica.estructurado.resumen as { total: number }).total;
    const deHechos = (hechos.estructurado.filas as Array<{ ventas: number }>).reduce((suma, fila) => suma + Number(fila.ventas), 0);
    expect(delHub).toBe(1);
    expect(deMetrica).toBe(delHub);
    expect(deHechos).toBe(delHub);
  });

  it("resumen_del_hub devuelve las mismas seis cifras que las tarjetas de Comercial", async () => {
    const id = await programaId();
    const hoy = hoyEnBogota();
    const ahora = new Date();
    const entrada = { programId: id, hoy, ahora, periodo: { preset: "custom" as const, a: RANGO, comparaciones: [] }, preset: "custom" };
    const contextoDeVista = await resolverContextoDeVista(entrada, db);
    const [vista, showPorCita, salida] = await Promise.all([
      armarVistaDelDashboard(entrada, db, contextoDeVista),
      showPorCitaDelRango({ programId: id, rango: RANGO, cohorteId: contextoDeVista.filtroDeCohorte.cohorteId }, ahora, db),
      ejecutarHerramienta(resumenDelHubMcp, contexto(), { programa: slug, ...periodo }),
    ]);
    const tarjetas = cifrasDelDia({
      embudo: vista.embudo,
      showPorCita,
      explicaciones: explicacionesDeComercial(),
      contexto: { programa: "Paridad A", cohorte: "P-1", rango: RANGO, hoy, closer: null },
    });
    const mcp = salida.estructurado as {
      cifras: { citas: { valor: number }; realizadas: { valor: number }; ventas: { valor: number } };
      por_tipo_de_cita: Array<{ citas: number | null; ventas: number }>;
      tasas: Record<"show_por_cita" | "ventas_sobre_llamadas" | "ventas_sobre_citas", { valor: number | null; partes: [number, number] }>;
    };
    expect([mcp.cifras.citas.valor, mcp.cifras.realizadas.valor, mcp.cifras.ventas.valor]).toEqual([
      tarjetas.citas.valor, tarjetas.realizadas.valor, tarjetas.ventas.valor,
    ]);
    expect(mcp.tasas.show_por_cita).toMatchObject({ valor: tarjetas.showPorCita.valor, partes: tarjetas.partes.showPorCita });
    expect(mcp.tasas.ventas_sobre_llamadas).toMatchObject({ valor: tarjetas.ventasSobreLlamadas.valor, partes: tarjetas.partes.ventasSobreLlamadas });
    expect(mcp.tasas.ventas_sobre_citas).toMatchObject({ valor: tarjetas.ventasSobreCitas.valor, partes: tarjetas.partes.ventasSobreCitas });
    expect(mcp.por_tipo_de_cita.reduce((suma, fila) => suma + (fila.citas ?? 0), 0)).toBe(mcp.cifras.citas.valor);
    expect(mcp.por_tipo_de_cita.reduce((suma, fila) => suma + fila.ventas, 0)).toBe(mcp.cifras.ventas.valor);
  });

  it("lo que entro a caja es el mismo monto por moneda en consultar_metrica y consultar_hechos", async () => {
    const [metrica, hechos] = await Promise.all([
      ejecutarHerramienta(consultarMetricaMcp, contexto(), consultarMetricaMcp.entrada.parse({ programa: slug, metrica: "caja", ...periodo })),
      ejecutarHerramienta(consultarHechosMcp, contexto(), consultarHechosMcp.entrada.parse({ programa: slug, hecho: "abono", ...periodo, agrupar_por: ["moneda"], tamano_de_pagina: 200 })),
    ]);
    const deMetrica = Object.fromEntries((metrica.estructurado.resumen as { entro_a_caja: Array<{ moneda: string; valor?: number; total?: number }> })
      .entro_a_caja.map((linea) => [linea.moneda.toUpperCase(), Number(linea.valor ?? linea.total)]));
    const deHechos = Object.fromEntries((hechos.estructurado.filas as Array<{ moneda: string; monto: number }>)
      .map((fila) => [fila.moneda.toUpperCase(), Number(fila.monto)]));
    expect(deHechos).toEqual({ USD: 100, COP: 200000 });
    expect(deMetrica).toEqual(deHechos);
  });

  // 528: el abono es de UNA línea y cuenta en el SKU de esa línea, como la caja del Hub (`filtroCaja`, 512), también si la
  // línea se anuló. Falla si consultar_hechos vuelve a contar el abono en cada SKU del deal (la mentoría sin abonos
  // aparecía con los 100 USD) o si sus grupos dejan de sumar la caja total.
  it("el abono por SKU es la caja del Hub por SKU: cuenta en su línea y los grupos suman la caja", async () => {
    const id = await programaId();
    const [deal] = await db.select().from(deals).where(eq(deals.programId, id));
    const [ciclo] = await db.select({ id: cohorts.id }).from(cohorts).where(eq(cohorts.programId, id));
    const [mentoria, taller] = await db.insert(skus).values([
      { programId: id, nombre: "Mentoría", slug: "mentoria", cohortId: ciclo.id, codigo: "paridad_mentoria_p1", precioListaUsd: "200" },
      { programId: id, nombre: "Taller", slug: "taller", cohortId: ciclo.id, codigo: "paridad_taller_p1", precioListaUsd: "50" },
    ]).returning();
    const [, lineaTaller] = await db.insert(dealLineas).values([mentoria, taller].map((sku) => ({
      dealId: deal.id, programId: id, skuId: sku.id, precioListaUsd: sku.precioListaUsd, valorVendidoUsd: sku.precioListaUsd,
    }))).returning();
    await abonoDePrueba(db, { programId: id, dealId: deal.id, lineaId: lineaTaller.id, fecha: "2026-11-09", monto: "50", moneda: "USD", registradoPorUserId: deal.ownerUserId });
    await db.update(dealLineas).set({ anuladaEn: new Date("2026-11-10T12:00:00-05:00"), anuladaPor: gerenteId }).where(eq(dealLineas.id, lineaTaller.id));

    const hechos = async (extra: Record<string, unknown>) => (await ejecutarHerramienta(consultarHechosMcp, contexto(),
      consultarHechosMcp.entrada.parse({ programa: slug, hecho: "abono", ...periodo, tamano_de_pagina: 200, ...extra }))).estructurado;
    const usd = (filas: unknown) => (filas as Array<{ moneda: string; monto: number }>)
      .filter((fila) => fila.moneda === "USD").reduce((total, fila) => total + Number(fila.monto), 0);
    const hub = async (nombreDeSku?: string) => (await cajaRecaudada({ programId: id, rango: RANGO, nombreDeSku }, db))
      .filter((linea) => linea.moneda === "USD").reduce((total, linea) => total + linea.total, 0);

    const grupos = (await hechos({ agrupar_por: ["nombre_del_sku"] })).filas as Array<{ nombre_del_sku: string; moneda: string; monto: number }>;
    expect(grupos.filter((fila) => fila.moneda === "USD").map((fila) => [fila.nombre_del_sku, Number(fila.monto)]))
      .toEqual([["programa_virtual", 100], ["taller", 50]]);
    expect(usd(grupos)).toBe(await hub());
    for (const nombre of ["programa_virtual", "mentoria", "taller"]) {
      expect(usd((await hechos({ agrupar_por: ["moneda"], filtros: { nombre_del_sku: [nombre] } })).filas), nombre).toBe(await hub(nombre));
    }
    expect(await hub("mentoria")).toBe(0);
  });

  // 528: SKU + cohorte casan en la MISMA línea, como en el Hub (`dealsConSku`). Falla si consultar_hechos vuelve a
  // aplicar los dos filtros por separado: el deal con Virtual del ciclo P-1 y Mentoría del P-2 salía como «Mentoría P-1».
  it("SKU y cohorte juntos piden la misma línea que el Hub", async () => {
    const id = await programaId();
    const [deal] = await db.select().from(deals).where(eq(deals.programId, id));
    const [p1] = await db.select({ id: cohorts.id }).from(cohorts).where(eq(cohorts.programId, id));
    const [p2] = await insertarCiclosDePrueba(db, { programId: id, codigo: "P-2", metaCupos: 10, fechaInicioVentas: "2026-12-01", fechaCierreVentas: "2026-12-31", fechaInicioClases: "2027-01-10" });
    const [mentoria] = await db.insert(skus).values({ programId: id, nombre: "Mentoría", slug: "mentoria", cohortId: p2.id, codigo: "paridad_mentoria_p2", precioListaUsd: "200" }).returning();
    await db.insert(dealLineas).values({ dealId: deal.id, programId: id, skuId: mentoria.id, precioListaUsd: "200", valorVendidoUsd: "200" });

    for (const [cohorte, nombre, esperado] of [[p1.id, "mentoria", 0], [p2.id, "mentoria", 1], [p1.id, "programa_virtual", 1]] as const) {
      const mcp = (await ejecutarHerramienta(consultarHechosMcp, contexto(), consultarHechosMcp.entrada.parse({
        programa: slug, hecho: "venta", ...periodo, filtros: { cohorte: [cohorte], nombre_del_sku: [nombre] },
      }))).estructurado.total;
      const hub = (await ventasDelRangoConValor({ programId: id, rango: RANGO, cohorteId: cohorte, nombreDeSku: nombre }, db)).length;
      expect([mcp, hub], `${nombre} en ${cohorte === p1.id ? "P-1" : "P-2"}`).toEqual([esperado, esperado]);
    }
  });

  // Falla si el hecho `linea` deja por fuera una línea sin cupo (el Vendido del Hub la suma), cuenta un 1:1 como cupo, o con
  // los mismos filtros da otra cifra que `dineroDelRango`.
  it("el hecho linea reparte el Vendido del Hub: suma todas las líneas, cuenta solo las de cupo y respeta el SKU", async () => {
    const id = await programaId();
    const [deal] = await db.select().from(deals).where(eq(deals.programId, id));
    const [ciclo] = await db.select({ id: cohorts.id }).from(cohorts).where(eq(cohorts.programId, id));
    const [unoAUno] = await db.insert(skus).values({
      programId: id, cohortId: ciclo.id, nombre: "Uno a uno", slug: "uno_a_uno", codigo: "paridad_uno_a_uno", precioListaUsd: "500", cuentaComoCupo: false, comisionPorcentaje: "0",
    }).returning();
    await db.insert(dealLineas).values({ dealId: deal.id, programId: id, skuId: unoAUno.id, precioListaUsd: "500", valorVendidoUsd: "500" });

    const lineas = async (filtros: Record<string, string[]> = {}) => (await ejecutarHerramienta(consultarHechosMcp, contexto(),
      consultarHechosMcp.entrada.parse({ programa: slug, hecho: "linea", ...periodo, agrupar_por: ["nombre_del_sku"], filtros, tamano_de_pagina: 200 }))).estructurado.filas as Array<{ nombre_del_sku: string; cupos: number; lineas: number; vendido: number }>;
    const suma = (filas: Array<{ vendido: number }>) => filas.reduce((total, fila) => total + fila.vendido, 0);

    const todas = await lineas();
    expect(suma(todas)).toBeCloseTo((await dineroDelRango({ programId: id, rango: RANGO }, db)).vendido, 2);
    expect(todas.find((fila) => fila.nombre_del_sku === "uno_a_uno")).toMatchObject({ cupos: 0, lineas: 1, vendido: 500 });
    expect(todas.reduce((total, fila) => total + fila.cupos, 0)).toBe(1);
    expect(suma(await lineas({ nombre_del_sku: ["uno_a_uno"] }))).toBeCloseTo((await dineroDelRango({ programId: id, rango: RANGO, nombreDeSku: "uno_a_uno" }, db)).vendido, 2);
  });

  it("agendas y citas por consultar_hechos suman lo mismo que su lista paginada", async () => {
    for (const [hecho, medida] of [["agenda", "agendas"], ["cita", "citas"]] as const) {
      const [lista, grupos] = await Promise.all([
        ejecutarHerramienta(consultarHechosMcp, contexto(), consultarHechosMcp.entrada.parse({ programa: slug, hecho, ...periodo, tamano_de_pagina: 200 })),
        ejecutarHerramienta(consultarHechosMcp, contexto(), consultarHechosMcp.entrada.parse({ programa: slug, hecho, ...periodo, agrupar_por: ["dia"], tamano_de_pagina: 200 })),
      ]);
      const suma = (grupos.estructurado.filas as Array<Record<string, number>>).reduce((total, fila) => total + Number(fila[medida]), 0);
      expect(lista.estructurado.total, hecho).toBe(suma);
      expect(suma, hecho).toBeGreaterThan(0);
    }
  });
});

describe("el canal del deal en la cifra, su lista y el hecho", () => {
  let canales: string[];
  const hechoDeal = async (extra: Record<string, unknown>) => (await ejecutarHerramienta(consultarHechosMcp, contexto(),
    consultarHechosMcp.entrada.parse({ programa: slug, hecho: "deal", ...periodo, tamano_de_pagina: 200, ...extra }))).estructurado;
  const metrica = async (nombre: (typeof METRICAS_DE_LISTA)[number], extra: Record<string, unknown> = {}) =>
    (await ejecutarHerramienta(consultarMetricaMcp, contexto(), consultarMetricaMcp.entrada.parse({ programa: slug, metrica: nombre, ...periodo, ...extra }))).estructurado;

  // Tres ventas, una por grupo: la de Instagram ya sembrada, una con envío sin fuente y una creada a mano; más una cita sin
  // deal y una venta de otro programa, también a mano.
  beforeEach(async () => {
    const id = await programaId();
    const [ciclo] = await db.select({ id: cohorts.id }).from(cohorts).where(eq(cohorts.programId, id));
    const [fuente] = await db.select({ id: sources.id }).from(sources).where(eq(sources.programId, id));
    const [otro] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "paridad-b", nombre: "Paridad B" }).returning();
    const [cicloAjeno] = await insertarCiclosDePrueba(db, { programId: otro.id, codigo: "P-B", metaCupos: 10, fechaInicioVentas: "2026-11-01", fechaCierreVentas: "2026-11-30", fechaInicioClases: "2026-12-01" });
    const vender = async (correo: string, monto: string, programa: { id: string; cohortId: string }, conEnvio: boolean) => {
      const [lead] = await db.insert(leads).values({ programId: programa.id, emailNormalizado: correo, fechaPrimeraAplicacion: new Date("2026-11-03T12:00:00-05:00") }).returning();
      const [envio] = conEnvio
        ? await db.insert(submissions).values({ leadId: lead.id, sourceId: fuente.id, token: correo, fechaEnvio: new Date("2026-11-03T12:00:00-05:00") }).returning()
        : [null];
      const [deal] = await db.insert(deals).values({
        programId: programa.id, leadId: lead.id, submissionOrigenId: envio?.id ?? null, cohortId: programa.cohortId, ownerUserId: gerenteId,
        etapa: "ganado_parcial", valorVendidoUsd: "500", createdAt: new Date("2026-11-03T12:00:00-05:00"),
      }).returning();
      await db.insert(dealEtapaHistorial).values({ dealId: deal.id, de: "agendado", a: "ganado_parcial", userId: gerenteId, fecha: new Date("2026-11-05T12:00:00-05:00") });
      await db.insert(calls).values({ programId: programa.id, dealId: deal.id, resultado: "show", fechaAgenda: new Date("2026-11-04T09:00:00-05:00") });
      await abonoDePrueba(db, { programId: programa.id, dealId: deal.id, fecha: "2026-11-05", monto, moneda: "USD", registradoPorUserId: gerenteId });
    };
    await vender("sin-utm@retia.test", "10", { id, cohortId: ciclo.id }, true);
    await vender("a-mano@retia.test", "20", { id, cohortId: ciclo.id }, false);
    await vender("ajeno@retia.test", "999", { id: otro.id, cohortId: cicloAjeno.id }, false);
    await db.insert(calls).values({ programId: id, dealId: null, resultado: "no_show", fechaAgenda: new Date("2026-11-04T10:00:00-05:00") });
    const grupos = (await hechoDeal({ agrupar_por: ["canal"] })).filas as Array<{ canal: string | null; deals: number }>;
    canales = grupos.map((fila) => fila.canal ?? "__null__");
    // Falla si «Sin UTM» y «Sin envío de origen» se juntan, si entra un deal de otro programa o si los canales no suman.
    expect(grupos.map((fila) => fila.deals)).toEqual([1, 1, 1]);
    expect(canales).toEqual(expect.arrayContaining(["__null__", "sin_envio_origen"]));
  }, 60_000);

  // Falla si una cifra filtrada por canal y su lista dejan de ser la misma población, o si los canales no suman el total.
  it("con cada canal, la cifra del resumen es la de su lista, y los canales suman el programa", async () => {
    const medir = async (canal?: string) => {
      const filtro = canal === undefined ? {} : { canal };
      const resumen = (await ejecutarHerramienta(resumenDelHubMcp, contexto(), resumenDelHubMcp.entrada.parse({ programa: slug, ...periodo, ...filtro }))).estructurado as {
        cifras: Record<"citas" | "realizadas" | "ventas" | "skus_vendidos" | "vendido", { valor: number }>;
        entro_a_caja: Array<{ moneda: string; total: number }>;
      };
      const usd = (totales: Array<{ moneda: string; total: number }>) => totales.find((fila) => fila.moneda.toUpperCase() === "USD")?.total ?? 0;
      const total = (salida: Awaited<ReturnType<typeof metrica>>) => (salida.resumen as { total: number }).total;
      const [creados, citas, realizadas, ventas, lineas, vendido, caja] = await Promise.all(
        (["deals_creados", "agendas", "shows", "cierres", "skus_vendidos", "contratado", "caja"] as const).map((nombre) => metrica(nombre, filtro)),
      );
      const { cifras } = resumen;
      expect([cifras.citas.valor, cifras.realizadas.valor, cifras.ventas.valor, cifras.skus_vendidos.valor, cifras.vendido.valor, usd(resumen.entro_a_caja)], canal)
        .toEqual([total(citas), total(realizadas), total(ventas), total(lineas), (vendido.resumen as { vendido: { valor: number } }).vendido.valor,
          usd((caja.resumen as { entro_a_caja: Array<{ moneda: string; total: number }> }).entro_a_caja)]);
      return [total(creados), cifras.citas.valor, cifras.ventas.valor, usd(resumen.entro_a_caja)];
    };
    const todos = await medir();
    const porCanal: number[][] = [];
    for (const canal of canales) porCanal.push(await medir(canal));
    expect(todos).toEqual([3, 4, 3, 130]);
    expect(todos.map((_, i) => porCanal.reduce((suma, fila) => suma + fila[i], 0))).toEqual(todos);
    expect(porCanal[canales.indexOf("__null__")]).toEqual([1, 1, 1, 10]);
    expect(porCanal[canales.indexOf("sin_envio_origen")]).toEqual([1, 2, 1, 20]);
  });

  // Falla si dos canales comparten memoria dentro de una misma solicitud: el segundo mostraría la cifra del primero.
  it("dos canales, o ninguno, no comparten lo recordado en una solicitud", async () => {
    const id = await programaId();
    const caja = (canal?: string | null) => cajaRecaudada({ programId: id, rango: RANGO, canal }, db).then((filas) => filas.find((fila) => fila.moneda === "USD")?.total);
    const ventas = (canal?: string | null) => dineroDelRango({ programId: id, rango: RANGO, canal }, db).then((dinero) => dinero.lineas);
    const recordadas = await conMemoriaDeLlamada(db, async () => [
      await caja(), await caja(null), await caja("sin_envio_origen"), await ventas(), await ventas(null), await ventas("no-existe"),
    ]);
    expect(recordadas).toEqual([130, 10, 20, 3, 1, 0]);
  });

  // Falla si deals creados ignora la etapa pedida, o la cuenta distinto que el hecho `deal`.
  it("deals creados por etapa es la misma cifra en la lista y en el hecho", async () => {
    for (const [etapa, esperado] of [["ganado_parcial", 1], ["agendado", 0]] as const) {
      expect((await metrica("deals_creados", { etapa, canal: "__null__" })).resumen).toMatchObject({ total: esperado });
      expect((await hechoDeal({ filtros: { etapa: [etapa], canal: [null] } })).total).toBe(esperado);
    }
  });

  // Falla si un canal mal escrito filtra a cero, o si el filtro que llegó a la consulta no se declara con lo que no alcanza.
  it("un canal que no existe falla con las opciones y el pedido se declara en filtros_aplicados", async () => {
    const resumen = (canal: string) => ejecutarHerramienta(resumenDelHubMcp, contexto(), resumenDelHubMcp.entrada.parse({ programa: slug, ...periodo, canal }));
    for (const pedir of [() => resumen("no-existe"), () => metrica("cierres", { canal: "no-existe" })]) {
      await expect(pedir()).rejects.toMatchObject({ status: 422, message: expect.stringMatching(/Opciones: .*Sin UTM, Sin envío de origen/) });
    }
    expect((await resumen("Sin UTM")).estructurado.filtros_aplicados)
      .toContainEqual({ campo: "canal", id: "__null__", nombre: "Sin UTM", origen: "pedido", no_aplica_a: ["pauta", "norte", "proyeccion"] });
    // Falla si el paso «por canal» suelta el canal «Sin UTM» y abre las ventas de todos.
    const pasoDeOrigen = async (nombre: "cierres" | "caja", extra: Record<string, unknown> = {}) =>
      ((await metrica(nombre, extra)).siguientes_pasos as Array<{ clave: string; argumentos: Record<string, unknown> }>)
        .find((siguiente) => siguiente.clave === "desglosar_por_origen");
    expect(consultarHechosMcp.entrada.parse((await pasoDeOrigen("cierres", { canal: "Sin UTM" }))!.argumentos).filtros).toEqual({ canal: [null] });
    // Falla si la caja de un canal ofrece abrir los abonos, que no tienen canal: mostraría la caja de todos.
    expect(await pasoDeOrigen("caja", { canal: "Sin UTM" })).toBeUndefined();
    expect(await pasoDeOrigen("caja")).toBeDefined();
    expect((await metrica("cierres", { canal: "sin_envio_origen" })).filtros_aplicados)
      .toContainEqual({ campo: "canal", id: "sin_envio_origen", nombre: "Sin envío de origen", origen: "pedido" });
  });
});

describe("siguientes_pasos de consultar_metrica", () => {
  it("el periodo anterior tiene la misma duracion y termina el dia antes", () => {
    expect(periodoAnteriorDe("2026-11-01", "2026-11-30")).toEqual({ desde: "2026-10-01", hasta: "2026-10-31", mesCompleto: true });
    expect(periodoAnteriorDe("2026-11-10", "2026-11-10")).toEqual({ desde: "2026-11-09", hasta: "2026-11-09", mesCompleto: false });
  });

  it("ofrece comparar, abrir por canal y el enlace al Hub, con argumentos que la herramienta acepta", async () => {
    const salida = await ejecutarHerramienta(consultarMetricaMcp, contexto(), consultarMetricaMcp.entrada.parse({ programa: slug, metrica: "cierres", ...periodo }));
    expect(consultarMetricaMcp.salida.safeParse(salida.estructurado).success).toBe(true);
    const pasos = salida.estructurado.siguientes_pasos as Array<{ clave: string; herramienta: string | null; argumentos: Record<string, unknown>; enlace: string | null }>;
    expect(pasos.map((paso) => paso.clave)).toEqual(["comparar_periodo_anterior", "desglosar_por_origen", "abrir_en_el_hub"]);
    const comparar = pasos[0];
    // Falla si comparar noviembre completo propone octubre sin su día 1 (557, H-MET-16).
    expect(comparar.argumentos).toMatchObject({ metrica: "cierres", desde: "2026-10-01", hasta: "2026-10-31", periodo: "custom" });
    expect(consultarMetricaMcp.entrada.safeParse(comparar.argumentos).success).toBe(true);
    const desglose = pasos[1];
    expect(consultarHechosMcp.entrada.safeParse(desglose.argumentos).success).toBe(true);
    expect(pasos[2]).toMatchObject({ herramienta: null, argumentos: {} });
    expect(pasos[2].enlace).toContain(slug);

    const [agendas, shows] = await Promise.all([
      ejecutarHerramienta(consultarMetricaMcp, contexto(), consultarMetricaMcp.entrada.parse({ programa: slug, metrica: "agendas", ...periodo })),
      ejecutarHerramienta(consultarMetricaMcp, contexto(), consultarMetricaMcp.entrada.parse({ programa: slug, metrica: "shows", ...periodo })),
    ]);
    const pasoDeAgendas = (agendas.estructurado.siguientes_pasos as typeof pasos).find((paso) => paso.clave === "desglosar_por_origen");
    const pasoDeShows = (shows.estructurado.siguientes_pasos as typeof pasos).find((paso) => paso.clave === "desglosar_por_origen");
    expect(pasoDeAgendas).toMatchObject({ texto: "Abrir las citas por canal", argumentos: { hecho: "cita" } });
    expect(pasoDeShows).toMatchObject({ argumentos: { hecho: "cita", filtros: { ocurrio: ["si"] } } });
    expect(consultarHechosMcp.entrada.safeParse(pasoDeAgendas!.argumentos).success).toBe(true);
    expect(consultarHechosMcp.entrada.safeParse(pasoDeShows!.argumentos).success).toBe(true);
  });

  it("ofrece la pagina siguiente solo cuando existe", async () => {
    const salida = await ejecutarHerramienta(consultarMetricaMcp, contexto(), consultarMetricaMcp.entrada.parse({ programa: slug, metrica: "cierres", ...periodo }));
    const claves = (salida.estructurado.siguientes_pasos as Array<{ clave: string }>).map((paso) => paso.clave);
    expect(claves).not.toContain("ver_mas_filas");
  });
});
