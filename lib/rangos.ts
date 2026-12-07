import type { Rango } from "@/lib/queries/dashboard";
import { aIso, aUtc, lunesDe, sumarDias } from "@/lib/dias-habiles";

/**
 * El selector de rango del dashboard (ticket 005): traduce lo que el usuario elige a
 * el par de fechas que consumen las consultas del 004.
 *
 * Aritmetica de calendario pura: sin base, sin reloj y sin `Date` local. Las fechas
 * entran y salen como 'YYYY-MM-DD' ya en Bogota (quien las produce es
 * `diaDeCalendario` de `lib/dias-habiles.ts`), y las cuentas se hacen en UTC para
 * que sumar un dia no dependa de la zona del servidor.
 *
 * "Esta semana" y "este mes" llegan HASTA HOY, no hasta el fin del periodo (decision
 * de Mani, 17-sep): el dashboard es el reporte del dia, y arrastrar dias futuros en
 * cero ensuciaria las tasas y el cumplimiento.
 */

export type PresetDeRango = "hoy" | "semana" | "mes" | "cohorte" | "custom";

/**
 * Las semanas de lunes a domingo que tocan el rango, recortadas a sus bordes (ticket 189): un
 * rango del miércoles al martes da tres tramos, miércoles-domingo, la semana entera y lunes-martes.
 */
export function semanasDelRango(rango: Rango): Rango[] {
  const semanas: Rango[] = [];
  for (let lunes = lunesDe(rango.desde); lunes <= rango.hasta; lunes = sumarDias(lunes, 7)) {
    const domingo = sumarDias(lunes, 6);
    semanas.push({
      desde: lunes < rango.desde ? rango.desde : lunes,
      hasta: domingo > rango.hasta ? rango.hasta : domingo,
    });
  }
  return semanas;
}

/**
 * La ventana que lee una consulta por conjunto (438): por programa, el rango UNIÓN de sus pedidos, del menor `desde` al
 * mayor `hasta`. Cada programa conserva su ventana y nunca se juntan dos (ADR 0043); quien lee reparte después en
 * memoria con `desde <= dia <= hasta` de cada pedido.
 */
export function rangoUnionPorPrograma(
  pedidos: ReadonlyArray<{ programId: string; rango: Rango }>,
): Array<{ programId: string; rango: Rango }> {
  const porPrograma = new Map<string, Rango>();
  for (const { programId, rango } of pedidos) {
    const actual = porPrograma.get(programId);
    porPrograma.set(programId, actual
      ? { desde: rango.desde < actual.desde ? rango.desde : actual.desde, hasta: rango.hasta > actual.hasta ? rango.hasta : actual.hasta }
      : { desde: rango.desde, hasta: rango.hasta });
  }
  return [...porPrograma].map(([programId, rango]) => ({ programId, rango }));
}

/** El dia 1 del mes de la fecha. */
function primeroDelMes(fecha: string): string {
  return `${fecha.slice(0, 7)}-01`;
}

/** Una fecha de calendario escrita como 'YYYY-MM-DD' y que existe de verdad. */
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export function esFecha(valor: string | undefined): valor is string {
  return valor !== undefined && FECHA.test(valor) && !Number.isNaN(aUtc(valor)) && aIso(aUtc(valor)) === valor;
}

/**
 * Lo que se resolvio. `preset` es el que de verdad se uso, no el que pidieron: si la
 * cohorte no tiene ventana o las fechas custom no sirven, sale "hoy" y la pantalla
 * pinta "hoy". Asi el selector nunca miente sobre que se esta mirando.
 */
export interface SeleccionDeRango {
  preset: PresetDeRango;
  rango: Rango;
}

export function resolverRango(args: {
  /** Lo que venga en la URL, que puede ser cualquier cosa. */
  preset: string;
  /** Hoy en Bogota, 'YYYY-MM-DD'. */
  hoy: string;
  /** Ventana de venta de la cohorte activa, o null si no hay (ADR 0022). */
  ventana?: { inicio: string; cierre: string } | null;
  desde?: string;
  hasta?: string;
}): SeleccionDeRango {
  const { preset, hoy, ventana, desde, hasta } = args;
  const soloHoy: SeleccionDeRango = { preset: "hoy", rango: { desde: hoy, hasta: hoy } };

  switch (preset) {
    case "semana":
      return { preset, rango: { desde: lunesDe(hoy), hasta: hoy } };
    case "mes":
      return { preset, rango: { desde: primeroDelMes(hoy), hasta: hoy } };
    case "cohorte":
      // Sin ventana no se inventa una: la cohorte cerrada vieja no tiene inicio de
      // ventas declarado y el dashboard lo dice en vez de suponerlo.
      if (!ventana) return soloHoy;
      return {
        preset,
        rango: {
          desde: ventana.inicio,
          // Pasado el cierre, la cohorte ya no vende: el rango no crece mas.
          hasta: aUtc(hoy) > aUtc(ventana.cierre) ? ventana.cierre : hoy,
        },
      };
    case "custom":
      if (!esFecha(desde) || !esFecha(hasta) || aUtc(desde) > aUtc(hasta)) return soloHoy;
      return { preset, rango: { desde, hasta } };
    default:
      return soloHoy;
  }
}
