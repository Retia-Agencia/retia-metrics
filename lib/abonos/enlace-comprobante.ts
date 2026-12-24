import { esquemaUrlHttps, hrefSeguro } from "@/lib/enlaces/guardados";

/** Parámetros con que cada almacén firma un enlace temporal; basta con que un grupo esté completo. */
const FIRMAS_TEMPORALES: readonly (readonly string[])[] = [
  // AWS S3 y Cloudflare R2
  ["x-amz-expires"],
  ["x-amz-signature"],
  // Google Cloud Storage
  ["x-goog-expires"],
  ["x-goog-signature"],
  // CloudFront y S3 con la firma vieja
  ["expires", "signature"],
  // Azure (SAS)
  ["se", "sig"],
  // Archivos de WhatsApp y Meta
  ["oe", "oh"],
];

/** `true` si el enlace trae una firma que vence: hoy abre y en horas o días deja de existir. */
export function enlaceVence(enlace: string): boolean {
  if (!URL.canParse(enlace)) return false;
  const { searchParams, pathname } = new URL(enlace);
  const parametros = new Set([...searchParams.keys()].map((clave) => clave.toLowerCase()));
  return FIRMAS_TEMPORALES.some((firma) => firma.every((clave) => parametros.has(clave)))
    || (pathname.toLowerCase().includes("/object/sign/") && parametros.has("token"));
}

/** El `href` de un comprobante ya guardado, o `undefined` si no sirve de soporte: vence o no es web (`blob:`). */
export function hrefDeComprobante(enlace: string | null | undefined): string | undefined {
  const href = hrefSeguro(enlace);
  return href && !enlaceVence(href) ? href : undefined;
}

/** El enlace de un comprobante que entra, igual para la app y el MCP. */
export const esquemaEnlaceComprobante = (mensajeSiFalta?: string) =>
  esquemaUrlHttps("El comprobante debe ser una URL válida.", mensajeSiFalta)
    .refine((enlace) => !enlaceVence(enlace), "Ese enlace vence y el comprobante se perdería. Descarga la imagen y súbela como archivo.");
