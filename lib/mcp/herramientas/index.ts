import { programasVisiblesMcp } from "./programas";
import { consultarMetricaMcp, resumenDelHubMcp } from "./metricas";
import { bandejaMcp, buscarLeadsMcp, buscarMcp, fichaDeDealMcp, fichaDeLeadMcp, opcionesDeFiltrosMcp, tableroDeDealsMcp } from "./operacion";
import { carteraVencidaMcp, origenDelProgramaMcp, pautaRoasMcp } from "./decisiones";
import type { ContextoMcp, Herramienta, ResultadoDeHerramienta } from "./tipos";
import { capacidadesMcp } from "./capacidades";
import { consultarHechosMcp } from "./hechos";
import { consultarDatosMcp, definicionesDeMetricasMcp } from "./datos";
import { confirmarCambioMcp, prepararAccionMcp } from "./acciones";
import { misCifrasMcp } from "./mis-cifras";
import { comisionPorLineaMcp } from "./comision";
import { studentsMcp } from "./students";
import { horasDisponiblesMcp } from "./agenda";
import { contenidoDeMediaMcp } from "./media";
import type { z } from "zod";
import { conMemoriaDeLlamada } from "@/lib/db/por-solicitud";

/** Registro exhaustivo: una herramienta que no aparece aquí no existe para el MCP. */
export const HERRAMIENTAS: readonly Herramienta[] = [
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
  contenidoDeMediaMcp,
  prepararAccionMcp,
  confirmarCambioMcp,
] as const satisfies readonly Herramienta[];

/**
 * La única forma de correr una herramienta: la usa el servidor (`registrarUna`) y la usan los tests, así la paridad se prueba
 * por el mismo camino de producción. Una herramienta de solo lectura lee cada pregunta una vez por llamada, como la pantalla
 * por render (528): el MCP corre en un route handler, donde `cache` de React no recuerda. Las que escriben leen siempre
 * directo.
 */
export function ejecutarHerramienta<E extends z.ZodObject>(
  herramienta: Herramienta<E>,
  contexto: ContextoMcp,
  entrada: z.output<E>,
): Promise<ResultadoDeHerramienta> {
  if (!herramienta.soloLectura) return herramienta.ejecutar(contexto, entrada);
  return conMemoriaDeLlamada(contexto.db, () => herramienta.ejecutar(contexto, entrada));
}

export function herramientasPara(contexto: ContextoMcp): readonly Herramienta[] {
  return HERRAMIENTAS.filter((herramienta) => herramienta.puede(contexto));
}

export type { ContextoMcp, Herramienta } from "./tipos";
