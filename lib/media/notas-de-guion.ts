/**
 * Lo que el equipo escribe alrededor de un guion y no se dice en el video: el archivo y minuto del crudo, «(No se grabó)»,
 * la duración y el link de referencia. Puro. Se aparta del texto y se muestra al revisar: nada se bota.
 */

const SIN_TITULO = /^[\s*_]*sin\s+t[ií]tulo/i;
/** «C0093», y «CO101» con la letra O. Puede venir pegado a la palabra anterior. */
const ARCHIVO = String.raw`(?:C[O0]\d{2,4}|C\d{4})(?!\d)`;
const DESDE_LA_NOTA = new RegExp(String.raw`\(\s*[nN]o se grab[oó]|${ARCHIVO}|⏱|~\s*\d{1,3}\s*(?:s|seg|min)\b`, "u");
/** Una línea que solo ubica algo en el crudo: «CTA: C0093 - 3:55». La frase puede ser cualquiera, pero termina en el archivo. */
const UBICA_EN_EL_CRUDO = new RegExp(String.raw`^.{0,90}?${ARCHIVO}(?:\s+[yY]\s+${ARCHIVO})?(?:\s*[-–—]\s*\d{1,2}:\d{2})?[\s*_.)]*$`);
const SIN_GUION = /^[\s*_]*\(\s*no hay gui[oó]n\s*\)[\s*_.]*$/i;
const REFERENCIA = /^[\s*_[(]*(?:(?:sin\s+)?referen(?:te|cia)s?\b[\s:.,*_[(–—-]*)?((?:https?:\/\/|(?:www\.)?(?:instagram|tiktok)\.com\/)\S+)?[\s*_\])]*$/i;

const sinAdornos = (texto: string) => texto.replace(/^[\s*_]+|[\s*_]+$/g, "");

export const esReferencia = (linea: string) => sinAdornos(linea) !== "" && REFERENCIA.test(linea);
export const esSinTitulo = (texto: string) => SIN_TITULO.test(texto);
export const traeNota = (texto: string) => DESDE_LA_NOTA.test(texto);
export const noSeGrabo = (notas: readonly string[]) => notas.some((nota) => /no se grab[oó]/i.test(nota));
export const noHayGuion = (notas: readonly string[]) => notas.some((nota) => SIN_GUION.test(nota));

/** Separa el nombre de un guion de lo que el equipo anotó al lado. */
export function leerEncabezado(texto: string): { titulo: string; sinTitulo: string; notas: string[] } {
  const sinTitulo = SIN_TITULO.exec(texto)?.[0] ?? "";
  // Después de «Sin título» no puede venir el nombre: todo es nota.
  const corte = sinTitulo ? sinTitulo.length : texto.search(DESDE_LA_NOTA);
  if (corte < 0) return { titulo: texto, sinTitulo, notas: [] };
  const nota = sinAdornos(texto.slice(corte));
  return { titulo: sinTitulo ? "" : texto.slice(0, corte).replace(/[\s·|*_–—-]+$/, ""), sinTitulo: sinAdornos(sinTitulo), notas: nota ? [nota] : [] };
}

/** Aparta del cuerpo las líneas que no se dicen. La referencia solo cuenta arriba, antes del texto: más abajo puede ser parte de él. */
export function apartarNotas(cuerpo: string): { texto: string; notas: string[] } {
  const notas: string[] = [];
  let empezo = false;
  const texto = cuerpo.split("\n").filter((linea) => {
    if (linea.trim() === "") return true;
    if (UBICA_EN_EL_CRUDO.test(linea) || SIN_GUION.test(linea) || (!empezo && esReferencia(linea))) {
      notas.push(sinAdornos(linea));
      return false;
    }
    empezo = true;
    return true;
  });
  return { texto: notas.length > 0 ? texto.join("\n").replace(/\n{3,}/g, "\n\n").trim() : cuerpo, notas };
}
