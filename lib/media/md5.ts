/** MD5 de un texto ASCII, igual al `md5()` de Postgres. El navegador no lo trae y esto corre mientras la persona escribe. No sirve para secretos. */

const GIROS = [[7, 12, 17, 22], [5, 9, 14, 20], [4, 11, 16, 23], [6, 10, 15, 21]];
const SUMAS = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0);

export function md5(ascii: string): string {
  const bloques = ((ascii.length + 8) >> 6) + 1;
  const palabras = new Int32Array(bloques * 16);
  for (let i = 0; i < ascii.length; i++) palabras[i >> 2] |= ascii.charCodeAt(i) << ((i % 4) * 8);
  palabras[ascii.length >> 2] |= 0x80 << ((ascii.length % 4) * 8);
  palabras[bloques * 16 - 2] = ascii.length * 8;

  const estado = Int32Array.of(0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476);
  for (let inicio = 0; inicio < palabras.length; inicio += 16) {
    let [a, b, c, d] = estado;
    for (let i = 0; i < 64; i++) {
      const ronda = i >> 4;
      const mezcla = ronda === 0 ? (b & c) | (~b & d) : ronda === 1 ? (d & b) | (~d & c) : ronda === 2 ? b ^ c ^ d : c ^ (b | ~d);
      const cual = ronda === 0 ? i : ronda === 1 ? (5 * i + 1) % 16 : ronda === 2 ? (3 * i + 5) % 16 : (7 * i) % 16;
      const suma = (a + mezcla + SUMAS[i] + palabras[inicio + cual]) | 0;
      const giro = GIROS[ronda][i % 4];
      [a, d, c, b] = [d, c, b, (b + ((suma << giro) | (suma >>> (32 - giro)))) | 0];
    }
    estado[0] += a;
    estado[1] += b;
    estado[2] += c;
    estado[3] += d;
  }
  return [...new Uint8Array(estado.buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
