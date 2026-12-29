/**
 * La extraccion del cockpit (ticket 322, ADR 0111): lo que `extraer` lee de su base y
 * `importar` escribe en la del CRM. Son filas tal como las entrega el cockpit (sus nombres de
 * columna), porque el mapa al vocabulario del CRM lo hace el importador y en un solo lugar.
 */
export type FilaCockpit = Record<string, unknown>;

export const TABLAS_DEL_COCKPIT = [
  "voces",
  "proyectos",
  "referentes",
  "referentes_proyectos",
  "referentes_propuestos",
  "referentes_propuestos_proyectos",
  "candidatos",
  "calificados", // `outputs` de tipo `guion_reel`
  "descartes",
  "tandas",
  "transcripciones",
  "guiones_limpios",
  "colecciones",
  "colecciones_videos",
  "videos_meta",
  "grabados",
] as const;
export type TablaDelCockpit = (typeof TABLAS_DEL_COCKPIT)[number];

/**
 * Lo que se muda junto con una pantalla (`--bloque`): tabla del cockpit -> nombre con que queda en
 * la huella (`traslado_cockpit`). Las demás tablas se suman cuando se mude su pantalla.
 */
export const BLOQUES = {
  transcribir: { tandas: "tandas", transcripciones: "transcripciones", grabados: "videos_grabados" },
  colecciones: {
    voces: "creadores",
    guiones_limpios: "guiones_limpios",
    colecciones: "colecciones",
    colecciones_videos: "colecciones_videos",
    videos_meta: "videos_referentes",
  },
} as const satisfies Record<string, Partial<Record<TablaDelCockpit, string>>>;
export type Bloque = keyof typeof BLOQUES;

/** En la huella, los creadores que ya estaban en el CRM y se usaron para una voz. El deshacer borra la huella, no al creador. */
export const HUELLA_DE_REUTILIZADOS = "creadores_reutilizados";

export interface ExtraccionCockpit {
  /** El `client_id` del cockpit que se extrajo (un tenant, nunca varios). */
  cliente: string;
  extraidoEn: string;
  tablas: Record<TablaDelCockpit, FilaCockpit[]>;
}
