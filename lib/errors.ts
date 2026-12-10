/**
 * Errores que la app sabe traducir a HTTP.
 *
 * Todo lo que NO extienda esta clase se considera un fallo no controlado: se
 * registra en el servidor y al cliente le llega "Error interno." y nada mas.
 * Decidir por tipo y no por forma es lo que evita que un error del driver de Neon
 * (que trae host y endpoint) o de googleapis (que trae el spreadsheetId) salga al
 * navegador solo por no tener la propiedad `status`.
 *
 * Vive fuera de lib/auth y de lib/sheets a proposito: las dos capas la necesitan y
 * ninguna debe depender de la otra.
 */
export class ErrorDeApp extends Error {
  /**
   * `causa`: una clave corta y estable escrita en el código (`cohorte`, `sql_42703`), nunca armada con lo que escribió la
   * persona. La bitácora del MCP la guarda junto al estado para saber qué corregir sin guardar el texto del usuario.
   */
  constructor(
    mensaje: string,
    readonly status: number,
    readonly causa?: string,
  ) {
    super(mensaje);
    this.name = new.target.name;
  }
}

export class ErrorTiempoAgotado extends ErrorDeApp {
  constructor() {
    super("La consulta tardó demasiado. Vuelve a intentarlo.", 504);
  }
}

/**
 * Un `ErrorDeApp` que sabe a qué campo de la entrada pertenece, para que la pantalla lo muestre junto a ese campo y no
 * al pie del formulario (ticket 525, fase 4a). El campo es la llave de la entrada (`fechaCierreVentas`) o un grupo que
 * la pantalla conoce (`ventana`). Quien no lo use sigue viendo un `ErrorDeApp` con su mensaje, igual que antes.
 */
export class ErrorDeCampo extends ErrorDeApp {
  constructor(
    mensaje: string,
    status: number,
    readonly campo: string,
  ) {
    super(mensaje, status, campo);
  }
}
