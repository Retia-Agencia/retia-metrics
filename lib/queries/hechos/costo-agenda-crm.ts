import { razonDeCosto, type RazonConCobertura } from "@/lib/cobertura";
import type { CostoPorAgenda } from "@/lib/semaforo/costo-por-agenda";

export interface CostoPorAgendaDelCrm {
  /** Gasto de campañas con propósito agenda (D-2, aprobada por Mani el 9-nov); es el numerador del costo. */
  gasto: number;
  agendasCrm: number;
  gastoTotal: number;
  /** Lo que no fue agenda ni lanzamiento: campañas sin propósito. Va aparte y no entra al costo. */
  gastoOtras: number;
  moneda: "COP";
  costo: RazonConCobertura;
}

/**
 * Costo por agenda del Hub. Ni el gasto ni el denominador se vuelven a leer (503c): el gasto sale de la misma
 * `costoPorAgendaDeVentana` que llena la fila Meta, y las agendas las trae quien pinta la celda "Agendadas"
 * (`agendasCrm`, salida de `agendasDePauta`), así que costo y celda no pueden diverger (412 F, ADR 0115 N1).
 */
export function costoPorAgendaDelCrm(ventana: CostoPorAgenda, agendasCrm: number): CostoPorAgendaDelCrm {
  const { base, faltan, motivo } = ventana.costoCobertura;
  // Una campaña sin propósito es "Otras campañas"; el gasto manual sin campaña cuenta como agenda (D-2).
  const gastoDeAgenda = ventana.campanas
    .filter((campana) => campana.proposito === "agenda")
    .reduce((total, campana) => total + campana.gasto, 0);
  return {
    gasto: gastoDeAgenda,
    agendasCrm,
    gastoTotal: ventana.gastoTotal,
    gastoOtras: Math.max(0, ventana.gastoTotal - gastoDeAgenda - ventana.lanzamiento.gasto),
    moneda: "COP",
    costo: razonDeCosto(gastoDeAgenda, agendasCrm, {
      base,
      faltan,
      motivo,
      calculable: ventana.costoCobertura.valor !== null || faltan === 0,
    }),
  };
}
