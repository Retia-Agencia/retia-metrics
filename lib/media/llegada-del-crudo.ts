import { diaHabilAnterior, diaHabilSiguiente, esDiaHabil } from "@/lib/dias-habiles";
import { num } from "@/lib/format";

/** Los días hábiles que tarda el crudo (`diasParaElCrudo`), hacia adelante y hacia atrás: Inicio y Grabaciones cuentan igual. */

/** El día en que llega el crudo de lo que se graba ese día. */
export function llegadaDelCrudo(grabada: string, diasParaElCrudo: number): string {
  let dia = grabada;
  for (let i = 0; i < diasParaElCrudo; i++) dia = diaHabilSiguiente(dia);
  return dia;
}

/** El último día hábil en que se graba para tener el crudo a más tardar ese día. */
export function ultimoDiaParaGrabar(dia: string, diasParaElCrudo: number): string {
  let limite = esDiaHabil(dia) ? dia : diaHabilAnterior(dia);
  for (let i = 0; i < diasParaElCrudo; i++) limite = diaHabilAnterior(limite);
  return limite;
}

export function cuantoTardaElCrudo(diasParaElCrudo: number): string {
  if (diasParaElCrudo === 0) return "el mismo día en que se graba";
  return diasParaElCrudo === 1 ? "un día hábil después de grabar" : `${num(diasParaElCrudo)} días hábiles después de grabar`;
}
