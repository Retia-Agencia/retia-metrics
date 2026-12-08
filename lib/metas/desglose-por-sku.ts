import { db as dbDeLaApp } from "@/lib/db";
import type { Db } from "@/lib/db/tipos";
import { esperadoLineal } from "@/lib/dias-habiles";
import { fecha } from "@/lib/format";
import { ritmoYProyeccion, ventanaDelRitmo, ventasEnLaVentana, VENTANA_RITMO_POR_DEFECTO, type VentanaRitmo } from "@/lib/queries/proyeccion";
import { celdaDeMeta, type CeldaDeMeta } from "@/lib/queries/vamos-a-llegar";
import { dineroDeUnaVenta } from "@/lib/queries/dinero-de-ventas";
import { saldosDeDeals } from "@/lib/queries/saldo";
import { ventasPorSkuConCupo, type SkuConSusVentas, type VentaDelSku } from "@/lib/queries/ventas-de-la-cohorte";

/**
 * El avance de cada SKU con cupo del ciclo que vende (ADR 0151 punto 4): «La meta del programa es la suma de las metas
 * de cupos de los SKUs con cupo del ciclo que vende. El Hub muestra el avance de cada SKU y ese total; el ritmo y la
 * proyección de cada SKU usan su propia ventana.» El total sigue siendo la fila de la cohorte de «¿Vamos a llegar?»;
 * esto es su desglose, y lo leen la tarjeta y `resumen_del_hub` de aquí, con la misma condición.
 *
 * Cada cifra es la de la cohorte con otra meta, otro «llevamos» y otra ventana: la celda es `celdaDeMeta`, el esperado
 * `esperadoLineal`, y el ritmo y la proyección `ventanaDelRitmo` + `ritmoYProyeccion`. Solo cupos: el Vendido (USD) de
 * un deal no se parte por SKU en esta tarjeta.
 */
export interface FilaDelDesglose {
  sku: { id: string; nombre: string; slug: string; inicioVentas: string | null; cierreVentas: string | null };
  /**
   * Las primeras ventas que ocupan el cupo de este SKU, en el orden de la lista de ventas: las filas de su vista previa.
   * Salen de todas sus ventas, no de una página de la cohorte, así que un SKU con ventas nunca muestra cero filas.
   */
  primeras: VentaDelSku[];
  /** La celda de cupos del SKU; sin tono (el umbral de alerta es de la cohorte, no de cada SKU). */
  cupos: CeldaDeMeta;
  /** Por qué la proyección del SKU es nula, o null si tiene valor. */
  razonProyeccion: string | null;
}

export interface DesglosePorSku {
  cicloId: string;
  filas: FilaDelDesglose[];
}

/** Con un solo SKU con cupo el desglose repetiría el total: no se muestra (restricción ui-ux, sin ruido). */
const SKUS_MINIMOS_PARA_DESGLOSE = 2;

/** Las filas que pinta la evidencia de una cifra (`evidenciaDeLista` y `listaDeVentas` muestran cinco). */
const FILAS_DE_LA_VISTA_PREVIA = 5;

function filaDelSku(sku: SkuConSusVentas, hoy: string, ventanaDiasHabiles: VentanaRitmo): FilaDelDesglose {
  const llevamos = sku.ventas.length;
  const antesDeHoy = sku.ventas.filter((venta) => venta.dia < hoy).length;
  // La meta de un SKU legado sin meta suma 0 al ciclo (`metaCuposDelCicloSql`): aquí también es 0, «sin meta».
  const meta = sku.metaCupos ?? 0;
  const ventana = sku.fechaInicioVentas && sku.fechaCierreVentas
    ? { inicio: sku.fechaInicioVentas, cierre: sku.fechaCierreVentas }
    : null;
  const sinAbrir = ventana !== null && hoy < ventana.inicio;
  const proyectada = !ventana
    ? { valor: null, razon: "Faltan las fechas de la ventana de ventas del SKU." }
    : sinAbrir
      ? { valor: null, razon: `La venta de este SKU abre el ${fecha(ventana.inicio)}: todavía no hay ritmo.` }
      : (() => {
        const delRitmo = ventanaDelRitmo({ hoy, ventanaDiasHabiles, inicioVentas: ventana.inicio, cierreVentas: ventana.cierre });
        return ritmoYProyeccion({
          hoy,
          cierre: ventana.cierre,
          vendidos: llevamos,
          ventasVentana: ventasEnLaVentana(sku.ventas, delRitmo),
          diasHabilesVentana: delRitmo.diasHabiles,
          ventanaDiasHabiles,
          ventanaRecortada: delRitmo.recortada,
          de: "del SKU",
        }).proyeccion;
      })();
  const cupos = celdaDeMeta({
    llevamos,
    meta,
    esperado: ventana ? esperadoLineal({ meta, ...ventana, hasta: hoy }) : null,
    antesDeHoy,
    // Antes de abrir, lo que falta se reparte desde el primer día de venta del SKU, no desde hoy.
    hoy: sinAbrir && ventana ? ventana.inicio : hoy,
    cierre: ventana?.cierre ?? null,
    proyeccion: proyectada.valor,
  });
  return {
    sku: { id: sku.id, nombre: sku.nombre, slug: sku.slug, inicioVentas: sku.fechaInicioVentas, cierreVentas: sku.fechaCierreVentas },
    primeras: sku.ventas.slice(0, FILAS_DE_LA_VISTA_PREVIA),
    cupos,
    // Sin meta la celda queda vacía (`celdaDeMeta`) aunque haya ritmo: «—» siempre dice por qué (N3).
    razonProyeccion: cupos.proyeccion === null ? proyectada.razon ?? "Este SKU no tiene meta de cupos." : null,
  };
}

/** Arma el desglose sin base ni reloj; null si el ciclo tiene menos de dos SKUs con cupo. */
export function armarDesglosePorSku(entrada: {
  cicloId: string;
  hoy: string;
  skus: readonly SkuConSusVentas[];
  ventanaDiasHabiles?: VentanaRitmo;
}): DesglosePorSku | null {
  if (entrada.skus.length < SKUS_MINIMOS_PARA_DESGLOSE) return null;
  const ventanaDiasHabiles = entrada.ventanaDiasHabiles ?? VENTANA_RITMO_POR_DEFECTO;
  return {
    cicloId: entrada.cicloId,
    filas: entrada.skus.map((sku) => filaDelSku(sku, entrada.hoy, ventanaDiasHabiles)),
  };
}

/**
 * Lee y arma el desglose del ciclo `cicloId` a `hoy`. La ventana del ritmo es la de por defecto, la misma con la que
 * «¿Vamos a llegar?» proyecta la cohorte (`leerProyeccion` sin `?ritmo=`). Una sola consulta.
 */
export async function leerDesglosePorSku(cicloId: string, hoy: string, db: Db = dbDeLaApp): Promise<DesglosePorSku | null> {
  return armarDesglosePorSku({ cicloId, hoy, skus: await ventasPorSkuConCupo(db, cicloId, hoy) });
}

/** La vista previa de las ventas de un SKU: la forma de una página de la lista de ventas que lee `listaDeVentas`. */
export interface VistaPreviaDelSku {
  subtotal: { cantidad: number };
  filas: Array<{ persona: { nombre: string | null }; etapa: string; monto: number | null }>;
}

/**
 * Las filas de la vista previa de cada SKU del desglose, en su orden. Total = Llevamos del SKU; filas = sus primeras
 * ventas con el Vendido de cada una, la misma cifra de la columna de la lista (`saldosDeDeals` + `dineroDeUnaVenta`,
 * como `listaDeMetrica`). Una lectura de saldos para los deals de todas las vistas previas, solo cuando hay desglose y
 * quien mira abre listas.
 */
export async function leerVistaPreviaPorSku(
  desglose: DesglosePorSku, db: Db = dbDeLaApp,
): Promise<Array<{ sku: FilaDelDesglose["sku"]; vista: VistaPreviaDelSku }>> {
  const saldos = await saldosDeDeals(db, [...new Set(desglose.filas.flatMap((fila) => fila.primeras.map((venta) => venta.dealId)))]);
  return desglose.filas.map((fila) => ({
    sku: fila.sku,
    vista: {
      subtotal: { cantidad: fila.cupos.llevamos },
      filas: fila.primeras.map((venta) => ({
        persona: { nombre: venta.nombre },
        etapa: venta.etapa,
        monto: dineroDeUnaVenta(saldos.get(venta.dealId))?.vendido ?? null,
      })),
    },
  }));
}
