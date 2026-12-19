/**
 * Validación previa de `consultar_datos` (ADR 0135). NO es la barrera: la barrera es la base (rol sin acceso a
 * `public`, alcance fijado por el servidor, transacción de solo lectura, tiempo y filas topados). Esto solo
 * da errores en palabras de negocio antes de gastar una conexión, y rechaza lo obvio.
 *
 * Es un recorrido léxico: ignora comentarios, cadenas, identificadores entre comillas y bloques `$$`, y revisa
 * las palabras que quedan.
 */

const INICIOS_VALIDOS = new Set(["select", "with", "values", "table"]);

const PALABRAS_DE_ESCRITURA = new Set([
  "insert", "update", "delete", "merge", "truncate", "drop", "alter", "create", "grant", "revoke", "copy", "call", "do",
  "execute", "prepare", "deallocate", "vacuum", "analyze", "reindex", "cluster", "listen", "notify", "unlisten",
  "lock", "refresh", "comment", "set", "reset", "show", "begin", "commit", "rollback", "savepoint", "release",
  "declare", "move", "discard", "load", "import", "into",
]);

const FUNCIONES_PROHIBIDAS = new Set([
  "set_config", "fijar_alcance", "query_to_xml", "query_to_xml_and_xmlschema", "table_to_xml", "schema_to_xml",
  "database_to_xml", "cursor_to_xml", "dblink", "dblink_exec", "lo_import", "lo_export", "pg_read_file",
  "pg_read_binary_file", "pg_ls_dir", "pg_terminate_backend", "pg_cancel_backend", "current_setting",
]);

const ESQUEMAS_AJENOS = new Set(["public", "pg_catalog", "information_schema", "auth", "storage", "extensions", "pg_temp"]);

export type ResultadoDeValidacion =
  | { ok: true; sql: string; usadas: string[] }
  | { ok: false; mensaje: string; causa: string };

/** `causa` es la clave estable de la regla que falló: la bitácora guarda esa y nunca el mensaje, que repite el SQL de la persona. */
const rechazo = (causa: string, mensaje: string): ResultadoDeValidacion => ({ ok: false, mensaje, causa });

interface Recorrido {
  /** `esNombre`: va justo después de `AS`, así que es un alias y no una orden. */
  palabras: { texto: string; esNombre: boolean }[];
  /** Posición (en el texto limpio) del primer `;`, o -1. */
  puntoYComa: number;
  /** Texto sin comentarios, con cadenas e identificadores entre comillas intactos. */
  limpio: string;
  /** Falló el cierre de una cadena, un comentario o un bloque. */
  abierto: string | null;
  /**
   * Un `)` sin su `(` o un `(` sin su `)`, fuera de cadenas, comillas, comentarios y bloques `$$`. La consulta va dentro
   * del envoltorio de los topes: un paréntesis de más la sacaría de él.
   */
  parentesis: "sobra" | "falta" | null;
}

function recorrer(texto: string): Recorrido {
  const palabras: Recorrido["palabras"] = [];
  let finDelAs = -1;
  let limpio = "";
  let puntoYComa = -1;
  let profundidad = 0;
  let i = 0;
  const n = texto.length;
  const esInicioDePalabra = (c: string) => /[A-Za-z_]/.test(c);
  const esParteDePalabra = (c: string) => /[A-Za-z0-9_$]/.test(c);
  while (i < n) {
    const c = texto[i];
    const siguiente = texto[i + 1];
    if (c === "-" && siguiente === "-") {
      while (i < n && texto[i] !== "\n") i++;
      limpio += " ";
      continue;
    }
    if (c === "/" && siguiente === "*") {
      let nivel = 1;
      i += 2;
      while (i < n && nivel > 0) {
        if (texto[i] === "/" && texto[i + 1] === "*") { nivel++; i += 2; }
        else if (texto[i] === "*" && texto[i + 1] === "/") { nivel--; i += 2; }
        else i++;
      }
      if (nivel > 0) return { palabras, puntoYComa, limpio, abierto: "un comentario /* sin cerrar", parentesis: null };
      limpio += " ";
      continue;
    }
    if (c === "'" || c === '"') {
      const anterior = limpio.at(-1);
      const conEscapes = c === "'" && (anterior === "e" || anterior === "E") && !/[A-Za-z0-9_]/.test(limpio.at(-2) ?? " ");
      const inicio = i;
      i++;
      let cerrada = false;
      while (i < n) {
        if (conEscapes && texto[i] === "\\") { i += 2; continue; }
        if (texto[i] === c) {
          if (texto[i + 1] === c) { i += 2; continue; }
          i++;
          cerrada = true;
          break;
        }
        i++;
      }
      if (!cerrada) return { palabras, puntoYComa, limpio, abierto: c === "'" ? "una cadena sin cerrar" : "un identificador entre comillas sin cerrar", parentesis: null };
      limpio += texto.slice(inicio, i);
      continue;
    }
    if (c === "$") {
      const etiqueta = /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/.exec(texto.slice(i));
      if (etiqueta) {
        const fin = texto.indexOf(etiqueta[0], i + etiqueta[0].length);
        if (fin === -1) return { palabras, puntoYComa, limpio, abierto: "un bloque $$ sin cerrar", parentesis: null };
        limpio += texto.slice(i, fin + etiqueta[0].length);
        i = fin + etiqueta[0].length;
        continue;
      }
    }
    if (c === ";" && puntoYComa === -1) puntoYComa = limpio.length;
    if (c === "(") profundidad++;
    if (c === ")" && --profundidad < 0) return { palabras, puntoYComa, limpio, abierto: null, parentesis: "sobra" };
    if (esInicioDePalabra(c)) {
      let j = i + 1;
      while (j < n && esParteDePalabra(texto[j])) j++;
      const palabra = texto.slice(i, j).toLowerCase();
      const esNombre = finDelAs !== -1 && limpio.slice(finDelAs).trim() === "";
      palabras.push({ texto: palabra, esNombre });
      limpio += texto.slice(i, j);
      finDelAs = palabra === "as" ? limpio.length : -1;
      i = j;
      continue;
    }
    limpio += c;
    i++;
  }
  return { palabras, puntoYComa, limpio, abierto: null, parentesis: profundidad > 0 ? "falta" : null };
}

/**
 * Acepta un solo SELECT (o WITH … SELECT, VALUES, TABLE) y devuelve el texto sin `;` final y cuáles de `conocidas`
 * (nombres con su esquema, como `mcp_tablas.deals`) nombra.
 */
export function validarSoloSelect(texto: string, conocidas: readonly string[]): ResultadoDeValidacion {
  const entrada = texto.trim();
  if (!entrada) return rechazo("sql_vacio", "Escribe una consulta SELECT.");
  const { palabras, puntoYComa, limpio, abierto, parentesis } = recorrer(entrada);
  if (abierto) return rechazo("sql_sin_cerrar", `La consulta tiene ${abierto}.`);
  if (parentesis) {
    return rechazo("sql_parentesis", parentesis === "sobra"
      ? "La consulta cierra un paréntesis que no abrió: revisa los «)»."
      : "La consulta abre un paréntesis que no cierra: revisa los «(».");
  }
  const sinFinal = limpio.replace(/[\s;]+$/u, "");
  if (puntoYComa !== -1 && puntoYComa < sinFinal.length) {
    return rechazo("sql_varias_consultas", "Solo se permite una consulta por llamada: quita el «;» del medio y envía un solo SELECT.");
  }
  for (const { texto: palabra, esNombre } of palabras) {
    // INTO nunca se exime: tras una columna o un alias que se llamen «as», SELECT … INTO crearía una tabla.
    if (PALABRAS_DE_ESCRITURA.has(palabra) && (!esNombre || palabra === "into")) {
      return rechazo("sql_escritura", `No se permite «${palabra.toUpperCase()}»: esta herramienta solo lee. Si es el nombre de una columna, escríbelo entre comillas dobles; para cambiar datos usa preparar_accion.`);
    }
    if (FUNCIONES_PROHIBIDAS.has(palabra)) {
      return rechazo("sql_funcion_prohibida", `No se permite usar «${palabra}»: la herramienta fija sola el alcance y no permite leer ajustes ni archivos.`);
    }
    if (ESQUEMAS_AJENOS.has(palabra)) {
      return rechazo("sql_esquema_ajeno", `Solo existen las vistas de los esquemas mcp_lectura y mcp_tablas (no «${palabra}»): ${conocidas.join(", ")}. Llama definiciones_de_metricas para ver sus columnas.`);
    }
  }
  const primera = palabras[0]?.texto;
  if (!primera || !INICIOS_VALIDOS.has(primera)) {
    return rechazo("sql_no_es_select", "Solo se permite leer: la consulta debe empezar con SELECT (o WITH … SELECT). Para cambiar datos usa preparar_accion.");
  }
  const sinCadenas = sinFinal.replace(/'(?:[^']|'')*'/g, " ");
  const usadas = conocidas.filter((nombre) => {
    const [esquema, vista] = nombre.split(".");
    // Con o sin comillas dobles: `mcp_tablas.deals` y `"mcp_tablas"."deals"` nombran lo mismo.
    return new RegExp(`(?:^|[^A-Za-z0-9_"])"?${esquema}"?\\s*\\.\\s*"?${vista}"?(?![A-Za-z0-9_])`, "i").test(sinCadenas);
  });
  return { ok: true, sql: sinFinal, usadas };
}
