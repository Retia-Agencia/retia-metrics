import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { calls, dealActividades, dealEtapaHistorial, deals, leads, programs, sources, submissions, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { VistaDelTablero } from "@/lib/deals/etapas";
import { canalDeLead, canalDeLeadSql, entradaAEtapaActualSql, entradasAEtapaActual, fechaLlamadaAgendadaVigenteSql, masDeLaColumna, paginaDelTablero, primerasPaginasDelTablero, tableroKanban, type FiltrosKanban } from "@/lib/queries/kanban";
import { TARJETAS_POR_PAGINA_DE_COLUMNA } from "@/lib/deals/tablero-por-columna";
import { ultimaActividadPorDeal, ultimaActividadSql } from "@/lib/queries/ultima-actividad";
import { sinTildes } from "@/lib/busqueda-sin-tildes";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";
import { abonoDePrueba, skuVirtualDePrueba } from "./helpers/catalogo-de-prueba";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let cohorte1: string;
let cohorte2: string;
let dueno1: string;
let dueno2: string;
const HOY = "2026-11-20";
const AHORA = new Date("2026-11-20T18:00:00-05:00");
beforeAll(async () => ({ db, cerrar, vaciar } = await crearBaseReutilizable()));
beforeEach(async () => {
  await vaciar();
  const [programa, otroPrograma] = await db.insert(programs).values([
    { ...PROGRAMA_DE_PRUEBA, slug: "paginado", nombre: "Paginado" },
    { ...PROGRAMA_DE_PRUEBA, slug: "paginado-otro", nombre: "Otro" },
  ]).returning();
  programId = programa.id;
  const [c1, c2] = await insertarCiclosDePrueba(db, [
    { programId, codigo: "C1", metaCupos: 10, fechaInicioVentas: "2026-10-01", fechaCierreVentas: "2026-12-01", fechaInicioClases: "2026-12-02" },
    { programId, codigo: "C2", metaCupos: 10, fechaInicioVentas: "2026-08-01", fechaCierreVentas: "2026-09-01", fechaInicioClases: "2026-09-02" },
  ]);
  cohorte1 = c1.id;
  cohorte2 = c2.id;
  const [u1, u2] = await db.insert(users).values([
    { email: "uno-paginado@retia.test", nombre: "Uno", rol: "closer", closerId: "uno-paginado" },
    { email: "dos-paginado@retia.test", nombre: "Dos", rol: "closer", closerId: "dos-paginado" },
  ]).returning();
  dueno1 = u1.id;
  dueno2 = u2.id;
  const [fuente] = await db.insert(sources).values({ programId, nombre: "Formulario" }).returning();

  for (let n = 0; n < 7; n += 1) {
    const [lead] = await db.insert(leads).values({ programId, emailNormalizado: `p${n}@retia.test`, nombre: n === 0 ? "José Núñez" : n === 6 ? null : `Persona ${n}`, leadQuality: n % 2 ? "caliente" : "frio", leadValue: n % 2 ? "alto" : "bajo", fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA }).returning();
    const [envio] = await db.insert(submissions).values({ leadId: lead.id, sourceId: fuente.id, token: `p-${n}`, utmSource: n % 2 ? "meta" : "google", utmMedium: n % 2 ? "cpc" : "organic" }).returning();
    const [deal] = await db.insert(deals).values({
      programId, leadId: lead.id, submissionOrigenId: envio.id, cohortId: n % 3 ? cohorte1 : cohorte2,
      ownerUserId: n % 2 ? dueno1 : dueno2,
      etapa: n === 0 || n === 4 || n === 6 ? "agendado" : n === 2 ? "atendido" : n % 2 ? "contactado" : "calificado",
      pendiente: n === 4 || n === 6 ? "reagenda" : n === 2 ? "seguimiento" : null,
      fechaSeguimiento: n === 2 ? "2026-11-18" : null,
      createdAt: new Date(n < 2 ? "2026-11-01T12:00:00-05:00" : `2026-11-0${n + 1}T12:00:00-05:00`),
    }).returning();
    await db.insert(dealEtapaHistorial).values({ dealId: deal.id, de: null, a: deal.etapa, fecha: new Date(`2026-11-0${Math.min(n + 1, 7)}T13:00:00-05:00`) });
    if (n < 3) await db.insert(dealActividades).values({ dealId: deal.id, tipo: "nota", nota: `Actividad ${n}`, userId: dueno1, fecha: new Date(`2026-11-${10 + n}T10:00:00-05:00`) });
    if ([0, 1, 2, 4, 6].includes(n)) await db.insert(calls).values({
      programId,
      dealId: deal.id,
      closerUserId: n % 2 ? dueno1 : dueno2,
      resultado: "agendada",
      fechaAgenda: new Date(n === 1 ? "2026-11-19T09:00:00-05:00" : `2026-11-20T${String(8 + n).padStart(2, "0")}:00:00-05:00`),
      emailLead: lead.emailNormalizado,
      origen: "manual",
    });
  }

  const [anuladoLead] = await db.insert(leads).values({ programId, emailNormalizado: "anulado@retia.test", nombre: "Anulado", fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA }).returning();
  await db.insert(deals).values({ programId, leadId: anuladoLead.id, cohortId: cohorte1, ownerUserId: dueno1, etapa: "contactado", anuladoEn: new Date(), anuladoPor: dueno1, motivoAnulacion: "error" });
  const [ajeno] = await db.insert(leads).values({ programId: otroPrograma.id, emailNormalizado: "ajeno@retia.test", nombre: "Ajeno", fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA }).returning();
  await db.insert(deals).values({ programId: otroPrograma.id, leadId: ajeno.id, etapa: "contactado" });
});
afterAll(async () => cerrar());

describe("página SQL del tablero", () => {
  async function esperarParidad(
    filtros: Omit<FiltrosKanban, "orden"> & { orden?: FiltrosKanban["orden"] },
    alcance: { tipo: "todos" } | { tipo: "dueno"; userId: string } = { tipo: "todos" },
  ) {
    const tableroEsperado = await tableroKanban(db, programId, alcance, filtros, HOY, AHORA);
    const esperados = tableroEsperado.columnas.flatMap((columna) => columna.tarjetas.map((tarjeta) => tarjeta.dealId));
    const recibidos: string[] = [];
    for (let offset = 0; offset < Math.max(esperados.length, 1); offset += 2) {
      const pagina = await paginaDelTablero(db, programId, alcance, filtros, { limite: 2, offset }, HOY, AHORA);
      expect(pagina.total).toBe(esperados.length);
      recibidos.push(...pagina.ids);
    }
    expect(recibidos).toEqual(esperados);
    // Falla si el total vuelve a salir de las filas de la página: pasada la última, el tablero del MCP decía total 0.
    const pasada = await paginaDelTablero(db, programId, alcance, filtros, { limite: 2, offset: esperados.length + 10 }, HOY, AHORA);
    expect(pasada).toMatchObject({ ids: [], total: esperados.length });
  }

  it("mantiene paridad para la matriz de filtros, órdenes, vistas y alcance", async () => {
    const periodo = (campo: "actividad" | "seguimiento", desde: string, hasta: string) => ({
      campo, periodo: { preset: "custom" as const, a: { desde, hasta }, b: null },
    });
    const casos: Array<{ nombre: string; filtros: Parameters<typeof esperarParidad>[0]; alcance?: Parameters<typeof esperarParidad>[1] }> = [
      { nombre: "sin filtros", filtros: {} },
      { nombre: "dueño", filtros: { ownerUserId: dueno1 } },
      { nombre: "cohorte", filtros: { cohorteId: cohorte2 } },
      { nombre: "cohorte todas", filtros: { cohorteId: null } },
      { nombre: "varias cohortes", filtros: { cohorteId: [cohorte1, cohorte2] } },
      { nombre: "canal", filtros: { canal: "meta|cpc" } },
      { nombre: "calidad", filtros: { leadQuality: "caliente" } },
      { nombre: "antigüedad", filtros: { antiguedadMinima: 12 } },
      { nombre: "actividad", filtros: { fecha: periodo("actividad", "2026-11-10", "2026-11-11") } },
      { nombre: "seguimiento", filtros: { fecha: periodo("seguimiento", "2026-11-18", "2026-11-18") } },
      { nombre: "búsqueda sin tilde", filtros: { q: "Jose" } },
      ...(["actividad", "creado", "nombre", "agenda"] as const).flatMap((campo) => (["asc", "desc"] as const).map((sentido) => ({ nombre: `${campo} ${sentido}`, filtros: { orden: { campo, sentido } } }))),
      ...(["llamada", "setteo", "todo"] as VistaDelTablero[]).map((vista) => ({ nombre: `vista ${vista}`, filtros: { vista } })),
      { nombre: "alcance de dueño", filtros: {}, alcance: { tipo: "dueno", userId: dueno1 } },
    ];
    for (const caso of casos) await esperarParidad(caso.filtros, caso.alcance);
  });

  it("mantiene paridad al combinar closer, cita de hoy, tag, orden de agenda y vista llamada", async () => {
    const fecha = {
      campo: "llamada" as const,
      periodo: { preset: "custom" as const, a: { desde: HOY, hasta: HOY }, b: null },
    };
    for (const tag of ["por_reagendar", "seguimiento", "sin"] as const) {
      for (const sentido of ["asc", "desc"] as const) {
        await esperarParidad({
          ownerUserId: dueno2,
          fecha,
          tag,
          orden: { campo: "agenda", sentido },
          vista: "llamada",
        });
      }
    }
  });

  // Falla si el orden por nombre de la consulta paginada vuelve a la colación de la base: con "C" (PGlite) o con la
  // de producción, "Zoe" y "Álvaro" no quedan donde los pone `localeCompare(..., "es", { sensitivity: "base" })`.
  it("ordena por nombre sin mayúsculas ni tildes, como localeCompare es base", async () => {
    const nombres = ["Zoe", "Álvaro", "alberto"];
    const ids = new Map<string, string>();
    for (const nombre of nombres) {
      const [lead] = await db.insert(leads).values({ programId, emailNormalizado: `${sinTildes(nombre)}@orden.test`, nombre, fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA }).returning();
      const [deal] = await db.insert(deals).values({ programId, leadId: lead.id, etapa: "registrado" }).returning();
      ids.set(deal.id, nombre);
    }
    const esperado = [...nombres].sort((a, b) => a.localeCompare(b, "es", { sensitivity: "base" }));
    for (const sentido of ["asc", "desc"] as const) {
      const pagina = await paginaDelTablero(db, programId, { tipo: "todos" }, { orden: { campo: "nombre", sentido } }, { limite: 100, offset: 0 }, HOY, AHORA);
      const recibidos = pagina.ids.flatMap((id) => ids.get(id) ?? []);
      expect(recibidos).toEqual(sentido === "asc" ? esperado : [...esperado].reverse());
    }
  });

  it("las demás gemelas SQL coinciden con sus decisiones TypeScript", async () => {
    const tablero = await tableroKanban(db, programId, { tipo: "todos" }, { vista: "todo" }, HOY, AHORA);
    const tarjetas = new Map(tablero.columnas.flatMap((columna) => columna.tarjetas).map((tarjeta) => [tarjeta.dealId, tarjeta]));
    const filasDeals = await db.select({ dealId: deals.id, etapa: deals.etapa, createdAt: deals.createdAt })
      .from(deals).where(eq(deals.programId, programId));
    const visibles = filasDeals.filter((fila) => tarjetas.has(fila.dealId));

    const canales = await db.select({ source: submissions.utmSource, medium: submissions.utmMedium, canal: canalDeLeadSql() }).from(submissions);
    for (const fila of canales) expect(fila.canal).toBe(canalDeLead(fila.source, fila.medium));

    const entradasTs = await entradasAEtapaActual(db, visibles);
    const entradaSql = entradaAEtapaActualSql(db);
    const entradasSql = await db.select({ dealId: deals.id, fecha: entradaSql.fecha }).from(deals)
      .leftJoin(entradaSql, and(eq(entradaSql.dealId, deals.id), eq(entradaSql.etapa, deals.etapa)))
      .where(eq(deals.programId, programId));
    for (const fila of entradasSql) {
      if (!tarjetas.has(fila.dealId)) continue;
      expect(fila.fecha?.getTime() ?? null).toBe(entradasTs.get(fila.dealId)?.getTime() ?? null);
    }

    const agendaSql = fechaLlamadaAgendadaVigenteSql(db);
    const agendas = await db.select({ dealId: deals.id, fecha: agendaSql.fecha }).from(deals)
      .leftJoin(agendaSql, eq(agendaSql.dealId, deals.id)).where(eq(deals.programId, programId));
    for (const fila of agendas) {
      if (!tarjetas.has(fila.dealId)) continue;
      expect(fila.fecha?.getTime() ?? null).toBe(tarjetas.get(fila.dealId)?.llamada?.fecha?.getTime() ?? null);
    }

    const actividadTs = await ultimaActividadPorDeal(db, visibles.map((fila) => fila.dealId), visibles, AHORA);
    const actividadSql = ultimaActividadSql(db, AHORA);
    const actividades = await db.select({ dealId: deals.id, fecha: actividadSql.fecha }).from(deals)
      .leftJoin(actividadSql.actividades, eq(actividadSql.actividades.dealId, deals.id))
      .leftJoin(actividadSql.llamadasCreadas, eq(actividadSql.llamadasCreadas.dealId, deals.id))
      .leftJoin(actividadSql.llamadasAgendadas, eq(actividadSql.llamadasAgendadas.dealId, deals.id))
      .leftJoin(actividadSql.pagos, eq(actividadSql.pagos.dealId, deals.id))
      .leftJoin(actividadSql.movimientos, eq(actividadSql.movimientos.dealId, deals.id))
      .where(eq(deals.programId, programId));
    for (const fila of actividades) {
      if (!tarjetas.has(fila.dealId)) continue;
      expect(fila.fecha.getTime()).toBe(actividadTs.get(fila.dealId)?.getTime());
    }
  });
});

describe("tablero de la pantalla cargado por columna", () => {
  const VACIA = new Date("2026-11-03T12:00:00-05:00");
  let registrados: string[];

  // Más de una página en Registrado (con empates de `createdAt` para el desempate por id), potencial por el
  // precio de referencia del ciclo y un deal abonado para que el Recaudado no sea cero.
  beforeEach(async () => {
    await skuVirtualDePrueba(db, cohorte1);
    const cantidad = TARJETAS_POR_PAGINA_DE_COLUMNA + 7;
    const nuevos = await db.insert(leads).values(Array.from({ length: cantidad }, (_, n) => ({
      programId, emailNormalizado: `registro-${n}@retia.test`, nombre: `Registro ${n}`, fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA,
    }))).returning();
    registrados = (await db.insert(deals).values(nuevos.map((lead, n) => ({
      programId, leadId: lead.id, cohortId: n % 2 ? cohorte1 : cohorte2, ownerUserId: n % 3 ? dueno1 : dueno2,
      etapa: "registrado" as const,
      createdAt: n % 4 === 0 ? VACIA : new Date(`2026-11-${String(10 + (n % 9)).padStart(2, "0")}T12:00:00-05:00`),
    }))).returning()).map((deal) => deal.id);
    const [pagado] = await db.insert(leads).values({ programId, emailNormalizado: "pagado@retia.test", nombre: "Pagado", fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA }).returning();
    const [deal] = await db.insert(deals).values({ programId, leadId: pagado.id, cohortId: cohorte1, ownerUserId: dueno1, etapa: "ganado_parcial", valorVendidoUsd: "1500.00" }).returning();
    await abonoDePrueba(db, { programId, dealId: deal.id, fecha: "2026-11-15", monto: "300.00", moneda: "USD", registradoPorUserId: dueno1 });
  });

  // Falla si la cantidad, el Potencial o el Recaudado de una columna salen de las tarjetas cargadas (40) y no de
  // la columna entera, o si el total se corta con la página: el pie de
  // Registrado mostraría el potencial de 40 deals y no el de todos.
  it("cada columna trae su primera página con la cantidad y las cifras de la columna entera", async () => {
    for (const filtros of [{}, { ownerUserId: dueno1 }, { cohorteId: cohorte1 }]) {
      const completo = await tableroKanban(db, programId, { tipo: "todos" }, filtros, HOY, AHORA);
      const paginado = await primerasPaginasDelTablero(db, programId, { tipo: "todos" }, filtros, HOY, AHORA);
      expect(paginado.total).toBe(completo.total);
      expect(paginado.columnas.map(({ clave, cantidad, potencialUsd, confirmadoUsd }) => ({ clave, cantidad, potencialUsd, confirmadoUsd })))
        .toEqual(completo.columnas.map(({ clave, tarjetas, potencialUsd, confirmadoUsd }) => ({ clave, cantidad: tarjetas.length, potencialUsd, confirmadoUsd })));
      for (const columna of paginado.columnas) expect(columna.tarjetas.length).toBe(Math.min(columna.cantidad, TARJETAS_POR_PAGINA_DE_COLUMNA));
    }
    const sinFiltros = await primerasPaginasDelTablero(db, programId, { tipo: "todos" }, {}, HOY, AHORA);
    const registrado = sinFiltros.columnas.find((columna) => columna.clave === "registrado")!;
    expect(registrado.cantidad).toBe(registrados.length);
    expect(registrado.cantidad).toBeGreaterThan(TARJETAS_POR_PAGINA_DE_COLUMNA);
    expect(registrado.potencialUsd).toBeGreaterThan(0);
    expect(sinFiltros.columnas.some((columna) => (columna.confirmadoUsd ?? 0) > 0)).toBe(true);
  });

  // Falla si "más de esta columna" parte la columna con otro orden, otro desempate u otro offset que la primera
  // página: al bajar, una tarjeta se repetiría o se perdería.
  it("la primera página y las siguientes de una columna reproducen la columna entera en el mismo orden", async () => {
    const ordenes: Array<FiltrosKanban["orden"] | undefined> = [undefined, { campo: "creado", sentido: "asc" }, { campo: "nombre", sentido: "desc" }];
    for (const orden of ordenes) {
      const filtros = orden ? { orden } : {};
      const esperados = (await tableroKanban(db, programId, { tipo: "todos" }, filtros, HOY, AHORA)).columnas
        .find((columna) => columna.clave === "registrado")!.tarjetas.map((tarjeta) => tarjeta.dealId);
      const primera = (await primerasPaginasDelTablero(db, programId, { tipo: "todos" }, filtros, HOY, AHORA)).columnas
        .find((columna) => columna.clave === "registrado")!;
      const recibidos = primera.tarjetas.map((tarjeta) => tarjeta.dealId);
      let offset = recibidos.length;
      let hayMas = recibidos.length < primera.cantidad;
      while (hayMas) {
        const mas = await masDeLaColumna(db, programId, { tipo: "todos" }, filtros, "registrado", offset, HOY, AHORA);
        recibidos.push(...mas.tarjetas.map((tarjeta) => tarjeta.dealId));
        offset = mas.siguienteOffset;
        hayMas = mas.hayMas;
      }
      expect(recibidos).toEqual(esperados);
    }
  });

  // Falla si la consulta paginada vuelve a buscar solo por nombre y correo: la pantalla (y el MCP, que lee la misma
  // consulta, ADR 0119 punto 15) dejaría de encontrar a la persona por su teléfono o su cédula, que `leadsQueCasan` sí encuentra.
  it("la búsqueda por teléfono y por cédula encuentra el deal en la carga por columna y en la página del MCP", async () => {
    const [lead] = await db.insert(leads).values({ programId, emailNormalizado: "telefono@retia.test", nombre: "Sin pistas", telefono: "+57 300 123 4567", cedula: "1020304050", fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA }).returning();
    const [deal] = await db.insert(deals).values({ programId, leadId: lead.id, cohortId: cohorte1, ownerUserId: dueno1, etapa: "contactado" }).returning();
    for (const q of ["300 123 4567", "1.020.304.050"]) {
      const paginado = await primerasPaginasDelTablero(db, programId, { tipo: "todos" }, { q }, HOY, AHORA);
      expect(paginado.columnas.flatMap((columna) => columna.tarjetas.map((tarjeta) => tarjeta.dealId))).toEqual([deal.id]);
      const pagina = await paginaDelTablero(db, programId, { tipo: "todos" }, { q }, { limite: 10, offset: 0 }, HOY, AHORA);
      expect(pagina.ids).toEqual([deal.id]);
    }
  });
});
