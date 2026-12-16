import { BloqueDeGraficas, GraficaPendiente } from "@/components/graficas/bloque-de-graficas";
import type { SerieDeGrafica } from "@/components/graficas/contrato";
import { Grafica } from "@/components/graficas/grafica";
import { GrupoDeInterruptores, InterruptoresDeGrafica } from "@/components/graficas/interruptores";
import type { CargarResumenDePunto } from "@/components/graficas/resumen-de-punto";
import { graficaDelPeriodo, type FiltrosDeGrafica } from "@/components/graficas/series-del-periodo";
import { urlConSeccion } from "@/components/layout/pestanas";
import { sumarDias } from "@/lib/dias-habiles";
import { monto, num, usd } from "@/lib/format";
import type { LineaDeRitmo, RazonSinRitmo, RitmoEsperado, SeriesDeDinero } from "@/lib/queries/series-dinero";
import type { ConfigDeGrafica, Tramo } from "@/lib/series-pasos";
import { nombreCorto } from "@/lib/vocabulario-metricas";

interface PropsDeGrafica {
  filtros: FiltrosDeGrafica;
  /** La acción que abre los registros de un punto; solo viaja al navegador si la sesión abre listas. */
  cargarResumenDePunto: CargarResumenDePunto;
}
type ConDinero = PropsDeGrafica & { dinero: Promise<SeriesDeDinero> };
type ConRitmo = ConDinero & { ritmo: Promise<RitmoEsperado | null> };

const PARAMETRO_DE_MONEDA = "moneda_caja";
const RITMO = "Ritmo esperado";

const POR_QUE_NO_HAY_RITMO: Record<RazonSinRitmo, string> = {
  closer_elegido: "el objetivo es de todo el programa, no de un closer",
  sku_elegido: "el objetivo es de todo el programa, y aquí solo se ve un SKU",
  canal_elegido: "el objetivo es de todo el programa, no de un canal",
  varias_cohortes: "se dibuja con una sola cohorte o con todas",
  periodo_futuro: "el periodo aún no empieza",
  sin_ventana: "ninguna cohorte tiene fechas de venta en este periodo",
  sin_meta: "falta definir el objetivo de cupos",
  sin_precio: "una cohorte que vende en este periodo no tiene precio",
};

/** Sin línea (`null`), su lectura falló: la gráfica se dibuja igual y lo dice. */
function notaDelRitmo(linea: LineaDeRitmo | null, deDondeSale: string): string {
  if (!linea) return "Sin ritmo esperado: no se pudo cargar.";
  const { razon } = linea;
  return razon ? `Sin ritmo esperado: ${POR_QUE_NO_HAY_RITMO[razon]}.` : `${RITMO}: ${deDondeSale}`;
}

/** El ritmo viene acumulado desde el inicio del periodo; por paso es lo que suma cada tramo. */
export function serieDelRitmo(linea: LineaDeRitmo | null, tramos: readonly Tramo[], { forma }: Pick<ConfigDeGrafica, "forma">): SerieDeGrafica[] {
  const porDia = linea?.porDia;
  if (!porDia) return [];
  return [{
    clave: RITMO, esperado: true, color: 0,
    valores: tramos.map(({ desde, hasta }) => {
      const acumulado = porDia.get(hasta);
      if (acumulado === undefined) return null;
      return forma === "acum" ? acumulado : acumulado - (porDia.get(sumarDias(desde, -1)) ?? 0);
    }),
  }];
}

const puntoDe = ({ filtros: { slug, origen, conListas }, cargarResumenDePunto }: PropsDeGrafica, titulos: string[]) =>
  conListas ? { slug, origen, titulos, cargar: cargarResumenDePunto } : undefined;

/**
 * El objetivo va como número al lado del título, nunca como línea (ADR 0106), y solo si mide lo mismo que la serie: es de
 * todo el programa (sin closer ni SKU) y de una cohorte o de un mes, así que no acompaña a un periodo de varios meses.
 */
export function objetivoDe(
  { periodo: { a }, filtroDeCohorte, claveCloser, filtrosDeSku }: Pick<FiltrosDeGrafica, "periodo" | "filtroDeCohorte" | "claveCloser" | "filtrosDeSku">,
  { meta }: Pick<SeriesDeDinero, "meta">, valor: number | null, { forma }: Pick<ConfigDeGrafica, "forma">, tramos: readonly Tramo[],
) {
  const mideLoMismo = !claveCloser && !filtrosDeSku.nombreDeSku && !filtrosDeSku.skuId
    && (Boolean(filtroDeCohorte.cohorteId) || a.desde.slice(0, 7) === a.hasta.slice(0, 7));
  return forma === "acum" && valor !== null && mideLoMismo
    ? { etiqueta: meta.etiqueta.replace("Meta", nombreCorto("meta")), valores: tramos.map(() => valor) }
    : undefined;
}

async function CuposVendidos(p: ConRitmo & { titulo: string }) {
  const [dinero, ritmos] = await Promise.all([p.dinero, p.ritmo]);
  const ritmo = ritmos?.cupos ?? null;
  const { config, tramos, marco, titulosDePunto, series } = graficaDelPeriodo(p.filtros, "cupos");
  return <Grafica
    {...marco}
    titulo={p.titulo}
    cuenta="Cada cupo, el día en que se vendió. Un 1:1 no ocupa cupo."
    interruptores={<InterruptoresDeGrafica origen={p.filtros.origen} clave="cupos" config={config} sinUnidad />}
    unidad="cupos"
    formato={num}
    formatos={{ [RITMO]: (valor) => num(valor, 1) }}
    meta={objetivoDe(p.filtros, dinero, dinero.meta.cupos, config, tramos)}
    series={[
      ...series({
        ventanas: dinero,
        porDia: (ventana) => ventana.cuposPorDia,
        detalle: { etiqueta: nombreCorto("vendido"), porDia: (ventana) => ventana.usdPorDia, escribir: usd },
        registros: { metrica: "skus_vendidos", soloCupo: true, moneda: null },
      }),
      ...serieDelRitmo(ritmo, tramos, config),
    ]}
    nota={notaDelRitmo(ritmo, "el objetivo repartido entre los días hábiles de venta.")}
    punto={puntoDe(p, titulosDePunto(p.titulo))}
  />;
}

async function Vendido(p: ConRitmo & { titulo: string }) {
  const [dinero, ritmos] = await Promise.all([p.dinero, p.ritmo]);
  const ritmo = ritmos?.usd ?? null;
  const { config, tramos, marco, titulosDePunto, series } = graficaDelPeriodo(p.filtros, "vendido");
  return <Grafica
    {...marco}
    titulo={p.titulo}
    cuenta="El valor de todo lo vendido, con o sin cupo, el día en que se vendió. No es lo que ya se pagó."
    interruptores={<InterruptoresDeGrafica origen={p.filtros.origen} clave="vendido" config={config} sinUnidad />}
    unidad="USD"
    formato={usd}
    meta={objetivoDe(p.filtros, dinero, dinero.meta.usd, config, tramos)}
    series={[
      ...series({
        ventanas: dinero,
        porDia: (ventana) => ventana.vendidoPorDia,
        detalle: { etiqueta: nombreCorto("cupos_vendidos"), porDia: (ventana) => ventana.cuposPorDia, escribir: num },
        registros: { metrica: "contratado", soloCupo: false, moneda: null },
      }),
      ...serieDelRitmo(ritmo, tramos, config),
    ].map((serie) => ({ ...serie, unidad: "" }))}
    nota={notaDelRitmo(ritmo, "los cupos esperados por el precio de su cohorte. Una cohorte sin precio que aún no vende no lo frena; en Objetivos sí deja el valor en «—».")}
    punto={puntoDe(p, titulosDePunto(p.titulo))}
  />;
}

async function EntroACaja(p: ConDinero & { titulo: string }) {
  const dinero = await p.dinero;
  const { origen } = p.filtros;
  const { config, marco, titulosDePunto, series } = graficaDelPeriodo(p.filtros, "caja");
  const [ruta, query] = origen.split("?");
  const busqueda = Object.fromEntries(new URLSearchParams(query));
  const monedas = [...new Set(["USD", ...dinero.monedas])];
  const moneda = monedas.find((posible) => posible === busqueda[PARAMETRO_DE_MONEDA]) ?? "USD";
  const ventasConCaja = config.forma === "acum" ? nombreCorto("cupos_con_caja") : "Ventas con su primer abono del periodo";
  return <Grafica
    {...marco}
    titulo={p.titulo}
    cuenta="Los abonos, el día del pago. Puede ser de una venta de otro periodo."
    interruptores={<div className="flex flex-wrap gap-x-4 gap-y-2">
      <InterruptoresDeGrafica origen={origen} clave="caja" config={config} sinUnidad />
      {monedas.length > 1 ? <GrupoDeInterruptores nombre="Moneda" opciones={monedas.map((opcion) => ({
        etiqueta: opcion, activa: opcion === moneda,
        href: urlConSeccion(ruta, busqueda, opcion, { parametro: PARAMETRO_DE_MONEDA }),
      }))} /> : null}
    </div>}
    unidad={moneda}
    formato={(valor) => monto(valor, moneda)}
    series={series({
      ventanas: dinero,
      porDia: (ventana) => ventana.cajaPorMoneda.get(moneda) ?? new Map(),
      detalle: {
        etiqueta: monedas.length > 1 ? `${ventasConCaja} (todas las monedas)` : ventasConCaja,
        porDia: (ventana) => ventana.ventasConAbonoPorDia,
        escribir: num,
      },
      registros: { metrica: "caja", soloCupo: false, moneda },
    }).map((serie) => ({ ...serie, unidad: "" }))}
    punto={puntoDe(p, titulosDePunto(p.titulo))}
  />;
}

/** La pestaña Gráficas del Hub de un programa: cada bloque responde una pregunta. */
export function GraficasDelHub({ dinero, ritmo, ...resto }: ConRitmo) {
  const titulos = { cupos: nombreCorto("cupos_vendidos"), vendido: nombreCorto("vendido"), caja: nombreCorto("entro_a_caja") };
  return (
    <BloqueDeGraficas pregunta="¿Vamos a llegar?">
      <GraficaPendiente titulo={titulos.cupos}><CuposVendidos titulo={titulos.cupos} dinero={dinero} ritmo={ritmo} {...resto} /></GraficaPendiente>
      <GraficaPendiente titulo={titulos.vendido}><Vendido titulo={titulos.vendido} dinero={dinero} ritmo={ritmo} {...resto} /></GraficaPendiente>
      <GraficaPendiente titulo={titulos.caja}><EntroACaja titulo={titulos.caja} dinero={dinero} {...resto} /></GraficaPendiente>
    </BloqueDeGraficas>
  );
}
