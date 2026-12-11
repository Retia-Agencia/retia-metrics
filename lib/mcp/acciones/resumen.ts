import { ETIQUETA_DE_RESULTADO } from "@/lib/deals/estado-de-llamada";
import { NOMBRE_DE_ETAPA, type EtapaDeal } from "@/lib/deals/etapas";
import { fecha, fechaHoraEnBogota, monto, saldoEnUnaFrase } from "@/lib/format";

/**
 * Las frases que varias acciones repiten en `detalle.resumen` (lo que la persona lee antes de confirmar). Solo nombres y
 * valores del negocio, nunca ids.
 */

export const entreComillas = (texto: string) => `«${texto}»`;

/** Une las partes que existen: una frase por cosa que se guarda. */
export function unir(partes: ReadonlyArray<string | null | false | undefined>, separador = "; "): string {
  return partes.filter((parte): parte is string => !!parte).join(separador);
}

const nombreDeEtapa = (etapa: string) => NOMBRE_DE_ETAPA[etapa as EtapaDeal] ?? etapa;

/** "Contactado → Calificado"; null si falta una de las dos etapas (nunca se inventa una). */
export function cambioDeEtapa(antes: string | null | undefined, despues: string | null | undefined): string | null {
  return antes && despues ? `${nombreDeEtapa(antes)} → ${nombreDeEtapa(despues)}` : null;
}

export const nombreDeResultado = (resultado: string) => ETIQUETA_DE_RESULTADO[resultado as keyof typeof ETIQUETA_DE_RESULTADO] ?? resultado;

/** "Agendada → Realizada"; null si falta uno de los dos resultados. */
export function cambioDeResultado(antes: string | null | undefined, despues: string | null | undefined): string | null {
  return antes && despues ? `${nombreDeResultado(antes)} → ${nombreDeResultado(despues)}` : null;
}

/** "Ana → Beto", o solo "Ana" si no cambia: para lo que la persona debe leer aunque siga igual. */
export const antesYDespues = (antes: string, despues: string) => (antes === despues ? despues : `${antes} → ${despues}`);

/** Anotar, registrar un contacto o pasar a En gestión un deal sin dueño lo deja a nombre de quien lo hace. */
export function reclamaElDeal(antes: { ownerUserId: string | null } | null, despues: { ownerUserId: string | null } | null): string | null {
  return antes?.ownerUserId === null && despues?.ownerUserId ? "el deal no tenía dueño y queda a tu nombre" : null;
}

/** "la llamada del 15 dic 2026, 10:00" (hora de Bogotá), o "la llamada" si no tiene fecha. */
export function laLlamada(fechaAgenda: Date | null | undefined): string {
  return fechaAgenda ? `la llamada del ${fechaHoraEnBogota(fechaAgenda)}` : "la llamada";
}

/** "el abono de USD 100,00 del 15 dic 2026": cuál es, entre los del deal; "el abono" si no es de este deal. */
export function elAbono(abono: { monto: string; moneda: string; fecha: string } | null): string {
  return abono ? `el abono de ${monto(Number(abono.monto), abono.moneda)} del ${fecha(abono.fecha)}` : "el abono";
}

/** "del abono de USD 100,00 del 15 dic 2026": `elAbono` con su preposición. */
export const delAbono = (abono: Parameters<typeof elAbono>[0]) => `d${elAbono(abono)}`;

/** "USD 500,00 → USD 0,00": el saldo del deal antes y después, cada uno con su moneda; "sin calcular" si no hay valor vendido o hay abonos en otra moneda. */
export function cambioDeSaldo(
  antes: { saldo: number | null; moneda: string | null } | null | undefined,
  despues: { saldo: number | null; moneda: string | null } | null | undefined,
): string {
  const frase = (saldo: { saldo: number | null; moneda: string | null } | null | undefined) =>
    saldoEnUnaFrase(saldo?.saldo ?? null, saldo?.moneda ?? "USD") ?? "sin calcular";
  return `saldo: ${frase(antes)} → ${frase(despues)}`;
}
