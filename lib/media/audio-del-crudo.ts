import type { Palabra } from "./cruzar-guiones";

/**
 * Saca un tramo de audio de un video sin bajar el video: lee su índice y pide solo los pedazos de sonido, que en una cámara son el 3 %
 * del archivo (ticket 582). Entiende MP4 y MOV con audio sin comprimir de 16 bits, que es lo que graban las cámaras de audiovisual.
 * Nada toca el disco: el tramo queda en memoria, en mono y a 16 kHz, que es lo que piden los servicios que transcriben.
 */

/** Devuelve los bytes `[desde, hasta)` del archivo. */
export type LeerBytes = (desde: number, hasta: number) => Promise<Buffer>;

/** El video no trae un audio que sepamos leer: repetirlo no lo arregla. */
export class AudioIlegible extends Error {}

type Trozo = { byte: number; muestra: number; muestras: number };
export type IndiceDeAudio = { hz: number; canales: number; invertido: boolean; trozos: Trozo[]; duracionSeg: number };

export const HZ = 16_000;
/** Medido contra Drive: 12 a la vez dan 15 pedidos por segundo; con 24 o 48 baja a 10. */
const LECTURAS_A_LA_VEZ = 12;
/** El índice de un video de cámara pesa cientos de KB: uno enorme es un archivo dañado, y no cabe en memoria. */
const INDICE_MAXIMO = 64 * 1024 * 1024;

/** Un MP4 es un árbol de bloques, cada uno con su largo y su tipo al comienzo. */
function* hijosDe(bloque: Buffer): Generator<[tipo: string, bloque: Buffer]> {
  for (let o = 8; o + 8 <= bloque.length; ) {
    const largo = Math.max(bloque.readUInt32BE(o), 8);
    yield [bloque.toString("latin1", o + 4, o + 8), bloque.subarray(o, o + largo)];
    o += largo;
  }
}

function dentro(bloque: Buffer, ...ruta: string[]): Buffer {
  let actual = bloque;
  for (const tipo of ruta) {
    const hija = [...hijosDe(actual)].find(([t]) => t === tipo);
    if (!hija) throw new AudioIlegible("El video está dañado o incompleto.");
    actual = hija[1];
  }
  return actual;
}

async function leerMoov(leer: LeerBytes, tamano: number): Promise<Buffer> {
  for (let pos = 0; pos + 16 <= tamano; ) {
    const cabeza = await leer(pos, pos + 16);
    const corto = cabeza.readUInt32BE(0);
    const largo = corto === 1 ? Number(cabeza.readBigUInt64BE(8)) : corto;
    if (cabeza.toString("latin1", 4, 8) === "moov") {
      if (largo > INDICE_MAXIMO || pos + largo > tamano) break;
      return leer(pos, pos + largo);
    }
    if (largo < 8) break;
    pos += largo;
  }
  throw new AudioIlegible("El video está dañado o incompleto.");
}

export async function leerIndice(leer: LeerBytes, tamano: number): Promise<IndiceDeAudio> {
  const moov = await leerMoov(leer, tamano);
  try {
    return entenderIndice(moov);
  } catch (error) {
    // Aquí ya no hay red: si no se entiende, el dañado es el archivo.
    throw error instanceof AudioIlegible ? error : new AudioIlegible("El video está dañado o incompleto.");
  }
}

function entenderIndice(moov: Buffer): IndiceDeAudio {
  const pista = [...hijosDe(moov)]
    .filter(([tipo]) => tipo === "trak")
    .map(([, trak]) => dentro(trak, "mdia"))
    .find((mdia) => dentro(mdia, "hdlr").toString("latin1", 16, 20) === "soun");
  if (!pista) throw new AudioIlegible("El video no trae audio.");

  const tabla = dentro(pista, "minf", "stbl");
  const descripcion = dentro(tabla, "stsd");
  const formato = descripcion.toString("latin1", 20, 24);
  const canales = descripcion.readUInt16BE(40);
  const bits = descripcion.readUInt16BE(42);
  const hz = descripcion.readUInt32BE(48) >>> 16;
  if ((formato !== "twos" && formato !== "sowt") || bits !== 16 || canales < 1 || hz < HZ || hz % HZ !== 0) {
    throw new AudioIlegible("El audio del video viene en un formato que todavía no leemos.");
  }

  const porTrozo = dentro(tabla, "stsc");
  const grupos = Array.from({ length: porTrozo.readUInt32BE(12) }, (_, i) => ({ desdeTrozo: porTrozo.readUInt32BE(16 + 12 * i), muestras: porTrozo.readUInt32BE(20 + 12 * i) }));
  const largos = [...hijosDe(tabla)].some(([tipo]) => tipo === "co64");
  const posiciones = dentro(tabla, largos ? "co64" : "stco");
  const trozos: Trozo[] = [];
  let muestra = 0;
  let grupo = 0;
  for (let i = 0; i < posiciones.readUInt32BE(12); i += 1) {
    while (grupos[grupo + 1] && grupos[grupo + 1]!.desdeTrozo <= i + 1) grupo += 1;
    const muestras = grupos[grupo]!.muestras;
    trozos.push({ byte: largos ? Number(posiciones.readBigUInt64BE(16 + 8 * i)) : posiciones.readUInt32BE(16 + 4 * i), muestra, muestras });
    muestra += muestras;
  }
  if (muestra === 0) throw new AudioIlegible("El video no trae audio.");
  return { hz, canales, invertido: formato === "sowt", trozos, duracionSeg: muestra / hz };
}

/** Quita lo que no cabe a 16 kHz antes de bajar la frecuencia: si no, los sonidos agudos se devuelven como ruido. */
function bajarFrecuencia(mono: Int16Array, veces: number): Int16Array {
  if (veces === 1) return mono;
  const medio = 16 * veces;
  const corte = 0.45 / veces;
  const filtro = Float64Array.from({ length: 2 * medio + 1 }, (_, i) => {
    const x = i - medio;
    const onda = x === 0 ? 2 * corte : Math.sin(2 * Math.PI * corte * x) / (Math.PI * x);
    return onda * (0.54 + 0.46 * Math.cos((Math.PI * x) / medio));
  });
  const salida = new Int16Array(Math.floor(mono.length / veces));
  for (let i = 0; i < salida.length; i += 1) {
    const centro = i * veces;
    let suma = 0;
    for (let k = Math.max(0, medio - centro), fin = Math.min(filtro.length, mono.length - centro + medio); k < fin; k += 1) suma += filtro[k]! * mono[centro - medio + k]!;
    salida[i] = Math.max(-32768, Math.min(32767, Math.round(suma)));
  }
  return salida;
}

/** El audio entre dos segundos del video, en mono y a 16 kHz. */
export async function leerTramo(indice: IndiceDeAudio, leer: LeerBytes, desdeSeg: number, hastaSeg: number): Promise<Int16Array> {
  const { hz, canales, invertido } = indice;
  const desde = Math.floor(desdeSeg * hz);
  const hasta = Math.min(Math.floor(hastaSeg * hz), Math.round(indice.duracionSeg * hz));
  const mono = new Int16Array(Math.max(0, hasta - desde));
  const bytesPorMuestra = canales * 2;
  const pendientes = indice.trozos.filter((trozo) => trozo.muestra < hasta && trozo.muestra + trozo.muestras > desde).values();

  async function lector() {
    for (const trozo of pendientes) {
      const primera = Math.max(desde, trozo.muestra);
      const ultima = Math.min(hasta, trozo.muestra + trozo.muestras);
      const inicio = trozo.byte + (primera - trozo.muestra) * bytesPorMuestra;
      const bytes = await leer(inicio, inicio + (ultima - primera) * bytesPorMuestra);
      for (let i = 0, o = 0; i < ultima - primera; i += 1) {
        let suma = 0;
        for (let canal = 0; canal < canales; canal += 1, o += 2) suma += invertido ? bytes.readInt16LE(o) : bytes.readInt16BE(o);
        mono[primera - desde + i] = Math.round(suma / canales);
      }
    }
  }
  await Promise.all(Array.from({ length: LECTURAS_A_LA_VEZ }, lector));
  return bajarFrecuencia(mono, hz / HZ);
}

export function comoWav(audio: Int16Array): Buffer {
  const datos = audio.length * 2;
  const wav = Buffer.alloc(44 + datos);
  wav.write("RIFF", 0, "latin1");
  wav.writeUInt32LE(36 + datos, 4);
  wav.write("WAVEfmt ", 8, "latin1");
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(HZ, 24);
  wav.writeUInt32LE(HZ * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36, "latin1");
  wav.writeUInt32LE(datos, 40);
  for (let i = 0; i < audio.length; i += 1) wav.writeInt16LE(audio[i]!, 44 + i * 2);
  return wav;
}

const CUADRO_SEG = 0.5;
const PAUSA_SOSPECHOSA_SEG = 6;
const VOZ_MINIMA_SEG = 4;
/** Cuánto por debajo del volumen habitual del tramo sigue contando como alguien hablando. */
const MARGEN_DB = 12;

/** Las pausas largas entre palabras donde sí suena alguien: el que transcribe se las saltó. En segundos del tramo. */
export function huecosConVoz(audio: Int16Array, palabras: readonly Palabra[]): [desde: number, hasta: number][] {
  const porCuadro = HZ * CUADRO_SEG;
  const volumen = Array.from({ length: Math.floor(audio.length / porCuadro) }, (_, cuadro) => {
    let suma = 0;
    for (let i = cuadro * porCuadro; i < (cuadro + 1) * porCuadro; i += 1) suma += audio[i]! ** 2;
    return 10 * Math.log10(Math.max(1, suma / porCuadro));
  });
  if (volumen.length === 0) return [];
  const voz = [...volumen].sort((a, b) => a - b)[Math.floor(volumen.length * 0.6)]! - MARGEN_DB;
  // Un audio callado de principio a fin también tiene un volumen habitual: por debajo de esto no hay voz.
  const piso = Math.max(voz, 30);
  const bordes = [0, ...palabras.flatMap(([, desde, hasta]) => [desde, hasta]), audio.length / HZ];
  const huecos: [number, number][] = [];
  for (let i = 0; i < bordes.length; i += 2) {
    const [desde, hasta] = [bordes[i]!, bordes[i + 1]!];
    if (hasta - desde < PAUSA_SOSPECHOSA_SEG) continue;
    const sonando = volumen.slice(Math.floor(desde / CUADRO_SEG) + 1, Math.floor(hasta / CUADRO_SEG) - 1).filter((db) => db > piso).length;
    if (sonando * CUADRO_SEG >= VOZ_MINIMA_SEG) huecos.push([desde, hasta]);
  }
  return huecos;
}
