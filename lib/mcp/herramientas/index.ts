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
import { conMemoriaDeLlamada } from "@/lib/db/por-solicitud";

/**
 * Una herramienta de solo lectura lee cada pregunta una vez por llamada, como la pantalla por render (528): el MCP corre
 * en un route handler, donde `cache` de React no recuerda. Las que escriben leen siempre directo.
 */
function conMemoriaSiSoloLee(herramienta: Herramienta): Herramienta {
  if (!herramienta.soloLectura) return herramienta;
  return { ...herramienta, ejecutar: (contexto, entrada) => conMemoriaDeLlamada(contexto.db, () => herramienta.ejecutar(contexto, entrada)) };
}

/** Registro exhaustivo: una herramienta que no aparece aquí no existe para el MCP. */
export const HERRAMIENTAS: readonly Herramienta[] = ([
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
] as const satisfies readonly Herramienta[]).map(conMemoriaSiSoloLee);

export function herramientasPara(contexto: ContextoMcp): readonly Herramienta[] {
  return HERRAMIENTAS.filter((herramienta) => herramienta.puede(contexto));
}

export type { ContextoMcp, Herramienta } from "./tipos";
