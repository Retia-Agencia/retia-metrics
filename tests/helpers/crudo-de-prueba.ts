import type { FuenteDeCrudos, VideoDelCrudo } from "@/lib/media/carpeta-del-crudo";
import type { Palabra } from "@/lib/media/cruzar-guiones";
import type { Escucha, Oyente } from "@/lib/media/oyente";

const HZ_CAMARA = 48_000;
const VOLUMEN_BASE = 2000;
const POR_SEGUNDO = 20;

const bloque = (tipo: string, ...partes: Buffer[]) => {
  const cabeza = Buffer.alloc(8);
  cabeza.writeUInt32BE(8 + partes.reduce((suma, parte) => suma + parte.length, 0));
  cabeza.write(tipo, 4, "latin1");
  return Buffer.concat([cabeza, ...partes]);
};
const enteros = (...valores: number[]) => {
  const b = Buffer.alloc(valores.length * 4);
  valores.forEach((valor, i) => b.writeUInt32BE(valor, i * 4));
  return b;
};

/**
 * Un MP4 como el de una cámara: el sonido en pedazos de medio segundo entre la imagen y el índice al final. El volumen dice el segundo
 * del video, así quien lo oye sabe qué pedazo le llegó.
 */
export function videoDeCamara(duracionSeg: number): Buffer {
  const porTrozo = HZ_CAMARA / 2;
  const imagen = Buffer.alloc(1000, 7);
  const trozos: Buffer[] = [];
  const posiciones: number[] = [];
  let byte = 8;
  for (let i = 0; i < duracionSeg * 2; i += 1) {
    const sonido = Buffer.alloc(porTrozo * 4);
    for (let o = 0; o < sonido.length; o += 2) sonido.writeInt16BE(VOLUMEN_BASE + Math.floor(i / 2) * POR_SEGUNDO, o);
    posiciones.push(byte + imagen.length);
    byte += imagen.length + sonido.length;
    trozos.push(imagen, sonido);
  }
  const formato = Buffer.alloc(36);
  formato.writeUInt32BE(36);
  formato.write("twos", 4, "latin1");
  formato.writeUInt16BE(2, 24);
  formato.writeUInt16BE(16, 26);
  formato.writeUInt32BE(HZ_CAMARA * 65_536, 32);
  const tabla = bloque(
    "stbl",
    bloque("stsd", enteros(0, 1), formato),
    bloque("stsc", enteros(0, 1, 1, porTrozo, 1)),
    bloque("stco", enteros(0, posiciones.length, ...posiciones)),
  );
  const pista = bloque("trak", bloque("mdia", bloque("hdlr", enteros(0, 0), Buffer.from("soun")), bloque("minf", tabla)));
  return Buffer.concat([bloque("mdat", ...trozos), bloque("moov", pista)]);
}

/** Una carpeta de Drive con esos videos. */
export function carpetaCon(videos: Record<string, Buffer>): FuenteDeCrudos {
  const lista: VideoDelCrudo[] = Object.entries(videos).map(([id, datos]) => ({ id, nombre: `${id}.MP4`, huella: `huella-${id}`, bytes: datos.length }));
  return { videos: async () => lista, abrir: (video) => async (desde, hasta) => videos[video.id]!.subarray(desde, hasta) };
}

/**
 * Un servicio de mentira: oye lo que `dicho` tenga en el pedazo que le llega, y anota desde qué segundo le pidieron cada uno. `antes`
 * contesta en su lugar cuando devuelve algo.
 */
export function oyenteDeMentira(dicho: readonly Palabra[], antes: (desdeSeg: number) => Promise<Escucha | null> | Escucha | null = () => null) {
  const pedidos: number[] = [];
  const oyente: Oyente = {
    nombre: "de mentira",
    async oir(wav) {
      const desde = Math.round((wav.readInt16LE(44 + 2 * 1000) - VOLUMEN_BASE) / POR_SEGUNDO);
      const duracion = (wav.length - 44) / 32_000;
      pedidos.push(desde);
      const respuesta = await antes(desde);
      if (respuesta) return respuesta;
      const palabras = dicho.filter(([, a]) => a >= desde && a < desde + duracion).map(([texto, a, b]): Palabra => [texto, a - desde, b - desde]);
      return { tipo: "palabras", palabras, costoUsd: duracion / 1000 };
    },
  };
  return { oyente, pedidos };
}
