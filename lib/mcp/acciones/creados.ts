/**
 * Lo que una acción del MCP CREÓ al aplicarse (ticket 386): `confirmar_cambio` lo devuelve por fila para que
 * quien encadena pasos use el id sin buscar lo que acaba de crear (crear_persona → lead_id → crear_deal).
 *
 * `tipo` es una unión CERRADA: cada tipo es una tabla con id propio que otra acción o lectura recibe.
 * Cuenta lo que la acción abre, no lo que edita ni los rastros internos (bitácora, notas de sistema).
 */
export const TIPOS_DE_CREADO = ["persona", "deal", "llamada", "abono", "devolucion", "actividad", "sku", "linea", "cohorte", "objetivo", "valor_de_catalogo", "programa", "fuente", "plataforma", "enlace_de_pago", "cuenta_meta"] as const;

export type TipoDeCreadoMcp = (typeof TIPOS_DE_CREADO)[number];

export interface CreadoMcp {
  tipo: TipoDeCreadoMcp;
  id: string;
}

/** Para las acciones que solo editan, mueven o anulan: no abren ninguna fila nueva. */
export function sinCreados(): CreadoMcp[] {
  return [];
}
