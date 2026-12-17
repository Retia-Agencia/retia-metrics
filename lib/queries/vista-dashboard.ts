import { db as dbDeLaApp } from "@/lib/db";
import type { Db } from "@/lib/db/tipos";
import { claveHistorica } from "@/lib/closers/identidad";
import { comparacionesDe, parsearPeriodoUrl, resolverPeriodo, type EntradaDePeriodo, type PeriodoResuelto } from "@/lib/periodo";
import {
  armarContextoDelFiltro,
  cohortesDelHubDeProgramas,
  elegirCohorteDelHub,
  iniciosDeLaVidaDeProgramas,
  type CohorteDelHub,
  type ContextoDelFiltro,
  type OpcionDeCohorte,
} from "@/lib/queries/cohorte-del-hub";
import { cohortesActivasDeProgramas, type Cohorte } from "@/lib/queries/cohortes";
import { ventasYCuposDePedidos, type PedidoDeVentasOCupos } from "@/lib/queries/ventas-de-la-cohorte";
import { filtroDeCohortes, type FiltroDeCohorte } from "@/lib/queries/deal-en-ciclo";
import {
  armarVistaDeCohorte,
  cajaRecaudada,
  closersConCuenta,
  dineroDelRango,
  dineroYSkusDelRango,
  contarCortesias,
  embudoDelRango,
  embudoPorCloser,
  leadsDelRango,
  sinResultadoDelRango,
  ventasDelRangoConValor,
  ventasPorCohorte,
  type CajaPorMoneda,
  type EmbudoDelRango,
  type LeadsDelRango,
  type OpcionDeCloser,
  type Rango,
  type DesgloseDeSkuVendido,
  type VistaDeCohorte,
} from "@/lib/queries/dashboard";
import { comisionesDeDeals, comisionesPorCloser } from "@/lib/queries/comision";
import { showsSinGrain } from "@/lib/queries/sin-grain";
import { banderasDelPulso, type BanderasDelPulso } from "@/lib/queries/banderas-del-pulso";
import { descuentosDeDeals } from "@/lib/queries/saldo";
import type { DineroDeVentas } from "@/lib/queries/dinero-de-ventas";
import { leerMetasDelMes, type MetasDelMes } from "@/lib/queries/metas";
import { embudoPorEtapas, type ResultadoEmbudoEtapas } from "@/lib/queries/embudo-etapas";
import type { FiltrosDeSku } from "@/lib/queries/filtros-de-sku";

/**
 * Arma de una sola vez todo lo que pinta `/p/[programa]/dashboard` (tickets 005 y 097).
 *
 * Existe para que la pagina no tenga que saber en que orden se preguntan las cosas ni
 * que consulta lleva closer y cual no. Dos reglas viven aca y en ningun otro lado:
 *
 *  - **El closer elegido acota todo menos el comparativo.** El comparativo entre
 *    closers es un comparativo completo (ADR 0023), asi que nunca se
 *    filtra; su tipo ni siquiera lo admite.
 *  - **La cohorte se pregunta ANTES de resolver el rango**, porque "Desde el inicio"
 *    arranca en lo primero que pasó en la cohorte elegida (377) y la comparación por
 *    cohorte sale de la ventana de venta de la anterior a ella (ADR 0022).
 *  - **El filtro de cohorte es de la consulta** (377, G-1): con `filtroDeCohorte` los
 *    hechos se acotan por `dealEnCiclo` (ADR 0147) en SQL; sin él (Hoy, Mi espacio) la cohorte
 *    solo decide las fechas y no filtra nada.
 *
 * No recibe rol ni sesion a proposito: no hay forma de que un gerente y un closer
 * vean numeros distintos.
 */

export interface EntradaDeVista {
  programId: string;
  /** Hoy en Bogota, 'YYYY-MM-DD'. */
  hoy: string;
  /** Lo que venga en la URL; si no sirve, `parsearPeriodoUrl` cae a hoy. */
  preset: string;
  periodo?: EntradaDePeriodo;
  desde?: string;
  hasta?: string;
  /** La clave de identidad del closer (ticket 167): un `users.id` uuid, o `null`. */
  claveCloser?: string | null;
  /**
   * Presente = la pantalla ofrece el filtro de cohorte (377): `parametro` es el `?cohorte=` de la URL (`todas`, un id
   * o nada = no filtra, ADR 0155). Ausente = sin filtro de cohorte.
   */
  filtroDeCohorte?: { parametro?: string };
  filtrosDeSku?: FiltrosDeSku;
  /** El canal de `FiltroDeDeals`; ausente no filtra. */
  canal?: string | null;
  ahora?: Date;
}

/** El filtro de cohorte tal como quedó resuelto: lo que la barra y la línea de texto necesitan. */
interface FiltroDeCohorteResuelto {
  /** Lo que filtró las consultas: las cohortes elegidas, o `null` con "Todas" o sin filtro. */
  cohorteId: FiltroDeCohorte;
  /** Los códigos de las cohortes que filtran («C3 + C4»), o `null` sin filtro: lo que una pantalla puede rotular como «Cohorte». */
  codigo: string | null;
  /** La que pone los objetivos: la pedida (con varias, la más reciente) o, sin pedir ninguna, la activa (no filtra). */
  elegida: { id: string; codigo: string; metaCupos: number; inicioVentas: string | null; cierreVentas: string | null } | null;
  opciones: OpcionDeCohorte[];
  /**
   * La cohorte con que se consulta B: la anterior cuando se compara contra "Cohorte anterior" (C3 contra C2
   * al mismo día hábil de su venta), la misma del filtro en cualquier otra comparación.
   */
  cohorteIdDeB: FiltroDeCohorte;
  /** Las ventas reales de la elegida (o del programa con "Todas"), con su día. */
  ventas: { dealId: string; dia: string }[];
}

/** El rango que de verdad se usó y el nombre de su atajo; si lo pedido no sirve, dice "hoy". */
interface SeleccionDeRango {
  preset: "hoy" | "semana" | "mes" | "custom";
  rango: Rango;
}

export interface VistaDelDashboard {
  seleccion: SeleccionDeRango;
  periodo: PeriodoResuelto;
  anteriorDisponible: boolean;
  filtroDeCohorte: FiltroDeCohorteResuelto;
  filtrosDeSku: FiltrosDeSku;
  canal?: string | null;
  /** El closer al que se acoto la vista (su `users.id`), o null si se mira todo. */
  claveCloser: string | null;
  /** Los closers CON CUENTA que puede elegir el selector (valor = `users.id`). */
  closers: OpcionDeCloser[];
  embudo: EmbudoDelRango;
  anterior: { embudo: EmbudoDelRango; caja: CajaPorMoneda[]; contratadoUsd: number; dinero: DineroDeVentas } | null;
  contratadoUsd: number;
  /** Vendido, Recaudado y Por cobrar de las MISMAS ventas del periodo y los filtros (369). */
  dinero: DineroDeVentas;
  /** Desglose exclusivo del panel SKUs vendidos; no forma parte del contrato de dinero. */
  desgloseSkus: DesgloseDeSkuVendido[];
  sinValorVendido: number;
  sinGrain: Awaited<ReturnType<typeof showsSinGrain>>;
  caja: CajaPorMoneda[];
  comision: { totalUsd: number; ventasSinComision: number };
  descuento: { promedioPct: number | null; promedioUsd: number | null; ventas: number };
  ventasPorCohorte: { cohorteId: string | null; codigo: string | null; ventas: number; contratadoUsd: number; dinero: DineroDeVentas }[];
  sinResultado: number;
  /** Atendidos sin valor y sin Grain (ticket 191): foto de hoy, acotada por el dueño del deal. */
  banderas: BanderasDelPulso;
  cortesias: number;
  leads: LeadsDelRango;
  cohorte: VistaDeCohorte | null;
  metasDelMes: MetasDelMes;
  embudoEtapas: ResultadoEmbudoEtapas;
  /**
   * El comparativo entre closers, con la comision de sus ventas del rango (ticket 133).
   */
  comparativo: (Awaited<ReturnType<typeof embudoPorCloser>>[number] & {
    comisionUsd: number;
    ventasSinComision: number;
  })[];
}

/**
 * Lo barato de la vista: el periodo, el filtro de cohorte y la cohorte activa. Es lo que la cabecera
 * del Hub necesita para pintar (selector de periodo y de cohorte) sin esperar las ~40 consultas de
 * cifras. `armarVistaDelDashboard` lo reutiliza, así que hay UNA sola resolución (N1).
 */
export interface ContextoDeVista {
  seleccion: SeleccionDeRango;
  periodo: PeriodoResuelto;
  anteriorDisponible: boolean;
  filtroDeCohorte: FiltroDeCohorteResuelto;
  filtrosDeSku: FiltrosDeSku;
  canal?: string | null;
  claveCloser: string | null;
  cohorte: VistaDeCohorte | null;
  cohorteIdDeB: FiltroDeCohorte;
  /** Perezoso y memoizado: la consulta solo corre si alguien lo pide (el Hub la pide en la barra de filtros). */
  closers: () => Promise<OpcionDeCloser[]>;
}

/**
 * La cohorte con que se filtra la tabla de Pauta: la MISMA que filtra el resto de la vista (`filtroDeCohorte.cohorteId`).
 * `elegida` no sirve: sin filtro pedido (el MCP, `?cohorte=todas`) sigue trayendo la cohorte activa y la Pauta salía de
 * otra población que el resto de la respuesta (D-13: Agendadas 258 contra 257, Profit 9.091 contra 8.294).
 */
export const cohorteDeLaPauta = (contexto: Pick<ContextoDeVista, "filtroDeCohorte">): FiltroDeCohorte => contexto.filtroDeCohorte.cohorteId;

export async function resolverContextoDeVista(entrada: EntradaDeVista, db: Db = dbDeLaApp): Promise<ContextoDeVista> {
  const [contexto] = await resolverContextosDeVista([entrada], db);
  return contexto;
}

/**
 * Un contexto por entrada, en orden, con lecturas que NO crecen con el número de programas (438). Fase A lee la
 * cohorte activa y las cohortes del Hub de todos a la par (no dependen del periodo); fase B, las ventas de todos en
 * una sentencia y la vida de los programas sin cohorte elegida; fase C arma cada contexto con la lógica de siempre.
 * Cada entrada conserva su programa, su filtro y su `hoy` (ADR 0043): nada se suma entre programas. Cada hoja queda
 * en memoria con la clave de su versión de uno, así que leer después un programa suelto no vuelve a la base.
 */
export async function resolverContextosDeVista(entradas: readonly EntradaDeVista[], db: Db = dbDeLaApp): Promise<ContextoDeVista[]> {
  const pedidos = entradas.map((entrada) => entrada.periodo ?? parsearPeriodoUrl({ rango: entrada.preset, desde: entrada.desde, hasta: entrada.hasta }));
  const [activas, cohortesPorEntrada] = await Promise.all([
    cohortesActivasDeEntradas(entradas, db),
    cohortesDelHubDeProgramas(db, entradas.map((entrada) => entrada.programId)),
  ]);
  const delHub = entradas.map((entrada, i) =>
    elegirCohorteDelHub(cohortesPorEntrada[i], { parametro: entrada.filtroDeCohorte?.parametro, cohorteVieja: pedidos[i].cohorteVieja }));

  // Cada entrada pide los cupos de su activa (y los de su closer, aparte) y las ventas de su filtro: una sola sentencia.
  const porLeer: PedidoDeVentasOCupos[] = [];
  const pedir = (pedido: PedidoDeVentasOCupos) => porLeer.push(pedido) - 1;
  const posiciones = entradas.map((entrada, i) => {
    const activa = activas[i];
    const claveCloser = entrada.claveCloser ?? null;
    return {
      activa: activa ? pedir({ de: "cupos", cohorteId: activa.id, hasta: entrada.hoy }) : null,
      delCloser: activa && claveCloser != null ? pedir({ de: "cupos", cohorteId: activa.id, hasta: entrada.hoy, claveCloser }) : null,
      filtro: pedir({ de: "ventas", programId: entrada.programId, cohorteId: filtroDeCohortes(delHub[i].cohortes.map((c) => c.id)), hasta: entrada.hoy }),
    };
  });
  // Solo sin cohorte elegida "Desde el inicio" mira la vida del programa (`contextoDelFiltro`).
  const sinCohorte = entradas.flatMap((_, i) => (delHub[i].cohorte ? [] : [i]));
  const [leidos, vidas] = await Promise.all([
    ventasYCuposDePedidos(db, porLeer),
    iniciosDeLaVidaDeProgramas(db, sinCohorte.map((i) => entradas[i].programId)),
  ]);
  const vidaDe = new Map(sinCohorte.map((i, j) => [i, vidas[j]]));

  return entradas.map((entrada, i) => {
    const activa = activas[i];
    const { activa: deLaActiva, delCloser, filtro } = posiciones[i];
    const cohorte = activa && deLaActiva !== null
      ? armarVistaDeCohorte(activa, entrada.hoy, leidos[deLaActiva], delCloser === null ? null : leidos[delCloser])
      : null;
    const contexto = armarContextoDelFiltro({
      cohortes: delHub[i].cohortes,
      delPrograma: cohortesPorEntrada[i],
      ventas: leidos[filtro],
      deLaVidaDelPrograma: vidaDe.get(i) ?? null,
    });
    return armarContextoDeVista(entrada, pedidos[i], cohorte, delHub[i], contexto, db);
  });
}

/** La activa de cada entrada con SU `hoy`: una lectura por día distinto (en el Hub todas comparten hoy, así que es una). */
async function cohortesActivasDeEntradas(entradas: readonly EntradaDeVista[], db: Db): Promise<(Cohorte | null)[]> {
  const porHoy = new Map<string, number[]>();
  entradas.forEach((entrada, i) => porHoy.set(entrada.hoy, [...(porHoy.get(entrada.hoy) ?? []), i]));
  const activas: (Cohorte | null)[] = entradas.map(() => null);
  await Promise.all([...porHoy].map(async ([hoy, indices]) => {
    const leidas = await cohortesActivasDeProgramas(db, indices.map((i) => entradas[i].programId), hoy);
    indices.forEach((i, j) => {
      activas[i] = leidas[j];
    });
  }));
  return activas;
}

function armarContextoDeVista(
  entrada: EntradaDeVista,
  pedido: EntradaDePeriodo,
  cohorte: VistaDeCohorte | null,
  delHub: CohorteDelHub,
  contexto: ContextoDelFiltro,
  db: Db,
): ContextoDeVista {
  const { programId, hoy } = entrada;
  const claveCloser = entrada.claveCloser ?? null;
  const periodo = resolverPeriodo(pedido, { hoy, inicio: contexto.inicio, anterior: contexto.anterior });
  const cohorteId = entrada.filtroDeCohorte ? delHub.filtro : null;
  // Sin cohorte pedida, "Cohorte anterior" solo pone las fechas de B: filtrar un lado y el otro no compararía poblaciones distintas.
  const cohorteIdDeB = cohorteId !== null && comparacionesDe(periodo)[0]?.conCohorteAnterior ? contexto.anterior?.id ?? null : cohorteId;
  const filtroDeCohorte: FiltroDeCohorteResuelto = {
    cohorteId,
    codigo: cohorteId === null ? null : delHub.cohortes.map((c) => c.codigo).reverse().join(" + "),
    cohorteIdDeB,
    elegida: delHub.cohorte
      ? {
          id: delHub.cohorte.id,
          codigo: delHub.cohorte.codigo,
          metaCupos: delHub.cohorte.metaCupos,
          inicioVentas: delHub.cohorte.fechaInicioVentas,
          cierreVentas: delHub.cohorte.fechaCierreVentas,
        }
      : null,
    opciones: delHub.opciones,
    ventas: contexto.ventas,
  };
  // La proyección antigua se conserva para consumidores del dashboard.
  const equivalentes = { hoy: "hoy", esta_semana: "semana", este_mes: "mes" } as const;
  const seleccion: SeleccionDeRango = {
    preset: equivalentes[periodo.preset as keyof typeof equivalentes] ?? "custom",
    rango: periodo.a,
  };
  let closers: Promise<OpcionDeCloser[]> | null = null;
  return {
    seleccion,
    periodo,
    anteriorDisponible: contexto.anterior !== null,
    filtroDeCohorte,
    filtrosDeSku: entrada.filtrosDeSku ?? {},
    canal: entrada.canal,
    claveCloser,
    cohorte,
    cohorteIdDeB,
    closers: () => (closers ??= closersConCuenta({ programId, rango: periodo.a }, db)),
  };
}

export async function armarVistaDelDashboard(
  entrada: EntradaDeVista,
  db: Db = dbDeLaApp,
  contextoPrevio?: ContextoDeVista | Promise<ContextoDeVista>,
): Promise<VistaDelDashboard> {
  const { programId, hoy } = entrada;
  const contextoDeVista = await (contextoPrevio ?? resolverContextoDeVista(entrada, db));
  const { seleccion, periodo, filtroDeCohorte, filtrosDeSku, canal, claveCloser, cohorte, cohorteIdDeB } = contextoDeVista;
  const { cohorteId } = filtroDeCohorte;
  const rango = periodo.a;

  // El comparativo, los caminos y la comisión por closer muestran a todo el equipo (ADR 0023): el resto del filtro es el mismo.
  const delPrograma = { programId, rango, cohorteId, ...filtrosDeSku, canal };
  const alcance = { ...delPrograma, claveCloser };
  const ahora = entrada.ahora ?? new Date();

  const [
    embudo,
    sinGrain,
    caja,
    ventasConValor,
    porCohorte,
    sinResultado,
    banderas,
    cortesias,
    leads,
    metasDelMes,
    embudoEtapas,
    porCloser,
    comisiones,
    closers,
    anterior,
  ] = await Promise.all([
    embudoDelRango(alcance, db, ahora),
    showsSinGrain(alcance, db),
    cajaRecaudada(alcance, db),
    ventasDelRangoConValor(alcance, db),
    ventasPorCohorte(alcance, db),
    sinResultadoDelRango(alcance, ahora, db),
    banderasDelPulso(alcance, db),
    contarCortesias(alcance, db),
    leadsDelRango(alcance, db),
    leerMetasDelMes(programId, hoy.slice(0, 7), hoy, db),
    embudoPorEtapas(db, delPrograma, ahora),
    embudoPorCloser(delPrograma, db, ahora),
    comisionesPorCloser(delPrograma, db),
    contextoDeVista.closers(),
    periodo.b
      ? Promise.all([
          embudoDelRango({ programId, rango: periodo.b, claveCloser, cohorteId: cohorteIdDeB, ...filtrosDeSku, canal }, db, ahora),
          cajaRecaudada({ programId, rango: periodo.b, claveCloser, cohorteId: cohorteIdDeB, ...filtrosDeSku, canal }, db),
          dineroDelRango({ programId, rango: periodo.b, claveCloser, cohorteId: cohorteIdDeB, ...filtrosDeSku, canal }, db),
        ]).then(([embudoAnterior, cajaAnterior, dineroAnterior]) => ({
          embudo: embudoAnterior,
          caja: cajaAnterior,
          contratadoUsd: dineroAnterior.vendido,
          dinero: dineroAnterior,
        }))
      : Promise.resolve(null),
  ]);
  const idsDeVentas = ventasConValor.map((venta) => venta.dealId);
  const [dineroYSkus, descuentosPorDeal, comisionesPorDeal] = await Promise.all([
    dineroYSkusDelRango(alcance, db),
    descuentosDeDeals(db, idsDeVentas, alcance),
    comisionesDeDeals(db, idsDeVentas, alcance),
  ]);
  const { dinero, desgloseSkus } = dineroYSkus;
  const comisionPorClave = new Map(comisiones.map((c) => [c.userId ?? claveHistorica(c.closerId ?? ""), c]));
  const comparativo = porCloser.filter((c) => c.delComparativo).map((c) => ({
    ...c,
    comisionUsd: comisionPorClave.get(c.clave)?.comisionUsd ?? 0,
    ventasSinComision: comisionPorClave.get(c.clave)?.ventasSinComision ?? 0,
  }));
  let totalComision = 0;
  let ventasSinComision = 0;
  const descuentos = ventasConValor.flatMap((venta) => {
    const comision = comisionesPorDeal.get(venta.dealId) ?? null;
    if (comision === null) ventasSinComision += 1;
    else totalComision += comision;
    const descuento = descuentosPorDeal.get(venta.dealId) ?? null;
    return descuento ? [descuento] : [];
  });
  const promedio = (valores: number[]) => valores.length === 0
    ? null
    : valores.reduce((total, valor) => total + valor, 0) / valores.length;

  return {
    seleccion,
    periodo,
    anteriorDisponible: contextoDeVista.anteriorDisponible,
    filtroDeCohorte,
    filtrosDeSku,
    canal,
    claveCloser,
    closers,
    embudo,
    anterior,
    contratadoUsd: dinero.vendido,
    dinero,
    desgloseSkus,
    // Alarma de integridad por VENTA (no por línea): una venta del periodo sin valor vendido no suma al Vendido.
    sinValorVendido: ventasConValor.filter((venta) => venta.valorVendidoUsd === null).length,
    sinGrain,
    caja,
    comision: {
      totalUsd: Math.round(totalComision * 100) / 100,
      ventasSinComision,
    },
    descuento: {
      promedioPct: promedio(descuentos.map((descuento) => descuento.porcentaje)),
      promedioUsd: promedio(descuentos.map((descuento) => descuento.usd)),
      ventas: descuentos.length,
    },
    ventasPorCohorte: porCohorte,
    sinResultado,
    banderas,
    cortesias,
    leads,
    cohorte,
    metasDelMes,
    embudoEtapas,
    comparativo,
  };
}
