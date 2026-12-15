import { abonoDePrueba, lineaConCupoDePrueba } from "./helpers/catalogo-de-prueba";
import { afterAll, beforeAll, beforeEach, describe, expect, it, afterEach, vi } from "vitest";
import {
  calls,
  dealEtapaHistorial,
  dealLineas,
  deals,
  leadContactos,
  leads,
  programs,
  skus,
  sources,
  submissions,
  users,
} from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import type { Db } from "@/lib/db/tipos";
import { COLUMNAS_DE_VISTA, ETAPAS, ETAPAS_DE_SETTEO, type EtapaDeal } from "@/lib/deals/etapas";
import { opcionesDeTablero, paginaDelTablero, parsearFiltros, tableroKanban, vistaDelTablero } from "@/lib/queries/kanban";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

// La cohorte activa se deduce de su ventana y del día de hoy (ADR 0137 punto 5): el test fija
// un día dentro de las ventanas que siembra, en vez de marcar la cohorte activa a mano.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-15T17:00:00.000Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

/**
 * Ticket 069: el tablero Kanban. Prueba que un deal anulado NUNCA aparece, que los
 * filtros funcionan, que las tarjetas se agrupan por etapa (las doce columnas salen
 * siempre) y que los avisos se calculan. El saldo sale de `saldosDeDeals` y la cartera
 * de `carteraVencida`, no se recalculan aqui.
 */

const HOY = "2026-10-20";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let cohortId: string;
let owner1: string;
let owner2: string;
let sourceId: string;
let leadN = 0;

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

async function sembrarBase() {
  await vaciar();
  const [p] = await db
    .insert(programs)
    .values({ ...PROGRAMA_DE_PRUEBA, slug: "p", nombre: "P" })
    .returning();
  programId = p.id;
  const [s] = await db.insert(sources).values({ programId, nombre: "Typeform" }).returning();
  sourceId = s.id;
  const [c] = await insertarCiclosDePrueba(db, {
      programId,
      codigo: "C1",
      metaCupos: 10,
      fechaInicioClases: "2026-11-15",
      fechaInicioVentas: "2026-09-01",
      fechaCierreVentas: "2026-11-14",
    });
  cohortId = c.id;
  const [u1] = await db.insert(users).values({ email: "carlos@retia.co", rol: "closer", closerId: "carlos", nombre: "Carlos" }).returning();
  const [u2] = await db.insert(users).values({ email: "maria@retia.co", rol: "closer", closerId: "maria", nombre: "Maria" }).returning();
  owner1 = u1.id;
  owner2 = u2.id;
}

afterAll(async () => {
  await cerrar();
});

interface OpcDeal {
  etapa: EtapaDeal;
  nombre?: string | null;
  envios?: number;
  pendiente?: "reagenda" | "seguimiento" | null;
  owner?: string;
  cohort?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  fechaLimitePago?: string | null;
  fechaSeguimiento?: string | null;
  anulado?: boolean;
  /** Cuando entro a su etapa actual (para dias en etapa); default: hoy. */
  entrada?: string;
  contactoSinConfirmar?: boolean;
  abono?: string;
  creado?: string;
  valorVendido?: string | null;
  nuevo?: boolean;
}

async function deal(o: OpcDeal): Promise<string> {
  const [l] = await db
    .insert(leads)
    .values({
      fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA,
      programId,
      emailNormalizado: `l${++leadN}@correo.co`,
      nombre: o.nombre === undefined ? `Lead ${leadN}` : o.nombre,
      numAplicaciones: o.envios ?? 1,
    })
    .returning();
  // El canal es del envío que abrió el deal (ADR 0060), no del lead.
  const [env] = await db
    .insert(submissions)
    .values({
      leadId: l.id,
      sourceId,
      token: `t${leadN}`,
      utmSource: o.utmSource === undefined ? "meta" : o.utmSource,
      utmMedium: o.utmMedium === undefined ? "cpc" : o.utmMedium,
    })
    .returning();
  const [d] = await db
    .insert(deals)
    .values({
      leadId: l.id,
      submissionOrigenId: env.id,
      programId,
      cohortId: o.cohort === undefined ? cohortId : o.cohort,
      etapa: o.etapa,
      pendiente: o.pendiente ?? null,
      ownerNovedadEn: o.nuevo ? new Date("2026-10-20T12:00:00Z") : null,
      ownerUserId: o.owner ?? owner1,
      valorVendidoUsd: o.valorVendido === undefined ? "1000.00" : o.valorVendido,
      ...(o.creado ? { createdAt: new Date(o.creado) } : {}),
      fechaLimitePago: o.fechaLimitePago ?? null,
      fechaSeguimiento: o.fechaSeguimiento ?? null,
      ...(o.anulado
        ? { anuladoEn: new Date(), anuladoPor: owner1, motivoAnulacion: "error de tecleo" }
        : {}),
    })
    .returning();
  // Fila de historial hacia la etapa actual, con la fecha de entrada dada.
  const fecha = o.entrada ? new Date(`${o.entrada}T12:00:00-05:00`) : new Date(`${HOY}T12:00:00-05:00`);
  await db.insert(dealEtapaHistorial).values({ dealId: d.id, de: null, a: o.etapa, fecha });
  if (!o.anulado && d.valorVendidoUsd != null) await lineaConCupoDePrueba(db, d.id);
  if (o.abono) {
    await abonoDePrueba(db, { dealId: d.id, programId, fecha: "2026-10-01", monto: o.abono });
  }
  if (o.contactoSinConfirmar) {
    await db.insert(leadContactos).values({
      leadId: l.id,
      programId,
      tipo: "telefono",
      valor: `+5730011100${leadN}`,
      confirmado: false,
    });
  }
  return d.id;
}

describe("tableroKanban", () => {
  beforeEach(sembrarBase);
  it("falla si las opciones de calidad o valor repiten un valor porque el distinct es por par (557, H-MET-25)", async () => {
    const pares = [["High", "Low"], ["High", "High"], ["Low", "High"]] as const;
    for (const [leadQuality, leadValue] of pares) {
      const id = await deal({ etapa: "contactado" });
      const [{ leadId }] = await db.select({ leadId: deals.leadId }).from(deals).where(eq(deals.id, id));
      await db.update(leads).set({ leadQuality, leadValue }).where(eq(leads.id, leadId));
    }
    const opciones = await opcionesDeTablero(db, programId);
    expect(opciones.leadQualities).toEqual(["High", "Low"]);
    expect(opciones.leadValues).toEqual(["High", "Low"]);
  });

  it("las doce etapas salen siempre, en el orden del recorrido, aunque esten vacias", async () => {
    const t = await tableroKanban(db, programId, { tipo: "todos" }, {}, HOY);
    const orden = t.columnas.map((c) => c.clave);
    expect([...orden].sort()).toEqual([...ETAPAS].sort());
    expect(orden.at(-1)).toBe("a_futuro");
    expect(t.total).toBe(0);
    expect(t.columnas.every((columna) => columna.potencialUsd === 0)).toBe(true);
    // Confirmado solo existe donde se abona; en el resto no aplica.
    for (const columna of t.columnas) {
      expect(columna.confirmadoUsd).toBe(["ganado_parcial", "ganado_completo"].includes(columna.clave) ? 0 : null);
    }
  });

  it("ordena por actividad o creacion en ambos sentidos y desempata por creacion descendente", async () => {
    const a = await deal({ etapa: "contactado", creado: "2026-09-01T12:00:00-05:00", entrada: "2026-10-10" });
    const b = await deal({ etapa: "contactado", creado: "2026-09-02T12:00:00-05:00", entrada: "2026-10-05" });
    const c = await deal({ etapa: "contactado", creado: "2026-09-03T12:00:00-05:00", entrada: "2026-10-05" });
    const ahora = new Date("2026-10-21T12:00:00-05:00");
    const ids = async (campo: "actividad" | "creado", sentido: "asc" | "desc") => {
      const tablero = await tableroKanban(db, programId, { tipo: "todos" }, { orden: { campo, sentido } }, HOY, ahora);
      return tablero.columnas.find((columna) => columna.clave === "contactado")!.tarjetas.map((tarjeta) => tarjeta.dealId);
    };

    expect(await ids("actividad", "desc")).toEqual([a, c, b]);
    expect(await ids("actividad", "asc")).toEqual([c, b, a]);
    expect(await ids("creado", "desc")).toEqual([c, b, a]);
    expect(await ids("creado", "asc")).toEqual([a, b, c]);
  });

  it("desempata fechas iguales por deal id ascendente", async () => {
    const fecha = "2026-09-01T12:00:00-05:00";
    const uno = await deal({ etapa: "contactado", creado: fecha, entrada: "2026-10-05" });
    const dos = await deal({ etapa: "contactado", creado: fecha, entrada: "2026-10-05" });
    const tablero = await tableroKanban(
      db,
      programId,
      { tipo: "todos" },
      { orden: { campo: "actividad", sentido: "desc" } },
      HOY,
      new Date("2026-10-21T12:00:00-05:00"),
    );
    const ids = tablero.columnas.find((columna) => columna.clave === "contactado")!.tarjetas.map((tarjeta) => tarjeta.dealId);
    expect(ids).toEqual([uno, dos].sort());
  });

  it("ordena nombres A-Z y Z-A sin distinguir acentos ni mayusculas, con los vacios al final", async () => {
    const alvaro = await deal({ etapa: "contactado", nombre: "álvaro", creado: "2026-09-02T12:00:00-05:00" });
    const alvaroSinAcento = await deal({ etapa: "contactado", nombre: "Alvaro", creado: "2026-09-01T12:00:00-05:00" });
    const beatriz = await deal({ etapa: "contactado", nombre: "beatriz" });
    const sinNombre = await deal({ etapa: "contactado", nombre: null });
    const ids = async (sentido: "asc" | "desc") => {
      const tablero = await tableroKanban(db, programId, { tipo: "todos" }, { orden: { campo: "nombre", sentido } }, HOY);
      return tablero.columnas.find((columna) => columna.clave === "contactado")!.tarjetas.map((tarjeta) => tarjeta.dealId);
    };

    expect(await ids("asc")).toEqual([alvaro, alvaroSinAcento, beatriz, sinNombre]);
    expect(await ids("desc")).toEqual([beatriz, alvaro, alvaroSinAcento, sinNombre]);
  });

  it("suma potencial y confirmado visibles desde saldosDeDeals y el ticket de cohorte", async () => {
    const vendido = await deal({ etapa: "ganado_completo", owner: owner1, valorVendido: "900.25", abono: "100.10" });
    await abonoDePrueba(db, {
      dealId: vendido,
      programId,
      fecha: "2026-10-02",
      monto: "500",
      anuladoEn: new Date(),
      anuladoPor: owner1,
      motivoAnulacion: "error",
    });
    await deal({ etapa: "ganado_completo", owner: owner2, valorVendido: null, abono: "200.20" });

    const completo = (await tableroKanban(db, programId, { tipo: "todos" }, {}, HOY)).columnas
      .find((columna) => columna.clave === "ganado_completo")!;
    expect(completo.potencialUsd).toBe(1900.25);
    expect(completo.confirmadoUsd).toBe(300.3);

    const filtrado = (await tableroKanban(db, programId, { tipo: "todos" }, { ownerUserId: owner1 }, HOY)).columnas
      .find((columna) => columna.clave === "ganado_completo")!;
    expect(filtrado.potencialUsd).toBe(900.25);
    expect(filtrado.confirmadoUsd).toBe(100.1);
  });

  it("q filtra el tablero por el lead (nombre) y menos de dos caracteres no filtran", async () => {
    const buscado = await deal({ etapa: "contactado", nombre: "Daniel Prueba" });
    await deal({ etapa: "contactado", nombre: "Otra Persona" });
    const t = await tableroKanban(db, programId, { tipo: "todos" }, { q: "Daniel" }, HOY);
    const ids = t.columnas.flatMap((c) => c.tarjetas.map((x) => x.dealId));
    expect(ids).toEqual([buscado]);
    const sinFiltro = await tableroKanban(db, programId, { tipo: "todos" }, { q: "D" }, HOY);
    expect(sinFiltro.total).toBe(2);
  });

  it("un deal ANULADO no aparece en ninguna columna", async () => {
    await deal({ etapa: "contactado" });
    await deal({ etapa: "contactado", anulado: true });
    const t = await tableroKanban(db, programId, { tipo: "todos" }, {}, HOY);
    expect(t.total).toBe(1);
    const enContacto = t.columnas.find((c) => c.clave === "contactado")!;
    expect(enContacto.tarjetas).toHaveLength(1);
  });

  it("cuenta las propiedades faltantes de etapas distintas y excluye el deal anulado", async () => {
    await deal({ etapa: "registrado" });
    await deal({ etapa: "contactado" });
    await deal({ etapa: "contactado", anulado: true, cohort: null });

    const t = await tableroKanban(db, programId, { tipo: "todos" }, {}, HOY);
    expect(t.total).toBe(2);
    expect(t.columnas.find((c) => c.clave === "registrado")!.tarjetas[0].avisos.faltanALaEtapa).toBe(0);
    expect(t.columnas.find((c) => c.clave === "contactado")!.tarjetas[0].avisos.faltanALaEtapa).toBe(1);
  });

  it("no cuenta llamadas ni abonos anulados como propiedades de la etapa", async () => {
    const atendido = await deal({ etapa: "atendido" });
    const ganado = await deal({ etapa: "ganado_completo" });
    const anulacion = { anuladoEn: new Date(), anuladoPor: owner1, motivoAnulacion: "error" };
    await db.insert(calls).values({
      dealId: atendido, programId, resultado: "show", origen: "app", ...anulacion,
    });
    await abonoDePrueba(db, {
      dealId: ganado, programId, fecha: "2026-10-01", monto: "1000", ...anulacion,
    });

    const t = await tableroKanban(db, programId, { tipo: "todos" }, {}, HOY);
    expect(t.columnas.find((c) => c.clave === "atendido")!.tarjetas[0].avisos.faltanALaEtapa).toBe(1);
    expect(t.columnas.find((c) => c.clave === "ganado_completo")!.tarjetas[0].avisos.faltanALaEtapa).toBe(2);
  });

  it("agrupa por etapa y muestra el dueño", async () => {
    await deal({ etapa: "registrado", owner: owner1 });
    await deal({ etapa: "contactado", owner: owner2 });
    await deal({ etapa: "contactado", owner: owner1 });
    const t = await tableroKanban(db, programId, { tipo: "todos" }, {}, HOY);
    const enContacto = t.columnas.find((c) => c.clave === "contactado")!;
    const setteo = t.columnas.find((c) => c.clave === "registrado")!;
    expect(enContacto.tarjetas).toHaveLength(2);
    expect(setteo.tarjetas).toHaveLength(1);
    expect([owner1, owner2]).toContain(enContacto.tarjetas[0].ownerUserId);
    expect(enContacto.tarjetas.some((x) => x.ownerNombre === "Maria")).toBe(true);
  });

  it("expone el número de envíos del lead en la tarjeta", async () => {
    await deal({ etapa: "registrado", envios: 3 });
    const t = await tableroKanban(db, programId, { tipo: "todos" }, {}, HOY);
    expect(t.columnas.find((c) => c.clave === "registrado")!.tarjetas[0].envios).toBe(3);
  });

  it("el alcance de dueño ignora un owner ajeno forjado en la URL", async () => {
    await deal({ etapa: "contactado", owner: owner1 });
    await deal({ etapa: "contactado", owner: owner2 });
    const t = await tableroKanban(db, programId, { tipo: "dueno", userId: owner1 }, { ownerUserId: owner2 }, HOY);
    const tarjetas = t.columnas.flatMap((columna) => columna.tarjetas);
    expect(tarjetas.map((tarjeta) => tarjeta.ownerUserId)).toEqual([owner1]);
  });

  it("Nuevo solo se proyecta al dueño; la vista de equipo no revela su lectura", async () => {
    await deal({ etapa: "contactado", owner: owner1, nuevo: true });
    const personal = await tableroKanban(db, programId, { tipo: "dueno", userId: owner1 }, {}, HOY);
    const equipo = await tableroKanban(db, programId, { tipo: "todos" }, {}, HOY);
    expect(personal.columnas.flatMap((c) => c.tarjetas)[0].esNuevo).toBe(true);
    expect(equipo.columnas.flatMap((c) => c.tarjetas)[0].esNuevo).toBe(false);
  });

  it("filtra por canal (source|medium del envío de origen)", async () => {
    await deal({ etapa: "contactado", utmSource: "meta", utmMedium: "cpc" });
    await deal({ etapa: "contactado", utmSource: "google", utmMedium: "cpc" });
    const t = await tableroKanban(db, programId, { tipo: "todos" }, { canal: "google|cpc" }, HOY);
    expect(t.total).toBe(1);
  });

  it("filtra por antiguedad minima en la etapa", async () => {
    await deal({ etapa: "contactado", entrada: "2026-10-01" }); // 19 dias
    await deal({ etapa: "contactado", entrada: HOY }); // 0 dias
    const t = await tableroKanban(db, programId, { tipo: "todos" }, { antiguedadMinima: 7 }, HOY);
    expect(t.total).toBe(1);
    expect(t.columnas.find((c) => c.clave === "contactado")!.tarjetas[0].diasEnEtapa).toBe(19);
  });

  it("filtra por cohorte de origen", async () => {
    const [otra] = await insertarCiclosDePrueba(db, {
        programId,
        codigo: "C2",
        metaCupos: 5,
        fechaInicioClases: "2026-12-15",
        fechaCierreVentas: "2026-12-01",
      });
    await deal({ etapa: "contactado", cohort: cohortId });
    await deal({ etapa: "contactado", cohort: otra.id });
    const t = await tableroKanban(db, programId, { tipo: "todos" }, { cohorteId: otra.id }, HOY);
    expect(t.total).toBe(1);
  });

  it("filtra por SKU vigente, nombre y ciclo sin aplicar la cohorte activa por defecto", async () => {
    const [otroCiclo] = await insertarCiclosDePrueba(db, { programId, codigo: "C2", metaCupos: 5 });
    const [sku1, sku2] = await db.insert(skus).values([
      // ADR 0151: el inicio de clases de la activa sale de sus SKUs.
      { programId, slug: "virtual", nombre: "Virtual", cohortId, codigo: "virtual_c1", precioListaUsd: "1000", fechaInicioClases: "2026-11-15" },
      { programId, slug: "intensivo", nombre: "Intensivo", cohortId: otroCiclo.id, codigo: "intensivo_c2", precioListaUsd: "1000", activo: false },
    ]).returning();
    const primero = await deal({ etapa: "contactado", valorVendido: null });
    const segundo = await deal({ etapa: "contactado", cohort: otroCiclo.id, valorVendido: null });
    const conLineaAnulada = await deal({ etapa: "contactado", cohort: otroCiclo.id, valorVendido: null });
    const sinLineas = await deal({ etapa: "contactado", cohort: null, valorVendido: null });
    const linea = { programId, precioListaUsd: "1000", valorVendidoUsd: "1000" };
    await db.insert(dealLineas).values([
      { ...linea, dealId: primero, skuId: sku1.id },
      { ...linea, dealId: segundo, skuId: sku2.id },
      { ...linea, dealId: conLineaAnulada, skuId: sku1.id, anuladaEn: new Date(), anuladaPor: owner1 },
    ]);

    const alcance = { tipo: "todos" } as const;
    const leer = (busqueda: Record<string, string>) =>
      tableroKanban(db, programId, alcance, parsearFiltros(busqueda, HOY), HOY);
    const ids = async (busqueda: Record<string, string>) =>
      (await leer(busqueda)).columnas.flatMap((c) => c.tarjetas.map((t) => t.dealId)).sort();

    const opciones = await opcionesDeTablero(db, programId);
    expect(opciones.inicioDeLaCohorteActiva).toBe("2026-11-15");
    expect(opciones.ciclos).toEqual([{ id: cohortId, nombre: "C1" }, { id: otroCiclo.id, nombre: "C2" }]);
    expect(opciones.skus).toEqual([{ id: sku2.id, nombre: sku2.codigo }, { id: sku1.id, nombre: sku1.codigo }]);
    expect(opciones.nombresDeSku).toEqual([{ slug: "intensivo", nombre: "Intensivo" }, { slug: "virtual", nombre: "Virtual" }]);
    expect(await ids({})).toEqual([primero, segundo, conLineaAnulada, sinLineas].sort());
    expect(await ids({ cohorte: otroCiclo.id })).toEqual([segundo, conLineaAnulada].sort());
    // falla si elegir varias cohortes deja fuera a los deals de alguna de ellas o mete al que no es de ninguna.
    expect(await ids({ cohorte: `${cohortId},${otroCiclo.id}` })).toEqual([primero, segundo, conLineaAnulada].sort());
    expect(await ids({ sku: sku1.id })).toEqual([primero]);
    expect(await ids({ nombre_sku: "virtual" })).toEqual([primero]);
    expect(await ids({ sku: "sin" })).toEqual([conLineaAnulada, sinLineas].sort());

    const pagina = await paginaDelTablero(db, programId, alcance, parsearFiltros({ sku: sku1.id }, HOY), { limite: 1, offset: 0 }, HOY);
    expect(pagina.ids).toEqual([primero]);
    expect(pagina.total).toBe(1);
  });

  // Falla si la página del tablero vuelve a sumar solo sus tarjetas en el pie de la columna (H-OPE-8).
  it("la página 1 suma potencial y recaudado de la columna entera; las siguientes no traen el pie", async () => {
    await deal({ etapa: "ganado_completo", valorVendido: "900", abono: "300" });
    await deal({ etapa: "ganado_completo", valorVendido: "100", abono: "50" });
    const pagina = await paginaDelTablero(db, programId, { tipo: "todos" }, parsearFiltros({}, HOY), { limite: 1, offset: 0 }, HOY);
    const columna = pagina.tablero.columnas.find((c) => c.clave === "ganado_completo")!;
    expect(columna.tarjetas).toHaveLength(1);
    expect(columna).toMatchObject({ potencialUsd: 1000, confirmadoUsd: 350 });
    expect(pagina.totalesDeColumna).toBe(true);
    const segunda = await paginaDelTablero(db, programId, { tipo: "todos" }, parsearFiltros({}, HOY), { limite: 1, offset: 1 }, HOY);
    expect(segunda).toMatchObject({ total: 2, totalesDeColumna: false });
    expect(segunda.ids).toHaveLength(1);
  });

  // Falla si el tablero pierde el filtro por etapa, el de sin dueño, el orden por seguimiento o la fecha en la tarjeta (H-OPE-3, H-OPE-4).
  it("filtra por etapa y por sin dueño, y ordena por fecha de seguimiento con las vacías al final", async () => {
    const tarde = await deal({ etapa: "atendido", fechaSeguimiento: "2026-10-25" });
    const pronto = await deal({ etapa: "atendido", fechaSeguimiento: "2026-10-21" });
    const sinFecha = await deal({ etapa: "atendido" });
    const otraEtapa = await deal({ etapa: "contactado" });
    await db.update(deals).set({ ownerUserId: null }).where(eq(deals.id, otraEtapa));
    const porSeguimiento = parsearFiltros({ orden: "seguimiento" }, HOY);
    const delAtendido = await paginaDelTablero(db, programId, { tipo: "todos" }, { ...porSeguimiento, etapa: "atendido" }, { limite: 10, offset: 0 }, HOY);
    expect(delAtendido.ids).toEqual([pronto, tarde, sinFecha]);
    const enMemoria = await tableroKanban(db, programId, { tipo: "todos" }, { ...porSeguimiento, etapa: "atendido" }, HOY);
    expect(enMemoria.columnas.flatMap((c) => c.tarjetas).map((t) => [t.dealId, t.fechaSeguimiento])).toEqual([[pronto, "2026-10-21"], [tarde, "2026-10-25"], [sinFecha, null]]);
    const sinDueno = await paginaDelTablero(db, programId, { tipo: "todos" }, { ...parsearFiltros({}, HOY), sinDueno: true }, { limite: 10, offset: 0 }, HOY);
    expect(sinDueno.ids).toEqual([otraEtapa]);
  });

  it("aviso: compromiso verbal con fecha limite pasada", async () => {
    await deal({ etapa: "compromiso_verbal", fechaLimitePago: "2026-10-01" });
    const t = await tableroKanban(db, programId, { tipo: "todos" }, {}, HOY);
    const tarjeta = t.columnas.find((c) => c.clave === "compromiso_verbal")!.tarjetas[0];
    expect(tarjeta.avisos.compromisoVencido).toBe(true);
  });

  it("aviso: seguimiento con fecha de seguimiento pasada", async () => {
    await deal({ etapa: "atendido", pendiente: "seguimiento", fechaSeguimiento: "2026-10-01" });
    const t = await tableroKanban(db, programId, { tipo: "todos" }, {}, HOY);
    const tarjeta = t.columnas.find((c) => c.clave === "atendido")!.tarjetas[0];
    expect(tarjeta.pendiente).toBe("seguimiento");
    expect(tarjeta.avisos.seguimientoVencido).toBe(true);
  });

  it("aviso: cartera vencida (abonado, saldo > 0, fecha limite pasada) sale de carteraVencida", async () => {
    await deal({ etapa: "ganado_parcial", abono: "400", fechaLimitePago: "2026-10-01" });
    const t = await tableroKanban(db, programId, { tipo: "todos" }, {}, HOY);
    const tarjeta = t.columnas.find((c) => c.clave === "ganado_parcial")!.tarjetas[0];
    expect(tarjeta.avisos.carteraVencida).toBe(true);
    expect(tarjeta.saldo).toBe(600);
    expect(tarjeta.moneda).toBe("USD");
  });

  it("aviso: lead unido por telefono (contacto sin confirmar)", async () => {
    await deal({ etapa: "contactado", contactoSinConfirmar: true });
    const t = await tableroKanban(db, programId, { tipo: "todos" }, {}, HOY);
    const tarjeta = t.columnas.find((c) => c.clave === "contactado")!.tarjetas[0];
    expect(tarjeta.avisos.leadUnidoPorTelefono).toBe(true);
  });
});

describe("tableroKanban: lecturas en paralelo (paridad)", () => {
  beforeEach(sembrarBase);
  const ahora = new Date("2026-10-21T12:00:00-05:00");
  const dia = (desde: string, hasta: string) => ({
    campo: "actividad" as const,
    periodo: { preset: "custom" as const, a: { desde, hasta }, b: null },
  });
  const ids = (t: Awaited<ReturnType<typeof tableroKanban>>) => t.columnas.flatMap((c) => c.tarjetas.map((x) => x.dealId));

  it("combina q, orden por actividad, saldo, cartera y anulados sin perder ni mezclar datos entre deals", async () => {
    const venta = await deal({ etapa: "ganado_parcial", nombre: "Ana Venta", abono: "400", fechaLimitePago: "2026-10-01", entrada: "2026-10-12" });
    const sinAbono = await deal({ etapa: "contactado", nombre: "Ana Libre", entrada: "2026-10-18" });
    await deal({ etapa: "contactado", nombre: "Ana Anulada", anulado: true });
    await deal({ etapa: "contactado", nombre: "Otro Nombre" });

    const t = await tableroKanban(db, programId, { tipo: "todos" }, { q: "Ana", orden: { campo: "actividad", sentido: "desc" } }, HOY, ahora);
    expect(ids(t).sort()).toEqual([venta, sinAbono].sort());
    const tv = t.columnas.find((c) => c.clave === "ganado_parcial")!.tarjetas[0];
    expect(tv).toMatchObject({ dealId: venta, saldo: 600, confirmadoUsd: 400, potencialUsd: 1000 });
    expect(tv.avisos.carteraVencida).toBe(true);
    const tl = t.columnas.find((c) => c.clave === "contactado")!.tarjetas[0];
    // ADR 0137 punto 8: una línea propuesta aporta potencial, pero aún no tiene saldo vendido.
    expect(tl).toMatchObject({ dealId: sinAbono, saldo: null, potencialUsd: 1000, confirmadoUsd: 0 });
    expect(tl.avisos.carteraVencida).toBe(false);
    expect(tl.avisos.abonoSinComprobante).toBe(false);
    expect(tv.avisos.abonoSinComprobante).toBe(true);
  });

  it("el filtro por actividad se resuelve antes que el resto y deja fuera lo que no cae en el rango", async () => {
    const reciente = await deal({ etapa: "contactado", entrada: "2026-10-19", creado: "2026-10-19T12:00:00-05:00" });
    await deal({ etapa: "contactado", entrada: "2026-09-02", creado: "2026-09-02T12:00:00-05:00" });
    const t = await tableroKanban(db, programId, { tipo: "todos" }, { fecha: dia("2026-10-19", "2026-10-20") }, HOY, ahora);
    expect(ids(t)).toEqual([reciente]);
    expect(t.total).toBe(1);
  });

  it("un filtro que deja el tablero vacio devuelve las columnas vacias sin error", async () => {
    await deal({ etapa: "ganado_parcial", abono: "400", fechaLimitePago: "2026-10-01" });
    const t = await tableroKanban(db, programId, { tipo: "todos" }, { q: "nadie se llama asi", fecha: dia("2026-01-01", "2026-01-02") }, HOY, ahora);
    expect(t.total).toBe(0);
    expect(t.columnas.length).toBeGreaterThan(0);
  });
});

describe("tags y vistas del tablero (ticket 498, ADR 0142)", () => {
  beforeEach(sembrarBase);
  const conteo = (t: Awaited<ReturnType<typeof tableroKanban>>, clave: string) =>
    t.columnas.find((c) => c.clave === clave)?.tarjetas.length ?? 0;
  const potencial = (t: Awaited<ReturnType<typeof tableroKanban>>, clave: string) =>
    t.columnas.find((c) => c.clave === clave)?.potencialUsd ?? 0;

  async function sembrar() {
    return {
      agendadoReagenda: await deal({ etapa: "agendado", pendiente: "reagenda", valorVendido: "100.00" }),
      agendado: await deal({ etapa: "agendado", valorVendido: "200.00" }),
      atendidoReagenda: await deal({ etapa: "atendido", pendiente: "reagenda", valorVendido: "400.00" }),
      atendidoSeguimiento: await deal({ etapa: "atendido", pendiente: "seguimiento", valorVendido: "800.00" }),
      registrado: await deal({ etapa: "registrado" }),
    };
  }

  it("Por reagendar conserva el deal en la columna de su etapa y se puede filtrar como tag", async () => {
    const ids = await sembrar();
    const t = await tableroKanban(db, programId, { tipo: "todos" }, {}, HOY);
    expect(conteo(t, "agendado")).toBe(2);
    expect(conteo(t, "atendido")).toBe(2);
    expect(potencial(t, "agendado") + potencial(t, "atendido")).toBe(1500);
    const todos = t.columnas.flatMap((c) => c.tarjetas.map((x) => x.dealId));
    expect(new Set(todos).size).toBe(todos.length);
    expect(t.total).toBe(5);

    const porReagendar = await tableroKanban(db, programId, { tipo: "todos" }, { tag: "por_reagendar" }, HOY);
    expect(porReagendar.columnas.flatMap((c) => c.tarjetas.map((x) => x.dealId)).sort())
      .toEqual([ids.agendadoReagenda, ids.atendidoReagenda].sort());
  });

  it("cada vista devuelve sus columnas, con las mismas cifras por columna", async () => {
    await sembrar();
    const todo = await tableroKanban(db, programId, { tipo: "todos" }, { vista: "todo" }, HOY);
    const llamada = await tableroKanban(db, programId, { tipo: "todos" }, { vista: "llamada" }, HOY);
    const setteo = await tableroKanban(db, programId, { tipo: "todos" }, { vista: "setteo" }, HOY);

    expect(llamada.columnas.map((c) => c.clave)).toEqual([
      "agendado", "atendido", "compromiso_verbal", "ganado_parcial", "ganado_completo", "cierre_perdido", "a_futuro",
    ]);
    // El setter resuelve por chat sin pasar por llamada: Compromiso, Ganados, Cierre perdido y A futuro.
    expect(setteo.columnas.map((c) => c.clave)).toEqual([
      ...ETAPAS_DE_SETTEO, "compromiso_verbal", "ganado_parcial", "ganado_completo", "cierre_perdido", "a_futuro",
    ]);
    expect(todo.columnas.map((c) => c.clave)).toEqual([...COLUMNAS_DE_VISTA.todo]);
    // Una vista no cambia la cifra de una columna: solo cuales salen.
    for (const columna of [...llamada.columnas, ...setteo.columnas]) {
      expect(columna).toEqual(todo.columnas.find((c) => c.clave === columna.clave));
    }
    expect(llamada.total).toBe(4);
    expect(setteo.total).toBe(1);
  });

  it("vistaDelTablero: la URL manda, luego la recordada, y lo invalido cae en todo", () => {
    expect(vistaDelTablero({})).toBe("todo");
    expect(vistaDelTablero({ vista: "llamada" })).toBe("llamada");
    expect(vistaDelTablero({}, "setteo")).toBe("setteo");
    expect(vistaDelTablero({ vista: "setteo" }, "llamada")).toBe("setteo");
    expect(vistaDelTablero({ vista: "cualquiera" }, "llamada")).toBe("todo");
    expect(vistaDelTablero({ vista: ["llamada", "setteo"] })).toBe("todo");
    expect(vistaDelTablero({}, "rota")).toBe("todo");
  });
});

describe("opcionesDeTablero", () => {
  beforeEach(sembrarBase);
  it("trae owners y canales presentes en los deals, y los catalogos", async () => {
    await deal({ etapa: "contactado", owner: owner1, utmSource: "meta", utmMedium: "cpc" });
    await deal({ etapa: "contactado", owner: owner2, utmSource: "google", utmMedium: "organic" });
    const o = await opcionesDeTablero(db, programId);
    expect(o.owners.map((x) => x.id).sort()).toEqual([owner1, owner2].sort());
    expect(o.canales.map((x) => x.clave).sort()).toEqual(["google|organic", "meta|cpc"]);
  });

  it("un deal anulado no aporta su dueño ni su canal a las opciones", async () => {
    await deal({ etapa: "contactado", owner: owner2, anulado: true });
    const o = await opcionesDeTablero(db, programId);
    expect(o.owners).toHaveLength(0);
  });
});

const COHORTE_A = "11111111-1111-4111-8111-111111111111";
const COHORTE_B = "22222222-2222-4222-8222-222222222222";

describe("parsearFiltros", () => {
  it("lee closer, cohorte, canal y antiguedad; ignora vacios y antiguedad no numerica", () => {
    expect(parsearFiltros({ closer: "u1", cohorte: COHORTE_A, canal: "meta|cpc", antiguedad: "7" })).toEqual({
      ownerUserId: "u1",
      cohorteId: COHORTE_A,
      canal: "meta|cpc",
      antiguedadMinima: 7,
      orden: { campo: "actividad", sentido: "desc" },
    });
    expect(parsearFiltros({ closer: "", antiguedad: "abc" })).toEqual({
      ownerUserId: null,
      cohorteId: null,
      canal: null,
      antiguedadMinima: null,
      orden: { campo: "actividad", sentido: "desc" },
    });
    // Un arreglo (parametro repetido) no es un valor de filtro.
    expect(parsearFiltros({ closer: ["a", "b"] }).ownerUserId).toBeNull();
    // antiguedad 0 no filtra (minimo 1).
    expect(parsearFiltros({ antiguedad: "0" }).antiguedadMinima).toBeNull();
  });

  it("valida el orden y usa sus defaults si falta o es invalido", () => {
    expect(parsearFiltros({}).orden).toEqual({ campo: "actividad", sentido: "desc" });
    expect(parsearFiltros({ orden: "creado", sentido: "asc" }).orden).toEqual({ campo: "creado", sentido: "asc" });
    expect(parsearFiltros({ orden: "otro", sentido: "asc" }).orden).toEqual({ campo: "actividad", sentido: "desc" });
    expect(parsearFiltros({ orden: "creado", sentido: "otro" }).orden).toEqual({ campo: "actividad", sentido: "desc" });
    // Falla si un orden sin sentido vuelve a ignorarse (H-CLO-2): cada campo trae su sentido por defecto.
    expect(parsearFiltros({ orden: "nombre" }).orden).toEqual({ campo: "nombre", sentido: "asc" });
    expect(parsearFiltros({ orden: "creado" }).orden).toEqual({ campo: "creado", sentido: "desc" });
    expect(parsearFiltros({ orden: "seguimiento" }).orden).toEqual({ campo: "seguimiento", sentido: "asc" });
  });

  it("deja la cohorte sin filtrar por ausencia, vacío, todas o un id inválido y conserva uno o varios ids", () => {
    expect(parsearFiltros({}, HOY).cohorteId).toBeNull();
    expect(parsearFiltros({ cohorte: "" }, HOY).cohorteId).toBeNull();
    expect(parsearFiltros({ cohorte: "todas" }, HOY).cohorteId).toBeNull();
    expect(parsearFiltros({ cohorte: "c2" }, HOY).cohorteId).toBeNull();
    expect(parsearFiltros({ cohorte: COHORTE_B }, HOY).cohorteId).toBe(COHORTE_B);
    expect(parsearFiltros({ cohorte: `${COHORTE_A},${COHORTE_B}` }, HOY).cohorteId).toEqual([COHORTE_A, COHORTE_B]);
  });

  it("acepta solo los tags publicados", () => {
    expect(parsearFiltros({ tag: "por_reagendar" }).tag).toBe("por_reagendar");
    expect(parsearFiltros({ tag: "seguimiento" }).tag).toBe("seguimiento");
    expect(parsearFiltros({ tag: "sin" }).tag).toBe("sin");
    expect(parsearFiltros({ tag: "otro" }).tag).toBeUndefined();
  });
});
