import { programasVisiblesMcp } from "./programas";
import { consultarMetricaMcp, resumenDelHubMcp } from "./metricas";
import { bandejaMcp, buscarLeadsMcp, buscarMcp, fichaDeDealMcp, fichaDeLeadMcp, opcionesDeFiltrosMcp, tableroDeDealsMcp } from "./operacion";
import { carteraVencidaMcp, origenDelProgramaMcp, pautaRoasMcp } from "./decisiones";
import type { ContextoMcp, Herramienta } from "./tipos";
import { capacidadesMcp } from "./capacidades";
import { consultarHechosMcp } from "./hechos";
import { consultarDatosMcp, definicionesDeMetricasMcp } from "./datos";
import { confirmarCambioMcp, prepararAccionMcp } from "./acciones";
import { misCifrasMcp } from "./mis-cifras";
import { comisionPorLineaMcp } from "./comision";
import { studentsMcp } from "./students";
import { horasDisponiblesMcp } from "./agenda";

/** Registro exhaustivo: una herramienta que no aparece aquí no existe para el MCP. */
export const HERRAMIENTAS = [
  programasVisiblesMcp,
  capacidadesMcp,
  resumenDelHubMcp,
  consultarMetricaMcp,
  consultarHechosMcp,
  definicionesDeMetricasMcp,
  consultarDatosMcp,
  buscarMcp,
  buscarLeadsMcp,
  fichaDeLeadMcp,
  fichaDeDealMcp,
  tableroDeDealsMcp,
  opcionesDeFiltrosMcp,
  bandejaMcp,
  carteraVencidaMcp,
  studentsMcp,
  horasDisponiblesMcp,
  pautaRoasMcp,
  origenDelProgramaMcp,
  misCifrasMcp,
  comisionPorLineaMcp,
  prepararAccionMcp,
  confirmarCambioMcp,
] as const satisfies readonly Herramienta[];

export function herramientasPara(contexto: ContextoMcp): readonly Herramienta[] {
  return HERRAMIENTAS.filter((herramienta) => herramienta.puede(contexto));
}

export type { ContextoMcp, Herramienta } from "./tipos";
