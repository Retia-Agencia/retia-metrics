/**
 * La lista que abre cada celda de la tabla semanal de Pauta y que cuenta lo mismo que ella (419, ADR 0067): Agendadas
 * abre las agendas creadas de Paid; Ventas y Vendido, las ventas de Paid de esa columna; las tres tasas, la parte de
 * arriba de su fórmula. Las demás filas no abren lista.
 *
 * Vive aquí, y no en el componente, para que `tests/pauta-semanal.test.ts` (414, H-3) recorra todas las claves contra
 * este mismo mapa sin importar la pantalla. Una fila que no está aquí no enlaza a nada.
 */
import type { ClavePautaSemanal } from "@/lib/queries/hechos/pauta-semanal";
import type { Metrica } from "@/lib/queries/metricas-con-filas";

export interface EvidenciaDeCelda {
  metrica: Metrica;
  nombre: string;
  articulo: "los" | "las";
  parte?: "arriba";
}

export const EVIDENCIA_DE_CELDA_SEMANAL: Partial<Record<ClavePautaSemanal, EvidenciaDeCelda>> = {
  agendas: { metrica: "agendas_creadas", nombre: "agendas", articulo: "las" },
  ventas: { metrica: "cierres", nombre: "ventas", articulo: "las" },
  facturacion: { metrica: "cierres", nombre: "ventas", articulo: "las" },
  show_por_cita: { metrica: "shows", nombre: "llamadas realizadas", articulo: "las", parte: "arriba" },
  ventas_sobre_llamadas: { metrica: "cierres", nombre: "ventas", articulo: "las", parte: "arriba" },
  ventas_sobre_citas: { metrica: "cierres", nombre: "ventas", articulo: "las", parte: "arriba" },
};

/** Las listas que abre la tabla: la página decide con ellas cuáles puede abrir la sesión. */
export const LISTAS_DE_LA_TABLA_SEMANAL: readonly Metrica[] = [...new Set(Object.values(EVIDENCIA_DE_CELDA_SEMANAL).map((e) => e.metrica))];
