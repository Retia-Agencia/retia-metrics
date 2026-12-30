import type { ClaseDeGuion } from "./clases-de-guion";
import { apartarNotas, esReferencia, esSinTitulo, leerEncabezado, noHayGuion, traeNota } from "./notas-de-guion";

/**
 * Separa el documento de guiones de un día en sus guiones (ticket 588). Puro y sin IA: reconoce encabezados, números, líneas
 * separadoras, títulos y preguntas sueltas. Lo que no reconoce queda junto, a la vista, para que una persona lo separe: ningún
 * texto se pierde: cada línea pegada queda en `encabezado`, en `texto` o en `notas` de algún bloque.
 */

export interface BloqueDeDocumento {
  /** Lo que se quitó del texto para nombrarlo («Guion 3: El precio»). Vuelve al texto si el bloque se une con otro. */
  encabezado: string;
  titulo: string;
  texto: string;
  /** Lo que parece. Si no se reconoce, «guion»; la persona lo corrige al revisar. */
  clase: ClaseDeGuion;
  /** No quedó en ningún guion: no se guarda, pero se muestra. */
  fuera: boolean;
  /** Lo que el equipo anotó y no se dice: archivo del crudo, «No se grabó», link de referencia. No va al texto. */
  notas: string[];
  /** Números que el documento se salta antes de este: quizá quedaron dentro del anterior. */
  saltados: number[];
  /** Bajo qué título del documento venía: «Stories», «Anuncios». Vacío antes del primero. */
  seccion: string;
  /** Los que se le unieron, en orden: para devolver a cada uno lo suyo si se vuelve a separar. */
  unidos: Union[];
}

interface Union {
  bloque: BloqueDeDocumento;
  /** Lo que se puso en el texto antes del suyo. */
  encabezado: string;
  /** Cuántas notas había antes de las suyas. */
  notasAntes: number;
}

const LARGO_DEL_TITULO = 80;
const NUMERO = String.raw`(\d{1,3})`;
/** Viñetas, comillas de Markdown y almohadillas con que puede empezar una línea. */
const ADORNO = String.raw`[\s>*_#•]*`;
const CON_PALABRA = new RegExp(String.raw`^${ADORNO}(gui[oó]n|v[ií]deo|reel|anuncio|ad|pregunta)\s*(?:n[o°º]?\.?\s*|#\s*)?${NUMERO}(?!\d)(.*)$`, "i");
/** Lo que sigue al número: nada, un signo o una mayúscula. «Video 3 veces al día» no es un encabezado. */
const TRAS_EL_NUMERO = /^[*_\s]*(?:$|[:.)|–—-]+|(?=[(\p{Lu}¿¡"«“]))(.*)$/u;
const CON_NUMERO = new RegExp(String.raw`^${ADORNO}${NUMERO}(?:\uFE0F?\u20E3|\s*$|[.)](?!\d)|\s+[–—-]\s)(.*)$`);
/** También «📸 FOTOS (cada una son 3 historias)». */
const DE_SECCION = new RegExp(String.raw`^[^\p{L}\d]*(guiones|v[ií]deos|reels|anuncios|ads|preguntas|stories|historias|fotos)(\s+(?:con|de)\s+[\p{L}\s]{1,40})?\s*(?:\(.*)?[\s:*_]*$`, "iu");
const SEPARADORA = /^\s*(?:[-–—_*=~•·]\s*){3,}$/;

const esPregunta = (linea: string) => /^[\s*_•-]*¿/.test(linea) || /\?[\s*_"”»]*$/.test(linea);
const limpio = (texto: string) => texto.replace(/^[\s*_#>•]+|[\s*_]+$/g, "");
const sinBordes = (lineas: readonly string[]) => {
  const conTexto = (linea: string) => linea.trim() !== "" && !SEPARADORA.test(linea);
  const desde = lineas.findIndex(conTexto);
  return desde < 0 ? "" : lineas.slice(desde, lineas.findLastIndex(conTexto) + 1).join("\n").trim();
};

/** Cómo se llama un guion que no trae nombre: su primera frase, sin partir una palabra. */
export function tituloDelTexto(texto: string): string {
  const linea = limpio(texto.split("\n").find((l) => l.trim() !== "") ?? "");
  const frase = /^.{12,}?[.!?…](?=\s|$)/.exec(linea)?.[0].replace(/\.$/, "") ?? linea;
  if (frase.length <= LARGO_DEL_TITULO) return frase;
  const corte = frase.slice(0, LARGO_DEL_TITULO - 1);
  return `${corte.slice(0, corte.lastIndexOf(" ") > 0 ? corte.lastIndexOf(" ") : undefined)}…`;
}

const claseDe = (palabra: string): ClaseDeGuion | undefined => (/^a/i.test(palabra) ? "anuncio" : /^p/i.test(palabra) ? "pregunta" : undefined);

/** Dónde empieza un bloque: su línea, lo que es solo marca y lo que venía al lado. */
interface Marca {
  linea: number;
  marca: string;
  resto: string;
  /** Lo del lado es un título, no algo que se dice. */
  esTitulo: boolean;
  clase?: ClaseDeGuion;
  notas?: string[];
  saltados?: number[];
}

const TODO: Marca = { linea: 0, marca: "", resto: "", esTitulo: false };

function marcaDe(linea: number, original: string, resto: string, clase?: ClaseDeGuion): Marca {
  const { titulo, sinTitulo, notas } = leerEncabezado(resto);
  return {
    linea,
    marca: [original.slice(0, original.length - resto.length).trim(), sinTitulo].filter(Boolean).join(" "),
    resto: limpio(titulo),
    // Una frase completa se dice en el video: se queda en el texto.
    esTitulo: !/[.?!…]["”»*_\s]*$/.test(titulo),
    clase,
    notas,
  };
}

const primeraConTexto = (lineas: readonly string[]) => lineas.findIndex((linea) => linea.trim() !== "" && !SEPARADORA.test(linea));

function porPalabra(lineas: readonly string[]): Marca[] {
  return lineas.flatMap((original, i) => {
    const [, palabra, , cola] = CON_PALABRA.exec(original) ?? [];
    const resto = palabra ? TRAS_EL_NUMERO.exec(cola)?.[1] : undefined;
    return resto === undefined ? [] : [marcaDe(i, original, resto, claseDe(palabra))];
  });
}

/**
 * Cuáles de estos números son de los guiones y cuáles de una lista dentro de uno, como en 1, 2, (1, 2, 3), 3. Vacío si hay más
 * de una forma de leerlos: ahí decide la persona. Devuelve posiciones.
 */
function numerosDeGuion(numeros: readonly number[]): number[] {
  if (numeros.every((n, i) => i === 0 || n > numeros[i - 1])) return numeros.map((_, i) => i);
  // Una sección puede seguir la cuenta de la anterior.
  const primero = numeros[0];
  let lecturas: { suyos: number[]; lista: number }[] = [{ suyos: [0], lista: 0 }];
  for (const [i, n] of numeros.entries()) {
    if (i === 0) continue;
    lecturas = lecturas.flatMap(({ suyos, lista }) => [
      ...(n === primero + suyos.length ? [{ suyos: [...suyos, i], lista: 0 }] : []),
      ...(n === 1 || (lista > 0 && n === lista + 1) ? [{ suyos, lista: n }] : []),
    ]);
    if (lecturas.length > 50) return [];
  }
  // Una lista tan larga como los guiones, y que no cierra, puede ser otra tanda de guiones.
  return lecturas.length === 1 && (primero > 1 || lecturas[0].suyos.length > lecturas[0].lista) ? lecturas[0].suyos : [];
}

const lineasNumeradas = (lineas: readonly string[]) => lineas.flatMap((original, i) => {
  const [, numero, resto] = CON_NUMERO.exec(original) ?? [];
  return numero ? [{ numero: Number(numero), resto, marca: marcaDe(i, original, resto) }] : [];
});

/**
 * Los encabezados que el equipo reconoce por su forma: «7. Sin título C0093 - 0:31», o un número con el link de referencia
 * debajo. Mandan sobre las listas numeradas de adentro. Uno con número pero sin esa forma entra solo si llena un salto de la
 * cuenta y no sigue una lista; si no, el salto se avisa.
 */
function porForma(lineas: readonly string[]): Marca[] {
  const numeradas = lineasNumeradas(lineas);
  const conForma = numeradas.flatMap(({ resto, marca }, i) => {
    const debajo = lineas.slice(marca.linea + 1).find((linea) => linea.trim() !== "");
    return esSinTitulo(resto) || traeNota(resto) || (debajo !== undefined && esReferencia(debajo)) ? [i] : [];
  });
  if (conForma.length < 2 && !conForma.some((i) => esSinTitulo(numeradas[i].resto))) return [];

  const marcas: Marca[] = [];
  let anterior = { i: -1, numero: 0 };
  for (const i of [...conForma, numeradas.length]) {
    const hasta = numeradas[i]?.numero ?? Infinity;
    const saltados: number[] = [];
    for (let n = anterior.numero + 1; n < hasta; n++) {
      const suyos = numeradas.flatMap(({ numero }, j) => (j > anterior.i && j < i && numero === n && !(j - 1 > anterior.i && numeradas[j - 1].numero === n - 1) ? [j] : []));
      if (suyos.length === 1) {
        marcas.push({ ...numeradas[suyos[0]].marca, saltados: saltados.splice(0) });
        anterior = { i: suyos[0], numero: n };
      } else if (hasta === Infinity) break;
      else saltados.push(n);
    }
    if (i === numeradas.length) break;
    // Antes del primero no hay salto: una sección puede seguir la cuenta de la anterior.
    marcas.push({ ...numeradas[i].marca, saltados: marcas.length > 0 ? saltados : [] });
    anterior = { i, numero: hasta };
  }
  return marcas;
}

function porNumero(lineas: readonly string[]): Marca[] {
  const numeradas = lineasNumeradas(lineas);
  const marcas = numerosDeGuion(numeradas.map(({ numero }) => numero)).map((i) => numeradas[i].marca);
  const alComienzo = marcas[0]?.linea === primeraConTexto(lineas);
  if (alComienzo) return marcas;
  // Unos números seguidos, sin texto debajo y a mitad del documento, son la lista de un guion.
  const conCuerpo = marcas.slice(0, -1).every(({ linea }, i) => sinBordes(lineas.slice(linea + 1, marcas[i + 1].linea)) !== "");
  return marcas.length > 1 && marcas.length === numeradas.length && conCuerpo ? marcas : [];
}

/** Entre líneas separadoras va un guion, o varios si ese tramo empieza numerado. */
function porSeparadora(lineas: readonly string[]): Marca[] {
  const cortes = lineas.flatMap((linea, i) => (SEPARADORA.test(linea) ? [i + 1] : []));
  const tramos = [0, ...cortes]
    .map((desde, i) => ({ desde, suyas: lineas.slice(desde, cortes[i]) }))
    .filter(({ suyas }) => sinBordes(suyas) !== "");
  if (tramos.length < 2) return [];
  const numeros = porNumero(lineas);
  // Una separadora suelta en medio de una lista numerada no manda sobre los números.
  if (numeros.length > tramos.length && numeros[0].linea === primeraConTexto(lineas)) return numeros;
  return tramos.flatMap(({ desde, suyas }) => {
    const marcas = porNumero(suyas);
    return marcas[0]?.linea === primeraConTexto(suyas) ? marcas.map((marca) => ({ ...marca, linea: marca.linea + desde })) : [{ ...TODO, linea: desde }];
  });
}

/** Una línea corta, sin punto final, sola encima de un texto más largo. Si se repite es un rótulo («CTA»), no un título. */
function porTitulo(lineas: readonly string[]): Marca[] {
  const corta = (linea: string) => linea.trim() !== "" && linea.trim().length <= LARGO_DEL_TITULO && !/[.,;:…!?]["”»*_\s]*$/.test(linea);
  const veces = (linea: string) => lineas.filter((otra) => limpio(otra) === limpio(linea)).length;
  const marcas = lineas.flatMap((original, i) => {
    const sola = i === 0 || lineas[i - 1].trim() === "";
    const siguiente = lineas.slice(i + 1).find((linea) => linea.trim() !== "");
    const resaltada = /^\s*(?:#{1,6}\s|\*\*.+\*\*\s*$)/.test(original) || (/\p{Lu}{3}/u.test(original) && original === original.toUpperCase());
    // Un guion escrito en renglones cortos y sin puntos no es una lista de títulos.
    const encabeza = siguiente !== undefined && (resaltada || siguiente.length > LARGO_DEL_TITULO || (siguiente.length > 1.5 * original.length && !corta(siguiente)));
    return sola && corta(original) && encabeza && veces(original) === 1 ? [{ linea: i, marca: "", resto: limpio(original), esTitulo: true }] : [];
  });
  return marcas.length > 1 && marcas[0].linea === primeraConTexto(lineas) ? marcas : [];
}

function porPregunta(lineas: readonly string[], seccion: ClaseDeGuion | undefined): Marca[] {
  const conTexto = lineas.flatMap((linea, i) => (linea.trim() === "" ? [] : [{ linea, i }]));
  const preguntas = conTexto.filter(({ linea }) => esPregunta(linea));
  const alcanza = seccion === "pregunta" ? preguntas.length > 0 : preguntas.length > 1 && preguntas.length === conTexto.length;
  return alcanza ? preguntas.map(({ linea, i }) => ({ linea: i, marca: "", resto: linea.trim(), esTitulo: false, clase: "pregunta" })) : [];
}

const unirTextos = (...partes: string[]) => partes.filter((parte) => parte !== "").join("\n");

function bloqueDe({ marca, resto, esTitulo, clase, notas = [], saltados = [] }: Marca, entero: string, seccion: ClaseDeGuion | undefined): BloqueDeDocumento {
  const { texto: cuerpo, notas: delCuerpo } = apartarNotas(entero);
  // Un título que no cabe, o que no tiene nada debajo, es el texto.
  const alLado = esTitulo && cuerpo !== "" && resto !== "" && resto.length <= LARGO_DEL_TITULO;
  // «Anuncio 2 (para el lunes)»: lo del paréntesis es una nota, no un nombre.
  const esNota = alLado && /^\(.*\)$/.test(resto);
  const nombra = alLado && !esNota;
  const texto = alLado ? cuerpo : unirTextos(resto, cuerpo);
  const todas = [...(esNota ? [resto] : []), ...notas, ...delCuerpo];
  const suya = clase ?? seccion ?? "guion";
  const titulo = nombra ? resto : tituloDelTexto(texto);
  return {
    encabezado: nombra ? [marca, resto].filter(Boolean).join(" ") : marca,
    titulo: titulo || limpio(marca).replace(/[:.)\s–—-]+$/, ""),
    texto,
    clase: suya === "guion" && !texto.includes("\n") && /\?["”»]?$/.test(texto) ? "pregunta" : suya,
    fuera: texto === "" && noHayGuion(todas),
    notas: todas,
    saltados,
    seccion: "",
    unidos: [],
  };
}

function separarTramo(lineas: readonly string[], seccion: ClaseDeGuion | undefined): BloqueDeDocumento[] | null {
  for (const marcas of [porForma(lineas), porPalabra(lineas), porSeparadora(lineas), porNumero(lineas), porPregunta(lineas, seccion), porTitulo(lineas)]) {
    if (marcas.length === 0) continue;
    const bloques = marcas.map((marca, i) => {
      const desde = marca.marca || marca.resto ? marca.linea + 1 : marca.linea;
      return bloqueDe(marca, sinBordes(lineas.slice(desde, marcas[i + 1]?.linea)), seccion);
    });
    // Lo de antes puede tener su propio orden: guiones con número y después «Anuncio 1».
    return [...conLoDeAfuera(lineas.slice(0, marcas[0].linea), seccion), ...bloques];
  }
  return null;
}

/** Un tramo sin estructura que está al lado de otros que sí la tienen: queda por fuera y a la vista. */
function conLoDeAfuera(lineas: readonly string[], seccion: ClaseDeGuion | undefined): BloqueDeDocumento[] {
  const texto = sinBordes(lineas);
  if (texto === "") return [];
  return separarTramo(lineas, seccion) ?? [{ encabezado: "", titulo: tituloDelTexto(texto), texto, clase: seccion ?? "guion", fuera: true, notas: [], saltados: [], seccion: "", unidos: [] }];
}

export function separarDocumento(documento: string): BloqueDeDocumento[] {
  const lineas = documento.replace(/\r\n?|\u2028|\u2029|\v/g, "\n").replace(/[\u200B\uFEFF]/g, "").replace(/\u00A0/g, " ").split("\n");
  const secciones = lineas.flatMap((linea, i) => {
    const [, nombre, detalle] = DE_SECCION.exec(linea) ?? [];
    // «Historias de terror» puede ser algo que se dice: solo es sección si lo que sigue está numerado.
    const debajo = lineas.slice(i + 1).find((otra) => otra.trim() !== "") ?? "";
    return nombre && (!detalle || CON_NUMERO.test(debajo) || CON_PALABRA.test(debajo)) ? [{ i, titulo: linea.trim(), nombre: `${nombre[0].toUpperCase()}${nombre.slice(1).toLowerCase()}`, clase: claseDe(nombre) }] : [];
  });
  if (secciones.length === 0) {
    const texto = sinBordes(lineas);
    if (texto === "") return [];
    return separarTramo(lineas, undefined) ?? [bloqueDe(TODO, texto, undefined)];
  }
  return [
    ...conLoDeAfuera(lineas.slice(0, secciones[0].i), undefined),
    ...secciones.flatMap(({ i, titulo, nombre, clase }, n) => {
      const suyas = lineas.slice(i + 1, secciones[n + 1]?.i);
      const texto = sinBordes(suyas);
      const [primero, ...resto] = separarTramo(suyas, clase) ?? [{ ...bloqueDe(TODO, texto, clase), fuera: texto === "" }];
      // «Guiones con camisa azul» dice algo más que el nombre de la sección: queda a la vista.
      const dice = limpio(titulo).replace(/:$/, "").toLowerCase() !== nombre.toLowerCase();
      const conSeccion = dice ? { notas: [limpio(titulo), ...primero.notas] } : { encabezado: unirTextos(titulo, primero.encabezado) };
      return [{ ...primero, titulo: primero.titulo || limpio(titulo), ...conSeccion }, ...resto]
        .map((bloque) => ({ ...bloque, seccion: nombre }));
    }),
  ];
}

/** Dos bloques seguidos en uno: el encabezado del segundo vuelve al texto, salvo que solo diga «7. Sin título». */
export function unirBloques(arriba: BloqueDeDocumento, abajo: BloqueDeDocumento): BloqueDeDocumento {
  const encabezado = /sin\s+t[ií]tulo$/i.test(abajo.encabezado) ? "" : abajo.encabezado;
  const notasAntes = arriba.notas.length;
  return {
    ...arriba,
    texto: unirTextos(arriba.texto, encabezado, abajo.texto),
    notas: [...arriba.notas, ...abajo.notas],
    fuera: arriba.fuera && abajo.fuera,
    unidos: [...arriba.unidos, { bloque: abajo, encabezado, notasAntes }, ...correrNotas(abajo.unidos, notasAntes)],
  };
}

const correrNotas = (unidos: readonly Union[], cuantas: number) => unidos.map((union) => ({ ...union, notasAntes: union.notasAntes + cuantas }));
const comienzoDe = ({ bloque, encabezado }: Union) => unirTextos(encabezado, bloque.texto).split("\n")[0];

/**
 * Un bloque en dos, por donde quedó el cursor. Nulo si uno de los dos quedaría vacío. Si se había unido con otro, lo de ese vuelve
 * con él: sus notas y, si el corte cae donde empezaba, también su título.
 */
export function partirBloque(bloque: BloqueDeDocumento, donde: number): [BloqueDeDocumento, BloqueDeDocumento] | null {
  const [arriba, abajo] = [bloque.texto.slice(0, donde).trim(), bloque.texto.slice(donde).trim()];
  if (arriba === "" || abajo === "") return null;
  const lineas = abajo.split("\n");
  const i = bloque.unidos.findIndex((union) => lineas.includes(comienzoDe(union)));
  if (i < 0) return [{ ...bloque, texto: arriba }, bloqueDe(TODO, abajo, bloque.clase === "pregunta" ? undefined : bloque.clase)];

  const union = bloque.unidos[i];
  const suyas = bloque.notas.slice(union.notasAntes);
  const primero = { ...bloque, texto: arriba, notas: bloque.notas.slice(0, union.notasAntes), unidos: bloque.unidos.slice(0, i) };
  if (lineas[0] === comienzoDe(union) && abajo.startsWith(union.encabezado)) {
    return [primero, { ...union.bloque, texto: abajo.slice(union.encabezado.length).trim(), notas: suyas, fuera: false, unidos: correrNotas(bloque.unidos.slice(i + 1), -union.notasAntes) }];
  }
  const segundo = bloqueDe(TODO, abajo, bloque.clase === "pregunta" ? undefined : bloque.clase);
  return [primero, { ...segundo, notas: [...segundo.notas, ...suyas], unidos: correrNotas(bloque.unidos.slice(i), segundo.notas.length - union.notasAntes) }];
}

/** Uno mucho más largo que los demás: puede traer varios guiones pegados. */
export function pareceVarios(bloque: BloqueDeDocumento, todos: readonly BloqueDeDocumento[]): boolean {
  const largos = todos.filter((otro) => !otro.fuera).map((otro) => otro.texto.length).sort((a, b) => a - b);
  return !bloque.fuera && largos.length > 1 && bloque.texto.length > 1_200 && bloque.texto.length > 3 * largos[Math.floor((largos.length - 1) / 2)];
}
