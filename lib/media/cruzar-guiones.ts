/**
 * Dice qué guiones se grabaron, en qué archivo y en qué segundos, comparando textos y sin IA (ticket 582). Una palabra rara pesa más
 * que una común: así dos guiones del mismo tema no se confunden por sus muletillas. Primero ubica los tramos con palabras raras del
 * guion y solo ahí alinea palabra por palabra.
 */

/** Lo dicho, con el segundo en que empieza y en que termina. */
export type Palabra = readonly [texto: string, desde: number, hasta: number];

export type ArchivoOido = { id: string; palabras: readonly Palabra[] };

/** `parecido` es la parte del guion que se dijo; `final`, la de su último quinto: una toma que se corta la tiene baja. De 0 a 1. */
export type Toma = { archivoId: string; desde: number; hasta: number; parecido: number; final: number };

export type GuionCruzado = {
  guionId: string;
  /** `muy_corto`: con tan pocas palabras coincide por azar, y no se busca. */
  estado: "grabado" | "dudoso" | "no_encontrado" | "muy_corto";
  toma: Toma | null;
  otrasTomas: Toma[];
  /** Otro guion que también se dijo casi entero en ese mismo tramo: suelen compartir el cuerpo. */
  seParece: string | null;
};

export type TramoSinGuion = { archivoId: string; desde: number; hasta: number; texto: string };

export type Cruce = { guiones: GuionCruzado[]; sinGuion: TramoSinGuion[] };

/** El cruce guardado, con los videos que nombra: al repetir la búsqueda, la lista de la carpeta se vuelve a leer. */
export type Propuesta = Cruce & { videos: { id: string; nombre: string; huella: string }[] };

/** Medidos con una grabación real (ticket 582): cambiarlos pide volver a medir. */
const HUECO = 0.1;
const CAMBIADA = -0.4;
const MINIMO = 0.12;
const GRABADO = 0.6;
const TROZO = 80;
const RARA = 2;
/** Lo dicho del guion más lo propio de lo dicho; una coincidencia perfecta suma 2. */
const ACEPTA = 0.6;
export const PALABRAS_MINIMAS = 20;
/** Una pausa así separa dos cosas distintas entre lo que no tiene guion. */
const PAUSA_SEG = 5;

const normal = (texto: string) =>
  texto
    .toLowerCase()
    .replaceAll("ñ", "~")
    .normalize("NFD")
    .replace(/\p{Mn}/gu, "")
    .replaceAll("~", "ñ")
    .replace(/\s+/g, " ")
    .replace(/[^a-z0-9ñ ]/g, "")
    .trim();

const palabrasDe = (texto: string) => normal(texto).split(" ").filter(Boolean);

/** Letras en común, en orden, sobre el total: el pedazo más largo y después lo que queda a cada lado (Ratcliff y Obershelp). */
function letrasEnComun(a: string, b: string): number {
  if (!a || !b) return 0;
  let largo = 0;
  let enA = 0;
  let enB = 0;
  let anterior = new Array<number>(b.length + 1).fill(0);
  for (let i = 0; i < a.length; i += 1) {
    const fila = new Array<number>(b.length + 1).fill(0);
    for (let j = 0; j < b.length; j += 1) {
      if (a[i] !== b[j]) continue;
      fila[j + 1] = anterior[j]! + 1;
      if (fila[j + 1]! > largo) [largo, enA, enB] = [fila[j + 1]!, i + 1, j + 1];
    }
    anterior = fila;
  }
  if (largo === 0) return 0;
  return largo + letrasEnComun(a.slice(0, enA - largo), b.slice(0, enB - largo)) + letrasEnComun(a.slice(enA), b.slice(enB));
}

type Igualdad = (a: string, b: string) => number;

/** 1 si es la misma, 0,7 si parece la misma mal oída o conjugada distinto. */
function crearIgualdad(): Igualdad {
  const vistas = new Map<string, number>();
  return (a, b) => {
    if (a === b) return 1;
    if (a.length < 4 || b.length < 4 || Math.abs(a.length - b.length) > 4 || a.slice(0, 3) !== b.slice(0, 3)) return 0;
    const llave = `${a} ${b}`;
    let valor = vistas.get(llave);
    if (valor === undefined) {
      valor = (2 * letrasEnComun(a, b)) / (a.length + b.length) > 0.72 ? 0.7 : 0;
      vistas.set(llave, valor);
    }
    return valor;
  };
}

/** Cuánto pesa cada palabra: entre 0,1 (sale en todos los guiones) y 2 (sale en uno solo). */
function pesosDe(guiones: readonly string[][]): Map<string, number> {
  const en = new Map<string, number>();
  for (const guion of guiones) for (const palabra of new Set(guion)) en.set(palabra, (en.get(palabra) ?? 0) + 1);
  const crudo = [...en].map(([palabra, veces]) => [palabra, Math.log(1 + guiones.length / veces)] as const);
  const alto = crudo.reduce((mayor, [, peso]) => Math.max(mayor, peso), 0);
  return new Map(crudo.map(([palabra, peso]) => [palabra, 0.1 + (peso / alto) * 1.9]));
}

type Tramo = { cobertura: number; final: number; propio: number; a: number; b: number };

/** El mejor tramo de `dicho` que cuenta el guion en orden (Smith y Waterman). */
function alinear(guion: readonly string[], dicho: readonly string[], libre: readonly boolean[], pesos: ReadonlyMap<string, number>, igual: Igualdad): Tramo {
  const n = guion.length;
  const m = dicho.length;
  const pesoDe = (i: number) => pesos.get(guion[i]!)!;
  const casa = (i: number, j: number) => {
    const parecido = igual(guion[i]!, dicho[j]!);
    return parecido ? parecido * pesoDe(i) : CAMBIADA;
  };
  const tabla = [new Float64Array(m + 1)];
  let mejor = { valor: 0, i: 0, j: 0 };
  for (let i = 1; i <= n; i += 1) {
    const arriba = tabla[i - 1]!;
    const fila = new Float64Array(m + 1);
    const salto = HUECO * Math.min(pesoDe(i - 1), 2);
    for (let j = 1; j <= m; j += 1) {
      if (!libre[j - 1]) continue;
      const valor = Math.max(0, arriba[j - 1]! + casa(i - 1, j - 1), arriba[j]! - salto, fila[j - 1]! - HUECO);
      fila[j] = valor;
      if (valor > mejor.valor) mejor = { valor, i, j };
    }
    tabla.push(fila);
  }

  let { i, j } = mejor;
  const b = j;
  const dichas = new Set<number>();
  const oidas = new Set<number>();
  while (i > 0 && j > 0 && tabla[i]![j]! > 0) {
    const valor = tabla[i]![j]!;
    if (valor === tabla[i - 1]![j - 1]! + casa(i - 1, j - 1)) {
      if (igual(guion[i - 1]!, dicho[j - 1]!)) {
        dichas.add(i - 1);
        oidas.add(j - 1);
      }
      i -= 1;
      j -= 1;
    } else if (valor === tabla[i - 1]![j]! - HUECO * Math.min(pesoDe(i - 1), 2)) i -= 1;
    else j -= 1;
  }

  const parteDesde = (inicio: number) => {
    let total = 0;
    let suma = 0;
    for (let k = inicio; k < n; k += 1) {
      total += pesoDe(k);
      if (dichas.has(k)) suma += pesoDe(k);
    }
    return suma / total;
  };
  const pesoDicho = (k: number) => pesos.get(dicho[k]!) ?? RARA;
  let oido = 0;
  let todo = 0;
  for (let k = j; k < b; k += 1) {
    if (libre[k]) todo += pesoDicho(k);
    if (oidas.has(k)) oido += pesoDicho(k);
  }
  return { cobertura: parteDesde(0), final: parteDesde(Math.floor(n * 0.8)), propio: oido / (todo || 1), a: j, b };
}

/**
 * Todas las tomas de un guion dentro de un archivo. Lo leído puede ser un recorte de un guion mucho más largo: por eso el tramo se
 * busca por trozos, y se acepta si se dijo buena parte del guion o si buena parte de lo dicho sale de él.
 */
function buscarTomas(guion: readonly string[], dicho: readonly string[], pesos: ReadonlyMap<string, number>, igual: Igualdad): Tramo[] {
  const tiene = new Map<string, number>();
  for (const palabra of guion) tiene.set(palabra, (tiene.get(palabra) ?? 0) + 1);
  const largo = Math.min(Math.floor(guion.length * 1.5) + 10, TROZO);
  const total = guion.reduce((suma, palabra) => suma + pesos.get(palabra)!, 0) * Math.min(1, TROZO / guion.length);
  const libre = new Array<boolean>(dicho.length).fill(true);
  const ocupar = (desde: number, hasta: number) => libre.fill(false, desde, hasta);
  const tomas: Tramo[] = [];

  for (;;) {
    const visto = new Map<string, number>();
    let suma = 0;
    let mejor = { suma: 0, j: 0 };
    for (let j = 0; j < dicho.length; j += 1) {
      const entra = dicho[j]!;
      if (libre[j] && tiene.has(entra)) {
        visto.set(entra, (visto.get(entra) ?? 0) + 1);
        if (visto.get(entra)! <= tiene.get(entra)!) suma += pesos.get(entra)!;
      }
      const k = j - largo;
      const sale = dicho[k];
      if (sale !== undefined && libre[k] && tiene.has(sale)) {
        if (visto.get(sale)! <= tiene.get(sale)!) suma -= pesos.get(sale)!;
        visto.set(sale, visto.get(sale)! - 1);
      }
      if (suma > mejor.suma) mejor = { suma, j };
    }
    if (mejor.suma < total * 0.3 || mejor.suma === 0) return tomas;

    const a = Math.max(0, mejor.j - largo - guion.length);
    const b = Math.min(dicho.length, mejor.j + guion.length);
    const tramo = alinear(guion, dicho.slice(a, b), libre.slice(a, b), pesos, igual);
    if (tramo.b - tramo.a < PALABRAS_MINIMAS || tramo.cobertura < MINIMO || tramo.cobertura + tramo.propio < ACEPTA) {
      ocupar(Math.max(0, mejor.j - largo), mejor.j + 1);
      continue;
    }
    tomas.push({ ...tramo, a: a + tramo.a, b: a + tramo.b });
    ocupar(a + tramo.a, a + tramo.b);
  }
}

const decima = (segundos: number) => Math.round(segundos * 10) / 10;
const centesima = (parte: number) => Math.round(parte * 100) / 100;

type Candidata = Tramo & { guionId: string; archivo: number; seParece?: string };

export function cruzarGuiones(guiones: readonly { id: string; texto: string }[], archivos: readonly ArchivoOido[]): Cruce {
  const leidos = guiones.map(({ id, texto }) => ({ id, palabras: palabrasDe(texto) }));
  const buscables = leidos.filter((guion) => guion.palabras.length >= PALABRAS_MINIMAS);
  const pesos = pesosDe(buscables.map((guion) => guion.palabras));
  const igual = crearIgualdad();
  const oidos = archivos.map(({ palabras }) =>
    palabras.map(([texto, desde, hasta]) => ({ texto, desde, hasta, normal: normal(texto) })).filter((palabra) => palabra.normal));

  const candidatas: Candidata[] = oidos.flatMap((oido, archivo) => {
    const dicho = oido.map((palabra) => palabra.normal);
    return buscables.flatMap((guion) => buscarTomas(guion.palabras, dicho, pesos, igual).map((tramo) => ({ ...tramo, guionId: guion.id, archivo })));
  });
  const puntaje = (c: Candidata) => c.cobertura + c.propio + 0.2 * c.final;
  candidatas.sort((x, y) => puntaje(y) - puntaje(x));

  // Un mismo tramo es de un solo guion: el que mejor lo explica.
  const elegidas: Candidata[] = [];
  for (const una of candidatas) {
    const rival = elegidas.find((otra) =>
      otra.archivo === una.archivo && Math.min(una.b, otra.b) - Math.max(una.a, otra.a) > 0.5 * Math.min(una.b - una.a, otra.b - otra.a));
    if (!rival) elegidas.push(una);
    else if (rival.guionId !== una.guionId && una.cobertura >= GRABADO) rival.seParece ??= una.guionId;
  }

  const comoToma = (c: Candidata): Toma => ({
    archivoId: archivos[c.archivo]!.id,
    desde: decima(oidos[c.archivo]![c.a]!.desde),
    hasta: decima(oidos[c.archivo]![c.b - 1]!.hasta),
    parecido: centesima(c.cobertura),
    final: centesima(c.final),
  });
  return {
    guiones: leidos.map(({ id, palabras }) => {
      const [mejor, ...otras] = elegidas.filter((toma) => toma.guionId === id);
      const sinToma = palabras.length < PALABRAS_MINIMAS ? "muy_corto" : "no_encontrado";
      return {
        guionId: id,
        estado: !mejor ? sinToma : [mejor, ...otras].some((toma) => toma.cobertura >= GRABADO) ? "grabado" : "dudoso",
        toma: mejor ? comoToma(mejor) : null,
        otrasTomas: otras.map(comoToma),
        seParece: mejor?.seParece ?? null,
      };
    }),
    sinGuion: oidos.flatMap((oido, archivo) => {
      const conGuion = new Array<boolean>(oido.length).fill(false);
      for (const toma of elegidas) if (toma.archivo === archivo) conGuion.fill(true, toma.a, toma.b);
      const grupos: (typeof oido)[] = [];
      oido.forEach((palabra, k) => {
        if (conGuion[k]) return;
        const seguido = k > 0 && !conGuion[k - 1] && palabra.desde - oido[k - 1]!.hasta < PAUSA_SEG;
        if (seguido) grupos.at(-1)!.push(palabra);
        else grupos.push([palabra]);
      });
      return grupos
        .filter((grupo) => grupo.length >= PALABRAS_MINIMAS)
        .map((grupo) => ({
          archivoId: archivos[archivo]!.id,
          desde: decima(grupo[0]!.desde),
          hasta: decima(grupo.at(-1)!.hasta),
          texto: grupo.map((palabra) => palabra.texto.trim()).join(" "),
        }));
    }),
  };
}
