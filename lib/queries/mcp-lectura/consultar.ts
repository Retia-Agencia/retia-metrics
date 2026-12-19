import type { CapacidadesDeLectura } from "@/lib/auth/lectura";
import { ErrorDeApp } from "@/lib/errors";
import { TOPE_DE_LA_CONSULTA_MS, type ConexionDeLectura, type ResultadoDeConsulta } from "@/lib/db/mcp-lectura";
import { VISTAS_DE_LECTURA, type VistaDeLectura } from "@/lib/queries/mcp-lectura/catalogo";
import { TABLAS_DE_LECTURA } from "@/lib/queries/mcp-lectura/tablas";
import { validarSoloSelect } from "@/lib/queries/mcp-lectura/validar";

export const FILAS_POR_DEFECTO = 200;
export const FILAS_MAXIMAS = 1_000;
/**
 * Lo que la base devuelve como máximo, medido en el texto de cada fila: una sola fila puede pesar megas (`raw`, `respuestas`).
 * 200 KB es lo que la IA alcanza a leer de una sola respuesta.
 */
export const BYTES_MAXIMOS = 200_000;

/** Por qué una respuesta trae menos filas que la consulta: el tope de filas o el de bytes. */
export type Corte = "filas" | "bytes";

type Valor = string | number | boolean | null;

interface ColumnaDevuelta {
  nombre: string;
  /** Tipo de Postgres en palabras (texto, numero, fecha, si_no). */
  tipo: "texto" | "numero" | "fecha" | "si_no" | "otro";
}

export interface ResultadoDeDatos {
  columnas: ColumnaDevuelta[];
  filas: Record<string, Valor>[];
  truncado: boolean;
  /** Qué tope cortó la respuesta; nulo si llegó entera. */
  truncadoPor: Corte | null;
  limite: number;
  vistas: VistaDeLectura[];
  tablas: string[];
}

/** Quién lee: lo fija la base antes de correr el SELECT. */
export interface AlcanceDeLectura extends CapacidadesDeLectura {
  programaIds: readonly string[];
  persona: string;
}

const CONOCIDAS = [...VISTAS_DE_LECTURA.map((vista) => `mcp_lectura.${vista}`), ...TABLAS_DE_LECTURA.map((tabla) => `mcp_tablas.${tabla}`)];

const TIPOS: Record<number, ColumnaDevuelta["tipo"]> = {
  16: "si_no", 20: "numero", 21: "numero", 23: "numero", 700: "numero", 701: "numero", 1700: "numero",
  25: "texto", 1043: "texto", 18: "texto", 19: "texto", 2950: "texto", 1082: "fecha", 1114: "fecha", 1184: "fecha",
};

function serializar(valor: unknown): Valor {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === "string" || typeof valor === "boolean") return valor;
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : null;
  if (typeof valor === "bigint") return Number(valor);
  if (valor instanceof Date) return valor.toISOString();
  return JSON.stringify(valor);
}

/** Nombres de columna únicos: un `select a, a` no puede perder una de las dos en el objeto de la fila. */
function nombresUnicos(nombres: readonly string[]): string[] {
  const vistos = new Map<string, number>();
  return nombres.map((nombre) => {
    const n = (vistos.get(nombre) ?? 0) + 1;
    vistos.set(nombre, n);
    return n === 1 ? nombre : `${nombre}_${n}`;
  });
}

/** Los nombres que se pueden leer, en una línea: el error de una vista que no existe los da para que el siguiente intento acierte. */
const LEGIBLES = CONOCIDAS.join(", ");

/**
 * La columna parecida que sugiere Postgres en su pista (`hint`: «Perhaps you meant to reference the column "ventas.etapa"»), en
 * español: el contrato de errores del MCP no deja pasar texto crudo de la base. Habla del esquema, nunca de los datos.
 */
function columnaParecida(error: unknown): string {
  const pista = (error as { hint?: unknown }).hint;
  if (typeof pista !== "string") return "";
  const columnas = [...pista.matchAll(/column "([^"]+)"/g)].map((coincidencia) => `«${coincidencia[1]}»`);
  return columnas.length > 0 ? ` ¿Quisiste decir ${columnas.join(" o ")}?` : "";
}

/**
 * Un error de la base se traduce a lo que la persona (o su agente) puede corregir; lo demás sube como error interno. Los más
 * frecuentes en la bitácora (ticket 541: vista, columna o función que no existe) traen lo necesario para acertar al segundo intento.
 */
function traducir(error: unknown): never {
  const codigo = (error as { code?: string }).code;
  const mensaje = error instanceof Error ? error.message : "";
  if (codigo === "57014") throw new ErrorDeApp(`La consulta pasó de ${TOPE_DE_LA_CONSULTA_MS / 1000} segundos y se canceló: acótala por programa, mes o día.`, 422, "sql_57014");
  if (codigo === "25006") throw new ErrorDeApp("Solo se permite leer.", 403, "sql_25006");
  if (codigo === "42501") {
    throw new ErrorDeApp("Esa consulta toca algo fuera de las vistas de lectura. Solo puedes leer las vistas de mcp_lectura y mcp_tablas (definiciones_de_metricas las describe).", 403, "sql_42501");
  }
  if (codigo === "42703") {
    const columna = /column "([^"]+)"/.exec(mensaje)?.[1];
    throw new ErrorDeApp(`La consulta usa ${columna ? `la columna «${columna}»` : "una columna"} que no existe. Mira las columnas de cada vista con definiciones_de_metricas.${columnaParecida(error)}`, 422, "sql_42703");
  }
  if (codigo === "42P01") {
    const relacion = /relation "([^"]+)"/.exec(mensaje)?.[1];
    throw new ErrorDeApp(`La consulta usa ${relacion ? `la vista o tabla «${relacion}»` : "una vista o tabla"} que no existe. Puedes leer: ${LEGIBLES}. Sus columnas, en definiciones_de_metricas.`, 422, "sql_42P01");
  }
  if (codigo === "42883") {
    throw new ErrorDeApp(`La consulta usa una función u operador que no existe para esos tipos de dato: revisa el nombre y convierte los valores (por ejemplo ::date, ::numeric o ::text). Los tipos de cada columna están en definiciones_de_metricas.`, 422, "sql_42883");
  }
  if (codigo === "22P02") {
    throw new ErrorDeApp("La consulta compara una columna con un valor que no admite (por ejemplo una etapa que no existe). Mira las columnas y sus valores válidos con definiciones_de_metricas, y los de cada filtro con opciones_de_filtros.", 422, "sql_22P02");
  }
  if (codigo && ["42", "22", "21", "0A", "54"].some((clase) => codigo.startsWith(clase))) throw new ErrorDeApp(`La consulta no es válida: ${mensaje}`, 422, `sql_${codigo}`);
  throw error;
}

/**
 * Los dos topes en una sola consulta: la base lee a lo sumo `limite + 1` filas, suma el tamaño de cada una en orden y
 * devuelve solo las que caben en `bytes`; lo que no cabe nunca llega a Node. La fila de `_mcp_cortado` sale siempre (con
 * las columnas nulas si ninguna fila cupo o la consulta no trajo nada), así que el corte por bytes no se confunde con
 * un resultado vacío. La consulta de la persona es solo el primer CTE: el tope de filas y el de bytes los aplica el SELECT
 * exterior, que ningún texto suyo puede reemplazar (un CTE con el mismo nombre o una sentencia de más fallan). La fila se
 * mide con `row(c.*)`: `c` a secas nombraría una columna `c` de la persona. Si la persona devuelve columnas llamadas
 * `_mcp_bytes`, `_mcp_fila` o `_mcp_cortado`, la referencia queda ambigua y la base rechaza la consulta: nunca cambia el tope.
 * El salto de línea antes del paréntesis es a propósito: un comentario `--` final no se come el cierre.
 */
const consultaConTopes = (sql: string) => `with _mcp_consulta as (\n${sql}\n), _mcp_acotada as materialized (
  select c.*, sum(octet_length(row(c.*)::text)) over w as _mcp_bytes, row_number() over w as _mcp_fila
  from (select * from _mcp_consulta limit $1) as c
  window w as (rows between unbounded preceding and current row)
)
select m._mcp_cortado, c.*
from (select coalesce(max(_mcp_bytes) > $2, false) as _mcp_cortado from _mcp_acotada) as m
left join _mcp_acotada c on c._mcp_bytes <= $2
order by c._mcp_fila
limit $1`;

/**
 * La parte que acota la base (ADR 0135), separada de la validación para poder probarla con SQL hostil: primero fija
 * el alcance (`fijar_alcance`, que solo puede llamarse una vez por transacción), después baja a solo lectura, pone el
 * tope de tiempo y envuelve la consulta con los topes de filas y de bytes. Siempre termina en ROLLBACK.
 * Quien la llama es responsable de haber validado el texto; la base es la barrera aunque no lo haya hecho.
 */
export async function ejecutarAcotado(
  conexion: ConexionDeLectura,
  pedido: AlcanceDeLectura & { sql: string; limite: number; bytes?: number },
): Promise<ResultadoDeConsulta & { cortadoPorBytes: boolean }> {
  const crudo = await conexion.transaccion(async (consultar) => {
    const soloEn = Object.entries(pedido.soloEn).flatMap(([capacidad, programas]) => (programas ?? []).map((programa) => [capacidad, programa]));
    await consultar("select mcp_lectura.fijar_alcance($1::uuid[], $2::uuid, $3::text[], $4::text[], $5::uuid[])", [
      [...pedido.programaIds], pedido.persona, [...pedido.capacidades], soloEn.map(([capacidad]) => capacidad), soloEn.map(([, programa]) => programa),
    ]);
    await consultar("set local transaction_read_only = on");
    await consultar(`set local statement_timeout = ${TOPE_DE_LA_CONSULTA_MS}`);
    return consultar(consultaConTopes(pedido.sql), [pedido.limite + 1, pedido.bytes ?? BYTES_MAXIMOS]);
  });
  // Columnas: `_mcp_cortado`, las de la consulta, `_mcp_bytes` y `_mcp_fila`; una fila sin `_mcp_fila` es la del aviso.
  const fila = crudo.campos.length - 1;
  return {
    campos: crudo.campos.slice(1, -2),
    filas: crudo.filas.filter((valores) => valores[fila] !== null).map((valores) => valores.slice(1, -2)),
    cortadoPorBytes: crudo.filas[0]?.[0] === true,
  };
}

/** Valida y ejecuta UN select del agente. */
export async function consultarDatos(
  conexion: ConexionDeLectura,
  pedido: AlcanceDeLectura & { sql: string; limite?: number },
): Promise<ResultadoDeDatos> {
  const validacion = validarSoloSelect(pedido.sql, CONOCIDAS);
  if (!validacion.ok) throw new ErrorDeApp(validacion.mensaje, 422, validacion.causa);
  const limite = Math.min(Math.max(pedido.limite ?? FILAS_POR_DEFECTO, 1), FILAS_MAXIMAS);
  try {
    const resultado = await ejecutarAcotado(conexion, { ...pedido, sql: validacion.sql, limite });
    const nombres = nombresUnicos(resultado.campos.map((campo) => campo.nombre));
    // Si las `limite` filas cupieron y solo la de sobra pasó del tope de bytes, lo que cortó fue el de filas.
    const porFilas = resultado.filas.length > limite || (resultado.cortadoPorBytes && resultado.filas.length === limite);
    const truncadoPor: Corte | null = porFilas ? "filas" : resultado.cortadoPorBytes ? "bytes" : null;
    const filas = resultado.filas.slice(0, limite).map((fila) =>
      Object.fromEntries(nombres.map((nombre, i) => [nombre, serializar(fila[i])])));
    return {
      columnas: resultado.campos.map((campo, i) => ({ nombre: nombres[i], tipo: TIPOS[campo.tipo] ?? "otro" })),
      filas,
      truncado: truncadoPor !== null,
      truncadoPor,
      limite,
      vistas: validacion.usadas.filter((nombre) => nombre.startsWith("mcp_lectura.")).map((nombre) => nombre.slice("mcp_lectura.".length) as VistaDeLectura),
      tablas: validacion.usadas.filter((nombre) => nombre.startsWith("mcp_tablas.")).map((nombre) => nombre.slice("mcp_tablas.".length)),
    };
  } catch (error) {
    return traducir(error);
  }
}
