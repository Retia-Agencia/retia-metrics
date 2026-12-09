/** Un catalogo tal como lo pinta la pantalla de Catalogos: el cargador lo arma y el componente solo lo muestra. */
export interface ProgramaOpcion {
  id: string;
  nombre: string;
}

export interface ItemCatalogo {
  id: string;
  nombre: string;
  activo: boolean;
  booleanos: Record<string, boolean>;
  opciones: Record<string, string>;
  /** Los programas que sirve, solo en los catalogos vinculados (ADR 0034). */
  programas?: string[];
}

export interface CatalogoVista {
  slug: string;
  nombre: string;
  items: ItemCatalogo[];
  /** Si este actor puede renombrar, desactivar y borrar (no solo crear y vincular). */
  puedeAdministrar: boolean;
  camposBooleanos: readonly { campo: string; etiqueta: string }[];
  camposOpciones: readonly {
    campo: string;
    etiqueta: string;
    opciones: readonly { valor: string; etiqueta: string }[];
  }[];
  /** Los programas vinculables. Ausente = este catalogo no se vincula a programas. */
  programas?: ProgramaOpcion[];
}
