const LARGO_DE_PEDAZO = 8;

/** Tapa en un texto de un proveedor el secreto y cualquier pedazo suyo de 8 o más caracteres: algunos devuelven el token recortado en su error. */
export function ocultarSecreto(texto: string, secreto: string): string {
  const largo = Math.min(LARGO_DE_PEDAZO, secreto.length);
  if (largo === 0) return texto;
  const tapado = Array.from({ length: texto.length }, () => false);
  for (let i = 0; i + largo <= secreto.length; i++) {
    const pedazo = secreto.slice(i, i + largo);
    for (let en = texto.indexOf(pedazo); en !== -1; en = texto.indexOf(pedazo, en + 1)) tapado.fill(true, en, en + largo);
  }
  return tapado.map((oculto, i) => (!oculto ? texto[i] : tapado[i - 1] ? "" : "(oculto)")).join("");
}
