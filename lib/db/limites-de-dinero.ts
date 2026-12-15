/**
 * Lo que cabe en cada columna de dinero (`numeric(precisión, 2)`): el esquema de toda entrada lo usa como tope, para que un
 * monto que la base no guarda se rechace con su motivo y no llegue al INSERT. Cambiar la precisión de una columna cambia
 * aquí su tope.
 */
const tope = (enteros: number) => Number(`${"9".repeat(enteros)}.99`);

/** `deal_lineas.valor_vendido_usd` y `skus.precio_lista_usd`: numeric(10,2). */
export const TOPE_VALOR_DE_LINEA_USD = tope(8);
/** `abonos.monto`: numeric(12,2). */
export const TOPE_ABONO_USD = tope(10);

