import { objetoParaAtribucion } from "@/lib/queries/objetos-para-atribucion";
import { objetoPerteneceAlCorte, atribuirEnviosDePauta, atribucionPorDeal, completoDelParcial, diaDelEnvio, perteneceAlCorte, type CortePauta, type AtribucionDePauta } from "@/lib/queries/atribucion-de-pauta";
import { and, asc, between, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { anuncioDelArbol } from "@/lib/atribucion/emparejar";
import { columnasUtmDelEnvio } from "@/lib/atribucion/utm-del-envio";
import { razon, razonVacia, type RazonConCobertura } from "@/lib/cobertura";
import { calls, deals, leads, sources, submissions } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorElemento, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { citaPorVenirDeDealAbierto, citaSinResultado, noAsistio, ocurrio } from "@/lib/deals/resultados-de-llamada";
import { diaDeCalendario, diasEntre } from "@/lib/dias-habiles";
import { arbolesDesdeObjetos } from "@/lib/pauta/arbol";
import { objetosDePautaDeProgramas } from "@/lib/pauta/objetos-del-programa";
import { diaCubierto, motivoDeGasto, type CoberturaDeGasto } from "@/lib/pauta/cobertura-de-gasto";
import type { PropositoCampana } from "@/lib/pauta/proposito";
import type { Rango } from "@/lib/queries/dashboard";
import { medianaDe, ubicacionesDeEscaleraDeLotes, ventasDeProgramas, type Escalon } from "@/lib/queries/escalera";
import { dineroDeConjuntosDeVentas } from "@/lib/queries/dinero-de-ventas";
import { cuentasDeProgramas, gastoConvertidoDeRangos, NOMBRE_SIN_CUENTA } from "@/lib/queries/hechos/gasto";
import { rangoUnionPorPrograma } from "@/lib/rangos";
import { ventasConDiaEn } from "@/lib/queries/metricas-filtros";
import { valoresVendidosDeDeals } from "@/lib/queries/saldo";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { diaDeEnvio } from "@/lib/queries/hechos/fechas";
import { dealEnCiclo, type FiltroDeCohorte, cohortesDelFiltro } from "@/lib/queries/deal-en-ciclo";

export const NIVELES_PAUTA = ["cuenta_meta", "proposito", "campana", "conjunto", "anuncio", "anuncio_sin_identificar", "sin_anuncio", "canal", "total"] as const;
/**
 * El renglón de «Ver por Cuenta» que junta lo que no es de ninguna cuenta de Meta (416): el gasto cargado a mano y los
 * envíos de pauta sin campaña identificada. Existe para que las cuentas sumen el total; su id es este texto, no un uuid.
 */
export const SIN_CUENTA = "sin-cuenta";
/**
 * Los grupos del desglose por propósito de campaña, en su orden. «Sin clasificar» es una campaña a la que nadie le ha
 * dicho para qué es; «Sin campaña», los envíos sin campaña de Meta y el gasto cargado a mano. Juntos suman el total.
 */
export const GRUPOS_DE_PROPOSITO = {
  agenda: "Agenda", lanzamiento: "Lanzamiento", otro: "Otro", sin_clasificar: "Sin clasificar", sin_campana: "Sin campaña",
} as const satisfies Record<PropositoCampana | "sin_clasificar" | "sin_campana", string>;
export type GrupoDeProposito = keyof typeof GRUPOS_DE_PROPOSITO;
export type NivelPauta = (typeof NIVELES_PAUTA)[number];
export const NIVEL_PAUTA_POR_DEFECTO: NivelPauta = "total";
export type PasoPauta = "registro" | "agenda" | "show" | "no_show" | "venta" | "pendiente";

interface CitaDePauta {
  id: string;
  fecha: Date;
  resultado: string;
  dealId: string;
  etapa: string;
}

export interface FilaPorEnvioPauta extends AtribucionDePauta {
  proposito: GrupoDeProposito;
  dealId: string | null;
  etapa: string | null;
  citas: CitaDePauta[];
  venta: { dealId: string; etapa: string; dia: string; valorVendidoUsd: number; sinValorVendido: boolean; escalon: Escalon } | null;
}

export interface RenglonRoas {
  nivel: NivelPauta;
  id: string | null;
  nombre: string;
  padreId: string | null;
  registros: number;
  agendas: number;
  shows: number;
  noShows: number;
  ventas: number;
  ventasCompletas: number;
  ventasParciales: number;
  ventasEnLlamada: number;
  ventasDespues: number;
  ventasSinLlamada: number;
  valorVendidoUsd: number;
  sinValorVendido: number;
  /** `null` = no disponible (Meta da el gasto por anuncio, no por canal): nunca un 0 inventado (N3). */
  gastoUsd: number | null;
  /** El mismo gasto en COP, la moneda en que se paga la pauta (420, "¿Qué trae ventas?"); `null` igual que `gastoUsd`. */
  gastoCop: number | null;
  roas: RazonConCobertura;
  desdeDias: number | null;
  hastaDias: number | null;
}

export interface VistaRoasDePauta {
  envios: FilaPorEnvioPauta[];
  total: RenglonRoas;
  /** Por cuenta de Meta (416), de más a menos inversión, con «Sin cuenta de Meta» al final si tiene algo: suman el total. */
  cuentas: RenglonRoas[];
  /** Por propósito de campaña (`GRUPOS_DE_PROPOSITO`), los que tienen algo: suman el total. */
  propositos: RenglonRoas[];
  campanas: RenglonRoas[];
  conjuntos: RenglonRoas[];
  anuncios: RenglonRoas[];
  anunciosSinIdentificar: RenglonRoas[];
  sinAnuncio: RenglonRoas;
  /** El mismo universo agrupado por canal (par UTM, `resolverCanal`): la otra vista de la tabla. */
  canales: RenglonRoas[];
  cobertura: { anuncio: number; soloCampanaOConjunto: number; sinCampana: number };
  /**
   * Reconciliación con Hub/Comercial (ADR 0115 N3): las ventas del periodo por su FECHA (la definición
   * de venta de `ventasConDiaEn`) frente a las que el ROAS atribuye por cohorte. La diferencia son ventas
   * del periodo cuyo envío de origen no es pauta, o cuyo registro cayó en otro periodo: nunca se esconde.
   */
  reconciliacion: {
    ventasDelPeriodoPorFecha: number;
    atribuidasPorCohorteEnPeriodo: number;
    sinEnvioDePautaODeOtroPeriodo: number;
    /** Ventas de la cohorte (las del total) con fecha de venta después del periodo: con las atribuidas suman `total.ventas`. */
    deLaCohorteVendidasDespuesDelPeriodo: number;
  };
  /**
   * Las citas de la cohorte del periodo que todavía no ocurrieron (agendadas y por venir): el ROAS puede
   * subir cuando se resuelvan (AJUSTE Daniel Tovar, 3-nov). Es un aviso de cobertura, no un bloqueo.
   */
  agendasPendientes: number;
  citasSinMarcar: number;
  ventanaCierreDias: number | null;
  ventasParaMadurez: number;
  trmEtiqueta: string | null;
  diasSinTrm: string[];
  coberturaGasto: CoberturaDeGasto;
  rango: Rango;
}


/** Dias de calendario de `desde` a `hasta`, sin bajar de 0. */
function diasHasta(desde: string, hasta: string): number {
  return Math.max(0, diasEntre(desde, hasta));
}

function renglonBase(nivel: NivelPauta, id: string | null, nombre: string, padreId: string | null): RenglonRoas {
  return { nivel, id, nombre, padreId, registros: 0, agendas: 0, shows: 0, noShows: 0, ventas: 0,
    ventasCompletas: 0, ventasParciales: 0, ventasEnLlamada: 0, ventasDespues: 0, ventasSinLlamada: 0,
    valorVendidoUsd: 0, sinValorVendido: 0, gastoUsd: 0, gastoCop: 0, roas: { valor: null, base: 0, faltan: 0, motivo: null },
    desdeDias: null, hastaDias: null };
}

function sumarEnvio(r: RenglonRoas, e: FilaPorEnvioPauta, hoy: string) {
  if (e.cuentaComoRegistro) r.registros++;
  r.agendas += e.citas.length;
  r.shows += e.citas.filter((c) => ocurrio(c.resultado)).length;
  r.noShows += e.citas.filter((c) => noAsistio(c.resultado)).length;
  const dias = diasHasta(e.diaEnvio, hoy);
  r.desdeDias = r.desdeDias === null ? dias : Math.min(r.desdeDias, dias);
  r.hastaDias = r.hastaDias === null ? dias : Math.max(r.hastaDias, dias);
  if (e.venta) {
    r.ventas++;
    if (e.venta.etapa === "ganado_completo") r.ventasCompletas++;
    else r.ventasParciales++;
    if (e.venta.escalon === "pago_en_llamada") r.ventasEnLlamada++;
    else if (e.venta.escalon === "pago_rapido" || e.venta.escalon === "pago_despues") r.ventasDespues++;
    else r.ventasSinLlamada++;
    r.valorVendidoUsd += e.venta.valorVendidoUsd;
    if (e.venta.sinValorVendido) r.sinValorVendido++;
  }
}

export const MOTIVO_GASTO_POR_CANAL = "Meta da el gasto por anuncio, no por canal";
export const MOTIVO_LANZAMIENTO_SIN_REGISTROS = "Lanzamiento sin registros del CRM en este periodo y filtro: su retorno no se puede calcular";

/** Las citas por venir de deals abiertos sin venta de estos envíos: la madurez de la cohorte (355). */
function pendientesDe(envios: readonly FilaPorEnvioPauta[], ahora: Date): number {
  return envios.reduce((n, e) => n + e.citas.filter((c) => citaPorVenirDeDealAbierto(
    c, { etapa: e.etapa, tieneVenta: e.venta !== null }, ahora)).length, 0);
}

function calcularRoas(r: RenglonRoas, envios: readonly FilaPorEnvioPauta[], cobertura: CoberturaDeGasto, ahora: Date, esLanzamiento = false) {
  if (r.gastoUsd === null) { r.roas = razonVacia(MOTIVO_GASTO_POR_CANAL); return; }
  if (esLanzamiento && (r.gastoUsd > 0 || (r.gastoCop ?? 0) > 0) && r.registros === 0 && r.ventas === 0) { r.roas = razonVacia(MOTIVO_LANZAMIENTO_SIN_REGISTROS); return; }
  const ventas = envios.filter((envio) => envio.venta !== null);
  const base = ventas.filter((envio) => diaCubierto(envio.diaEnvio, cobertura)).length;
  const faltan = ventas.length - base;
  r.roas = razon(r.valorVendidoUsd, r.gastoUsd, {
    base,
    faltan,
    calculable: faltan === 0,
    motivo: faltan > 0 ? motivoDeGasto(cobertura) : r.gastoUsd === 0 ? "Sin pauta" : null,
    agendasPendientes: pendientesDe(envios, ahora),
  });
}

const seleccionarEnvioDeRoas = {
  id: submissions.id,
  sourceId: submissions.sourceId,
  token: submissions.token,
  esParcial: submissions.esParcial,
  leadId: submissions.leadId,
  nombre: leads.nombre,
  fechaEnvio: submissions.fechaEnvio,
  createdAt: submissions.createdAt,
  ...columnasUtmDelEnvio,
};

/** Un pedido del ROAS por conjunto (438). Sin corte: el corte solo existe en la página de UN programa. */
export interface PedidoDeRoas {
  programId: string;
  rango: Rango;
  hoy: string;
  ahora: Date;
  cohorteId: FiltroDeCohorte;
}

const claveDeRoas = ({ programId, rango, hoy, ahora, cohorteId }: PedidoDeRoas) =>
  claveDe("cargarRoasDePauta", programId, rango.desde, rango.hasta, hoy, ahora, cohorteId);

/** Carga el universo U una sola vez; la tarjeta agrega estas filas y la lista las filtra sin otra definición. */
export function cargarRoasDePauta(
  db: Db,
  programId: string,
  rango: Rango,
  hoy: string,
  ahora: Date = new Date(),
  cohorteId: FiltroDeCohorte = null,
  corte: CortePauta | null = null,
): Promise<VistaRoasDePauta> {
  const pedido: PedidoDeRoas = { programId, rango, hoy, ahora, cohorteId };
  // El corte solo existe en la página de UN programa: no entra al conjunto y conserva su propia clave.
  if (corte) return unaVezPorSolicitud(db, claveDe("cargarRoasDePautaConCorte", programId, rango.desde, rango.hasta,
    hoy, ahora, cohorteId, corte.nivel, corte.id), async () => (await leerRoasDeRangos(db, [pedido], corte))[0]);
  // El caso de uno de `cargarRoasDeRangos`, con la clave de `claveDeRoas` (escrita literal, como pide el lint): un pedido
  // que ya leyó el conjunto no vuelve a la base.
  return unaVezPorSolicitud(db, claveDe("cargarRoasDePauta", programId, rango.desde, rango.hasta, hoy, ahora, cohorteId),
    async () => (await leerRoasDeRangos(db, [pedido], null))[0]);
}

/**
 * El ROAS de VARIOS pedidos, uno por pedido y en su orden, con un número de consultas que no crece con los pedidos ni
 * con los programas (438). Cada pedido queda en la memoria con la clave de `cargarRoasDePauta`: quien lo pida después
 * solo no vuelve a la base.
 */
export function cargarRoasDeRangos(db: Db, pedidos: readonly PedidoDeRoas[]): Promise<VistaRoasDePauta[]> {
  return unaVezPorElemento(db, pedidos, claveDeRoas, (faltantes) => leerRoasDeRangos(db, faltantes, null));
}

const enElRango = (dia: string, rango: Rango) => rango.desde <= dia && dia <= rango.hasta;

/** El rango que cubre a todos: del menor `desde` al mayor `hasta`. */
function rangoQueCubre(rangos: readonly Rango[]): Rango {
  return rangos.reduce((a, b) => ({ desde: b.desde < a.desde ? b.desde : a.desde, hasta: b.hasta > a.hasta ? b.hasta : a.hasta }));
}

type Grupo = { programId: string; cohorteId: FiltroDeCohorte };

/** Los grupos (programa, cohorte) de los pedidos, una vez cada uno: dos pedidos de un grupo filtran igual fuera del rango. */
function gruposDeCohorte(pedidos: readonly Grupo[]): Grupo[] {
  return [...new Map(pedidos.map(({ programId, cohorteId }) => [claveDe(programId, cohorteId), { programId, cohorteId }])).values()];
}

/** Los ids de las entradas juntados por grupo y sin repetir; un grupo sin ids no se lee (`inArray` vacío). */
function idsPorGrupo(entradas: ReadonlyArray<Grupo & { ids: readonly string[] }>): Array<Grupo & { ids: string[] }> {
  const grupos = new Map<string, Grupo & { ids: Set<string> }>();
  for (const { programId, cohorteId, ids } of entradas) {
    if (ids.length === 0) continue;
    const clave = claveDe(programId, cohorteId);
    const grupo = grupos.get(clave) ?? { programId, cohorteId, ids: new Set<string>() };
    for (const id of ids) grupo.ids.add(id);
    grupos.set(clave, grupo);
  }
  return [...grupos.values()].map(({ programId, cohorteId, ids }) => ({ programId, cohorteId, ids: [...ids] }));
}

/** Lee solo las entradas con ids y devuelve una lista por entrada: vacía para las que no traen ninguno, sin consulta. */
async function soloConIds<E extends { ids: readonly string[] }, T>(
  entradas: readonly E[],
  leer: (conIds: E[]) => Promise<T[][]>,
): Promise<T[][]> {
  const leidas = await leer(entradas.filter(({ ids }) => ids.length > 0));
  let siguiente = 0;
  return entradas.map(({ ids }) => (ids.length > 0 ? leidas[siguiente++] : []));
}

/**
 * Las cohortes pedidas en cuyo ciclo está el deal, separadas por coma y con el mismo `dealEnCiclo` del filtro: un
 * programa con pedidos de cohortes distintas se lee en una consulta y cada pedido toma solo los deals de la suya. Texto
 * y no arreglo: así no depende de cómo cada driver lee un `text[]`.
 */
function ciclosDelDeal(db: Db, grupos: readonly Grupo[]) {
  const cohortes = [...new Set(grupos.flatMap(({ cohorteId }) => cohortesDelFiltro(cohorteId)))];
  if (cohortes.length === 0) return sql<string>`''`;
  return sql<string>`concat_ws(',', ${sql.join(cohortes.map((cohorteId) =>
    sql`case when ${dealEnCiclo(db, cohorteId)} then ${cohorteId}::text end`), sql`, `)})`;
}

function enCiclo(fila: { ciclos: string }, filtro: FiltroDeCohorte): boolean {
  if (filtro === null) return true;
  const ciclos = fila.ciclos.split(",");
  return cohortesDelFiltro(filtro).some((id) => ciclos.includes(id));
}

/**
 * Los envíos con su programa y su día de envío (`diaDeEnvio`, la MISMA expresión del filtro por rango), para leer los de
 * todos los pedidos juntos y repartirlos en memoria (438). Orden fijo por id: la atribución se queda con la primera fila
 * de cada envío canónico y la vista sigue el orden de los envíos, así que leído por conjunto o solo sale igual.
 */
function consultaDeEnvios(db: Db, condicion: SQL | undefined) {
  return db.select({ programId: sources.programId, dia: diaDeEnvio(submissions), envio: seleccionarEnvioDeRoas })
    .from(submissions)
    .innerJoin(sources, eq(sources.id, submissions.sourceId))
    .leftJoin(leads, and(eq(leads.id, submissions.leadId), eq(leads.programId, sources.programId)))
    .where(condicion)
    .orderBy(asc(submissions.id));
}

type EnvioDeRoas = Awaited<ReturnType<typeof consultaDeEnvios>>[number]["envio"];

/** Los envíos de cada pedido cuyo día cae en su rango: una lectura con el rango unión de cada programa (438). */
function enviosDeRangos(db: Db, pedidos: readonly PedidoDeRoas[]): Promise<EnvioDeRoas[][]> {
  return unaVezPorElemento(db, pedidos, ({ programId, rango }) => claveDe("enviosDeRoas", programId, rango.desde, rango.hasta),
    async (porLeer) => {
      const dia = diaDeEnvio(submissions);
      // La lectura de la unión también se recuerda: puede ser el rango de otro pedido (medido el 8-dic en Pauta del Hub).
      const union = rangoUnionPorPrograma(porLeer);
      const filas = await unaVezPorSolicitud(db, claveDe("enviosDeRoasDeLaUnion", union), () => consultaDeEnvios(db,
        or(...union.map(({ programId, rango }) => and(eq(sources.programId, programId), between(dia, rango.desde, rango.hasta))))));
      // El mismo predicado de cada pedido, en memoria: su programa y `desde <= dia <= hasta` (el `between` de siempre).
      return porLeer.map(({ programId, rango }) => filas
        .filter((fila) => fila.programId === programId && enElRango(fila.dia, rango)).map((fila) => fila.envio));
    });
}

/**
 * Las parejas parcial y completo de cada pedido, donde el día de alguno de los dos cae en su rango: una lectura con el
 * rango unión de cada programa (438). Orden fijo: si un parcial tuviera dos completos, la atribución se queda con el
 * último, el mismo leído por conjunto o solo.
 */
function parejasDeRangos(db: Db, pedidos: readonly PedidoDeRoas[]): Promise<Array<Array<{ parcialId: string; completoId: string }>>> {
  return unaVezPorElemento(db, pedidos, ({ programId, rango }) => claveDe("parejasDeEnviosDeRoas", programId, rango.desde, rango.hasta),
    async (porLeer) => {
      const parcial = alias(submissions, "submission_parcial_roas");
      const completo = alias(submissions, "submission_completo_roas");
      const diaParcial = diaDeEnvio(parcial);
      const diaCompleto = diaDeEnvio(completo);
      // La lectura de la unión también se recuerda: puede ser el rango de otro pedido (medido el 8-dic en Pauta del Hub).
      const union = rangoUnionPorPrograma(porLeer);
      const filas = await unaVezPorSolicitud(db, claveDe("parejasDeEnviosDeRoasDeLaUnion", union), () => db
        .select({ programId: sources.programId, parcialId: parcial.id, completoId: completo.id, diaParcial, diaCompleto })
        .from(parcial)
        .innerJoin(completo, completoDelParcial(parcial, completo))
        .innerJoin(sources, eq(sources.id, parcial.sourceId))
        .where(and(eq(parcial.esParcial, true), or(...union.map(({ programId, rango }) => and(
          eq(sources.programId, programId),
          or(between(diaParcial, rango.desde, rango.hasta), between(diaCompleto, rango.desde, rango.hasta)),
        )))))
        .orderBy(asc(parcial.id), asc(completo.id)));
      // El mismo OR de cada pedido, en memoria: el día del parcial o el del completo cae en su rango.
      return porLeer.map(({ programId, rango }) => filas
        .filter((fila) => fila.programId === programId && (enElRango(fila.diaParcial, rango) || enElRango(fila.diaCompleto, rango)))
        .map(({ parcialId, completoId }) => ({ parcialId, completoId })));
    });
}

/**
 * Los envíos de las parejas que cada pedido no cargó por rango (el otro extremo cae fuera): una lectura por id para
 * todos (438), y cada pedido toma solo los suyos y de su programa, el mismo filtro de su lectura de uno.
 */
async function enviosExtraDeRangos(db: Db, entradas: ReadonlyArray<{ programId: string; ids: readonly string[] }>): Promise<EnvioDeRoas[][]> {
  const grupos = idsPorGrupo(entradas.map(({ programId, ids }) => ({ programId, cohorteId: null, ids })));
  if (grupos.length === 0) return entradas.map(() => []);
  const filas = await consultaDeEnvios(db, or(...grupos.map(({ programId, ids }) =>
    and(eq(sources.programId, programId), inArray(submissions.id, ids)))));
  return entradas.map(({ programId, ids }) => {
    const suyos = new Set(ids);
    return filas.filter((fila) => fila.programId === programId && suyos.has(fila.envio.id)).map((fila) => fila.envio);
  });
}

/**
 * Las ventas del periodo por su FECHA (la definición de venta, `ventasConDiaEn`): el denominador de la
 * reconciliación con Hub/Comercial. Se envuelve el derivado para aplicar `incluyendoAnulados` (la vigencia ya se
 * decidió dentro). Una vez por solicitud: no depende de `ahora`, así que la tabla semanal y la vista de Pauta
 * del mismo programa la comparten (508). Por conjunto (438): una lectura con el día de venta, que cada pedido filtra
 * con el mismo `between` del derivado, su programa y su cohorte.
 */
function ventasPorFechaDeRangos(db: Db, pedidos: readonly PedidoDeRoas[]): Promise<Array<Array<{ dealId: string }>>> {
  return unaVezPorElemento(db, pedidos, ({ programId, rango, cohorteId }) => claveDe("ventasPorFechaDeRoas", programId, rango.desde,
    rango.hasta, cohorteId), async (porLeer) => {
    const grupos = gruposDeCohorte(porLeer);
    const cubre = rangoQueCubre(porLeer.map(({ rango }) => rango));
    // La lectura de la unión también se recuerda (528): las semanas de la tabla de Pauta y el periodo del resumen del MCP
    // son pedidos distintos con la misma unión, y cada uno la leía otra vez.
    const filas = await unaVezPorSolicitud(db, claveDe("ventasPorFechaDeRoasDeLaUnion", cubre.desde, cubre.hasta, grupos), () => {
      const dias = ventasConDiaEn(db, cubre).as("ventas_por_fecha_roas");
      return db.select({ dealId: dias.dealId, dia: dias.dia, programId: deals.programId, ciclos: ciclosDelDeal(db, grupos) })
        .from(dias)
        .innerJoin(deals, and(eq(deals.id, dias.dealId), or(...grupos.map(({ programId, cohorteId }) => and(
          eq(deals.programId, programId), cohorteId === null ? undefined : dealEnCiclo(db, cohorteId)))), vigente(deals)))
        .where(incluyendoAnulados(dias));
    });
    return porLeer.map(({ programId, rango, cohorteId }) => filas
      .filter((fila) => fila.programId === programId && enCiclo(fila, cohorteId) && enElRango(fila.dia, rango))
      .map(({ dealId }) => ({ dealId })));
  });
}

type DealDelUniverso = { id: string; submissionOrigenId: string | null; etapa: (typeof deals.$inferSelect)["etapa"] };

/**
 * Los deals del universo de cada pedido: de su programa, sin cortesía, de su cohorte y abiertos por uno de sus envíos.
 * Una lectura con los envíos de cada (programa, cohorte) (438); cada deal entra o no por sí mismo, así que repartir por
 * pedido da lo mismo que leerlo solo. Orden fijo por id: el primer deal de un envío es el que lo marca.
 */
async function dealsDelUniversoDeRangos(db: Db, entradas: ReadonlyArray<Grupo & { ids: readonly string[] }>): Promise<DealDelUniverso[][]> {
  const grupos = idsPorGrupo(entradas);
  if (grupos.length === 0) return entradas.map(() => []);
  // Se recuerda por sus grupos (528): dos lecturas del ROAS con el mismo universo de envíos (la tabla de Pauta y el resumen
  // del MCP) preguntaban lo mismo dos veces.
  const filas = await unaVezPorSolicitud(db, claveDe("dealsDelUniversoDeRoas", grupos), () => db.select({ id: deals.id,
    submissionOrigenId: deals.submissionOrigenId, etapa: deals.etapa, programId: deals.programId, ciclos: ciclosDelDeal(db, grupos) })
    .from(deals).where(and(eq(deals.cortesia, false), or(...grupos.map(({ programId, cohorteId, ids }) => and(
      eq(deals.programId, programId),
      cohorteId === null ? undefined : dealEnCiclo(db, cohorteId),
      inArray(deals.submissionOrigenId, ids),
    ))), vigente(deals)))
    .orderBy(asc(deals.id)));
  return entradas.map(({ programId, cohorteId, ids }) => {
    const suyos = new Set(ids);
    return filas.filter((fila) => fila.programId === programId && enCiclo(fila, cohorteId)
      && fila.submissionOrigenId !== null && suyos.has(fila.submissionOrigenId))
      .map(({ id, submissionOrigenId, etapa }) => ({ id, submissionOrigenId, etapa }));
  });
}

/**
 * Las citas vigentes de los deals de cada entrada, de su programa, con una lectura para todas (438); cada entrada queda
 * con la clave de su lectura de uno. Orden fijo por id: es el orden de las citas de cada envío en la vista.
 */
function citasDeLosDeals(db: Db, entradas: ReadonlyArray<{ programId: string; ids: readonly string[] }>) {
  return soloConIds(entradas, (conIds) => unaVezPorElemento(db, conIds, ({ programId, ids }) => claveDe("citasDeLosDeals", programId, ids),
    async (porLeer) => {
      const grupos = idsPorGrupo(porLeer.map(({ programId, ids }) => ({ programId, cohorteId: null, ids })));
      // La lectura de la unión también se recuerda (528): las semanas de la tabla de Pauta juntan los mismos deals que el
      // periodo entero de otra lectura del ROAS, con claves de entrada distintas.
      const filas = await unaVezPorSolicitud(db, claveDe("citasDeLosDealsDeLaUnion", grupos), () => db.select({ programId: calls.programId,
        id: calls.id, dealId: calls.dealId, fechaAgenda: calls.fechaAgenda, fechaLlamada: calls.fechaLlamada, createdAt: calls.createdAt,
        resultado: calls.resultado })
        .from(calls).where(and(or(...grupos.map(({ programId, ids }) => and(eq(calls.programId, programId), inArray(calls.dealId, ids)))),
          vigente(calls)))
        .orderBy(asc(calls.id)));
      // El mismo predicado de cada entrada, en memoria: su programa y sus deals.
      return porLeer.map(({ programId, ids }) => {
        const suyos = new Set(ids);
        return filas.filter((fila) => fila.programId === programId && fila.dealId !== null && suyos.has(fila.dealId))
          .map(({ id, dealId, fechaAgenda, fechaLlamada, createdAt, resultado }) => ({ id, dealId, fechaAgenda, fechaLlamada, createdAt, resultado }));
      });
    }));
}

/**
 * El envío de origen de las ventas de cada entrada (la ventana de cierre), de su programa y su cohorte: una lectura con
 * los deals de cada (programa, cohorte) (438). Cada deal entra o no por sí mismo, y cada entrada toma solo los suyos.
 */
function origenesHistoricosDeVentas(db: Db, entradas: ReadonlyArray<Grupo & { ids: readonly string[] }>) {
  return soloConIds(entradas, (conIds) => unaVezPorElemento(db, conIds, ({ programId, cohorteId, ids }) =>
    claveDe("origenesHistoricosDeVentas", programId, cohorteId, ids), async (porLeer) => {
    const grupos = idsPorGrupo(porLeer);
    // La lectura de la unión también se recuerda (528), por la misma razón que las citas de los deals.
    const filas = await unaVezPorSolicitud(db, claveDe("origenesHistoricosDeVentasDeLaUnion", grupos), () => db.select({
      programId: deals.programId, ciclos: ciclosDelDeal(db, grupos), dealId: deals.id,
      envioId: submissions.id, fechaEnvio: submissions.fechaEnvio, createdAt: submissions.createdAt })
      .from(deals).leftJoin(submissions, eq(submissions.id, deals.submissionOrigenId))
      .where(and(or(...grupos.map(({ programId, cohorteId, ids }) => and(
        eq(deals.programId, programId),
        cohorteId === null ? undefined : dealEnCiclo(db, cohorteId),
        inArray(deals.id, ids),
      ))), vigente(deals))));
    return porLeer.map(({ programId, cohorteId, ids }) => {
      const suyos = new Set(ids);
      return filas.filter((fila) => fila.programId === programId && enCiclo(fila, cohorteId) && suyos.has(fila.dealId))
        .map(({ dealId, envioId, fechaEnvio, createdAt }) => ({ dealId, envioId, fechaEnvio, createdAt }));
    });
  }));
}

/**
 * El ROAS de cada pedido con lecturas por conjunto (438). Cada lectura que depende del rango lee el superconjunto de los
 * pedidos (por programa, su rango unión) y cada pedido se queda con su mismo predicado en memoria; las lecturas por id
 * leen la unión de ids y cada pedido toma los suyos. El armado no cambia: cada pedido recibe exactamente las listas
 * que leía solo. `corte` vale para todos los pedidos y solo llega con uno (la página de UN programa).
 */
async function leerRoasDeRangos(db: Db, pedidos: readonly PedidoDeRoas[], corte: CortePauta | null): Promise<VistaRoasDePauta[]> {
  const programIds = [...new Set(pedidos.map(({ programId }) => programId))];
  const [objetosPorPrograma, enviosPorPedido, parejasPorPedido, ventasPorPrograma, gastosLeidos, ventasPorFechaPorPedido,
    gastosEnCopLeidos, cuentasPorPrograma] = await Promise.all([
    // Los objetos de Meta, leídos una vez, dan la atribución y el árbol de cada programa.
    objetosDePautaDeProgramas(db, programIds),
    enviosDeRangos(db, pedidos),
    parejasDeRangos(db, pedidos),
    ventasDeProgramas(db, programIds),
    // El hecho de gasto convertido (355): una sola función convierte y mide su cobertura.
    gastoConvertidoDeRangos(db, pedidos),
    ventasPorFechaDeRangos(db, pedidos),
    // El mismo hecho de gasto en COP: la inversión y el costo por agenda de "¿Qué trae ventas?" (420).
    gastoConvertidoDeRangos(db, pedidos, "COP"),
    cuentasDeProgramas(db, programIds),
  ]);
  const arboles = arbolesDesdeObjetos(objetosPorPrograma);
  const delPrograma = <T>(porPrograma: readonly T[], programId: string) => porPrograma[programIds.indexOf(programId)];
  const preparados = pedidos.map((pedido, i) => {
    const objetos = objetosPorPrograma.get(pedido.programId)!.map((objeto) => objetoParaAtribucion(objeto));
    const gastoLeido = gastosLeidos[i];
    const gastoEnCopLeido = gastosEnCopLeidos[i];
    const gasto = { ...gastoLeido };
    const gastoEnCop = { ...gastoEnCopLeido };
    // El gasto admite objetos de cualquier nivel: el corte incluye el objeto y sus descendientes.
    const objetosPorMeta = new Map(objetos.map((o) => [o.idMeta, o]));
    if (corte) for (const g of [gasto, gastoEnCop]) {
      // Derivados nuevos: no mutar los mapas compartidos por la caché del hecho.
      g.porAnuncio = new Map([...g.porAnuncio].filter(([id]) => objetoPerteneceAlCorte(id, objetosPorMeta, corte)));
      g.totalUsd = [...g.porAnuncio.values()].reduce((suma, monto) => suma + monto, 0);
      g.porCuenta = new Map();
      for (const [id, monto] of g.porAnuncio) {
        const cuenta = objetosPorMeta.get(id)?.cuentaId ?? null;
        g.porCuenta.set(cuenta, (g.porCuenta.get(cuenta) ?? 0) + monto);
      }
    }
    /** El grupo de un objeto de Meta es el de su campaña. */
    const propositoDe = (idMeta: string | null): GrupoDeProposito => {
      let objeto = idMeta === null ? undefined : objetosPorMeta.get(idMeta);
      const visitados = new Set<string>();
      while (objeto && objeto.nivel !== "campana" && !visitados.has(objeto.idMeta)) {
        visitados.add(objeto.idMeta);
        objeto = objeto.padreIdMeta ? objetosPorMeta.get(objeto.padreIdMeta) : undefined;
      }
      return objeto?.nivel === "campana" ? objeto.proposito ?? "sin_clasificar" : "sin_campana";
    };
    const coberturaGasto = gasto.cobertura;
    const enviosEnRango = enviosPorPedido[i];
    const parejas = parejasPorPedido[i];
    const idsCargados = new Set(enviosEnRango.map((e) => e.id));
    const idsExtra = [...new Set(parejas.flatMap((p) => [p.parcialId, p.completoId]))]
      .filter((id) => !idsCargados.has(id));
    return { pedido, objetos, arbol: arboles.get(pedido.programId)!, gasto, gastoEnCop, objetosPorMeta, propositoDe, coberturaGasto,
      enviosEnRango, parejas, idsExtra, ventasPrograma: delPrograma(ventasPorPrograma, pedido.programId),
      cuentasMeta: delPrograma(cuentasPorPrograma, pedido.programId), ventasPorFecha: ventasPorFechaPorPedido[i] };
  });
  const [extrasPorPedido, origenesPorPedido] = await Promise.all([
    enviosExtraDeRangos(db, preparados.map(({ pedido, idsExtra }) => ({ programId: pedido.programId, ids: idsExtra }))),
    origenesHistoricosDeVentas(db, preparados.map(({ pedido, ventasPrograma }) => ({
      programId: pedido.programId, cohorteId: pedido.cohorteId, ids: ventasPrograma.map((venta) => venta.dealId),
    }))),
  ]);
  const atribuidos = preparados.map((preparado, i) => {
    const { pedido: { rango }, enviosEnRango, parejas, objetos, arbol, propositoDe } = preparado;
    const enviosExtra = extrasPorPedido[i];
    const enviosCrudos = [...enviosEnRango, ...enviosExtra];
    const atribucion = atribuirEnviosDePauta(enviosCrudos, parejas, objetos, arbol, rango);
    const canonicos = new Map<string, FilaPorEnvioPauta>([...atribucion.canonicos].filter(([, e]) => !corte || perteneceAlCorte(e, corte)).map(([id, envio]) =>
      [id, { ...envio, proposito: propositoDe(envio.campanaId), dealId: null, etapa: null, citas: [], venta: null }]));
    const filaPorEnvioId = new Map([...atribucion.filaPorEnvioId].filter(([, e]) => canonicos.has(e.envioId)).map(([id, envio]) =>
      [id, canonicos.get(envio.envioId)!]));
    return { ...preparado, canonicos, filaPorEnvioId };
  });
  const dealsPorPedido = await dealsDelUniversoDeRangos(db, atribuidos.map(({ pedido, filaPorEnvioId }) => ({
    programId: pedido.programId, cohorteId: pedido.cohorteId, ids: [...filaPorEnvioId.keys()],
  })));
  const conDeals = atribuidos.map((atribuido, i) => {
    const { pedido: { cohorteId }, canonicos, filaPorEnvioId, ventasPrograma } = atribuido;
    const dealsDelUniverso = dealsPorPedido[i];
    const envioPorDeal = atribucionPorDeal(filaPorEnvioId, dealsDelUniverso);
    for (const deal of dealsDelUniverso) {
      const envio = envioPorDeal.get(deal.id);
      if (envio && envio.dealId === null) { envio.dealId = deal.id; envio.etapa = deal.etapa; }
    }
    const universo = [...canonicos.values()].filter((envio) => cohorteId === null || envio.dealId !== null);
    const diaVenta = new Map(ventasPrograma.map((v) => [v.dealId, diaDeCalendario(v.dia)]));
    const vendidos = dealsDelUniverso.filter((d) => diaVenta.has(d.id));
    return { ...atribuido, dealsDelUniverso, envioPorDeal, universo, diaVenta, vendidos };
  });
  // Un lote por programa con los vendidos de todos sus pedidos: el escalón de un deal no depende de los demás del lote.
  const vendidosPorPrograma = new Map<string, Set<string>>();
  for (const { pedido, vendidos } of conDeals) for (const deal of vendidos) {
    const ids = vendidosPorPrograma.get(pedido.programId) ?? new Set<string>();
    ids.add(deal.id);
    vendidosPorPrograma.set(pedido.programId, ids);
  }
  const lotes = [...vendidosPorPrograma].map(([programId, ids]) => ({ programId, dealIds: [...ids], vendidos: ids }));
  const [citasPorPedido, ubicacionesPorLote, dineroPorPedido, valorPorDeal] = await Promise.all([
    citasDeLosDeals(db, conDeals.map(({ pedido, dealsDelUniverso }) => ({ programId: pedido.programId, ids: dealsDelUniverso.map((d) => d.id) }))),
    ubicacionesDeEscaleraDeLotes(db, lotes),
    dineroDeConjuntosDeVentas(db, conDeals.map(({ vendidos }) => vendidos.map((d) => d.id))),
    valoresVendidosDeDeals(db, lotes.flatMap(({ dealIds }) => dealIds)),
  ]);
  const ubicacionesPorPrograma = new Map(lotes.map((lote, i) => [lote.programId, ubicacionesPorLote[i]]));
  return conDeals.map((armado, i) => {
    const { pedido: { programId, rango, hoy, ahora }, objetos, arbol, gasto, gastoEnCop, objetosPorMeta, propositoDe, coberturaGasto,
      ventasPrograma, cuentasMeta, ventasPorFecha, dealsDelUniverso, envioPorDeal, universo, diaVenta, vendidos } = armado;
    const citas = citasPorPedido[i];
    const dealPorId = new Map(dealsDelUniverso.map((d) => [d.id, d]));
    for (const cita of citas) envioPorDeal.get(cita.dealId!)?.citas.push({
      id: cita.id, fecha: cita.fechaAgenda ?? cita.fechaLlamada ?? cita.createdAt, resultado: cita.resultado,
      dealId: cita.dealId!, etapa: dealPorId.get(cita.dealId!)!.etapa,
    });
    const citasSinMarcar = citas.filter((cita) => citaSinResultado(cita, ahora)).length;
    // Un pedido sin vendidos no tiene lote ni nada que ubicar.
    const ubicaciones = ubicacionesPorPrograma.get(programId)!;
    const dinero = dineroPorPedido[i];
    for (const deal of vendidos) {
      const valor = valorPorDeal.get(deal.id);
      envioPorDeal.get(deal.id)!.venta = { dealId: deal.id, etapa: deal.etapa,
        dia: diaVenta.get(deal.id)!, valorVendidoUsd: valor ?? 0, sinValorVendido: valor == null,
        escalon: ubicaciones.porDeal.get(deal.id)!.escalon };
    }
    const origenesHistoricos = origenesPorPedido[i];
    const fechaOrigen = new Map(origenesHistoricos.map((f) => [f.dealId, f]));
    const diasCierre = ventasPrograma.flatMap((v) => {
      const origen = fechaOrigen.get(v.dealId);
      return origen?.envioId && origen.createdAt
        ? [diasHasta(diaDelEnvio({ fechaEnvio: origen.fechaEnvio, createdAt: origen.createdAt }), diaDeCalendario(v.dia))]
        : [];
    });
    const ventanaCierreDias = diasCierre.length >= 5 ? medianaDe(diasCierre) : null;
    const total = renglonBase("total", null, "Total Paid", null);
    const sinAnuncio = renglonBase("sin_anuncio", null, "Sin campaña de Meta", null);
    const campanas = new Map(objetos.filter((o) => o.nivel === "campana")
      .map((o) => [o.idMeta, renglonBase("campana", o.idMeta, o.nombre, null)]));
    const conjuntos = new Map(objetos.filter((o) => o.nivel === "conjunto")
      .map((o) => [o.idMeta, renglonBase("conjunto", o.idMeta, o.nombre, o.padreIdMeta)]));
    const anuncios = new Map(objetos.filter((o) => o.nivel === "anuncio")
      .map((o) => [o.idMeta, renglonBase("anuncio", o.idMeta, o.nombre, o.padreIdMeta)]));
    const anunciosSinIdentificar = new Map<string, RenglonRoas>();
    const cuentas = new Map(cuentasMeta.map((c) => [c.id, renglonBase("cuenta_meta", c.id, c.nombre, null)]));
    cuentas.set(SIN_CUENTA, renglonBase("cuenta_meta", SIN_CUENTA, NOMBRE_SIN_CUENTA, null));
    const propositos = new Map((Object.keys(GRUPOS_DE_PROPOSITO) as GrupoDeProposito[])
      .map((id) => [id, renglonBase("proposito", id, GRUPOS_DE_PROPOSITO[id], null)]));
    const claveDeCuenta = (e: FilaPorEnvioPauta) => e.cuentaId ?? SIN_CUENTA;
    for (const e of universo) {
      sumarEnvio(total, e, hoy);
      const cuenta = cuentas.get(claveDeCuenta(e));
      if (cuenta) sumarEnvio(cuenta, e, hoy);
      sumarEnvio(propositos.get(e.proposito)!, e, hoy);
      if (!e.campanaId) { sumarEnvio(sinAnuncio, e, hoy); continue; }
      const c = campanas.get(e.campanaId!) ?? renglonBase("campana", e.campanaId, e.campanaNombre!, null);
      sumarEnvio(c, e, hoy); campanas.set(e.campanaId, c);
      if (e.conjuntoId) {
        const s = conjuntos.get(e.conjuntoId) ?? renglonBase("conjunto", e.conjuntoId, e.conjuntoNombre!, e.campanaId);
        sumarEnvio(s, e, hoy); conjuntos.set(e.conjuntoId, s);
      }
      if (e.anuncioId) {
        const a = anuncios.get(e.anuncioId) ?? renglonBase("anuncio", e.anuncioId, e.anuncioNombre!, e.conjuntoId);
        sumarEnvio(a, e, hoy); anuncios.set(e.anuncioId, a);
      } else if (!corte) {
        const residual = anunciosSinIdentificar.get(e.campanaId)
          ?? renglonBase("anuncio_sin_identificar", e.campanaId, "Anuncio sin identificar", e.campanaId);
        sumarEnvio(residual, e, hoy); anunciosSinIdentificar.set(e.campanaId, residual);
      }
    }
    total.valorVendidoUsd = dinero.vendido;
    total.sinValorVendido = dinero.sinValorVendido;
    // El gasto convertido ya vive en el hecho (355): aquí solo se reparte por la jerarquía de Meta.
    total.gastoUsd = gasto.totalUsd;
    total.gastoCop = gastoEnCop.totalUsd;
    const repartir = (porAnuncio: Map<string, number>, campo: "gastoUsd" | "gastoCop") => {
      for (const [idMeta, monto] of porAnuncio) {
        if (corte) {
          let objeto = objetosPorMeta.get(idMeta);
          const visitados = new Set<string>();
          while (objeto && !visitados.has(objeto.idMeta)) {
            visitados.add(objeto.idMeta);
            const fila = (objeto.nivel === "campana" ? campanas : objeto.nivel === "conjunto" ? conjuntos : anuncios).get(objeto.idMeta);
            if (fila) fila[campo] = (fila[campo] ?? 0) + monto;
            objeto = objeto.padreIdMeta ? objetosPorMeta.get(objeto.padreIdMeta) : undefined;
          }
          continue;
        }
        const a = anuncios.get(idMeta); if (a) a[campo] = (a[campo] ?? 0) + monto;
        const arbolAnuncio = anuncioDelArbol(arbol, idMeta);
        if (arbolAnuncio) { const s = conjuntos.get(arbolAnuncio.conjuntoId); if (s) s[campo] = (s[campo] ?? 0) + monto;
          const c = campanas.get(arbolAnuncio.campanaId); if (c) c[campo] = (c[campo] ?? 0) + monto; }
      }
    };
    repartir(gasto.porAnuncio, "gastoUsd");
    repartir(gastoEnCop.porAnuncio, "gastoCop");
    // Por cuenta, la misma cuenta que resuelve el hecho de gasto (`cuentaDelGasto`); lo que no tiene cuenta va a SIN_CUENTA.
    for (const [porCuenta, campo] of [[gasto.porCuenta, "gastoUsd"], [gastoEnCop.porCuenta, "gastoCop"]] as const) {
      for (const [cuentaId, monto] of porCuenta) {
        const fila = cuentas.get(cuentaId ?? SIN_CUENTA); if (fila) fila[campo] = (fila[campo] ?? 0) + monto;
      }
    }
    // Por propósito, el de la campaña del anuncio; el gasto sin objeto de Meta (a mano) no tiene campaña. Un corte solo deja
    // gasto con objeto, así que ahí no hay gasto a mano que sumar.
    for (const [g, campo] of [[gasto, "gastoUsd"], [gastoEnCop, "gastoCop"]] as const) {
      const sumarGasto = (id: GrupoDeProposito, monto: number) => { const fila = propositos.get(id)!; fila[campo] = (fila[campo] ?? 0) + monto; };
      for (const [idMeta, monto] of g.porAnuncio) sumarGasto(propositoDe(idMeta), monto);
      if (!corte) for (const fila of g.filas) if (fila.idMetaAnuncio === null) sumarGasto("sin_campana", fila.montoUsd);
    }
    // El mismo universo agrupado por canal (par UTM): la otra vista de la tabla. El gasto por canal
    // no se puede repartir (Meta lo da por anuncio, no por par UTM), así que su ROAS no aplica: la
    // columna Gasto/ROAS de canal queda en 0/—, con la misma cobertura.
    const canalesMap = new Map<string, RenglonRoas>();
    for (const e of universo) {
      const fila = canalesMap.get(e.canalClave) ?? { ...renglonBase("canal", e.canalClave, e.canal, null), gastoUsd: null, gastoCop: null };
      sumarEnvio(fila, e, hoy); canalesMap.set(e.canalClave, fila);
    }
    const porCampana = Map.groupBy(universo, (e) => e.campanaId);
    const gruposDeRenglones: ReadonlyArray<[Map<string, RenglonRoas>, Map<string | null, FilaPorEnvioPauta[]>]> = [
      [cuentas, Map.groupBy(universo, claveDeCuenta)],
      [propositos, Map.groupBy(universo, (e) => e.proposito)],
      [campanas, porCampana],
      [conjuntos, Map.groupBy(universo, (e) => e.conjuntoId)],
      [anuncios, Map.groupBy(universo, (e) => e.anuncioId)],
      [anunciosSinIdentificar, Map.groupBy(universo.filter((e) => e.anuncioId === null), (e) => e.campanaId)],
      [canalesMap, Map.groupBy(universo, (e) => e.canalClave)],
    ];
    // La campaña, sus conjuntos y sus anuncios dicen lo mismo que su grupo: el retorno de un lanzamiento no es 0 en una fila y «—» en otra.
    const esLanzamiento = (r: RenglonRoas) => (r.nivel === "proposito" ? r.id : propositoDe(r.id)) === "lanzamiento";
    calcularRoas(total, universo, coberturaGasto, ahora);
    calcularRoas(sinAnuncio, porCampana.get(null) ?? [], coberturaGasto, ahora);
    for (const [renglones, enviosPorId] of gruposDeRenglones) {
      for (const fila of renglones.values()) calcularRoas(fila, enviosPorId.get(fila.id) ?? [], coberturaGasto, ahora, esLanzamiento(fila));
    }
    // Con gasto en cualquiera de las dos monedas: sin TRM del día, el USD queda en 0 aunque haya inversión en pesos (416).
    const visible = (r: RenglonRoas) => r.registros > 0 || r.agendas > 0 || r.ventas > 0 || (r.gastoUsd ?? 0) > 0 || (r.gastoCop ?? 0) > 0;
    const registros = universo.filter((e) => e.cuentaComoRegistro);
    const cobertura = {
      anuncio: registros.filter((e) => e.anuncioId !== null).length,
      soloCampanaOConjunto: registros.filter((e) => e.campanaId !== null && e.anuncioId === null).length,
      sinCampana: registros.filter((e) => e.campanaId === null).length,
    };
    // Reconciliación con Hub/Comercial: las ventas del periodo por su fecha, menos las que el ROAS
    // atribuye por cohorte y además caen en el periodo por su fecha. La diferencia son ventas sin
    // envío de pauta de origen, o de registros de otro periodo. Nunca se esconde (ADR 0115 N3).
    const ventasDelPeriodoPorFecha = new Set(ventasPorFecha.map((v) => v.dealId));
    const atribuidasEnPeriodo = universo.filter((e) => e.venta && ventasDelPeriodoPorFecha.has(e.venta.dealId)).length;
    const reconciliacion = {
      ventasDelPeriodoPorFecha: ventasDelPeriodoPorFecha.size,
      atribuidasPorCohorteEnPeriodo: atribuidasEnPeriodo,
      sinEnvioDePautaODeOtroPeriodo: Math.max(0, ventasDelPeriodoPorFecha.size - atribuidasEnPeriodo),
      deLaCohorteVendidasDespuesDelPeriodo: total.ventas - atribuidasEnPeriodo,
    };
    // Las citas de la cohorte todavía por ocurrir (agendadas, su hora aún no llega, de deals abiertos sin venta):
    // el ROAS puede subir cuando se resuelvan (AJUSTE 3-nov). No es un no show ni un dato que falta.
    const agendasPendientes = pendientesDe(universo, ahora);
    const cuentasVisibles = [...cuentas.values()].filter(visible)
      .sort((a, b) => Number(a.id === SIN_CUENTA) - Number(b.id === SIN_CUENTA) || (b.gastoCop ?? 0) - (a.gastoCop ?? 0));
    return { envios: universo, total, cuentas: cuentasVisibles, propositos: [...propositos.values()].filter(visible), campanas: [...campanas.values()].filter(visible),
      conjuntos: [...conjuntos.values()].filter(visible), anuncios: [...anuncios.values()].filter(visible),
      anunciosSinIdentificar: [...anunciosSinIdentificar.values()].filter(visible), sinAnuncio,
      canales: [...canalesMap.values()].filter(visible), cobertura, reconciliacion, agendasPendientes, citasSinMarcar,
      ventanaCierreDias, ventasParaMadurez: diasCierre.length,
      trmEtiqueta: gasto.trmEtiqueta, diasSinTrm: gasto.diasSinTrm, coberturaGasto, rango };
  });
}


export function filtrarEnviosDePauta(envios: readonly FilaPorEnvioPauta[], nivel: NivelPauta, id?: string) {
  if (nivel === "total") return [...envios];
  if (nivel === "sin_anuncio") return envios.filter((e) => e.campanaId === null);
  if (!id) return [];
  if (nivel === "anuncio_sin_identificar") return envios.filter((e) => e.campanaId === id && e.anuncioId === null);
  if (nivel === "canal") return envios.filter((e) => e.canalClave === id);
  if (nivel === "proposito") return envios.filter((e) => e.proposito === id);
  if (nivel === "cuenta_meta") return envios.filter((e) => (e.cuentaId ?? SIN_CUENTA) === id);
  return envios.filter((e) => nivel === "campana" ? e.campanaId === id : nivel === "conjunto" ? e.conjuntoId === id : e.anuncioId === id);
}

/** Los renglones de un nivel de la jerarquía, o `null` en los que son uno solo (total y sin anuncio). */
export function renglonesRoasDeVista(vista: VistaRoasDePauta, nivel: NivelPauta): RenglonRoas[] | null {
  switch (nivel) {
    case "total":
    case "sin_anuncio": return null;
    case "cuenta_meta": return vista.cuentas;
    case "proposito": return vista.propositos;
    case "campana": return vista.campanas;
    case "conjunto": return vista.conjuntos;
    case "anuncio": return vista.anuncios;
    case "anuncio_sin_identificar": return vista.anunciosSinIdentificar;
    case "canal": return vista.canales;
    default: { const exhaustivo: never = nivel; return exhaustivo; }
  }
}

/** Resuelve exactamente una fila de la jerarquía visible de ROAS. */
export function renglonRoasDeVista(vista: VistaRoasDePauta, nivel: NivelPauta, id?: string): RenglonRoas | null {
  if (nivel === "total") return id === undefined ? vista.total : null;
  if (nivel === "sin_anuncio") return id === undefined ? vista.sinAnuncio : null;
  return renglonesRoasDeVista(vista, nivel)?.find((fila) => fila.id === id) ?? null;
}
