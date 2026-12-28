/**
 * Hub › Dinero › Comisión por closer (527): la comisión de cada closer como Cifra, con sus líneas detrás.
 *
 * Recibe lo que el servidor YA leyó con `comisionesPorCloser` y lo vuelve `CifraDeMetrica`. No consulta la base ni
 * recalcula: la cifra y sus líneas salen de la misma lectura (ADR 0067). Mi espacio usa la misma cobertura.
 *
 * Módulo PURO.
 */
import { monto, num } from "@/lib/format";
import { enCurso, filtrosDelHub, periodoEnPalabras, type ContextoDelHub } from "@/lib/hub/contexto-de-cifras";
import { armarCifra, type CifraDeMetrica, type EntradaDeCifra, type ExplicacionDeConcepto } from "@/lib/metricas/cifra";
import type { ComisionDeCloser, ResumenDeComision } from "@/lib/queries/comision";

export interface FilaDeComisionPorCloser extends ComisionDeCloser {
  clave: string;
  closer: string;
  /** El total a pagar en USD: variable más fijo. */
  total: CifraDeMetrica;
}

/** De qué se compone el total y qué quedó por fuera, en palabras. */
export function coberturaDeComision(comision: ResumenDeComision): Pick<EntradaDeCifra, "motivo" | "parcial" | "notas"> {
  const { variableUsd, fijoUsd, fijoCop, sinReglaUsd, sinDuenoUsd, lineasEnOtraMoneda } = comision;
  const fuera = [
    sinReglaUsd !== 0 && `${monto(sinReglaUsd, "USD")} recaudados no tienen una regla de comisión para ese mes: gerencia la fija en Programa › Equipo.`,
    sinDuenoUsd !== 0 && `${monto(sinDuenoUsd, "USD")} recaudados son de deals sin dueño y no le pagan a nadie.`,
    lineasEnOtraMoneda > 0 && `${num(lineasEnOtraMoneda)} ${lineasEnOtraMoneda === 1 ? "línea se cobró" : "líneas se cobraron"} en otra moneda y no se ${lineasEnOtraMoneda === 1 ? "convierte" : "convierten"}.`,
  ].filter((frase) => frase !== false).join(" ");
  const notas: Array<readonly [string, string]> = [];
  if (fijoUsd !== 0) notas.push(["Variable y fijo", `${variableUsd === null ? "—" : monto(variableUsd, "USD")} de lo recaudado más ${monto(fijoUsd, "USD")} de fijo.`]);
  if (fijoCop !== 0) notas.push(["Fijo en pesos", `Además se pagan ${monto(fijoCop, "COP")} de fijo. No se suman ni se convierten a USD.`]);
  return { motivo: fuera, parcial: fuera || undefined, notas };
}

export function cifrasDeComisionPorCloser({ closers, explicacion, contexto }: {
  closers: readonly ComisionDeCloser[];
  explicacion: ExplicacionDeConcepto;
  contexto: ContextoDelHub;
}): FilaDeComisionPorCloser[] {
  return closers.map((closer) => {
    const nombre = closer.closerId ?? "Sin dueño";
    return {
      ...closer,
      clave: closer.userId ?? "sin-dueno",
      closer: nombre,
      total: armarCifra({
        concepto: "comision",
        explicacion,
        valor: closer.totalUsd,
        periodo: periodoEnPalabras(contexto),
        filtros: filtrosDelHub(contexto, nombre),
        enCurso: enCurso(contexto),
        ...coberturaDeComision(closer),
      }),
    };
  });
}
