import { num } from "@/lib/format";

export const TIPOS_PERMITIDOS = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export type TipoPermitido = (typeof TIPOS_PERMITIDOS)[number];

/** Lo que WhatsApp admite en el encabezado de un mensaje. */
export const TIPOS_DE_PUSH = ["image/jpeg", "image/png", "application/pdf", "video/mp4"] as const;
export type TipoDePush = (typeof TIPOS_DE_PUSH)[number];

type TipoDeArchivo = TipoPermitido | TipoDePush;

const MB = 1024 * 1024;
export const MAX_BYTES = 5 * MB;
const MAX_BYTES_DE_VIDEO = 16 * MB;

/** `null` si cabe; si no, cuánto pesa y cuánto debe pesar. */
export function excesoDePeso(tipo: string, bytes: number): string | null {
  const tope = tipo === "video/mp4" ? MAX_BYTES_DE_VIDEO : MAX_BYTES;
  if (bytes <= tope) return null;
  // Hacia arriba: uno que se pasa por poco no puede decir que pesa justo el tope.
  return `El archivo pesa ${num(Math.ceil((bytes / MB) * 10) / 10, 1)} MB y debe pesar máximo ${num(tope / MB)} MB.`;
}

const EXTENSIONES: Record<TipoDeArchivo, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
  "video/mp4": "mp4",
};

export function esTipoDeArchivo(tipo: string): tipo is TipoDeArchivo {
  return Object.hasOwn(EXTENSIONES, tipo);
}

export function extensionDeTipo(tipo: TipoDeArchivo): string {
  return EXTENSIONES[tipo];
}

/** Las marcas de un MP4. La misma caja `ftyp` abre también un MOV, un HEIC o un M4A, y WhatsApp los rechaza. */
const MARCAS_DE_MP4 = /^(isom|iso[2-9]|mp4[12]|avc1|M4V |dash|MSNV)$/;

function empiezaCon(bytes: Uint8Array, firma: readonly number[]): boolean {
  return firma.every((valor, indice) => bytes[indice] === valor);
}

export function tipoPorBytesMagicos(bytes: Uint8Array): TipoDeArchivo | null {
  if (empiezaCon(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (empiezaCon(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (
    empiezaCon(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) return "image/webp";
  if (empiezaCon(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf";
  const [caja, marca] = [bytes.subarray(4, 8), bytes.subarray(8, 12)].map((parte) => String.fromCharCode(...parte));
  if (caja === "ftyp" && MARCAS_DE_MP4.test(marca)) return "video/mp4";
  return null;
}
