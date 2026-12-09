import { configDeGraficaEnOrigen, pasoPorDefecto, tramosDe, type ConfigDeGrafica, type Tramo } from "@/lib/series-pasos";

/** El parámetro de URL de la gráfica «¿Cómo se mueve día a día?» (`?g_pauta-diaria=inversion,dia,paso`). */
export const CLAVE_GRAFICA_DIARIA = "pauta-diaria";

/**
 * La configuración de la gráfica diaria de Pauta y sus tramos, calculadas UNA vez: el cargador necesita los tramos para
 * pedir las agendas de Meta y el componente, la configuración para pintar, y las dos deben ver lo mismo. Pura: solo lee
 * el origen (URL), el rango y el día de hoy.
 */
export function graficaDiariaDePauta(origen: string, rango: { desde: string; hasta: string }, hoy: string): { config: ConfigDeGrafica; tramos: Tramo[] } {
  const config = configDeGraficaEnOrigen(origen, CLAVE_GRAFICA_DIARIA, {
    unidad: "inversion",
    paso: pasoPorDefecto(rango) === "dia" ? "dia" : "semana",
    forma: "paso",
  });
  if (config.paso === "mes") config.paso = "semana";
  if (config.unidad !== "cupos" && config.unidad !== "plata") config.unidad = "inversion";
  return { config, tramos: tramosDe(rango, config.paso, hoy) };
}
