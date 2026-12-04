/**
 * La franja de totales de la Pauta de `/hub` (tickets 422 y 508), como Cifras: la inversión (COP), las agendas y las
 * ventas de Paid y lo vendido (USD), sumadas con `sumarCifrasDeProgramas`. Ninguna tasa, costo ni ROAS: esos van por
 * programa, en el comparativo. Recibe la tabla semanal ya leída y no consulta. Módulo PURO.
 */
import { sumarCifrasDeProgramas } from "@/lib/hub/cifras-de-todos";
import type { CifraDeMetrica } from "@/lib/metricas/cifra";
import { cifraDeCeldaSemanal } from "@/lib/pauta/cifra-de-celda-semanal";
import type { ClavePautaSemanal, VistaPautaSemanal } from "@/lib/queries/hechos/pauta-semanal";

export const FILAS_SUMABLES_DE_PAUTA = ["inversion", "agendas", "ventas", "facturacion"] as const satisfies readonly ClavePautaSemanal[];
export type FilaSumableDePauta = (typeof FILAS_SUMABLES_DE_PAUTA)[number];

const MOTIVO_SIN_DATO: Record<FilaSumableDePauta, string> = {
  inversion: "Ningún programa tiene gasto cargado en el periodo",
  agendas: "Ningún programa tiene agendas de Paid en el periodo",
  ventas: "Ningún programa tiene ventas de Paid en el periodo",
  facturacion: "Ningún programa tiene ventas con valor vendido en el periodo",
};

export interface ProgramaConPautaSemanal {
  programa: { nombre: string };
  semanal: Pick<VistaPautaSemanal, "filas">;
}

export function cifrasDeTotalesDePauta(e: {
  programas: readonly ProgramaConPautaSemanal[];
  rango: { desde: string; hasta: string };
  hoy: string;
}): CifraDeMetrica[] {
  return FILAS_SUMABLES_DE_PAUTA.map((clave) => sumarCifrasDeProgramas({
    concepto: clave,
    motivoSinDatos: MOTIVO_SIN_DATO[clave],
    programas: e.programas.map(({ programa, semanal }) => {
      const fila = semanal.filas.find((candidata) => candidata.clave === clave);
      return {
        nombre: programa.nombre,
        cifra: cifraDeCeldaSemanal({
          fila: { clave },
          celda: fila?.celdas.total ?? {
            valor: null,
            cobertura: { estado: "sin_dato", razon: MOTIVO_SIN_DATO[clave] },
          },
          rango: e.rango,
          esTotal: true,
          paso: "semana",
          hoy: e.hoy,
          objetivos: [],
          programa: programa.nombre,
        }),
      };
    }),
  }));
}
