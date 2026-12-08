import type { Db } from "@/lib/db/tipos";
import { esCanalSinGasto, esCorteDeCanal, ROTULO_GASTO_SOLO_META } from "@/lib/pauta/corte-de-pauta";
import { cargarPautaSemanal, type CeldaPautaSemanal, type ClavePautaSemanal, type VistaPautaSemanal } from "@/lib/queries/hechos/pauta-semanal";

/** Lo que sale del gasto de Meta o de su ROAS: con un canal que no es Meta no existe (no es un 0). */
const CLAVES_DE_GASTO_DE_META: ReadonlySet<ClavePautaSemanal> = new Set<ClavePautaSemanal>([
  "inversion", "inversion_planeada", "diferencia_plan", "costo_agenda_crm", "cac", "vendido_cohorte", "ventas_cohorte", "roas", "profit",
  "cpm", "ctr", "llegada_landing", "conversion_landing", "agendas_meta", "costo_agenda_meta", "frecuencia",
]);

const sinDato = (): CeldaPautaSemanal => ({ valor: null, cobertura: { estado: "sin_dato", razon: ROTULO_GASTO_SOLO_META } });

/**
 * La tabla semanal/diaria de Pauta con «Ver solo › Canal» (420 fase 3). `cargarPautaSemanal` entiende cortes de objetos del
 * árbol de Meta; el canal se resuelve aquí, sin copiar sus reglas:
 * - Canal Meta es todo el gasto y todos los deals de Paid, o sea exactamente la lectura sin corte.
 * - Otro canal filtra deals y envíos por su área (`idsDeDealsDelCorte`) y ninguna cifra de gasto de Meta existe para él.
 */
export async function cargarPautaSemanalDelCorte(
  db: Db, args: Parameters<typeof cargarPautaSemanal>[1],
): Promise<VistaPautaSemanal> {
  if (!esCorteDeCanal(args.corte)) return cargarPautaSemanal(db, args);
  if (!esCanalSinGasto(args.corte)) return cargarPautaSemanal(db, { ...args, corte: null });
  const vista = await cargarPautaSemanal(db, args);
  return {
    ...vista,
    filas: vista.filas.map((fila) => {
      if (!CLAVES_DE_GASTO_DE_META.has(fila.clave)) return fila;
      return { ...fila, subfilas: undefined, celdas: { total: sinDato(), porColumna: fila.celdas.porColumna.map(sinDato) } };
    }),
    dias: vista.dias.map((dia) => ({ ...dia, inversionCop: null })),
  };
}
