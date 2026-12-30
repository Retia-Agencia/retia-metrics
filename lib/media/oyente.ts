import type { Palabra } from "./cruzar-guiones";

/** El servicio que pasa a texto el audio de un crudo, con la hora de cada palabra. Cualquiera entra por aquí. */

export type Escucha =
  /** Sin palabras también es una respuesta: nadie habló. */
  | { tipo: "palabras"; palabras: Palabra[]; costoUsd: number }
  /** No nos atiende a nosotros (llave, pago, cupo o ritmo): no es culpa del audio y no cuenta intento. */
  | { tipo: "detenido"; motivo: string }
  | { tipo: "reintentar"; motivo: string };

export interface Oyente {
  nombre: string;
  /** Recibe un WAV mono de 16 kHz. Tiene que responder antes de `ESPERA_DEL_OYENTE_MS`. */
  oir(wav: Buffer): Promise<Escucha>;
}

export const ESPERA_DEL_OYENTE_MS = 45_000;

/** Nulo mientras Mani no apruebe el servicio (ticket 582): nada se encola y nada se manda afuera. */
export const oyenteDeLaApp = (): Oyente | null => null;
