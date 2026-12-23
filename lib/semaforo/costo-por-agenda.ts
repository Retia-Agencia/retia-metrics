import type { CortePauta } from "@/lib/queries/atribucion-de-pauta";
import { and, asc, desc, eq, gte, isNotNull, lte, or } from "drizzle-orm";
import { unionAll } from "drizzle-orm/pg-core";
import { razon, type RazonConCobertura } from "@/lib/cobertura";
import { fotosPauta, gastoPauta, pautaObjetos } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorElemento } from "@/lib/db/por-solicitud";
import { diaHabilAnterior } from "@/lib/dias-habiles";
import { hoyEnBogota } from "@/lib/format";
import { coberturaDeGastoDeRangos, diaCubierto, motivoDeGasto, type PedidoDeGasto } from "@/lib/pauta/cobertura-de-gasto";
import { convertirGasto } from "@/lib/pauta/convertir-gasto";
import { agendasDePauta, agendasDelCorte } from "@/lib/queries/hechos/agenda";
import { sumarDias } from "@/lib/dias-habiles";
import { tasasDelRango, tasasDeRangos } from "@/lib/trm/consultar";
import { codigoCortoDeCampana, idsDeCampanas, type PropositoCampana } from "@/lib/pauta/proposito";
import { EVENTO_AGENDA_META } from "@/lib/pauta/meta-api";
import { objetosDePautaDeProgramas } from "@/lib/pauta/objetos-del-programa";
import { rangoUnionPorPrograma } from "@/lib/rangos";
import type { FiltroDeCohorte } from "@/lib/queries/deal-en-ciclo";

export interface NotaSemaforo {
  tipo: "problema" | "info";
  texto: string;
}

export interface CampanaSemaforo {
  codigo: string | null;
  nombre: string;
  activa: boolean;
  gasto: number;
  agendasMeta: number | null;
  costo: number | null;
  registrosMeta: number | null;
  costoPorRegistro: number | null;
  proposito: PropositoCampana | null;
}

/**
 * El costo por agenda según Meta de una cuenta (416): la misma cuenta que resuelve el hecho de gasto (`cuentaDelGasto`,
 * el objeto de pauta del gasto). `cuentaId` nulo = gasto cargado a mano, sin cuenta. Las cuentas suman `gasto`,
 * `gastoTotal` y `agendasMeta` del total; el costo de cada una es su gasto entre sus agendas, nunca se suma.
 */
export interface CostoDeCuenta {
  cuentaId: string | null;
  gasto: number;
  gastoTotal: number;
  agendasMeta: number | null;
  costoCobertura: RazonConCobertura;
}

export interface CostoPorAgenda {
  gasto: number;
  agendasMeta: number | null;
  agendasCrm: number;
  costo: number | null;
  costoCobertura: RazonConCobertura;
  /** Las de agenda y las sin clasificar (`proposito` nulo): estas se listan para preguntar, pero no suman a `gasto` ni a `agendasMeta`. */
  campanas: CampanaSemaforo[];
  lanzamiento: {
    gasto: number;
    registrosMeta: number | null;
    costoPorRegistro: number | null;
    campanas: CampanaSemaforo[];
  };
  gastoTotal: number;
  porCuenta: CostoDeCuenta[];
  notas: NotaSemaforo[];
}

type FilaDeGasto = {
  dia: string;
  monto: string;
  moneda: string;
  agendasMeta: number | null;
  registrosMeta: number | null;
  campanaId: string | null;
  campanaIdMeta: string | null;
  campanaNombre: string | null;
  campanaEstado: string | null;
  proposito: PropositoCampana | null;
  /** La cuenta del objeto de pauta del gasto (`pauta_objetos.cuenta_id`); nulo en el gasto cargado a mano. */
  cuentaId: string | null;
};

type SumaDeCuenta = { gasto: number; gastoTotal: number; agendasMeta: number; tieneAgendasMeta: boolean };

/**
 * Suma en COP con la TRM ya leída (438). Solo usa `porDia` de cada día de sus filas: la tasa de un día no depende del
 * rango con que se leyó (es la primera publicación por `vigente_desde` que lo cubre), así que da lo mismo la del rango
 * del pedido que la del primer al último día de las filas.
 */
function sumarEnCop(porDia: ReadonlyMap<string, number>, filas: FilaDeGasto[], idsCampanas: readonly string[]): {
  gasto: number;
  gastoTotal: number;
  agendasMeta: number | null;
  campanas: Array<{
    id: string;
    nombre: string;
    activa: boolean;
    gasto: number;
    agendasMeta: number | null;
    registrosMeta: number | null;
    codigo: string | null;
    proposito: PropositoCampana | null;
  }>;
  lanzamiento: { gasto: number; registrosMeta: number | null; campanas: Array<{
    id: string;
    nombre: string;
    activa: boolean;
    gasto: number;
    agendasMeta: number | null;
    registrosMeta: number | null;
    codigo: string | null;
    proposito: PropositoCampana | null;
  }> };
  notas: NotaSemaforo[];
  porCuenta: Map<string | null, SumaDeCuenta>;
} {
  let gasto = 0;
  let gastoTotal = 0;
  let gastoLanzamiento = 0;
  let agendasMeta = 0;
  let tieneAgendasMeta = false;
  let registrosMetaLanzamiento = 0;
  let tieneRegistrosMetaLanzamiento = false;
  const sinTrm = new Map<string, number>();
  const convertidos = convertirGasto(filas, porDia, "COP");
  const campanas = new Map<string, {
    idMeta: string;
    nombre: string;
    activa: boolean;
    proposito: PropositoCampana | null;
    gasto: number;
    agendasMeta: number;
    tieneAgendasMeta: boolean;
    registrosMeta: number;
    tieneRegistrosMeta: boolean;
  }>();
  const porCuenta = new Map<string | null, SumaDeCuenta>();

  for (const [i, fila] of filas.entries()) {
    const esLanzamiento = fila.proposito === "lanzamiento";
    const esOtro = fila.proposito === "otro";
    // Una campaña sin clasificar no es de agenda hasta que alguien responda; el gasto manual, que no tiene campaña, sí.
    const esAgenda = fila.proposito === "agenda" || fila.campanaId === null;
    const claveCampana = fila.campanaId ?? "sin-campana";
    const campana = campanas.get(claveCampana) ?? {
      idMeta: fila.campanaIdMeta ?? "",
      nombre: fila.campanaNombre ?? "Sin campaña",
      activa: fila.campanaId === null || fila.campanaEstado === "ACTIVE",
      proposito: fila.campanaId ? fila.proposito : "agenda",
      gasto: 0,
      agendasMeta: 0,
      tieneAgendasMeta: false,
      registrosMeta: 0,
      tieneRegistrosMeta: false,
    };
    const convertido = convertidos.montos[i];
    const montoCop = convertido ?? 0;
    if (convertido === null) sinTrm.set(fila.dia, (sinTrm.get(fila.dia) ?? 0) + 1);
    gastoTotal += montoCop;
    if (esLanzamiento) gastoLanzamiento += montoCop;
    else if (esAgenda) gasto += montoCop;
    const cuenta = porCuenta.get(fila.cuentaId) ?? { gasto: 0, gastoTotal: 0, agendasMeta: 0, tieneAgendasMeta: false };
    cuenta.gastoTotal += montoCop;
    if (esAgenda) cuenta.gasto += montoCop;
    if (esAgenda && fila.agendasMeta !== null) {
      cuenta.agendasMeta += fila.agendasMeta;
      cuenta.tieneAgendasMeta = true;
    }
    porCuenta.set(fila.cuentaId, cuenta);
    campana.gasto += montoCop;
    if (esAgenda && fila.agendasMeta !== null) {
      agendasMeta += fila.agendasMeta;
      tieneAgendasMeta = true;
    }
    if (!esOtro && fila.agendasMeta !== null) {
      campana.agendasMeta += fila.agendasMeta;
      campana.tieneAgendasMeta = true;
    }
    if (!esOtro && fila.registrosMeta !== null) {
      campana.registrosMeta += fila.registrosMeta;
      campana.tieneRegistrosMeta = true;
      if (esLanzamiento) {
        registrosMetaLanzamiento += fila.registrosMeta;
        tieneRegistrosMetaLanzamiento = true;
      }
    }
    campanas.set(claveCampana, campana);
  }

  const notas: NotaSemaforo[] = [];
  for (const [dia, cantidad] of sinTrm) {
    notas.push({
      tipo: "problema",
      texto: `Sin TRM del ${dia}: ${cantidad} filas en USD no se sumaron.`,
    });
  }
  const todas = [...campanas].map(([id, campana]) => ({
    id,
    nombre: campana.nombre,
    activa: campana.activa,
    gasto: campana.gasto,
    agendasMeta: campana.tieneAgendasMeta ? campana.agendasMeta : null,
    registrosMeta: campana.tieneRegistrosMeta ? campana.registrosMeta : null,
    codigo: campana.idMeta ? codigoCortoDeCampana(campana.idMeta, idsCampanas) : null,
    proposito: campana.proposito,
  }));
  return {
    gasto, gastoTotal,
    agendasMeta: tieneAgendasMeta ? agendasMeta : null,
    campanas: todas.filter((campana) => campana.proposito !== "lanzamiento" && campana.proposito !== "otro"),
    lanzamiento: {
      gasto: gastoLanzamiento,
      registrosMeta: tieneRegistrosMetaLanzamiento ? registrosMetaLanzamiento : null,
      campanas: todas.filter((campana) => campana.proposito === "lanzamiento"),
    },
    notas,
    porCuenta,
  };
}

function totalDeAgendas(filas: Array<{ agendas: number }>): number {
  return filas.reduce((total, fila) => total + fila.agendas, 0);
}

/**
 * Meta omite la conversión de agenda cuando cuenta 0. El programa mide agendas si ya reportó alguna
 * vez ese dato o si un conjunto del árbol optimiza para el evento de agenda configurado en Meta.
 */
async function programaMideAgendasMeta(db: Db, programId: string): Promise<boolean> {
  return (await programasMidenAgendasMeta(db, [programId]))[0];
}

/**
 * Lo mismo para VARIOS programas en una consulta (438), cada uno recordado con la clave de `programaMideAgendasMeta`.
 * La pregunta de cada programa sigue con su `limit 1` (unidas con `union all`): no recorre todo su gasto. El árbol de
 * los que no tienen fila sale de una lectura para todos.
 */
async function programasMidenAgendasMeta(db: Db, programIds: readonly string[]): Promise<boolean[]> {
  return unaVezPorElemento(db, programIds, (programId) => claveDe("programaMideAgendasMeta", programId), async (faltantes) => {
    const reportoAgendas = (programId: string) => db.select({ programId: gastoPauta.programId }).from(gastoPauta).where(and(
      eq(gastoPauta.programId, programId),
      eq(gastoPauta.origen, "meta_api"),
      isNotNull(gastoPauta.agendasMeta),
    )).limit(1);
    const [primera, segunda, ...resto] = faltantes.map(reportoAgendas);
    const filas = faltantes.length === 1 ? await primera : await unionAll(primera, segunda, ...resto);
    const conFila = new Set(filas.map((fila) => fila.programId));
    const arboles = await objetosDePautaDeProgramas(db, faltantes.filter((programId) => !conFila.has(programId)));
    return faltantes.map((programId) => conFila.has(programId) || arboles.get(programId)!.some((objeto) =>
      objeto.nivel === "conjunto" && objeto.eventoOptimizacion === EVENTO_AGENDA_META));
  });
}

function completar(
  gasto: number,
  agendasCrm: number,
  agendasMetaLeidas: number | null,
  notas: NotaSemaforo[],
  mideAgendasMeta: boolean,
  campanasLeidas: Awaited<ReturnType<typeof sumarEnCop>>["campanas"],
  lanzamientoLeido: Awaited<ReturnType<typeof sumarEnCop>>["lanzamiento"],
  gastoTotal: number,
  cobertura: { base: number; faltan: number; motivo: string | null; calculable: boolean },
  cuentasLeidas: Map<string | null, SumaDeCuenta>,
): CostoPorAgenda {
  const agendasMeta = agendasMetaLeidas === null && mideAgendasMeta ? 0 : agendasMetaLeidas;
  const costoCobertura = razon(gasto, agendasMeta ?? 0, cobertura);
  return {
    gasto,
    agendasMeta,
    agendasCrm,
    costo: costoCobertura.valor,
    costoCobertura,
    campanas: campanasLeidas
      .map((campana) => {
        const agendas = campana.agendasMeta === null && mideAgendasMeta ? 0 : campana.agendasMeta;
        return {
          codigo: campana.codigo,
          nombre: campana.nombre,
          activa: campana.activa,
          gasto: campana.gasto,
          agendasMeta: agendas,
          costo: agendas !== null && agendas > 0 ? campana.gasto / agendas : null,
          registrosMeta: campana.registrosMeta,
          costoPorRegistro: campana.registrosMeta !== null && campana.registrosMeta > 0
            ? campana.gasto / campana.registrosMeta
            : null,
          proposito: campana.proposito,
        };
      })
      .filter((campana) => campana.gasto > 0)
      .sort((a, b) => b.gasto - a.gasto),
    lanzamiento: {
      gasto: lanzamientoLeido.gasto,
      registrosMeta: lanzamientoLeido.registrosMeta,
      costoPorRegistro: lanzamientoLeido.registrosMeta !== null && lanzamientoLeido.registrosMeta > 0
        ? lanzamientoLeido.gasto / lanzamientoLeido.registrosMeta
        : null,
      // Campo por campo, como las de agenda: el `id` interno no sale (el contrato del semáforo es estricto).
      campanas: lanzamientoLeido.campanas.map((campana) => ({
        codigo: campana.codigo,
        nombre: campana.nombre,
        activa: campana.activa,
        gasto: campana.gasto,
        agendasMeta: campana.agendasMeta,
        costo: null,
        registrosMeta: campana.registrosMeta,
        costoPorRegistro: campana.registrosMeta !== null && campana.registrosMeta > 0
          ? campana.gasto / campana.registrosMeta
          : null,
        proposito: campana.proposito,
      })).filter((campana) => campana.gasto > 0).sort((a, b) => b.gasto - a.gasto),
    },
    gastoTotal,
    porCuenta: [...cuentasLeidas].map(([cuentaId, c]) => {
      const agendas = !c.tieneAgendasMeta ? (mideAgendasMeta ? 0 : null) : c.agendasMeta;
      return { cuentaId, gasto: c.gasto, gastoTotal: c.gastoTotal, agendasMeta: agendas, costoCobertura: razon(c.gasto, agendas ?? 0, cobertura) };
    }),
    notas,
  };
}

async function costoDesdeFotos(
  db: Db,
  args: { programId: string; dia: string; hasta: Date; corte?: CortePauta | null },
): Promise<CostoPorAgenda> {
  const fotos = await db.selectDistinctOn([fotosPauta.campanaId], {
    dia: fotosPauta.fecha,
    monto: fotosPauta.gasto,
    moneda: fotosPauta.moneda,
    agendasMeta: fotosPauta.agendasMeta,
    registrosMeta: fotosPauta.registrosMeta,
    campanaId: fotosPauta.campanaId,
    campanaIdMeta: pautaObjetos.idMeta,
    campanaNombre: pautaObjetos.nombre,
    campanaEstado: pautaObjetos.estado,
    proposito: pautaObjetos.proposito,
    cuentaId: pautaObjetos.cuentaId,
  }).from(fotosPauta).where(and(
    eq(fotosPauta.programId, args.programId),
    eq(fotosPauta.fecha, args.dia),
    lte(fotosPauta.tomadaEn, args.hasta),
  )).innerJoin(pautaObjetos, eq(fotosPauta.campanaId, pautaObjetos.id))
    .orderBy(asc(fotosPauta.campanaId), desc(fotosPauta.tomadaEn));
  const [idsCampanas, agendasCrm, mide] = await Promise.all([
    idsDeCampanas(db),
    args.corte ? agendasDelCorte(db, { programId: args.programId, desde: args.dia, hasta: args.dia, creadaHasta: args.hasta, corte: args.corte }) : agendasDePauta(db, {
      programId: args.programId,
      rango: { desde: args.dia, hasta: args.dia },
      creadaHasta: args.hasta,
    }).then(totalDeAgendas),
    programaMideAgendasMeta(db, args.programId),
  ]);
  const filas = args.corte ? fotos.filter((f) => args.corte!.nivel === "cuenta_meta"
    ? f.cuentaId === args.corte!.id : f.campanaIdMeta === args.corte!.id) : fotos;
  const suma = sumarEnCop(await tasasDeLasFilas(db, filas), filas, idsCampanas);
  return completar(suma.gasto, agendasCrm, suma.agendasMeta, suma.notas, mide, suma.campanas, suma.lanzamiento, suma.gastoTotal,
    { base: 1, faltan: 0, motivo: null, calculable: true }, suma.porCuenta);
}

/** La TRM del primer al último día de unas filas; sin filas no lee. Es la lectura de siempre del día en curso. */
async function tasasDeLasFilas(db: Db, filas: readonly { dia: string }[]): Promise<ReadonlyMap<string, number>> {
  const desde = filas.reduce<string | null>((menor, fila) => menor === null || fila.dia < menor ? fila.dia : menor, null);
  const hasta = filas.reduce<string | null>((mayor, fila) => mayor === null || fila.dia > mayor ? fila.dia : mayor, null);
  return desde === null || hasta === null ? new Map<string, number>() : (await tasasDelRango(db, desde, hasta)).porDia;
}

export async function costoPorAgenda(
  db: Db,
  args: { programId: string; dia: string; hasta?: Date; corte?: CortePauta | null },
): Promise<CostoPorAgenda> {
  if (args.hasta || args.dia === hoyEnBogota()) {
    return costoDesdeFotos(db, {
      programId: args.programId,
      dia: args.dia,
      hasta: args.hasta ?? new Date(),
      corte: args.corte,
    });
  }
  return costoPorAgendaDeVentana(db, {
    programId: args.programId,
    desde: args.dia,
    hasta: args.dia,
    corte: args.corte,
  });
}

/** Un pedido de costo por agenda: un programa y una ventana, los argumentos de siempre de `costoPorAgendaDeVentana`. */
export interface PedidoDeCostoPorAgenda {
  programId: string; desde: string; hasta: string; cohorteId?: FiltroDeCohorte; corte?: CortePauta | null;
  /** Las agendas ya contadas por quien pinta la celda (tabla de Pauta): con ellas no se vuelven a leer (503c). */
  agendasCrm?: number;
}

export async function costoPorAgendaDeVentana(db: Db, args: PedidoDeCostoPorAgenda): Promise<CostoPorAgenda> {
  // El caso de uno lee sus agendas a la par del resto cuando no se las dan: una consulta, como siempre.
  return (await costosDeVentanas(db, [args], agendasDelPedido(db, args).then((agendas) => [agendas])))[0];
}

/**
 * El costo por agenda de VARIOS pedidos (programas y ventanas) con lecturas que no crecen con ellos (438): gasto,
 * árbol, ids de campaña, si cada programa mide agendas, cobertura y TRM se leen una vez para todos, y cada pedido se
 * arma igual que leído solo. Cada lectura queda en la memoria con la clave de su versión de uno. Nada de un programa
 * entra al costo de otro (ADR 0043): cada pedido toma solo las filas de su programa y su ventana.
 */
export async function costoPorAgendaDeVentanas(
  db: Db,
  pedidos: ReadonlyArray<PedidoDeCostoPorAgenda & { agendasCrm: number }>,
): Promise<CostoPorAgenda[]> {
  // Las agendas las trae quien pinta las celdas: leerlas aquí sería una consulta por pedido («Consultar por conjunto»).
  return costosDeVentanas(db, pedidos, Promise.resolve(pedidos.map((pedido) => pedido.agendasCrm)));
}

async function costosDeVentanas(
  db: Db,
  pedidos: readonly PedidoDeCostoPorAgenda[],
  agendasDeLosPedidos: Promise<number[]>,
): Promise<CostoPorAgenda[]> {
  if (pedidos.length === 0) return [];
  const pedidosDeGasto = pedidos.map(({ programId, desde, hasta }) => ({ programId, rango: { desde, hasta } }));
  const programIds = [...new Set(pedidos.map((pedido) => pedido.programId))];
  const [gastos, objetosPorPrograma, idsCampanas, miden, coberturas, agendas] = await Promise.all([
    gastoParaCostoPorAgendaDeRangos(db, pedidosDeGasto),
    objetosDePautaDeProgramas(db, programIds),
    idsDeCampanas(db),
    programasMidenAgendasMeta(db, programIds),
    coberturaDeGastoDeRangos(db, pedidosDeGasto),
    agendasDeLosPedidos,
  ]);
  const midePorPrograma = new Map(programIds.map((programId, i) => [programId, miden[i]]));
  const filasDeSuma = pedidos.map((args, i) => {
    const filas = gastos[i];
    const objetos = objetosPorPrograma.get(args.programId)!;
    const objetosPorId = new Map(objetos.map((objeto) => [objeto.id, objeto]));
    const objetosPorIdMeta = new Map(objetos.map((objeto) => [objeto.idMeta, objeto]));
    const filasConCampana: FilaDeGasto[] = filas.map((fila) => {
      const anuncio = fila.pautaObjetoId ? objetosPorId.get(fila.pautaObjetoId) : undefined;
      const conjunto = args.corte && anuncio?.nivel === "conjunto" ? anuncio : anuncio?.nivel === "anuncio" && anuncio.padreIdMeta
        ? objetosPorIdMeta.get(anuncio.padreIdMeta)
        : undefined;
      const campana = args.corte && anuncio?.nivel === "campana" ? anuncio : conjunto?.nivel === "conjunto" && conjunto.padreIdMeta
        ? objetosPorIdMeta.get(conjunto.padreIdMeta)
        : undefined;
      return {
        ...fila,
        campanaId: campana?.nivel === "campana" ? campana.id : null,
        campanaIdMeta: campana?.nivel === "campana" ? campana.idMeta : null,
        campanaNombre: campana?.nivel === "campana" ? campana.nombre : null,
        campanaEstado: campana?.nivel === "campana" ? campana.estado : null,
        proposito: campana?.nivel === "campana" ? campana.proposito : null,
        // La cuenta del objeto del gasto, igual que `cuentaDelGasto` del hecho de gasto (416).
        cuentaId: anuncio?.cuentaId ?? null,
      };
    });
    return args.corte ? filasConCampana.filter((f) => args.corte!.nivel === "cuenta_meta"
      ? f.cuentaId === args.corte!.id : f.campanaIdMeta === args.corte!.id) : filasConCampana;
  });
  // La TRM de todos los pedidos con filas en una lectura, con el rango de cada pedido (cubre todos sus días). Un pedido
  // sin filas no la lee, como antes.
  const conFilas = pedidos.flatMap((_, i) => filasDeSuma[i].length > 0 ? [i] : []);
  const tasas = await tasasDeRangos(db, conFilas.map((i) => ({ desde: pedidos[i].desde, hasta: pedidos[i].hasta })));
  const tasasPorPedido = new Map(conFilas.map((i, j) => [i, tasas[j].porDia]));
  return pedidos.map((args, i) => {
    const coberturaGasto = coberturas[i];
    const suma = sumarEnCop(tasasPorPedido.get(i) ?? new Map<string, number>(), filasDeSuma[i], idsCampanas);
    let base = 0;
    let faltan = 0;
    for (let dia = args.desde; dia <= args.hasta; dia = sumarDias(dia, 1)) {
      if (diaCubierto(dia, coberturaGasto)) base++;
      else faltan++;
    }
    return completar(suma.gasto, agendas[i], suma.agendasMeta, suma.notas, midePorPrograma.get(args.programId)!, suma.campanas, suma.lanzamiento, suma.gastoTotal,
      { base, faltan, motivo: faltan > 0 ? motivoDeGasto(coberturaGasto) : null, calculable: faltan === 0 }, suma.porCuenta);
  });
}

/**
 * Las agendas del CRM del caso de uno (`costoPorAgendaDeVentana`): las que trae quien pinta la celda o, sin ellas, las
 * del corte o las de Pauta del programa. El conjunto no pasa por aquí: sus pedidos ya traen las suyas.
 */
async function agendasDelPedido(db: Db, args: PedidoDeCostoPorAgenda): Promise<number> {
  if (args.agendasCrm !== undefined) return args.agendasCrm;
  if (args.corte) return agendasDelCorte(db, { ...args, corte: args.corte });
  return agendasDePauta(db, {
    programId: args.programId,
    rango: { desde: args.desde, hasta: args.hasta },
    cohorteId: args.cohorteId,
  }).then(totalDeAgendas);
}

type GastoParaCosto = {
  dia: string; monto: string; moneda: string; agendasMeta: number | null; registrosMeta: number | null; pautaObjetoId: string | null;
};

/**
 * El gasto paid de VARIOS pedidos en una lectura (438): cada programa con la unión de sus ventanas, y cada pedido
 * recordado con la clave de siempre (`gastoParaCostoPorAgenda:programa:desde:hasta`).
 */
async function gastoParaCostoPorAgendaDeRangos(db: Db, pedidos: readonly PedidoDeGasto[]): Promise<GastoParaCosto[][]> {
  return unaVezPorElemento(db, pedidos, (pedido) => claveDe("gastoParaCostoPorAgenda", pedido.programId, pedido.rango.desde, pedido.rango.hasta), async (porLeer) => {
    const filas = await db.select({
      programId: gastoPauta.programId,
      dia: gastoPauta.fecha,
      monto: gastoPauta.monto,
      moneda: gastoPauta.moneda,
      agendasMeta: gastoPauta.agendasMeta,
      registrosMeta: gastoPauta.registrosMeta,
      pautaObjetoId: gastoPauta.pautaObjetoId,
    }).from(gastoPauta).where(and(
      or(...rangoUnionPorPrograma(porLeer).map(({ programId, rango }) =>
        and(eq(gastoPauta.programId, programId), gte(gastoPauta.fecha, rango.desde), lte(gastoPauta.fecha, rango.hasta)))),
      or(
        eq(gastoPauta.origen, "meta_api"),
        and(eq(gastoPauta.origen, "manual"), eq(gastoPauta.area, "paid")),
      ),
    // Un orden fijo: la suma en coma flotante da lo mismo leída por conjunto o sola, sin depender del orden físico.
    )).orderBy(asc(gastoPauta.fecha), asc(gastoPauta.id));
    // El mismo predicado de cada pedido, en memoria: su programa y `desde <= dia <= hasta` (el gte/lte de siempre).
    return porLeer.map(({ programId, rango }) => filas
      .filter((fila) => fila.programId === programId && rango.desde <= fila.dia && fila.dia <= rango.hasta)
      .map(({ dia, monto, moneda, agendasMeta, registrosMeta, pautaObjetoId }): GastoParaCosto =>
        ({ dia, monto, moneda, agendasMeta, registrosMeta, pautaObjetoId })));
  });
}

/**
 * El costo por agenda de los últimos `dias` días hábiles cerrados (sin hoy): el "valor de hoy" que la
 * plantilla de objetivos (264) pone al lado del umbral. La ventana va de calendario entre el primero y
 * el último, así que un fin de semana en medio también suma su gasto y sus agendas.
 */
export async function costoPorAgendaDeLosUltimosHabiles(
  db: Db,
  args: { programId: string; hoy: string; dias: number },
): Promise<CostoPorAgenda> {
  const hasta = diaHabilAnterior(args.hoy);
  let desde = hasta;
  for (let i = 1; i < args.dias; i++) desde = diaHabilAnterior(desde);
  return costoPorAgendaDeVentana(db, { programId: args.programId, desde, hasta });
}
