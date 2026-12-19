import { ETIQUETA_DE_RESULTADO } from "@/lib/deals/estado-de-llamada";
import { NOMBRE_DE_ETAPA, type EtapaDeal } from "@/lib/deals/etapas";
import { fecha, fechaHoraEnBogota, monto, saldoEnUnaFrase } from "@/lib/format";
import { CONCEPTOS_DE_DINERO, type ConceptoDeDineroMcp, type DineroDeLaRevisionMcp, type DineroMcp } from "./tipos";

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

/** El saldo de `saldosDeDeals` como dinero de la vista previa; null («sin calcular») sin valor vendido o con abonos en otra moneda. */
export function dineroDelSaldo(saldo: { saldo: number | null; moneda: string | null } | null | undefined): DineroMcp | null {
  return saldo?.saldo == null ? null : { valor: saldo.saldo, moneda: saldo.moneda ?? "USD" };
}

/** Un monto en USD guardado como texto o número (`valor_vendido_usd`); null si no hay. */
export const dineroEnUsd = (valor: string | number | null | undefined): DineroMcp | null =>
  valor == null ? null : { valor: Number(valor), moneda: "USD" };

const legible = (concepto: ConceptoDeDineroMcp, dinero: DineroMcp | null) => dinero
  ? { ...dinero, legible: concepto === "saldo" ? saldoEnUnaFrase(dinero.valor, dinero.moneda)! : monto(dinero.valor, dinero.moneda) }
  : null;

/**
 * El dinero que cambia una fila, como lo publica `preparar_accion` (`dinero` de la fila), en el orden de `CONCEPTOS_DE_DINERO`.
 * Solo lo que cambia: un saldo que sigue igual no se nombra.
 */
export function cambiosDeDinero(dinero: DineroDeLaRevisionMcp | undefined) {
  return (Object.keys(CONCEPTOS_DE_DINERO) as ConceptoDeDineroMcp[]).flatMap((concepto) => {
    const cambio = dinero?.[concepto];
    if (!cambio) return [];
    const antes = legible(concepto, cambio.antes);
    const despues = legible(concepto, cambio.despues);
    return antes?.legible === despues?.legible ? [] : [{ concepto, nombre: CONCEPTOS_DE_DINERO[concepto], antes, despues }];
  });
}

/** "saldo: USD 500,00 → USD 0,00", con "sin calcular" donde no hay monto. */
export const fraseDeDinero = (cambio: { nombre: string; antes: { legible: string } | null; despues: { legible: string } | null }) =>
  `${cambio.nombre}: ${cambio.antes?.legible ?? "sin calcular"} → ${cambio.despues?.legible ?? "sin calcular"}`;

/** Lo que en `antes` o `despues` es un monto sin unidad en el nombre: debe ir en `dinero` o llevar al lado `moneda`. */
const MONTOS_SIN_UNIDAD = ["saldo", "comision", "valor_vendido", "descuento", "monto", "precio"];

/**
 * Los montos de `antes` o `despues` que no dicen su moneda: ni van en `dinero` con ese concepto, ni
 * traen `moneda` al lado, ni la llevan en el nombre (`valor_vendido_usd`). `preparar_accion` falla si encuentra uno.
 */
export function montosSinMoneda(revision: { antes: Record<string, unknown> | null; despues: Record<string, unknown> | null; dinero?: DineroDeLaRevisionMcp }): string[] {
  const sinMoneda = new Set<string>();
  for (const estado of [revision.antes, revision.despues]) {
    for (const [clave, valor] of Object.entries(estado ?? {})) {
      // `moneda` al lado declara la unidad aunque venga nula (una compra sin moneda registrada).
      if (valor == null || !MONTOS_SIN_UNIDAD.includes(clave) || "moneda" in (estado ?? {})) continue;
      if (!(clave in (revision.dinero ?? {}))) sinMoneda.add(clave);
    }
  }
  return [...sinMoneda];
}

/**
 * «2 abonos por USD 300,00» a partir del saldo de las líneas (`saldosDeLineas`, la definición única de abonos vigentes); null si
 * no hay. Las devoluciones van aparte («2 abonos por USD 300,00; devuelto USD 100,00»): el monto de los abonos es lo cobrado, no lo
 * que quedó (`abonado` ya viene neto, así que se le suma lo devuelto).
 */
export function fraseDeAbonos(lineas: readonly { abonado: number; devuelto: number; abonosVigentes: number; sinSaldoPorque: string | null }[]): string | null {
  const cantidad = lineas.reduce((total, linea) => total + linea.abonosVigentes, 0);
  if (!cantidad) return null;
  const nombre = `${cantidad} ${cantidad === 1 ? "abono" : "abonos"}`;
  // Un abono en otra moneda no se suma con USD: se dice, no se convierte.
  if (lineas.some((linea) => linea.sinSaldoPorque === "moneda_distinta")) return `${nombre} (alguno en otra moneda: sin suma)`;
  const devuelto = lineas.reduce((total, linea) => total + linea.devuelto, 0);
  const cobrado = lineas.reduce((total, linea) => total + linea.abonado + linea.devuelto, 0);
  return `${nombre} por ${monto(cobrado, "USD")}${devuelto > 0 ? `; devuelto ${monto(devuelto, "USD")}` : ""}`;
}
