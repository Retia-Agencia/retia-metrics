import type { ProveedorFormulario } from "@/lib/catalogo/fuentes-webhook";
import type { MapeoColumnas } from "@/lib/ingesta/mapeo-de-columnas";
import type { EstadoDeFuente } from "@/lib/queries/salud-fuentes";

/** Las fuentes de un programa tal como las pinta la pantalla de Fuentes: la ficha las arma y el componente solo las muestra. */
export interface FuenteDeLaFicha {
  id: string;
  programId: string;
  nombre: string;
  tipo: string;
  sheetId: string | null;
  tab: string | null;
  rango: string;
  mapeoColumnas: MapeoColumnas;
  proveedor: ProveedorFormulario | null;
  tieneSecreto: boolean;
  activo: boolean;
  ultimaSync: string | null;
  orden: number;
  umbralSinRespuestaHoras: number;
  umbralMuertaHoras: number;
  /** Donde la gente llena el formulario (ADR 0068): el destino de los links de captación. */
  urlPublica: string | null;
  /** La fuente que el generador de links usa por defecto; a lo sumo una por programa. */
  principal: boolean;
  /** Solo en las fuentes activas (ticket 107): se calcula en el servidor, no aqui. */
  salud: SaludDeLaFicha | null;
}

/** La salud de una fuente ya resuelta para pintar: el "hace X" viene del servidor. */
export interface SaludDeLaFicha {
  estado: EstadoDeFuente;
  ultimoHace: string;
  sobresPendientes: number;
  /** Envíos completos recientes sin un Estado que el programa reconozca (117). */
  sinCalidad: number;
}

export interface ProgramaConFuentes {
  id: string;
  slug: string;
  nombre: string;
  plantillaLead: MapeoColumnas | null;
  fuentes: FuenteDeLaFicha[];
}
