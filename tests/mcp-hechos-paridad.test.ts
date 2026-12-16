import { abonoDePrueba } from "./helpers/catalogo-de-prueba";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "next-auth";
import { eq } from "drizzle-orm";
import { calls, cohorts, dealEtapaHistorial, dealLineas, deals, leads, miembrosPrograma, programs, skus, sources, submissions, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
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
