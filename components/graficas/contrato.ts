import type { EntradaDetalleDePunto } from "@/app/(app)/p/[programa]/hub/acciones-graficas";
import { abreviado } from "@/lib/format";
import type { EntradaDeCifra } from "@/lib/metricas/cifra";

export type TonoDeSerie = "neutro" | "info" | "alerta" | "exito" | "peligro";
export type TramaDeSerie = "rayas" | "puntos";

export interface SerieDeGrafica {
  clave: string;
  valores: Array<number | null>;
  /** Barra o línea para ESTA serie: una gráfica puede mezclar las dos (420). Sin él, el `tipo` de la gráfica. */
  tipo?: "linea" | "barra";
  /** 1 = el eje de la derecha (`unidadSecundaria`): dos unidades nunca comparten eje (COP y USD, COP y agendas). */
  eje?: 0 | 1;
  /** La unidad que el tooltip escribe tras el valor; "" cuando el texto ya la trae ("COP 900.000"). */
  unidad?: string;
  punteada?: boolean;
  /** Lo esperado, no lo que pasó: tenue y a puntos, sin círculos, valores escritos ni clic. */
  esperado?: boolean;
  /** La posición en la paleta de la gráfica, o un tono de Tinta para un grupo que no es uno más (Otros, Sin UTM). */
  color?: number | TonoDeSerie;
  /** Las barras con la misma pila se apilan: cada tramo suma sus grupos. */
  pila?: string;
  /** Una barra con trama: un grupo que no es uno más (sin origen) se distingue por la textura, no solo por el color. */
  trama?: TramaDeSerie;
  enlaces?: Array<string | null>;
  extras?: Array<Array<{ etiqueta: string; texto: string }>>;
  resumenes?: Array<ResumenDePunto | null>;
}

/**
 * Lo que una serie necesita para que el clic en un punto abra su explicación (420, la del 419): la entrada de la Cifra
 * sin valor ni periodo, que el punto completa. Es serializable: el cliente arma la Cifra con `armarCifra` al hacer clic.
 */
export interface ExplicacionDeSerie {
  entrada: Omit<EntradaDeCifra, "valor" | "periodo" | "comparacion" | "lista" | "linea">;
  /** El chip de "Calculada con" del punto: "Día" o "Semana". */
  paso: string;
  /** Contra qué se compara el punto: "el día anterior", "la semana anterior". */
  anterior: string;
  /** "acumulado hasta" cuando la forma es Acumulado. */
  prefijo?: string;
  /** Por qué un punto no tiene valor. */
  motivoVacio: string;
}

/** Los registros que abre un punto. La métrica permitida la decide la acción que los lee. */
export type ResumenDePunto = Omit<EntradaDetalleDePunto, "slug" | "origen">;

export interface ComparacionDeGrafica {
  texto: string;
  pares: Array<{ actual: string; referencia: string }>;
}

export interface MetaDeGrafica {
  etiqueta: string;
  valores: Array<number | null>;
  color?: number;
}

export interface EntradaDeGrafica {
  tipo?: "linea" | "barra";
  unidad: string;
  dias: string[];
  etiquetas: string[];
  series: SerieDeGrafica[];
  comparacion?: ComparacionDeGrafica;
  meta?: MetaDeGrafica;
  escribir: (valor: number) => string;
  /** El formato de una serie en particular, por su clave (una gráfica con COP y agendas). */
  formatos?: Readonly<Record<string, (valor: number) => string>>;
  /** La unidad del eje de la derecha; sin ella hay un solo eje. */
  unidadSecundaria?: string;
  /** Deslizador abajo para acercar (solo por día). */
  zoom?: boolean;
  /** Una línea al pie del tooltip ("Clic para ver cómo se calcula"). */
  pista?: string;
}

export interface ModeloDeGrafica {
  tipo: "linea" | "barra";
  unidad: string;
  dias: string[];
  etiquetas: string[];
  series: Array<SerieDeGrafica & { textos: Array<string | null> }>;
  meta?: { etiqueta: string; textos: Array<string | null> };
  unidadSecundaria?: string;
  zoom?: boolean;
  pista?: string;
  comparacion?: ComparacionDeGrafica & {
    cambios: Record<string, Array<{ numero: string; porcentaje: string } | null>>;
  };
}

export interface FilaDeTabla {
  dia: string;
  etiqueta: string;
  celdas: Array<{ clave: string; texto: string; enlace: string | null }>;
}

const signo = (valor: number) => valor > 0 ? "+" : valor < 0 ? "−" : "";

/** Convierte datos de negocio y su formateador en el modelo serializable del cliente. */
export function crearModeloGrafica(entrada: EntradaDeGrafica): ModeloDeGrafica {
  const escribirDe = (clave: string) => entrada.formatos?.[clave] ?? entrada.escribir;
  const series = entrada.series.map((serie) => ({
    ...serie,
    textos: serie.valores.map((valor) => valor === null ? null : escribirDe(serie.clave)(valor)),
  }));
  const porClave = new Map(series.map((serie) => [serie.clave, serie]));
  const cambios: NonNullable<ModeloDeGrafica["comparacion"]>["cambios"] = {};

  for (const par of entrada.comparacion?.pares ?? []) {
    const actual = porClave.get(par.actual);
    const referencia = porClave.get(par.referencia);
    cambios[par.actual] = entrada.dias.map((_, i) => {
      const a = actual?.valores[i];
      const b = referencia?.valores[i];
      if (a === null || a === undefined || b === null || b === undefined) return null;
      const delta = a - b;
      return {
        numero: `${signo(delta)}${escribirDe(par.actual)(Math.abs(delta))}`,
        porcentaje: b === 0 ? "—" : `${signo(delta)}${Math.round(Math.abs(delta / b) * 100)} %`,
      };
    });
  }

  return {
    tipo: entrada.tipo ?? "linea",
    unidad: entrada.unidad,
    dias: entrada.dias,
    etiquetas: entrada.etiquetas,
    series,
    meta: entrada.meta ? {
      etiqueta: entrada.meta.etiqueta,
      textos: entrada.meta.valores.map((valor) => valor === null ? null : entrada.escribir(valor)),
    } : undefined,
    comparacion: entrada.comparacion ? { ...entrada.comparacion, cambios } : undefined,
    ...(entrada.unidadSecundaria ? { unidadSecundaria: entrada.unidadSecundaria } : {}),
    ...(entrada.zoom ? { zoom: true } : {}),
    ...(entrada.pista ? { pista: entrada.pista } : {}),
  };
}

/** La unidad que el tooltip escribe tras el valor de una serie. */
function unidadDeSerie(modelo: ModeloDeGrafica, serie: SerieDeGrafica): string {
  if (serie.unidad !== undefined) return serie.unidad;
  return serie.eje === 1 && modelo.unidadSecundaria ? modelo.unidadSecundaria : modelo.unidad;
}

export function filasDeTabla(modelo: ModeloDeGrafica): FilaDeTabla[] {
  return modelo.dias.map((dia, i) => ({
    dia,
    etiqueta: modelo.etiquetas[i],
    celdas: [...modelo.series.map((serie) => ({
      clave: serie.clave,
      texto: serie.textos[i] ?? "—",
      enlace: serie.enlaces?.[i] ?? null,
    })), ...(modelo.meta ? [{ clave: modelo.meta.etiqueta, texto: modelo.meta.textos[i] ?? "—", enlace: null }] : [])],
  }));
}

/** Lo que Recharts lee de un punto: su posición en el modelo y un valor por serie. `null` es un hueco, nunca cero. */
export type FilaDeGrafica = { punto: number } & Record<string, number | null>;

/** La serie viaja por posición: su clave es texto libre y Recharts leería un punto o un corchete como una ruta. */
export const trazoDeSerie = (serie: number) => `s${serie}`;

export function filasDeGrafica(modelo: ModeloDeGrafica): FilaDeGrafica[] {
  return modelo.dias.map((_, punto) => ({
    punto,
    ...Object.fromEntries(modelo.series.map((serie, i) => [trazoDeSerie(i), serie.valores[punto] ?? null])),
  }));
}

export interface EjeDeGrafica { id: 0 | 1; unidad: string; series: number[] }

/** Izquierda y, si alguna serie lo pide, derecha: dos unidades nunca comparten eje. */
export function ejesDeGrafica(modelo: ModeloDeGrafica): EjeDeGrafica[] {
  const seriesDe = (id: 0 | 1) => modelo.series.flatMap((serie, i) => (serie.eje ?? 0) === id ? [i] : []);
  const derecha = seriesDe(1);
  return [
    { id: 0, unidad: modelo.unidad, series: seriesDe(0) },
    ...(modelo.unidadSecundaria || derecha.length ? [{ id: 1 as const, unidad: modelo.unidadSecundaria ?? "", series: derecha }] : []),
  ];
}

/** La serie y el punto que abre un clic. El punto sale de la fila: con zoom, la posición en pantalla ya no es la del modelo. */
export function puntoDeClic(modelo: ModeloDeGrafica, trazo: string, fila: FilaDeGrafica): { serie: number; punto: number } | null {
  const i = modelo.series.findIndex((_, indice) => trazoDeSerie(indice) === trazo);
  const serie = modelo.series[i];
  if (!serie || (serie.valores[fila.punto] ?? null) === null) return null;
  // Una comparación solo abre si trae su resumen.
  const abre = serie.resumenes ? Boolean(serie.resumenes[fila.punto]) : !serie.punteada && !serie.esperado;
  return abre ? { serie: i, punto: fila.punto } : null;
}

const FRANJA_MINIMA = 8;

/** El tramo vertical que abre cada serie en un punto, sin cruces. Las pegadas se corren hacia abajo: en cero, la barra baja conserva su cuerpo y las líneas usan el espacio del eje. */
export function franjasDeClic(posiciones: number[], alcance: number): { desde: number; hasta: number }[] {
  const orden = posiciones.map((_, i) => i).sort((a, b) => posiciones[a] - posiciones[b]);
  const centros: number[] = [];
  for (const i of orden) centros.push(Math.max(posiciones[i], (centros.at(-1) ?? -Infinity) + FRANJA_MINIMA));
  const franjas: { desde: number; hasta: number }[] = [];
  orden.forEach((i, lugar) => {
    const centro = centros[lugar];
    franjas[i] = {
      desde: Math.max(centro - alcance, (centro + (centros[lugar - 1] ?? -Infinity)) / 2),
      hasta: Math.min(centro + alcance, (centro + (centros[lugar + 1] ?? Infinity)) / 2),
    };
  });
  return franjas;
}

/** Con más puntos que esto solo el último lleva su valor escrito: el resto estorba y vive en el tooltip y la tabla. */
const ETIQUETAS_HASTA = 8;

export interface TrazoDeGrafica {
  tipo: "linea" | "barra";
  /** La referencia de una comparación: gris y sin valores escritos, para que mande la serie que se mira. */
  comparacion: boolean;
  esperado: boolean;
  /** La posición en la paleta de Tinta, o un tono. */
  color: number | TonoDeSerie;
  /** Apilada: sin valores escritos ni esquinas redondas, que se cruzarían entre grupos. */
  apilada: boolean;
  trama?: TramaDeSerie;
  area: boolean;
  /** En una mixta las barras van suaves, para que la línea se lea encima. */
  suave: boolean;
  /** El valor escrito sobre cada punto, corto como en el eje, o `null`: el completo vive en el tooltip y la tabla. */
  escritos: Array<string | null>;
}

/** Cómo se dibuja cada serie, en el orden del modelo. */
export function trazosDeGrafica(modelo: ModeloDeGrafica): TrazoDeGrafica[] {
  const tipos = modelo.series.map((serie) => serie.tipo ?? modelo.tipo);
  const mixta = new Set(tipos).size > 1;
  const comparaciones = modelo.series.map((serie) => serie.punteada === true && serie.color === undefined);
  const referencias = modelo.series.map((serie, i) => comparaciones[i] || serie.esperado === true);
  const principales = referencias.filter((referencia) => !referencia).length;
  return modelo.series.map((serie, i) => {
    const ultimo = serie.valores.findLastIndex((valor) => valor !== null);
    const escribe = !referencias[i] && !mixta && !serie.pila;
    return {
      tipo: tipos[i],
      comparacion: comparaciones[i],
      esperado: serie.esperado === true,
      color: serie.color ?? i,
      apilada: serie.pila !== undefined,
      ...(serie.trama ? { trama: serie.trama } : {}),
      area: tipos[i] === "linea" && !referencias[i] && !mixta && principales === 1,
      suave: tipos[i] === "barra" && mixta,
      escritos: serie.valores.map((valor, punto) => escribe && valor !== null && (modelo.dias.length <= ETIQUETAS_HASTA || punto === ultimo) ? abreviado(valor) : null),
    };
  });
}

export interface DetalleDePunto {
  titulo: string;
  series: Array<{ serie: number; clave: string; valor: string; cambio: string | null; extras: Array<{ etiqueta: string; texto: string }> }>;
}

/** Lo que dice el tooltip. El cambio va en la línea de la referencia: "C2 al mismo día: 9 cupos (+3, +33 %)". */
export function detalleDePunto(modelo: ModeloDeGrafica, punto: number, visibles: readonly number[]): DetalleDePunto {
  const cambiosPorReferencia = new Map((modelo.comparacion?.pares ?? []).map((par) => [par.referencia, modelo.comparacion?.cambios[par.actual]?.[punto]]));
  return {
    titulo: modelo.etiquetas[punto] ?? modelo.dias[punto] ?? "",
    series: visibles.flatMap((i) => {
      const serie = modelo.series[i];
      const texto = serie.textos[punto] ?? null;
      if (texto === null) return [];
      const cambio = cambiosPorReferencia.get(serie.clave);
      return [{
        serie: i,
        clave: serie.clave,
        valor: `${texto} ${unidadDeSerie(modelo, serie)}`.trim(),
        cambio: cambio ? `${cambio.numero}, ${cambio.porcentaje}` : null,
        extras: serie.extras?.[punto] ?? [],
      }];
    }),
  };
}
