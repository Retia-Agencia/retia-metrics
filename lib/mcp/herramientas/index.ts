import { programasVisiblesMcp } from "./programas";
import { consultarMetricaMcp, resumenDelHubMcp } from "./metricas";
import { bandejaMcp, buscarLeadsMcp, buscarMcp, fichaDeDealMcp, fichaDeLeadMcp, opcionesDeFiltrosMcp, tableroDeDealsMcp } from "./operacion";
import { carteraVencidaMcp, origenDelProgramaMcp, pautaRoasMcp } from "./decisiones";
import { negacionPorRol, negacionSinEscritura, type ContextoMcp, type Herramienta, type ResultadoDeHerramienta } from "./tipos";
import { capacidadesMcp } from "./capacidades";
import { consultarHechosMcp } from "./hechos";
import { consultarDatosMcp, definicionesDeMetricasMcp } from "./datos";
import { confirmarCambioMcp, prepararAccionMcp } from "./acciones";
import { misCifrasMcp } from "./mis-cifras";
import { comisionPorLineaMcp } from "./comision";
import { studentsMcp } from "./students";
import { horasDisponiblesMcp } from "./agenda";
import { contenidoDeMediaMcp } from "./media";
import { estadoDeIntegracionesMcp } from "./integraciones";
import { fechasDelPeriodo, revisarPeriodoMcp } from "./periodo";
import type { z } from "zod";
import { conMemoriaDeLlamada } from "@/lib/db/por-solicitud";
import { ErrorDeApp } from "@/lib/errors";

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
  estadoDeIntegracionesMcp,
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
 * directo. Toda herramienta con periodo lo recibe ya revisado (`revisarPeriodoMcp`).
 */
export async function ejecutarHerramienta<E extends z.ZodObject>(
  herramienta: Herramienta<E>,
  contexto: ContextoMcp,
  entrada: z.output<E>,
): Promise<ResultadoDeHerramienta> {
  const fechas = fechasDelPeriodo(herramienta.entrada.shape);
  if (fechas) revisarPeriodoMcp(entrada as Record<string, unknown>, fechas);
  if (!herramienta.soloLectura) return herramienta.ejecutar(contexto, entrada);
  return conMemoriaDeLlamada(contexto.db, () => herramienta.ejecutar(contexto, entrada));
}

export function herramientasPara(contexto: ContextoMcp): readonly Herramienta[] {
  return HERRAMIENTAS.filter((herramienta) => herramienta.puede(contexto));
}

/**
 * Por qué esta llamada no puede usar una herramienta, y qué sí tiene. Si el rol la tiene pero la llamada no escribe, lo dice
 * `negacionSinEscritura`; si no, lista las herramientas del rol, derivadas de su `puede` y no de un texto por herramienta.
 * La usan el servidor al rechazar y `capacidades` al pedir una que no está.
 */
export function negacionDeHerramienta(nombre: string, contexto: ContextoMcp): ErrorDeApp {
  const herramienta = HERRAMIENTAS.find((candidata) => candidata.nombre === nombre);
  if (herramienta && !contexto.escritura && herramienta.puede({ ...contexto, escritura: true })) {
    return negacionSinEscritura(contexto, `la herramienta ${nombre}`);
  }
  // Lo que el rol tiene, aunque esta llamada no escriba: la causa de no escribir ya la dijo la rama de arriba.
  const disponibles = herramientasPara({ ...contexto, escritura: true }).map((candidata) => candidata.nombre);
  return negacionPorRol(contexto, { articulo: "esta herramienta", nombre, plural: "Herramientas" }, disponibles, "herramienta_por_rol");
}

export type { ContextoMcp, Herramienta } from "./tipos";
