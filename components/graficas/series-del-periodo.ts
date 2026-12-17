import type { ComparacionDeGrafica, ResumenDePunto, SerieDeGrafica } from "@/components/graficas/contrato";
import { diasEntre, sumarDias } from "@/lib/dias-habiles";
import { fecha } from "@/lib/format";
import type { Rango } from "@/lib/queries/dashboard";
import type { ContextoDeVista } from "@/lib/queries/vista-dashboard";
import { urlDeLista } from "@/lib/queries/vista-metrica";
import {
  configDeGraficaEnOrigen,
  desplazarAlEjeDeA,
  diaCorto,
  etiquetaDeTramo,
  nombreDeMes,
  pasoPorDefecto,
  tramosDe,
  valoresPorTramo,
  type ConfigDeGrafica,
  type Tramo,
} from "@/lib/series-pasos";

/** Los filtros del Hub que siguen todas las gráficas de la pestaña. */
export interface FiltrosDeGrafica extends Pick<ContextoDeVista, "periodo" | "filtroDeCohorte" | "claveCloser" | "filtrosDeSku" | "canal"> {
  slug: string;
  origen: string;
  hoy: string;
  /** Sin equipo comercial, ningún punto lleva enlace ni resumen. */
  conListas: boolean;
}

type PorDia = ReadonlyMap<string, number>;

/**
 * Qué se dibuja de cada ventana: la serie, lo que el hover suma al lado y los registros que abre un punto. Sin registros
 * el punto no abre nada; su `canal` reemplaza el de la barra (una serie por canal).
 */
interface SerieDelPeriodo<Ventana> {
  ventanas: { a: Ventana; b: Ventana | null };
  porDia: (ventana: Ventana) => PorDia;
  detalles: ReadonlyArray<{ etiqueta: string; porDia: (ventana: Ventana) => PorDia; escribir: (valor: number) => string }>;
  registros?: Pick<ResumenDePunto, "metrica" | "soloCupo" | "moneda"> & Partial<Pick<ResumenDePunto, "canal" | "etapa" | "grupo">>;
}

function nombreDeRango(rango: Rango): string {
  if (rango.desde === rango.hasta) return diaCorto(rango.desde);
  const mismoMes = rango.desde.slice(0, 7) === rango.hasta.slice(0, 7);
  return mismoMes && rango.desde.endsWith("-01") ? nombreDeMes(rango.desde) : `${diaCorto(rango.desde)} a ${diaCorto(rango.hasta)}`;
}

function nombresDeLeyenda({ periodo, filtroDeCohorte }: FiltrosDeGrafica) {
  const { codigo, opciones, cohorteIdDeB, cohorteId } = filtroDeCohorte;
  const nombreA = codigo ?? nombreDeRango(periodo.a);
  if (!periodo.b) return { nombreA, nombreB: null };
  const codigoDeB = opciones.find((opcion) => opcion.id === cohorteIdDeB)?.codigo;
  const nombreB = cohorteIdDeB && cohorteIdDeB !== cohorteId && codigoDeB
    ? `${codigoDeB} al mismo día de venta`
    : `${nombreDeRango(periodo.b)} al mismo día`;
  return { nombreA, nombreB: nombreB === nombreA ? `${nombreB} (comparación)` : nombreB };
}

function frescuraDe(tramos: Tramo[], { paso }: ConfigDeGrafica, hasta: string): string {
  const ultimo = tramos.at(-1);
  const enCurso = { dia: "el último día", semana: "la última semana", mes: "el último mes" }[paso];
  return `Datos hasta ${fecha(ultimo?.hasta ?? hasta)}${ultimo?.enCurso ? ` · ${enCurso} sigue en curso` : ""}`;
}

function sufijoDePunto({ desde }: Tramo, { paso, forma }: ConfigDeGrafica): string {
  const acumulado = forma === "acum";
  if (paso === "dia") return `${acumulado ? "hasta el " : ""}${diaCorto(desde)}`;
  if (paso === "semana") return `${acumulado ? "hasta la " : ""}semana del ${diaCorto(desde)}`;
  return `${acumulado ? "hasta " : ""}${nombreDeMes(desde).toLowerCase()}`;
}

/**
 * Lo que comparte toda gráfica del periodo: sus interruptores, el eje, la leyenda, la frescura y cómo una serie por día
 * se vuelve puntos que abren sus registros, con la comparación alineada. No lee la base ni sabe qué métrica dibuja.
 */
export function graficaDelPeriodo(filtros: FiltrosDeGrafica, clave: string) {
  const { slug, origen, hoy, conListas, claveCloser, filtrosDeSku, filtroDeCohorte, canal, periodo: { a, b } } = filtros;
  const config = configDeGraficaEnOrigen(origen, clave, { unidad: "cupos", paso: pasoPorDefecto(a), forma: "acum" }, { unidadFija: "cupos" });
  const tramos = tramosDe(a, config.paso, hoy);
  const { nombreA, nombreB } = nombresDeLeyenda(filtros);

  function serieDe<Ventana>(serie: SerieDelPeriodo<Ventana>, ventana: Ventana, rango: Rango): SerieDeGrafica {
    const esB = rango === b;
    const cohorteId = esB ? filtroDeCohorte.cohorteIdDeB : filtroDeCohorte.cohorteId;
    const salto = diasEntre(a.desde, rango.desde);
    const valoresDe = (porDia: PorDia) => {
      const eje = esB ? desplazarAlEjeDeA(porDia, a, rango) : { porDia, hastaDatos: undefined };
      return valoresPorTramo(eje.porDia, tramos, config.forma, eje.hastaDatos);
    };
    const valores = valoresDe(serie.porDia(ventana));
    const detalles = serie.detalles.map((detalle) => ({ detalle, valores: valoresDe(detalle.porDia(ventana)) }));
    const { registros } = serie;
    const resumenes = !conListas ? undefined : tramos.map((tramo, i): ResumenDePunto | null => valores[i] === null || !registros ? null : {
      canal,
      ...registros,
      desde: config.forma === "acum" ? rango.desde : sumarDias(tramo.desde, salto),
      hasta: sumarDias(tramo.hasta, salto),
      cohorteId,
      nombreDeSku: filtrosDeSku.nombreDeSku ?? null,
      claveCloser,
    });
    return {
      clave: esB ? nombreB! : nombreA,
      valores,
      extras: valores.map((_, i) => detalles.map(({ detalle, valores: deDetalle }) => ({ etiqueta: detalle.etiqueta, texto: detalle.escribir(deDetalle[i] ?? 0) }))),
      ...(resumenes ? {
        resumenes,
        enlaces: resumenes.map((punto) => punto && urlDeLista({
          slug, origen, metrica: punto.metrica, soloCupo: punto.soloCupo, moneda: punto.moneda ?? undefined,
          periodo: { preset: "custom", a: { desde: punto.desde, hasta: punto.hasta }, b: null }, claveCloser, cohorteId, ...filtrosDeSku,
          filtrosDeOrigen: { canal: punto.canal }, subconjunto: { etapa: punto.etapa }, escalera: { grupo: punto.grupo },
        })),
      } : {}),
      ...(esB ? { punteada: true } : {}),
    };
  }

  return {
    config,
    tramos,
    /** Lo que `Grafica` recibe igual en todas. */
    marco: {
      dias: tramos.map((tramo) => tramo.desde),
      etiquetas: tramos.map(etiquetaDeTramo),
      frescura: frescuraDe(tramos, config, a.hasta),
      comparacion: nombreB ? { texto: "contra la comparación elegida", pares: [{ actual: nombreA, referencia: nombreB }] } satisfies ComparacionDeGrafica : undefined,
    },
    titulosDePunto: (titulo: string) => tramos.map((tramo) => `${titulo} · ${sufijoDePunto(tramo, config)}`),
    /** La serie del periodo y, si se compara, la de la comparación sobre el mismo eje. */
    series: <Ventana>(serie: SerieDelPeriodo<Ventana>): SerieDeGrafica[] => [
      serieDe(serie, serie.ventanas.a, a),
      ...(b && serie.ventanas.b ? [serieDe(serie, serie.ventanas.b, b)] : []),
    ],
  };
}
