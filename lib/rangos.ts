import { z } from "zod";
import type { Rango } from "@/lib/queries/dashboard";
import { aIso, aUtc, lunesDe, sumarDias } from "@/lib/dias-habiles";

/**
 * Rangos de fechas de calendario ('YYYY-MM-DD', ya en Bogotá): sin base, sin reloj y sin `Date` local. Quien traduce un
 * atajo de periodo a su rango es `resolverPeriodo` (`lib/periodo.ts`).
 */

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

/** Una fecha de calendario escrita como 'YYYY-MM-DD' y que existe de verdad. */
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export function esFecha(valor: string | undefined): valor is string {
  return valor !== undefined && FECHA.test(valor) && !Number.isNaN(aUtc(valor)) && aIso(aUtc(valor)) === valor;
}

/** El día de calendario que llega por un borde: `new Date` corre el 30 de febrero al 2 de marzo y la base lo rechaza con un error interno. */
export const esquemaDiaDeCalendario = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha debe ser YYYY-MM-DD.")
  .refine(esFecha, "Esa fecha no existe en el calendario.");
