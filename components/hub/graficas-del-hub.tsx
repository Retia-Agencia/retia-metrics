// Pasa de 600 líneas y es una sola responsabilidad: la pestaña Gráficas, cuyas tarjetas comparten filtros, enlaces y reglas de la tarjeta.
import { GraficaDeBarrasPorGrupo } from "@/components/graficas/barras-por-grupo";
import { BloqueDeGraficas, GraficaPendiente } from "@/components/graficas/bloque-de-graficas";
import type { SerieDeGrafica, TonoDeSerie, TramaDeSerie } from "@/components/graficas/contrato";
import { Grafica } from "@/components/graficas/grafica";
import { GrupoDeInterruptores, InterruptoresDeGrafica } from "@/components/graficas/interruptores";
import type { CargarResumenDePunto } from "@/components/graficas/resumen-de-punto";
import { graficaDelPeriodo, type FiltrosDeGrafica } from "@/components/graficas/series-del-periodo";
import { Enlace } from "@/components/enlace";
import { urlConSeccion } from "@/components/layout/pestanas";
import { Card, CardContent } from "@/components/ui/card";
import { ETAPAS_EN_ORDEN, NOMBRE_DE_ETAPA } from "@/lib/deals/etapas";
import { sumarDias } from "@/lib/dias-habiles";
import { NOMBRE_DE_GRUPO_DE_CIERRE, type GrupoDeCierre } from "@/lib/escalones";
import { monto, num, usd } from "@/lib/format";
import { TEXTO_DE_CRITERIO_DE_CLOSER } from "@/lib/mcp/salidas/campos";
import { criterioDeCloserDeLista } from "@/lib/metricas/registro";
import { TRAMOS_POR_COBRAR, tramoPorCobrar, type Cartera, type TramoPorCobrar } from "@/lib/queries/cartera";
import { TRAMOS_DE_COMPROMISO, tramoDeCompromiso, type DealEnCompromiso, type TramoDeCompromiso } from "@/lib/queries/compromisos-verbales";
import { GRUPOS_DE_VENTA } from "@/lib/queries/escalera";
import type { FilaPorCloser } from "@/lib/queries/dashboard";
import { listaAdmiteCanal } from "@/lib/queries/filtros-de-lista";
import { sinCloserDe, type Metrica } from "@/lib/queries/metricas-con-filas";
import { CANAL_SIN_ENVIO } from "@/lib/queries/metricas-filtros";
import { nombreDeCanalDelHub } from "@/lib/queries/resolver-filtros";
import type { LineaDeRitmo, RazonSinRitmo, RitmoEsperado, SeriesDeDinero } from "@/lib/queries/series-dinero";
import type { ResultadoDeCitasDelDia } from "@/lib/queries/tasa-show-por-cita";
import { MOTIVO_SIN_LISTA_POR_CANAL, urlDeLista } from "@/lib/queries/vista-metrica";
import type { ConfigDeGrafica, Tramo } from "@/lib/series-pasos";
import { nombreCorto } from "@/lib/vocabulario-metricas";

interface PropsDeGrafica {
  filtros: FiltrosDeGrafica;
  /** La acción que abre los registros de un punto; solo viaja al navegador si la sesión abre listas. */
  cargarResumenDePunto: CargarResumenDePunto;
}
type ConDinero = PropsDeGrafica & { dinero: Promise<SeriesDeDinero> };
type ConRitmo = ConDinero & { ritmo: Promise<RitmoEsperado | null> };
/** Sin lectura (`null`) cuando hay closer elegido: un deal no es de un closer. */
type DealsAgrupados<Grupo extends string> = Promise<Array<Record<Grupo, string | null> & { deals: number }>> | null;
type ConCitas = PropsDeGrafica & { citas: Promise<ResultadoDeCitasDelDia[]> };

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
 * todo el programa (sin closer, SKU ni canal) y de una cohorte o de un mes, así que no acompaña a un periodo de varios meses.
 */
export function objetivoDe(
  { periodo: { a }, filtroDeCohorte, claveCloser, filtrosDeSku, canal }: Pick<FiltrosDeGrafica, "periodo" | "filtroDeCohorte" | "claveCloser" | "filtrosDeSku" | "canal">,
  { meta }: Pick<SeriesDeDinero, "meta">, valor: number | null, { forma }: Pick<ConfigDeGrafica, "forma">, tramos: readonly Tramo[],
) {
  const mideLoMismo = !claveCloser && !filtrosDeSku.nombreDeSku && !filtrosDeSku.skuId && canal === undefined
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
        detalles: [{ etiqueta: nombreCorto("vendido"), porDia: (ventana) => ventana.usdPorDia, escribir: usd }],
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
        detalles: [{ etiqueta: nombreCorto("cupos_vendidos"), porDia: (ventana) => ventana.cuposPorDia, escribir: num }],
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
      detalles: [{
        etiqueta: monedas.length > 1 ? `${ventasConCaja} (todas las monedas)` : ventasConCaja,
        porDia: (ventana) => ventana.ventasConAbonoPorDia,
        escribir: num,
      }],
      registros: { metrica: "caja", soloCupo: false, moneda },
    }).map((serie) => ({ ...serie, unidad: "" }))}
    punto={puntoDe(p, titulosDePunto(p.titulo))}
  />;
}

const SIN_COMPARACION = "La comparación no se dibuja en esta gráfica.";
/** Las que reparten por grupo no dibujan la comparación: lo dicen en la nota, y el marco no la anuncia. */
function sinComparar({ filtros }: PropsDeGrafica, marco: ReturnType<typeof graficaDelPeriodo>["marco"], notas: readonly (string | null)[] = []) {
  const nota = [...notas, filtros.periodo.b ? SIN_COMPARACION : null].filter(Boolean).join(" ");
  return { ...marco, comparacion: undefined, ...(nota ? { nota } : {}) };
}

const deDia = <Fila extends { dia: string }>(filas: readonly Fila[], valor: (fila: Fila) => number) =>
  new Map(filas.map((fila) => [fila.dia, valor(fila)]));

/** La regla de `METRICAS_SIN_CLOSER`: con closer no hay cifra, y la tarjeta dice por qué en vez de mostrar el programa. */
function SinCifraConCloser({ titulo, cuenta }: { titulo: string; cuenta: string }) {
  return (
    <Card className="min-w-0">
      <CardContent>
        <figure className="space-y-3">
          <figcaption className="space-y-1">
            <h3 className="font-medium">{titulo}</h3>
            <p className="text-xs text-muted-foreground">{cuenta}</p>
          </figcaption>
          <p className="cifra text-2xl">—</p>
          <p className="text-sm text-muted-foreground">Con un closer elegido no hay cifra: un deal nace sin dueño y no es de ningún closer. Quita el filtro de closer para verla.</p>
        </figure>
      </CardContent>
    </Card>
  );
}

const CANALES_A_LA_VISTA = 5;
/**
 * Los dos grupos sin origen van siempre aparte: en neutro, como «Otros», y con su trama, para que ningún tono de canal se
 * confunda con ellos. No compiten con los canales ni caen en «Otros».
 */
const SIN_ORIGEN: ReadonlyArray<{ canal: string | null; trama: TramaDeSerie }> = [
  { canal: null, trama: "rayas" },
  { canal: CANAL_SIN_ENVIO, trama: "puntos" },
];
const CUENTA_DE_DEALS_POR_CANAL = "Cada deal, el día en que nació, por el canal del envío que lo abrió.";

async function DealsPorCanal(p: PropsDeGrafica & { titulo: string; deals: DealsAgrupados<"dia" | "canal"> }) {
  if (!p.deals) return <SinCifraConCloser titulo={p.titulo} cuenta={CUENTA_DE_DEALS_POR_CANAL} />;
  const porCanal = new Map<string | null, Map<string, number>>();
  for (const { dia, canal, deals } of await p.deals) {
    if (!dia) continue;
    const delCanal = porCanal.get(canal) ?? new Map<string, number>();
    porCanal.set(canal, delCanal.set(dia, (delCanal.get(dia) ?? 0) + deals));
  }
  const total = (porDia: ReadonlyMap<string, number>) => [...porDia.values()].reduce((suma, valor) => suma + valor, 0);
  // El orden sale del total del periodo: un canal conserva su lugar y su color en todos los tramos.
  const conOrigen = [...porCanal].flatMap(([canal, porDia]) => canal === null || canal === CANAL_SIN_ENVIO ? [] : [{ canal, porDia, total: total(porDia) }])
    .sort((x, y) => y.total - x.total || x.canal.localeCompare(y.canal));
  const otros = conOrigen.slice(CANALES_A_LA_VISTA);
  const { config, marco, titulosDePunto, series } = graficaDelPeriodo(p.filtros, "canales");
  const serieDe = (porDia: ReadonlyMap<string, number>, clave: string, color: number | TonoDeSerie, canal?: string | null): SerieDeGrafica => ({
    ...series({
      ventanas: { a: porDia, b: null }, porDia: (ventana) => ventana, detalles: [],
      registros: canal === undefined ? undefined : { metrica: "deals_creados", soloCupo: false, moneda: null, canal },
    })[0],
    clave, color, pila: "canales",
  });
  const delCanal = ({ canal, porDia }: { canal: string; porDia: ReadonlyMap<string, number> }, i: number) => serieDe(porDia, nombreDeCanalDelHub(canal), i, canal);
  const sinOrigen = SIN_ORIGEN.flatMap(({ canal, trama }) => {
    const porDia = porCanal.get(canal);
    return porDia ? [{ ...serieDe(porDia, nombreDeCanalDelHub(canal), "neutro", canal), trama }] : [];
  });
  const juntos = new Map<string, number>();
  for (const { porDia } of otros) for (const [dia, valor] of porDia) juntos.set(dia, (juntos.get(dia) ?? 0) + valor);
  const deOtros = otros.length ? serieDe(juntos, "Otros", "neutro") : null;
  return <Grafica
    {...sinComparar(p, marco)}
    tipo="barra"
    titulo={p.titulo}
    cuenta={CUENTA_DE_DEALS_POR_CANAL}
    interruptores={<InterruptoresDeGrafica origen={p.filtros.origen} clave="canales" config={config} sinUnidad />}
    unidad="deals"
    formato={num}
    series={[
      ...conOrigen.slice(0, CANALES_A_LA_VISTA).map(delCanal),
      ...(deOtros ? [{ ...deOtros, extras: deOtros.valores.map(() => [{ etiqueta: "Canales que junta", texto: num(otros.length) }]) }] : []),
      ...sinOrigen,
    ]}
    seriesDeLaTabla={otros.length ? [...conOrigen.map(delCanal), ...sinOrigen] : undefined}
    punto={puntoDe(p, titulosDePunto(p.titulo))}
  />;
}

async function AgendasYRealizadas(p: ConCitas & { titulo: string; agendas: Promise<ReadonlyMap<string, number> | null> }) {
  const [citas, agendas] = await Promise.all([p.citas, p.agendas]);
  const { config, marco, titulosDePunto, series } = graficaDelPeriodo(p.filtros, "agendas");
  const serieDe = (porDia: ReadonlyMap<string, number>, clave: string, color: number, metrica: "agendas_creadas" | "shows"): SerieDeGrafica => ({
    ...series({ ventanas: { a: porDia, b: null }, porDia: (ventana) => ventana, detalles: [], registros: { metrica, soloCupo: false, moneda: null } })[0],
    clave, color,
  });
  return <Grafica
    {...sinComparar(p, marco, [agendas ? null : "Con un closer elegido solo quedan las realizadas: agendar es del programa, no de un closer."])}
    titulo={p.titulo}
    cuenta="Agendadas: el día en que se agendó la cita. Realizadas: el día de la cita. Son fechas distintas, así que una entre la otra no es el % de show."
    interruptores={<InterruptoresDeGrafica origen={p.filtros.origen} clave="agendas" config={config} sinUnidad />}
    unidad="citas"
    formato={num}
    series={[
      ...(agendas ? [serieDe(agendas, nombreCorto("agendadas"), 0, "agendas_creadas")] : []),
      serieDe(deDia(citas, (fila) => fila.realizadas), nombreCorto("shows"), 1, "shows"),
    ]}
    punto={puntoDe(p, titulosDePunto(p.titulo))}
  />;
}

/** Los cuatro grupos suman la tarjeta Citas; cada uno abre la lista que ya lo cuenta. */
const RESULTADOS_DE_CITA = [
  { campo: "realizadas", etiqueta: nombreCorto("shows"), metrica: "shows", tono: "exito" },
  { campo: "noAsistio", etiqueta: nombreCorto("no_asistio"), metrica: "no_shows", tono: "peligro" },
  { campo: "sinResultado", etiqueta: "Sin resultado", metrica: "citas_sin_marcar", tono: "alerta" },
  { campo: "porVenir", etiqueta: "Por venir", metrica: "agendas_futuras", tono: "info" },
] as const satisfies ReadonlyArray<{ campo: keyof ResultadoDeCitasDelDia; etiqueta: string; metrica: string; tono: TonoDeSerie }>;

async function ResultadoDeLasCitas(p: ConCitas & { titulo: string }) {
  const citas = await p.citas;
  const { slug, origen, conListas, periodo, claveCloser, filtroDeCohorte, filtrosDeSku, canal } = p.filtros;
  const { config, marco, titulosDePunto, series } = graficaDelPeriodo(p.filtros, "citas");
  const sinResultado = citas.reduce((suma, fila) => suma + fila.sinResultado, 0);
  const debidas = citas.reduce((suma, fila) => suma + fila.citasQueYaDebianOcurrir, 0);
  const enlaceSinResultado = conListas && sinResultado > 0 ? urlDeLista({
    slug, origen, metrica: "citas_sin_marcar", periodo: { preset: "custom", a: periodo.a, b: null },
    claveCloser, cohorteId: filtroDeCohorte.cohorteId, ...filtrosDeSku, filtrosDeOrigen: { canal },
  }) : null;
  // Canceladas y reagendadas no son citas (ADR 0146): solo el hover del último grupo las cuenta, fuera del total.
  const fueraDelTotal = [
    { etiqueta: "Canceladas, no suman", porDia: () => deDia(citas, (fila) => fila.canceladas), escribir: num },
    { etiqueta: "Reagendadas, no suman", porDia: () => deDia(citas, (fila) => fila.reagendadas), escribir: num },
  ];
  return <Grafica
    {...sinComparar(p, marco)}
    tipo="barra"
    titulo={p.titulo}
    cuenta="Las citas del periodo, el día de la cita, por lo que pasó con ellas. Juntas suman Citas; canceladas y reagendadas no son citas."
    interruptores={<div className="space-y-2">
      <InterruptoresDeGrafica origen={origen} clave="citas" config={config} sinUnidad />
      {debidas > 0 ? <p className="text-sm">
        <span className="cifra">{num(sinResultado)}</span> de <span className="cifra">{num(debidas)}</span> citas que ya debían ocurrir no tienen resultado.
        {enlaceSinResultado ? <> <a href={enlaceSinResultado} className="text-primary underline hover:opacity-70 focus-visible:outline-2 focus-visible:outline-ring">Ver cuáles</a></> : null}
      </p> : null}
    </div>}
    unidad="citas"
    formato={num}
    series={RESULTADOS_DE_CITA.map(({ campo, etiqueta, metrica, tono }, i) => ({
      ...series({
        ventanas: { a: deDia(citas, (fila) => fila[campo]), b: null }, porDia: (ventana) => ventana,
        detalles: i === RESULTADOS_DE_CITA.length - 1 ? fueraDelTotal : [],
        registros: { metrica, soloCupo: false, moneda: null },
      })[0],
      clave: etiqueta, color: tono, pila: "citas",
    }))}
    punto={puntoDe(p, titulosDePunto(p.titulo))}
  />;
}

const CUENTA_DE_DEALS_POR_ETAPA = "Los deals creados en el periodo, en la etapa en que están hoy. No es un embudo: no dice cuántos pasaron por cada etapa.";

async function DealsPorEtapa(p: PropsDeGrafica & { titulo: string; deals: DealsAgrupados<"etapa"> }) {
  if (!p.deals) return <SinCifraConCloser titulo={p.titulo} cuenta={CUENTA_DE_DEALS_POR_ETAPA} />;
  const porEtapa = new Map((await p.deals).map((fila) => [fila.etapa, fila.deals]));
  const { slug, origen, conListas, periodo: { a, b }, claveCloser, filtroDeCohorte: { cohorteId }, filtrosDeSku, canal } = p.filtros;
  return <GraficaDeBarrasPorGrupo
    titulo={p.titulo}
    cuenta={CUENTA_DE_DEALS_POR_ETAPA}
    unidad="deals"
    grupos={ETAPAS_EN_ORDEN.map((etapa) => ({
      clave: etapa,
      etiqueta: NOMBRE_DE_ETAPA[etapa],
      cantidad: porEtapa.get(etapa) ?? 0,
      resumen: conListas ? {
        metrica: "deals_creados", soloCupo: false, moneda: null, desde: a.desde, hasta: a.hasta,
        cohorteId, nombreDeSku: filtrosDeSku.nombreDeSku ?? null, claveCloser, canal, etapa,
      } : null,
      enlace: conListas ? urlDeLista({
        slug, origen, metrica: "deals_creados", periodo: { preset: "custom", a, b: null },
        claveCloser, cohorteId, ...filtrosDeSku, filtrosDeOrigen: { canal }, subconjunto: { etapa },
      }) : null,
    }))}
    nota={b ? SIN_COMPARACION : undefined}
    punto={conListas ? { slug, origen, cargar: p.cargarResumenDePunto } : undefined}
  />;
}

/** Con un canal elegido, una cifra cuya lista no lo admite se muestra filtrada, sin enlace y con el motivo escrito. */
const admiteCanal = (metrica: Metrica, canal: string | null | undefined) => canal === undefined || listaAdmiteCanal(metrica);
const SIN_LISTA_POR_CANAL = `${MOTIVO_SIN_LISTA_POR_CANAL}.`;

const enlaceDeEscalera = ({ slug, origen, claveCloser, filtroDeCohorte: { cohorteId }, filtrosDeSku, canal }: FiltrosDeGrafica, rango: Tramo | FiltrosDeGrafica["periodo"]["a"], grupo: string) =>
  urlDeLista({
    slug, origen, metrica: "escalera", periodo: { preset: "custom", a: { desde: rango.desde, hasta: rango.hasta }, b: null },
    claveCloser, cohorteId, ...filtrosDeSku, filtrosDeOrigen: { canal }, escalera: { grupo },
  });

/**
 * Cómo se dibuja cada grupo de cierre en «Cuándo cierran», que recorre `GRUPOS_DE_VENTA`: juntos suman Ventas. Sin llamada
 * registrada va aparte, con trama: no se sabe cuándo cerró. Los grupos de deals sin vender (`null`) no son ventas y no se dibujan.
 */
const DIBUJO_DE_GRUPO: Record<GrupoDeCierre, { color: number | TonoDeSerie; trama?: TramaDeSerie } | null> = {
  cerro_en_la_llamada: { color: 0 },
  cerro_con_seguimiento: { color: 1 },
  ventas_sin_llamada: { color: "neutro", trama: "rayas" },
  perdido: null,
  sigue_abierto: null,
  no_llegaron_a_la_llamada: null,
};

type VentasPorGrupo = Promise<Array<{ dia: string | null; grupo_de_cierre: string | null; ventas: number }>>;
type NoCompraron = Promise<{ perdidos: number; siguenAbiertos: number }>;

async function CuandoCierran(p: PropsDeGrafica & { titulo: string; ventas: VentasPorGrupo; noCompraron: NoCompraron }) {
  const [filas, noCompraron] = await Promise.all([p.ventas, p.noCompraron]);
  const { conListas, canal, periodo: { a } } = p.filtros;
  const porGrupo = new Map<string | null, Map<string, number>>();
  for (const { dia, grupo_de_cierre: grupo, ventas } of filas) {
    if (!dia) continue;
    const delGrupo = porGrupo.get(grupo) ?? new Map<string, number>();
    porGrupo.set(grupo, delGrupo.set(dia, (delGrupo.get(dia) ?? 0) + ventas));
  }
  const { config, marco, titulosDePunto, series } = graficaDelPeriodo(p.filtros, "cierran");
  const conEnlaces = conListas && admiteCanal("escalera", canal);
  const seriesDeVenta = GRUPOS_DE_VENTA.flatMap((grupo): SerieDeGrafica[] => {
    const dibujo = DIBUJO_DE_GRUPO[grupo];
    if (!dibujo) return [];
    return [{
      ...series({
        ventanas: { a: porGrupo.get(grupo) ?? new Map(), b: null }, porDia: (ventana) => ventana, detalles: [],
        registros: conEnlaces ? { metrica: "escalera", soloCupo: false, moneda: null, grupo } : undefined,
      })[0],
      clave: NOMBRE_DE_GRUPO_DE_CIERRE[grupo], pila: "cierran", ...dibujo,
    }];
  });
  const enlaceDe = (grupo: GrupoDeCierre, texto: string) => conEnlaces
    ? <Enlace href={enlaceDeEscalera(p.filtros, a, grupo)} precarga="al-pasar" className="text-primary underline hover:opacity-70 focus-visible:outline-2 focus-visible:outline-ring">{texto}</Enlace>
    : texto;
  const pie = noCompraron.perdidos + noCompraron.siguenAbiertos > 0 ? <p className="text-sm">
    Además, <span className="cifra">{num(noCompraron.perdidos + noCompraron.siguenAbiertos)}</span> {noCompraron.perdidos + noCompraron.siguenAbiertos === 1 ? "deal creado en el periodo tuvo llamada y no compró" : "deals creados en el periodo tuvieron llamada y no compraron"}:{" "}
    {enlaceDe("perdido", `${num(noCompraron.perdidos)} ${noCompraron.perdidos === 1 ? "perdido" : "perdidos"}`)} · {enlaceDe("sigue_abierto", `${num(noCompraron.siguenAbiertos)} ${noCompraron.siguenAbiertos === 1 ? "sigue abierto" : "siguen abiertos"}`)}
  </p> : <p className="text-sm">Además, ningún deal creado en el periodo tuvo llamada y se quedó sin comprar.</p>;
  return <Grafica
    {...sinComparar(p, marco, [
      "«Ventas sin llamada registrada»: el deal no tiene una llamada atendida antes del pago, así que no se sabe cuándo cerró. Algunas cerraron solo por setteo (por ejemplo, por WhatsApp) y otras no tienen la llamada anotada.",
      conListas && !conEnlaces ? SIN_LISTA_POR_CANAL : null,
    ])}
    tipo="barra"
    titulo={p.titulo}
    cuenta="Las ventas del periodo, el día de la venta, por cuándo pagaron respecto a la primera llamada atendida. Juntas suman Ventas."
    interruptores={<InterruptoresDeGrafica origen={p.filtros.origen} clave="cierran" config={config} sinUnidad />}
    unidad="ventas"
    formato={num}
    series={seriesDeVenta}
    vacio="Sin ventas en este periodo."
    pie={pie}
    punto={conEnlaces ? puntoDe(p, titulosDePunto(p.titulo)) : undefined}
  />;
}

const FOTO_DE_HOY = "Foto de hoy: el periodo y la comparación no la mueven; closer, cohorte, SKU y canal sí.";

/** El resumen y el enlace de un tramo de una foto, o el motivo por el que no los hay. Lo vencido (`vencido` del catálogo) va en tono de peligro. */
function tramosDeFoto({ slug, origen, conListas, periodo: { a }, claveCloser, filtroDeCohorte: { cohorteId }, filtrosDeSku, canal }: FiltrosDeGrafica, metrica: "compromisos_verbales" | "por_cobrar_hoy") {
  const conEnlaces = conListas && admiteCanal(metrica, canal);
  return {
    deTramo: (tramo: { clave: string; vencido?: boolean }) => ({
      resumen: conEnlaces ? {
        metrica, soloCupo: false, moneda: null, desde: a.desde, hasta: a.hasta,
        cohorteId, nombreDeSku: filtrosDeSku.nombreDeSku ?? null, claveCloser, canal, tramo: tramo.clave,
      } : null,
      enlace: conEnlaces ? urlDeLista({
        slug, origen, metrica, periodo: { preset: "custom", a, b: null }, claveCloser, cohorteId, ...filtrosDeSku, filtrosDeOrigen: { canal }, tramo: tramo.clave,
      }) : null,
      ...(tramo.vencido ? { tono: "peligro" as const } : {}),
    }),
    motivo: conListas && !conEnlaces ? SIN_LISTA_POR_CANAL : null,
    punto: conEnlaces ? { slug, origen } : null,
  };
}

const enDeals = (n: number) => `${num(n)} ${n === 1 ? "deal" : "deals"}`;

async function CompromisosPorVencimiento(p: PropsDeGrafica & { titulo: string; compromisos: Promise<DealEnCompromiso[]> }) {
  const porTramo = new Map<TramoDeCompromiso, number>();
  for (const { fechaLimitePago } of await p.compromisos) {
    const tramo = tramoDeCompromiso(fechaLimitePago, p.filtros.hoy);
    porTramo.set(tramo, (porTramo.get(tramo) ?? 0) + 1);
  }
  const { deTramo, motivo, punto } = tramosDeFoto(p.filtros, "compromisos_verbales");
  return <GraficaDeBarrasPorGrupo
    titulo={p.titulo}
    cuenta="Hoy, los deals en Compromiso verbal por su fecha límite de pago. Vencido es antes de hoy: el día de la fecha aún es plazo."
    unidad="deals"
    vacio="Hoy no hay compromisos verbales."
    grupos={TRAMOS_DE_COMPROMISO.map((tramo) => ({
      clave: tramo.clave, etiqueta: tramo.nombre, cantidad: porTramo.get(tramo.clave) ?? 0, ...deTramo(tramo),
    }))}
    nota={<><p>{FOTO_DE_HOY}</p>{motivo ? <p>{motivo}</p> : null}</>}
    punto={punto ? { ...punto, cargar: p.cargarResumenDePunto } : undefined}
  />;
}

async function PorCobrarHoy(p: PropsDeGrafica & { titulo: string; porCobrar: Promise<Cartera> }) {
  const { conSaldo, sinSaldoCalculable } = await p.porCobrar;
  const porTramo = new Map<TramoPorCobrar, { saldo: number; deals: number }>();
  for (const { saldo, diasDeAtraso } of conSaldo) {
    const tramo = tramoPorCobrar(diasDeAtraso);
    const suma = porTramo.get(tramo) ?? { saldo: 0, deals: 0 };
    porTramo.set(tramo, { saldo: suma.saldo + saldo, deals: suma.deals + 1 });
  }
  const { deTramo, motivo, punto } = tramosDeFoto(p.filtros, "por_cobrar_hoy");
  return <GraficaDeBarrasPorGrupo
    titulo={p.titulo}
    cuenta="Hoy, el saldo de los deals en Abonado, por su fecha límite de pago. No es «Por cobrar» de Dinero, que mira solo las ventas del periodo: esto es todo lo que se debe hoy."
    unidad="USD"
    vacio="Hoy no hay saldos por cobrar."
    grupos={TRAMOS_POR_COBRAR.map((tramo) => {
      const suma = porTramo.get(tramo.clave);
      return {
        clave: tramo.clave, etiqueta: tramo.nombre, cantidad: suma?.saldo ?? 0, texto: usd(suma?.saldo ?? 0), detalle: enDeals(suma?.deals ?? 0), ...deTramo(tramo),
      };
    })}
    nota={<>
      {sinSaldoCalculable > 0 ? <p className="text-foreground">
        Además, <span className="cifra">{enDeals(sinSaldoCalculable)}</span>{` en Abonado ${sinSaldoCalculable === 1 ? "no tiene saldo calculable" : "no tienen saldo calculable"} (sin valor vendido o con abonos en otra moneda): no ${sinSaldoCalculable === 1 ? "suma" : "suman"} aquí ni ${sinSaldoCalculable === 1 ? "cuenta" : "cuentan"} como cero.`}
      </p> : null}
      <p>{FOTO_DE_HOY}</p>
      {motivo ? <p>{motivo}</p> : null}
    </>}
    punto={punto ? { ...punto, cargar: p.cargarResumenDePunto } : undefined}
  />;
}

const PARAMETRO_DE_METRICA_POR_CLOSER = "por_closer";
const PARAMETRO_DE_MONEDA_POR_CLOSER = "moneda_por_closer";
/** Cada métrica, con la lista que abre: el criterio de closer escrito en la tarjeta sale de su ficha. */
const METRICAS_POR_CLOSER = [
  { clave: "citas", etiqueta: nombreCorto("citas"), lista: "agendas", unidad: "citas", valor: (fila: FilaPorCloser) => fila.agendas, sinResultado: true },
  { clave: "realizadas", etiqueta: nombreCorto("shows"), lista: "shows", unidad: "citas", valor: (fila: FilaPorCloser) => fila.llamadasConShow, sinResultado: true },
  { clave: "ventas", etiqueta: nombreCorto("ventas"), lista: "cierres", unidad: "ventas", valor: (fila: FilaPorCloser) => fila.cierres },
  { clave: "cupos", etiqueta: nombreCorto("cupos_vendidos"), lista: "skus_vendidos", soloCupo: true, unidad: "cupos", valor: (fila: FilaPorCloser) => fila.cupos },
  { clave: "vendido", etiqueta: nombreCorto("vendido"), lista: "contratado", unidad: "USD", valor: (fila: FilaPorCloser) => fila.vendidoUsd },
  { clave: "caja", etiqueta: nombreCorto("entro_a_caja"), lista: "caja", unidad: null, valor: (fila: FilaPorCloser, moneda: string) => fila.caja.find((caja) => caja.moneda === moneda)?.total ?? 0 },
  { clave: "deals", etiqueta: "Deals", lista: "deals_por_dueno", unidad: "deals", valor: (fila: FilaPorCloser) => fila.deals },
] as const satisfies ReadonlyArray<{ clave: string; etiqueta: string; lista: Metrica; unidad: string | null; valor: (fila: FilaPorCloser, moneda: string) => number; soloCupo?: boolean; sinResultado?: boolean }>;

async function PorCloser(p: PropsDeGrafica & { titulo: string; porCloser: Promise<FilaPorCloser[]> }) {
  const filas = await p.porCloser;
  const { slug, origen, conListas, periodo: { a, b }, claveCloser: elegido, filtroDeCohorte: { cohorteId }, filtrosDeSku, canal } = p.filtros;
  const [ruta, query] = origen.split("?");
  const busqueda = Object.fromEntries(new URLSearchParams(query));
  const metrica = METRICAS_POR_CLOSER.find((opcion) => opcion.clave === busqueda[PARAMETRO_DE_METRICA_POR_CLOSER]) ?? METRICAS_POR_CLOSER[0];
  const monedas = [...new Set(["USD", ...filas.flatMap((fila) => fila.caja.map((caja) => caja.moneda))])];
  // Sin moneda en la URL arranca en la que tiene caja en el periodo; con las dos, USD.
  const conCaja = (posible: string) => filas.some((fila) => fila.caja.some((caja) => caja.moneda === posible && caja.total !== 0));
  const moneda = monedas.find((posible) => posible === busqueda[PARAMETRO_DE_MONEDA_POR_CLOSER])
    ?? (conCaja("USD") ? "USD" : monedas.find(conCaja) ?? "USD");
  const esCaja = metrica.clave === "caja";
  const soloCupo = "soloCupo" in metrica;
  const conEnlaces = conListas && admiteCanal(metrica.lista, canal);
  const criterio = criterioDeCloserDeLista(metrica.lista);
  // La fila sin closer solo se ve si suma algo en la métrica elegida.
  const ordenadas = filas
    .map((fila) => ({ fila, valor: metrica.valor(fila, moneda), etiqueta: fila.closerId ?? sinCloserDe(metrica.lista) }))
    .filter(({ fila, valor }) => valor !== 0 || Boolean(fila.closerId))
    .sort((x, y) => y.valor - x.valor || x.etiqueta.localeCompare(y.etiqueta));
  return <GraficaDeBarrasPorGrupo
    titulo={p.titulo}
    cuenta={`${metrica.etiqueta} del periodo, de mayor a menor.${criterio ? ` Se le cuenta a ${TEXTO_DE_CRITERIO_DE_CLOSER[criterio]}.` : ""}${esCaja ? " Una moneda a la vez, sin convertir." : ""}`}
    unidad={metrica.unidad ?? moneda}
    interruptores={<div className="flex flex-wrap gap-x-4 gap-y-2">
      <GrupoDeInterruptores nombre="Métrica" opciones={METRICAS_POR_CLOSER.map((opcion) => ({
        etiqueta: opcion.etiqueta, activa: opcion.clave === metrica.clave,
        href: urlConSeccion(ruta, busqueda, opcion.clave, { parametro: PARAMETRO_DE_METRICA_POR_CLOSER }),
      }))} />
      {esCaja && monedas.length > 1 ? <GrupoDeInterruptores nombre="Moneda" opciones={monedas.map((opcion) => ({
        etiqueta: opcion, activa: opcion === moneda,
        href: urlConSeccion(ruta, busqueda, opcion, { parametro: PARAMETRO_DE_MONEDA_POR_CLOSER }),
      }))} /> : null}
    </div>}
    grupos={ordenadas.map(({ fila, valor, etiqueta }) => ({
      clave: fila.clave,
      etiqueta: fila.clave === elegido ? `${etiqueta} (closer elegido)` : etiqueta,
      cantidad: valor,
      texto: metrica.clave === "vendido" ? usd(valor) : esCaja ? monto(valor, moneda) : num(valor),
      ...("sinResultado" in metrica ? { detalle: `${num(fila.estadosDeCitas.sinResultado)} sin resultado` } : {}),
      // Con closer elegido se ve el equipo entero (ADR 0023): el suyo conserva el color de la marca y los demás van en neutro.
      ...(elegido && fila.clave !== elegido ? { tono: "neutro" as const } : {}),
      resumen: conEnlaces ? {
        metrica: metrica.lista, soloCupo, moneda: esCaja ? moneda : null, desde: a.desde, hasta: a.hasta,
        cohorteId, nombreDeSku: filtrosDeSku.nombreDeSku ?? null, claveCloser: fila.clave, canal,
      } : null,
      enlace: conEnlaces ? urlDeLista({
        slug, origen, metrica: metrica.lista, soloCupo, moneda: esCaja ? moneda : undefined, periodo: { preset: "custom", a, b: null },
        claveCloser: fila.clave, cohorteId, ...filtrosDeSku, filtrosDeOrigen: { canal },
      }) : null,
    }))}
    nota={<>
      {"sinResultado" in metrica ? <p>Una cita sin resultado no dice si se realizó: mientras falten, esta gráfica no sirve para comparar a nadie. No hay tasas por closer.</p> : null}
      {b ? <p>{SIN_COMPARACION}</p> : null}
      {conListas && !conEnlaces ? <p>{SIN_LISTA_POR_CANAL}</p> : null}
    </>}
    punto={conEnlaces ? { slug, origen, cargar: p.cargarResumenDePunto } : undefined}
  />;
}

type PropsDeLaPestana = ConRitmo & ConCitas & {
  agendas: Promise<ReadonlyMap<string, number> | null>;
  dealsPorCanal: DealsAgrupados<"dia" | "canal">;
  dealsPorEtapa: DealsAgrupados<"etapa">;
  ventasPorGrupo: VentasPorGrupo;
  noCompraron: NoCompraron;
  compromisos: Promise<DealEnCompromiso[]>;
  porCobrar: Promise<Cartera>;
  /** Sin ver al equipo comercial el servidor no lo carga (`null`) y el bloque no existe. */
  porCloser: Promise<FilaPorCloser[]> | null;
};

/** La pestaña Gráficas del Hub de un programa: cada bloque responde una pregunta. */
export function GraficasDelHub({ dinero, ritmo, citas, agendas, dealsPorCanal, dealsPorEtapa, ventasPorGrupo, noCompraron, compromisos, porCobrar, porCloser, ...resto }: PropsDeLaPestana) {
  const titulos = {
    cupos: nombreCorto("cupos_vendidos"), vendido: nombreCorto("vendido"), caja: nombreCorto("entro_a_caja"),
    canales: "Deals creados por canal", agendas: "Agendadas y realizadas", citas: "Resultado de las citas", etapas: "Deals por etapa de hoy",
    cierran: "Cuándo cierran", compromisos: "Compromisos verbales por vencimiento", porCobrar: "Por cobrar hoy, por antigüedad", porCloser: "Por closer",
  };
  return (
    <div className="space-y-8">
      <BloqueDeGraficas pregunta="¿Vamos a llegar?">
        <GraficaPendiente titulo={titulos.cupos}><CuposVendidos titulo={titulos.cupos} dinero={dinero} ritmo={ritmo} {...resto} /></GraficaPendiente>
        <GraficaPendiente titulo={titulos.vendido}><Vendido titulo={titulos.vendido} dinero={dinero} ritmo={ritmo} {...resto} /></GraficaPendiente>
        <GraficaPendiente titulo={titulos.caja}><EntroACaja titulo={titulos.caja} dinero={dinero} {...resto} /></GraficaPendiente>
      </BloqueDeGraficas>
      <BloqueDeGraficas pregunta="¿Entra suficiente?">
        <GraficaPendiente titulo={titulos.canales}><DealsPorCanal titulo={titulos.canales} deals={dealsPorCanal} {...resto} /></GraficaPendiente>
        <GraficaPendiente titulo={titulos.agendas}><AgendasYRealizadas titulo={titulos.agendas} citas={citas} agendas={agendas} {...resto} /></GraficaPendiente>
      </BloqueDeGraficas>
      <BloqueDeGraficas pregunta="¿Qué pasa con las citas y los deals?">
        <GraficaPendiente titulo={titulos.citas}><ResultadoDeLasCitas titulo={titulos.citas} citas={citas} {...resto} /></GraficaPendiente>
        <GraficaPendiente titulo={titulos.etapas}><DealsPorEtapa titulo={titulos.etapas} deals={dealsPorEtapa} {...resto} /></GraficaPendiente>
      </BloqueDeGraficas>
      <BloqueDeGraficas pregunta="¿Dónde está la plata?">
        <GraficaPendiente titulo={titulos.cierran}><CuandoCierran titulo={titulos.cierran} ventas={ventasPorGrupo} noCompraron={noCompraron} {...resto} /></GraficaPendiente>
        <GraficaPendiente titulo={titulos.compromisos}><CompromisosPorVencimiento titulo={titulos.compromisos} compromisos={compromisos} {...resto} /></GraficaPendiente>
        <GraficaPendiente titulo={titulos.porCobrar}><PorCobrarHoy titulo={titulos.porCobrar} porCobrar={porCobrar} {...resto} /></GraficaPendiente>
      </BloqueDeGraficas>
      {porCloser ? <BloqueDeGraficas pregunta="¿Quién?">
        <GraficaPendiente titulo={titulos.porCloser}><PorCloser titulo={titulos.porCloser} porCloser={porCloser} {...resto} /></GraficaPendiente>
      </BloqueDeGraficas> : null}
    </div>
  );
}
