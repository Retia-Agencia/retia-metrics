/**
 * Ticket 528: cuántas consultas SQL hace cada herramienta de lectura del MCP en una llamada. Producción medía una mediana
 * de 207 consultas por `resumen_del_hub` (máximo 470): en el route handler del MCP el `cache` de React no recuerda nada, así
 * que cada pregunta repetida volvía a la base, y algunas lecturas daban una vuelta por SKU, cohorte o semana.
 *
 * No es un test puro: lo que cuida es el número de idas a una base real (PGlite con el medidor de `lib/db/medidor.ts`).
 * Mide cada herramienta tal como la registra el servidor (con su memoria por llamada) con 4 y con 8 de todo (closers,
 * ciclos con SKU, ventas, campañas).
 *
 * Falla si: una herramienta repite una consulta idéntica en la misma llamada, su costo crece con la variedad (un N+1 por
 * SKU, cohorte, closer o semana), o pasa su tope. El tope es EXACTO, como el de `consultas-por-pagina.test.ts`: si una
 * herramienta usa menos, falla con el número nuevo y se baja en el mismo commit.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Session } from "next-auth";
import {
  calls,
  cuentasPublicitarias,
  dealEtapaHistorial,
  deals,
  gastoPauta,
  leads,
  miembrosPrograma,
  pautaObjetos,
  programs,
  sources,
  submissions,
  users,
} from "@/lib/db/schema";
import { medir } from "@/lib/db/medidor";
import type { Db } from "@/lib/db/tipos";
import { HERRAMIENTAS, type ContextoMcp, type Herramienta, ejecutarHerramienta } from "@/lib/mcp/herramientas";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";
import { abonoDePrueba, skuVirtualDePrueba } from "./helpers/catalogo-de-prueba";

const HOY = "2026-11-15";

let base: Awaited<ReturnType<typeof crearBaseReutilizable>>;

/** El closer es el dueño del primer deal: así `ficha_de_deal` y las cifras propias leen lo que él ve en la app. */
interface Sembrado { slug: string; gerenteId: string; closerId: string; dealId: string }

/** Un programa con `variedad` closers, ciclos con SKU, ventas con abono, citas y campañas con gasto. */
async function sembrar(db: Db, variedad: number): Promise<Sembrado> {
  const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "herramienta-a", nombre: "Herramienta A" }).returning();
  const [gerente] = await db.insert(users).values({ email: "gerente-herramienta@retia.test", nombre: "Gerente", rol: "gerente" }).returning();
  const [fuente] = await db.insert(sources).values({ programId: programa!.id, nombre: "Formulario" }).returning();
  const closers = await db.insert(users).values(Array.from({ length: variedad }, (_, i) => ({
    email: `closer-herramienta-${i + 1}@retia.test`, nombre: `Closer ${i + 1}`, rol: "closer" as const, closerId: `Closer ${i + 1}`,
  }))).returning();
  await db.insert(miembrosPrograma).values(closers.map((closer) => ({ userId: closer.id, programId: programa!.id })));
  // El primer ciclo es el activo (contiene HOY); los demás, meses anteriores sin solaparse.
  const ciclos = await insertarCiclosDePrueba(db, Array.from({ length: variedad }, (_, i) => ({
    programId: programa!.id,
    codigo: `H-${i + 1}`,
    metaCupos: 10,
    fechaInicioVentas: `2026-${String(11 - i).padStart(2, "0")}-01`,
    fechaCierreVentas: `2026-${String(11 - i).padStart(2, "0")}-28`,
    fechaInicioClases: `2026-${String(12 - i).padStart(2, "0")}-01`,
  })));
  for (const ciclo of ciclos) await skuVirtualDePrueba(db, ciclo.id);
  const personas = await db.insert(leads).values(Array.from({ length: variedad }, (_, i) => ({
    programId: programa!.id,
    emailNormalizado: `persona-herramienta-${i + 1}@retia.test`,
    nombre: `Persona ${i + 1}`,
    fechaPrimeraAplicacion: new Date(`2026-11-${String(i + 2).padStart(2, "0")}T12:00:00-05:00`),
  }))).returning();
  const envios = await db.insert(submissions).values(personas.map((persona, i) => ({
    leadId: persona.id, sourceId: fuente!.id, token: `herramienta-${i + 1}`,
    fechaEnvio: new Date(`2026-11-${String(i + 2).padStart(2, "0")}T12:00:00-05:00`),
    utmSource: "facebook", utmMedium: "paid_social", utmCampaign: `campana-${i + 1}`, utmId: `anuncio-${i + 1}`,
  }))).returning();
  const ventas = await db.insert(deals).values(personas.map((persona, i) => ({
    programId: programa!.id,
    leadId: persona.id,
    submissionOrigenId: envios[i]!.id,
    ownerUserId: closers[i]!.id,
    cohortId: ciclos[i]!.id,
    etapa: "ganado_parcial" as const,
    valorVendidoUsd: "1000.00",
    createdAt: new Date(`2026-11-${String(i + 2).padStart(2, "0")}T12:00:00-05:00`),
  }))).returning();
  await db.insert(dealEtapaHistorial).values(ventas.map((venta, i) => ({
    dealId: venta.id, de: "agendado" as const, a: "ganado_parcial" as const, userId: closers[i]!.id,
    fecha: new Date(`2026-11-${String(i + 3).padStart(2, "0")}T15:00:00-05:00`),
  })));
  await db.insert(calls).values(ventas.map((venta, i) => ({
    programId: programa!.id,
    dealId: venta.id,
    closerUserId: closers[i]!.id,
    fechaAgenda: new Date(`2026-11-${String(i + 3).padStart(2, "0")}T10:00:00-05:00`),
    fechaLlamada: new Date(`2026-11-${String(i + 3).padStart(2, "0")}T10:00:00-05:00`),
    resultado: "show" as const,
    origen: "crm",
    createdAt: new Date(`2026-11-${String(i + 2).padStart(2, "0")}T13:00:00-05:00`),
  })));
  await abonoDePrueba(db, ventas.map((venta, i) => ({
    programId: programa!.id, dealId: venta.id, fecha: `2026-11-${String(i + 3).padStart(2, "0")}`,
    monto: "100.00", moneda: "USD", registradoPorUserId: closers[i]!.id,
  })));
  const [cuenta] = await db.insert(cuentasPublicitarias).values({
    programId: programa!.id, idMeta: "cuenta-herramienta", nombre: "Cuenta", moneda: "USD", zonaHoraria: "America/Bogota",
  }).returning();
  const objetos = await db.insert(pautaObjetos).values(Array.from({ length: variedad }, (_, i) => [
    { cuentaId: cuenta!.id, programId: programa!.id, idMeta: `campana-${i + 1}`, nivel: "campana" as const, nombre: `Campaña ${i + 1}`, estado: "ACTIVE", proposito: "agenda" as const },
    { cuentaId: cuenta!.id, programId: programa!.id, idMeta: `conjunto-${i + 1}`, nivel: "conjunto" as const, padreIdMeta: `campana-${i + 1}`, nombre: `Conjunto ${i + 1}`, estado: "ACTIVE" },
    { cuentaId: cuenta!.id, programId: programa!.id, idMeta: `anuncio-${i + 1}`, nivel: "anuncio" as const, padreIdMeta: `conjunto-${i + 1}`, nombre: `Anuncio ${i + 1}`, estado: "ACTIVE" },
  ]).flat()).returning();
  await db.insert(gastoPauta).values(objetos.filter((o) => o.nivel === "anuncio").map((anuncio, i) => ({
    programId: programa!.id, fecha: `2026-11-${String(2 + i * 3).padStart(2, "0")}`, monto: "100.00", moneda: "USD",
    origen: "meta_api" as const, pautaObjetoId: anuncio.id, agendasMeta: 1,
  })));
  return { slug: programa!.slug, gerenteId: gerente!.id, closerId: closers[0]!.id, dealId: ventas[0]!.id };
}

type Rol = "gerente" | "closer";

function contexto(sembrado: Sembrado, rol: Rol): ContextoMcp {
  const usuario = rol === "gerente"
    ? { id: sembrado.gerenteId, email: "gerente-herramienta@retia.test", name: "Gerente", closerId: null }
    : { id: sembrado.closerId, email: "closer-herramienta-1@retia.test", name: "Closer 1", closerId: "Closer 1" };
  const session = { user: { ...usuario, rol, operaComoCloser: false, alcanceLimitado: false } } as Session;
  return { db: base.db, session, rol, tokenId: crypto.randomUUID(), escritura: false };
}

/** La herramienta como la registra el servidor (con su memoria por llamada), validando la entrada como el SDK. */
async function medirHerramienta(nombre: string, sembrado: Sembrado, rol: Rol, entrada: Record<string, unknown>) {
  const herramienta: Herramienta = HERRAMIENTAS.find((candidata) => candidata.nombre === nombre)!;
  return medir(`/mcp/${nombre}`, () => ejecutarHerramienta(herramienta, contexto(sembrado, rol), herramienta.entrada.parse(entrada)));
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${HOY}T17:00:00.000Z`));
  base = await crearBaseReutilizable();
});
afterAll(async () => {
  vi.useRealTimers();
  await base.cerrar();
});

/**
 * El tope de cada pedido, medido tras el 528 (antes: resumen 158 a 162 con 69 a 79 idénticas, students 21, cartera 17, hechos por
 * SKU 7 + uno por SKU). Ficha, tablero y cifras propias entraron ya medidas, sin cambio de código: el tope fija su costo de hoy.
 */
const PEDIDOS: Record<string, { herramienta: string; tope: number; rol?: Rol; entrada: (sembrado: Sembrado) => Record<string, unknown> }> = {
  resumen_del_hub: { herramienta: "resumen_del_hub", tope: 79, entrada: ({ slug }) => ({ programa: slug, periodo: "este_mes" }) },
  // Desde marzo: 37 semanas de pauta semanal en una lectura, no una por semana.
  "resumen_del_hub desde marzo": { herramienta: "resumen_del_hub", tope: 83, entrada: ({ slug }) => ({ programa: slug, periodo: "custom", desde: "2026-03-01", hasta: HOY }) },
  "resumen_del_hub como closer": { herramienta: "resumen_del_hub", tope: 78, rol: "closer", entrada: ({ slug }) => ({ programa: slug, periodo: "este_mes" }) },
  students: { herramienta: "students", tope: 13, entrada: ({ slug }) => ({ programa: slug }) },
  cartera_vencida: { herramienta: "cartera_vencida", tope: 9, entrada: ({ slug }) => ({ programa: slug }) },
  bandeja: { herramienta: "bandeja", tope: 23, entrada: ({ slug }) => ({ programa: slug }) },
  "bandeja por sección": { herramienta: "bandeja", tope: 23, entrada: ({ slug }) => ({ programa: slug, seccion: "atencion" }) },
  "consultar_hechos por SKU": { herramienta: "consultar_hechos", tope: 7, entrada: ({ slug }) => ({ programa: slug, hecho: "abono", periodo: "este_mes", agrupar_por: ["sku"] }) },
  ficha_de_deal: { herramienta: "ficha_de_deal", tope: 43, rol: "closer", entrada: ({ slug, dealId }) => ({ programa: slug, id_del_deal: dealId }) },
  // Una lectura más que la pantalla: el código de la cohorte de las tarjetas de la página, en una sola consulta.
  tablero_de_deals: { herramienta: "tablero_de_deals", tope: 21, entrada: ({ slug }) => ({ programa: slug }) },
  // Falla si la página 1 deja de leer el pie de columna por lotes (los montos de las tarjetas fuera de la página).
  "tablero_de_deals página 1 de una tarjeta": { herramienta: "tablero_de_deals", tope: 23, entrada: ({ slug }) => ({ programa: slug, tamano_de_pagina: 1 }) },
  // Falla si una página después de la primera vuelve a leer todos los deals del tablero o sus montos (H-OPE-8).
  "tablero_de_deals página 2": { herramienta: "tablero_de_deals", tope: 23, entrada: ({ slug }) => ({ programa: slug, tamano_de_pagina: 1, pagina: 2 }) },
  mis_cifras: { herramienta: "mis_cifras", tope: 41, rol: "closer", entrada: ({ slug }) => ({ programa: slug, periodo: "este_mes" }) },
};

type Medicion = { consultas: number; identicas: string[] };
const mediciones = new Map<number, Map<string, Medicion>>();

/** Siembra una vez por variedad y mide todos los pedidos: las herramientas solo leen. */
async function medirTodo(variedad: number) {
  await base.vaciar();
  const sembrado = await sembrar(base.db, variedad);
  const porPedido = new Map<string, Medicion>();
  for (const [nombre, pedido] of Object.entries(PEDIDOS)) {
    const { costo, identicas } = await medirHerramienta(pedido.herramienta, sembrado, pedido.rol ?? "gerente", pedido.entrada(sembrado));
    porPedido.set(nombre, { consultas: costo.consultas, identicas: identicas.map(({ sentencia }) => sentencia.slice(0, 200)) });
  }
  mediciones.set(variedad, porPedido);
}

beforeAll(async () => {
  await medirTodo(4);
  await medirTodo(8);
});

describe("consultas por herramienta del MCP", () => {
  it.each(Object.keys(PEDIDOS))("%s no repite consultas, no crece con la variedad y cabe en su tope exacto", (nombre) => {
    const con4 = mediciones.get(4)!.get(nombre)!;
    const con8 = mediciones.get(8)!.get(nombre)!;
    expect(con4.identicas, "consultas idénticas en una misma llamada").toEqual([]);
    expect(con8.consultas, "el costo crece con closers, ciclos, SKUs o campañas: hay un N+1").toBe(con4.consultas);
    const { tope } = PEDIDOS[nombre]!;
    expect(con4.consultas, `pasa su tope de ${tope}`).toBeLessThanOrEqual(tope);
    expect(con4.consultas, `tope holgado: baja el tope de ${nombre} a ${con4.consultas}`).toBe(tope);
  });
});
