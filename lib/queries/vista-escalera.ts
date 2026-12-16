import { tasa, type Tasa } from "@/lib/queries/agregado-programas";
import { db as dbDeLaApp } from "@/lib/db";
import type { Db } from "@/lib/db/tipos";
import type { PeriodoResuelto } from "@/lib/periodo";
import {
  ESCALONES,
  GRUPOS_DE_CIERRE,
  agruparEscalera,
  cargarEscalera,
  filtrarEscalera,
  medianaDe,
  resumirEscalera,
  type DealEnLaEscalera,
  type DimensionDeEscalera,
  type Escalon,
  type GrupoDeCierre,
  type EscaleraCargada,
  type LineaDeEscalon,
} from "@/lib/queries/escalera";
import { desglosesDelResumen, resumenDeDeals } from "@/lib/queries/metricas-con-filas";
import { nombreDeEtapa, urlDeLista, type DetalleDeCifra } from "@/lib/queries/vista-metrica";
import type { FiltroDeCohorte } from "@/lib/queries/deal-en-ciclo";

/**
 * La tarjeta "Ventas por escalón" del Hub (ticket 320, ADR 0109): la distribución de los deals del
 * periodo en la escalera, por programa, y abierta por closer y por calidad. Toda cifra trae el
 * `DetalleDeCifra` de su lista (ADR 0067), calculado sobre los MISMOS deals que la cuentan.
 */

export interface CeldaDeEscalera {
  deals: number;
  /**
   * Sobre el universo del conjunto, en 0 a 100; nulo con base cero. Es una `Tasa`: ninguna función de
   * suma entre programas la acepta (ADR 0048), así que no se puede combinar con la de otro programa.
   */
  porcentaje: Tasa;
  /** Mediana de días hábiles de la cita al primer abono (escalones 2 y 3). */
  diasMedianos: number | null;
  /** Los deals del periodo B en el mismo escalón y conjunto; nulo sin comparación. */
  anterior: number | null;
  /** El resumen y el enlace de su lista; nulo para quien no ve el trabajo del equipo. */
  detalle: DetalleDeCifra | null;
}

export interface FilaDeEscalera {
  /** Clave de la dimensión (closer, calidad); vacía en la fila principal. */
  clave: string;
  etiqueta: string;
  total: number;
  celdas: Record<Escalon, CeldaDeEscalera>;
  grupos: Record<GrupoDeCierre, CeldaDeEscalera>;
  /** Deals con una cita pasada sin resultado: aparte de los escalones, con su lista (353, C-05). */
  citaSinResultado: CeldaDeEscalera;
}

export interface VistaDeEscalera {
  /** Días hábiles del corte de "pagó rápido"; nulo = el programa no lo definió. */
  corteDias: number | null;
  /** Sin corte, "pagó rápido" no existe y la tarjeta lo dice. */
  sinCorte: boolean;
  principal: FilaDeEscalera;
  /** Una fila por closer; vacío para quien no ve el trabajo del equipo (ADR 0023: nunca acotado). */
  porCloser: FilaDeEscalera[];
  porCalidad: FilaDeEscalera[];
  hayComparacion: boolean;
}

export interface EntradaDeVistaDeEscalera {
  programId: string;
  slug: string;
  hoy: string;
  periodo: PeriodoResuelto;
  /** El filtro de closer del Hub; acota la fila principal y la de calidad. */
  claveCloser: string | null;
  /** El filtro de cohorte del Hub (377); `null` = todas. */
  cohorteId?: FiltroDeCohorte;
  /** La cohorte con que se consulta B (la anterior si se compara contra ella). */
  cohorteIdDeB?: FiltroDeCohorte;
  /** El filtro de SKU del Hub: el mismo en A y en B. */
  nombreDeSku?: string | null;
  skuId?: string | null;
  canal?: string | null;
  origen: string;
  /** Quien ve el trabajo del equipo (`veEquipoComercial`): sin él no hay closers ni listas. */
  conEquipo: boolean;
  /** Solo la distribución del programa, sin abrirla por closer ni calidad (la vista de todos los programas). */
  soloPrincipal?: boolean;
  /** El instante que decide qué cita ya venció; por defecto, ahora. */
  ahora?: Date;
}

function fila(
  cargada: EscaleraCargada,
  anterior: EscaleraCargada | null,
  conjunto: readonly DealEnLaEscalera[],
  conjuntoAnterior: readonly DealEnLaEscalera[],
  entrada: EntradaDeVistaDeEscalera,
  clave: string,
  etiqueta: string,
  enlace: { claveCloser: string | null; calidad?: string },
): FilaDeEscalera {
  // La lista de la escalera no admite canal: con uno elegido no se enlaza, porque abriría todos los canales.
  const conLista = entrada.conEquipo && entrada.canal === undefined;
  const resumen = resumirEscalera(conjunto, cargada.corteDias);
  const previo = anterior ? resumirEscalera(conjuntoAnterior, anterior.corteDias) : null;
  const celdas = Object.fromEntries(ESCALONES.map((escalon) => {
    const linea = resumen.lineas.find((l: LineaDeEscalon) => l.escalon === escalon)!;
    const miembros = conjunto.filter((deal) => deal.escalon === escalon);
    const detalle: DetalleDeCifra | null = conLista && miembros.length > 0
      ? (() => {
          const resumenDeLista = resumenDeDeals(entrada.programId, miembros, entrada.hoy);
          return {
            resumen: resumenDeLista,
            desgloses: desglosesDelResumen(resumenDeLista.grupos, nombreDeEtapa),
            href: urlDeLista({
              slug: entrada.slug,
              metrica: "escalera",
              periodo: entrada.periodo,
              origen: entrada.origen,
              claveCloser: enlace.claveCloser,
              cohorteId: entrada.cohorteId ?? undefined, nombreDeSku: entrada.nombreDeSku, skuId: entrada.skuId,
              escalera: { escalon, calidad: enlace.calidad },
            }),
          };
        })()
      : null;
    return [escalon, {
      deals: linea.deals,
      porcentaje: tasa(linea.porcentaje),
      diasMedianos: linea.diasMedianos,
      anterior: previo ? previo.lineas.find((l: LineaDeEscalon) => l.escalon === escalon)!.deals : null,
      detalle,
    } satisfies CeldaDeEscalera];
  })) as Record<Escalon, CeldaDeEscalera>;
  const grupos = Object.fromEntries((Object.entries(GRUPOS_DE_CIERRE) as [GrupoDeCierre, readonly Escalon[]][]).map(([grupo, escalones]) => {
    const miembros = conjunto.filter((deal) => escalones.includes(deal.escalon));
    const anteriores = conjuntoAnterior.filter((deal) => escalones.includes(deal.escalon));
    const dias = miembros.flatMap((deal) => deal.diasCitaAPago === null ? [] : [deal.diasCitaAPago]);
    const detalle: DetalleDeCifra | null = conLista && miembros.length > 0
      ? (() => {
          const resumenDeLista = resumenDeDeals(entrada.programId, miembros, entrada.hoy);
          return {
            resumen: resumenDeLista,
            desgloses: desglosesDelResumen(resumenDeLista.grupos, nombreDeEtapa),
            href: urlDeLista({
              slug: entrada.slug,
              metrica: "escalera",
              periodo: entrada.periodo,
              origen: entrada.origen,
              claveCloser: enlace.claveCloser,
              cohorteId: entrada.cohorteId ?? undefined, nombreDeSku: entrada.nombreDeSku, skuId: entrada.skuId,
              escalera: { grupo, calidad: enlace.calidad },
            }),
          };
        })()
      : null;
    return [grupo, {
      deals: miembros.length,
      porcentaje: tasa(conjunto.length === 0 ? null : (miembros.length / conjunto.length) * 100),
      diasMedianos: medianaDe(dias),
      anterior: anterior ? anteriores.length : null,
      detalle,
    } satisfies CeldaDeEscalera];
  })) as Record<GrupoDeCierre, CeldaDeEscalera>;
  const sinResultado = conjunto.filter((deal) => deal.citaSinResultado);
  const detalleSinResultado: DetalleDeCifra | null = conLista && sinResultado.length > 0
    ? (() => {
        const resumenDeLista = resumenDeDeals(entrada.programId, sinResultado, entrada.hoy);
        return {
          resumen: resumenDeLista,
          desgloses: desglosesDelResumen(resumenDeLista.grupos, nombreDeEtapa),
          href: urlDeLista({
            slug: entrada.slug,
            metrica: "escalera",
            periodo: entrada.periodo,
            origen: entrada.origen,
            claveCloser: enlace.claveCloser,
            cohorteId: entrada.cohorteId ?? undefined, nombreDeSku: entrada.nombreDeSku, skuId: entrada.skuId,
            escalera: { escalon: "cita_sin_resultado", calidad: enlace.calidad },
          }),
        };
      })()
    : null;
  const citaSinResultado: CeldaDeEscalera = {
    deals: sinResultado.length,
    porcentaje: tasa(conjunto.length === 0 ? null : (sinResultado.length / conjunto.length) * 100),
    diasMedianos: null,
    anterior: anterior ? conjuntoAnterior.filter((deal) => deal.citaSinResultado).length : null,
    detalle: detalleSinResultado,
  };
  return { clave, etiqueta, total: resumen.total, celdas, grupos, citaSinResultado };
}

/** Arma la tarjeta: carga la escalera del periodo A (y la del B si hay comparación) una vez cada una. */
export async function vistaDeEscalera(entrada: EntradaDeVistaDeEscalera, db: Db = dbDeLaApp): Promise<VistaDeEscalera> {
  const { programId, cohorteId, nombreDeSku, skuId, canal } = entrada;
  const filtro = { programId, cohorteId, nombreDeSku, skuId, canal };
  const [cargada, anterior] = await Promise.all([
    cargarEscalera(db, { ...filtro, rango: entrada.periodo.a }, entrada.ahora),
    entrada.periodo.b ? cargarEscalera(db, { ...filtro, rango: entrada.periodo.b, cohorteId: entrada.cohorteIdDeB === undefined ? cohorteId : entrada.cohorteIdDeB }, entrada.ahora) : Promise.resolve(null),
  ]);
  const delFiltro = { claveCloser: entrada.claveCloser };
  const principal = fila(
    cargada,
    anterior,
    filtrarEscalera(cargada, delFiltro),
    anterior ? filtrarEscalera(anterior, delFiltro) : [],
    entrada,
    "",
    "Todos",
    { claveCloser: entrada.claveCloser },
  );
  const abrir = (dimension: DimensionDeEscalera, filtros: { claveCloser?: string | null }) =>
    agruparEscalera(cargada, dimension, filtros).map((grupo) => {
      const enGrupo = (carga: EscaleraCargada) => filtrarEscalera(carga, {
        ...filtros,
        ...(dimension === "closer" ? { claveCloser: grupo.clave } : { calidad: grupo.clave }),
      });
      const conjunto = enGrupo(cargada);
      return fila(
        cargada,
        anterior,
        conjunto,
        anterior ? enGrupo(anterior) : [],
        entrada,
        grupo.clave,
        grupo.etiqueta,
        dimension === "closer"
          ? { claveCloser: grupo.clave }
          : { claveCloser: entrada.claveCloser, calidad: grupo.clave },
      );
    });
  return {
    corteDias: cargada.corteDias,
    sinCorte: cargada.corteDias === null,
    principal,
    // El comparativo entre closers no se puede acotar (ADR 0023): ignora el filtro de closer.
    porCloser: entrada.conEquipo && !entrada.soloPrincipal ? abrir("closer", {}) : [],
    porCalidad: entrada.soloPrincipal ? [] : abrir("calidad", delFiltro),
    hayComparacion: anterior !== null,
  };
}
