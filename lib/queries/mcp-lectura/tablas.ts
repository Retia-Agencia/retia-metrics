import { getTableConfig, PgTable, type PgColumn } from "drizzle-orm/pg-core";
import * as esquema from "@/lib/db/schema";
import { ROLES, esAccesoTotal } from "@/lib/auth/roles";
import { ORIGEN_DE_SUELTA_ASIGNABLE } from "@/lib/calendly/suelta";
import { TABLAS_CLASIFICADAS, type LecturaDeTabla } from "@/lib/crm/columnas";
import { ETAPAS_VENDIDAS } from "@/lib/deals/etapas";
import type { TipoDeColumna } from "./catalogo";

/**
 * Las vistas de `mcp_tablas` (ADR 0135): una por tabla del registro (`lib/crm/columnas.ts`), sin sus columnas secretas
 * y con el filtro de su `lectura`. Son SQL generado: `npm run mcp:tablas` imprime la migración y
 * `tests/mcp-lectura-tablas.test.ts` falla si la base no tiene exactamente lo que este módulo genera.
 */

const NULO = "'00000000-0000-0000-0000-000000000000'::uuid";

type Tabla = (typeof TABLAS_CLASIFICADAS)[number];
type Lectura = Exclude<LecturaDeTabla, "nadie">;

const CONFIG = new Map(
  Object.values(esquema as Record<string, unknown>).filter((valor): valor is PgTable => valor instanceof PgTable).map((tabla) => {
    const config = getTableConfig(tabla);
    return [config.name, config];
  }),
);

function config(nombre: string) {
  const encontrada = CONFIG.get(nombre);
  if (!encontrada) throw new Error(`${nombre} no está en lib/db/schema.ts.`);
  return encontrada;
}

const tieneColumna = (nombre: string, columna: string) => config(nombre).columns.some((c) => c.name === columna);

/** Columnas que nombran a alguien del equipo sin ser una llave a `users`. */
const EQUIPO_SIN_LLAVE: Readonly<Record<string, readonly string[]>> = { abonos: ["closer_id"], calls: ["calendly_host_email"] };

/** Quien no ve al equipo comercial (pauta) lee estas reglas con esas columnas nulas. */
const LECTURAS_CON_EQUIPO_OCULTO: ReadonlySet<Lectura> = new Set([
  "deal", "deal_operativo", "llamada", "llamada_operativa", "propia", "persona", "catalogo", "plataforma", "change_log",
]);

function columnasDelEquipo(nombre: string): Set<string> {
  const llaves = config(nombre).foreignKeys.flatMap((llave) => {
    const referencia = llave.reference();
    return referencia.columns.length === 1 && getTableConfig(referencia.foreignTable).name === "users" ? [referencia.columns[0].name] : [];
  });
  return new Set([...llaves, ...(EQUIPO_SIN_LLAVE[nombre] ?? [])]);
}

/** Por dónde llega el programa a una tabla sin `program_id`, en el orden en que se prueba. */
const PADRES = [
  { columna: "source_id", join: "LEFT JOIN public.sources so ON so.id = t.source_id", programa: "so.program_id" },
  { columna: "cuenta_id", join: "LEFT JOIN public.cuentas_publicitarias cu ON cu.id = t.cuenta_id", programa: "cu.program_id" },
  { columna: "cohort_id", join: "LEFT JOIN public.cohorts co ON co.id = t.cohort_id", programa: "co.program_id" },
  { columna: "creador_id", join: "LEFT JOIN public.creadores cr ON cr.id = t.creador_id", programa: "cr.program_id" },
  {
    columna: "tematica_id",
    join: "LEFT JOIN public.tematicas te ON te.id = t.tematica_id\nLEFT JOIN public.creadores cr ON cr.id = te.creador_id",
    programa: "cr.program_id",
  },
  {
    columna: "coleccion_id",
    join: "LEFT JOIN public.colecciones col ON col.id = t.coleccion_id\nLEFT JOIN public.creadores cr ON cr.id = col.creador_id",
    programa: "cr.program_id",
  },
] as const;

interface Origen {
  joins: string[];
  /** Expresión con el programa de la fila; nula si la tabla no tiene programa (lee la fila ancla del alcance). */
  programa: string | null;
}

function caminoAlPrograma(tabla: Tabla): Origen {
  if (tabla.nombre === "programs") return { joins: [], programa: "t.id" };
  if (tieneColumna(tabla.nombre, "program_id")) return { joins: [], programa: "t.program_id" };
  const padre = PADRES.find((candidato) => tieneColumna(tabla.nombre, candidato.columna));
  if (padre) return { joins: [padre.join], programa: padre.programa };
  if (tabla.lectura !== "contenido" && ["programa", "dueno", "propia"].includes(tabla.filas)) {
    throw new Error(`${tabla.nombre}: sus filas son de un programa pero no hay camino a él; agrégalo a PADRES.`);
  }
  return { joins: [], programa: null };
}

const lista = (valores: readonly string[]) => valores.map((valor) => `'${valor}'`).join(", ");

/** Las filas de un deal que ve la persona: `alcanceDeDealsDeRol`/`dealVisiblePara`, más los students de `estudiantesDe`. */
function filtroDeDeal(d: string, conCartera: boolean): string {
  const ramas = [
    "al.deals_todos",
    ...(conCartera ? ["al.tablero"] : []),
    `(al.deals_propios AND (${d}.owner_user_id = al.persona OR ${d}.owner_user_id IS NULL))`,
    ...(conCartera ? [`(al.estudiantes AND ${d}.anulado_en IS NULL AND ${d}.etapa::text IN (${lista(ETAPAS_VENDIDAS)}))`] : []),
  ];
  return `(${ramas.join(" OR ")})`;
}

/** `llamadaVisiblePara`, más las de un deal sin dueño (su ficha se abre para reclamarlo) y las sueltas del Inbox. */
function filtroDeLlamada(c: string, conTablero: boolean): string {
  const propias = [
    "d.owner_user_id = al.persona",
    `${c}.closer_user_id = al.persona`,
    "(d.id IS NOT NULL AND d.owner_user_id IS NULL)",
    `(${c}.deal_id IS NULL AND ${c}.origen = '${ORIGEN_DE_SUELTA_ASIGNABLE}')`,
  ];
  return `(${["al.deals_todos", ...(conTablero ? ["al.tablero"] : []), `(al.deals_propios AND (${propias.join(" OR ")}))`].join(" OR ")})`;
}

/** `listarUsuarios`: quien administra con alcance limitado ve a quien tiene todos sus programas dentro, nunca al de acceso total. */
function filtroDeEquipo(u: string): string {
  const programas = `SELECT m.program_id FROM public.miembros_programa m WHERE m.user_id = ${u}.id AND m.activo
  UNION SELECT x.program_id FROM public.usuarios_programas_alcance x WHERE x.user_id = ${u}.id`;
  return `(al.usuarios_global OR (al.usuarios_limitado AND ${u}.rol::text <> ALL (ARRAY[${lista(ROLES.filter(esAccesoTotal))}])
  AND EXISTS (${programas})
  AND NOT EXISTS (SELECT 1 FROM (${programas}) p WHERE NOT EXISTS (
    SELECT 1 FROM mcp_lectura.alcance a2 WHERE a2.txid = txid_current() AND a2.programa_id = p.program_id))))`;
}

/** Las tablas con `deal_id` que una entrada de la bitácora puede nombrar: la entrada es del deal de esa fila. */
function dealDeLaBitacora(): string {
  const conDeal = TABLAS_CLASIFICADAS.filter((tabla) =>
    tabla.nombre !== "deals" && ["deal", "deal_operativo", "llamada"].includes(tabla.lectura) && tieneColumna(tabla.nombre, "deal_id"));
  const casos = conDeal.map((tabla) => `WHEN '${tabla.nombre}' THEN (SELECT x.deal_id FROM public.${tabla.nombre} x WHERE x.id = t.registro_id)`);
  return `CASE t.tabla WHEN 'deals' THEN t.registro_id ${casos.join(" ")} END`;
}

function armar(tabla: Tabla & { lectura: Lectura }): { joins: string[]; programa: string | null; filtro: string } {
  switch (tabla.lectura) {
    case "deal":
    case "deal_operativo": {
      const esDeals = tabla.nombre === "deals";
      if (!esDeals && !tieneColumna(tabla.nombre, "deal_id")) throw new Error(`${tabla.nombre}: la lectura ${tabla.lectura} necesita deal_id.`);
      const d = esDeals ? "t" : "d";
      return {
        joins: esDeals ? [] : ["JOIN public.deals d ON d.id = t.deal_id"],
        programa: `${d}.program_id`,
        filtro: filtroDeDeal(d, tabla.lectura === "deal"),
      };
    }
    case "llamada":
      return { joins: ["LEFT JOIN public.deals d ON d.id = t.deal_id"], programa: "t.program_id", filtro: filtroDeLlamada("t", true) };
    case "llamada_operativa":
      return {
        joins: ["JOIN public.calls c ON c.id = t.call_id", "LEFT JOIN public.deals d ON d.id = c.deal_id"],
        programa: "c.program_id",
        filtro: filtroDeLlamada("c", false),
      };
    case "propia":
      return { ...caminoAlPrograma(tabla), filtro: "(al.deals_todos OR t.user_id = al.persona)" };
    case "persona":
      return { ...caminoAlPrograma(tabla), filtro: "al.personas" };
    case "catalogo":
      return { ...caminoAlPrograma(tabla), filtro: "true" };
    case "plataforma":
      return {
        joins: [],
        programa: null,
        filtro: `(al.administra OR EXISTS (SELECT 1 FROM public.plataformas_programa pp
  JOIN mcp_lectura.alcance a2 ON a2.txid = txid_current() AND a2.programa_id = pp.program_id WHERE pp.plataforma_id = t.id))`,
      };
    case "change_log":
      return {
        joins: [`LEFT JOIN public.deals d ON d.id = ${dealDeLaBitacora()}`],
        programa: "d.program_id",
        filtro: `((d.id IS NULL AND al.acceso_total) OR (d.id IS NOT NULL AND ${filtroDeDeal("d", false)}))`,
      };
    case "gerencia":
      return { ...caminoAlPrograma(tabla), filtro: "al.administra" };
    case "pauta":
      return { ...caminoAlPrograma(tabla), filtro: "al.pauta" };
    case "equipo": {
      const esUsers = tabla.nombre === "users";
      return {
        joins: esUsers ? [] : ["JOIN public.users u ON u.id = t.user_id"],
        programa: null,
        filtro: filtroDeEquipo(esUsers ? "t" : "u"),
      };
    }
    case "contenido": {
      const camino = caminoAlPrograma(tabla);
      const fueraDePrograma = camino.programa ? `(${camino.programa} IS NOT NULL OR al.sin_limite)` : "al.sin_limite";
      return { ...camino, filtro: `(al.contenido AND ${fueraDePrograma})` };
    }
    case "developer":
      return { joins: [], programa: null, filtro: "al.acceso_total" };
  }
}

const esLeida = (tabla: Tabla): tabla is Tabla & { lectura: Lectura } => tabla.lectura !== "nadie";

/** Las tablas que tienen vista en `mcp_tablas`, en el orden del registro. */
export const TABLAS_DE_LECTURA = TABLAS_CLASIFICADAS.filter(esLeida).map((tabla) => tabla.nombre) as [string, ...string[]];

function columnasVisibles(tabla: Tabla) {
  return tabla.columnas.filter((columna) => columna.clase !== "secreta");
}

function vistaDe(tabla: Tabla & { lectura: Lectura }, esquemaDestino: string): string {
  const { joins, programa, filtro } = armar(tabla);
  const equipo = LECTURAS_CON_EQUIPO_OCULTO.has(tabla.lectura) ? columnasDelEquipo(tabla.nombre) : new Set<string>();
  const columnas = columnasVisibles(tabla).map(({ nombre }) =>
    equipo.has(nombre) ? `CASE WHEN al.ve_equipo THEN t."${nombre}" END AS "${nombre}"` : `t."${nombre}"`);
  const delPrograma = programa ? `coalesce(${programa}, ${NULO})` : NULO;
  return [
    `CREATE VIEW ${esquemaDestino}.${tabla.nombre} WITH (security_barrier = true) AS`,
    `SELECT ${columnas.join(", ")}`,
    `FROM public.${tabla.nombre} t`,
    ...joins,
    `JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = ${delPrograma}`,
    `WHERE ${filtro};`,
  ].join("\n");
}

/** Un CREATE VIEW por tabla leída, en `esquemaDestino` (el test los crea en otro esquema para compararlos). */
export function sqlDeLasVistasDeTablas(esquemaDestino = "mcp_tablas"): string[] {
  return TABLAS_CLASIFICADAS.filter(esLeida).map((tabla) => vistaDe(tabla, esquemaDestino));
}

const LECTURA_EN_PALABRAS: Record<Lectura, string> = {
  deal: "Los deals que ves en Deals (todos si administras; los tuyos y los sin dueño si eres closer), los de tu tablero y, en Customer Success, los students vendidos.",
  deal_operativo: "Lo de los deals que abres en su ficha: todos si administras; los tuyos y los sin dueño si eres closer.",
  llamada: "Las citas que ves en Calls: todas si administras o ves el tablero; las de tus deals, las tuyas como closer, las de deals sin dueño y las sueltas del Inbox.",
  llamada_operativa: "Lo de las citas que abres: todas si administras; las de tus deals, las tuyas como closer, las de deals sin dueño y las sueltas.",
  propia: "Las tuyas; todas si administras.",
  persona: "Todas las personas de tus programas, como la pantalla Leads.",
  catalogo: "Las de tus programas; las que no tienen programa, todos.",
  plataforma: "Todas si administras; si no, las de tus programas.",
  change_log: "Los cambios de los deals que abres; los que no son de un deal, solo desarrollo.",
  gerencia: "Solo gerencia y desarrollo, en sus programas.",
  equipo: "Como Usuarios: todo si administras sin límite; con alcance limitado, quien tiene todos sus programas dentro del tuyo.",
  pauta: "Gerencia, pauta y desarrollo, en sus programas.",
  contenido: "Gerencia, media y desarrollo, en sus programas; lo que no tiene programa, solo sin alcance limitado.",
  developer: "Solo desarrollo.",
};

function tipoDe(columna: PgColumn): TipoDeColumna {
  if (columna.columnType === "PgUUID") return "id";
  if (/Timestamp|Date/.test(columna.columnType)) return "fecha";
  if (columna.dataType === "number" || columna.dataType === "bigint" || /Numeric|Integer|Real|Double/.test(columna.columnType)) return "numero";
  if (columna.dataType === "boolean") return "si_no";
  return "texto";
}

const ANULACION = ["anulado_en", "anulada_en"];

/** Lo que `definiciones_de_metricas` dice de una tabla: sale del registro y del schema, sin texto escrito a mano. */
export function describirTabla(nombre: string) {
  const tabla = TABLAS_CLASIFICADAS.find((candidata) => candidata.nombre === nombre);
  if (!tabla || !esLeida(tabla)) throw new Error(`${nombre} no tiene vista de lectura.`);
  const definicion = config(nombre);
  const equipo = LECTURAS_CON_EQUIPO_OCULTO.has(tabla.lectura) ? columnasDelEquipo(nombre) : new Set<string>();
  const destinos = new Map(definicion.foreignKeys.flatMap((llave) => {
    const referencia = llave.reference();
    return referencia.columns.map((columna) => [columna.name, getTableConfig(referencia.foreignTable).name] as const);
  }));
  const anulacion = ANULACION.find((columna) => tieneColumna(nombre, columna));
  return {
    nombre,
    lee: LECTURA_EN_PALABRAS[tabla.lectura],
    vigencia: anulacion
      ? `Trae también lo anulado: filtra \`${anulacion} is null\` para lo vigente.`
      : "La tabla no tiene anulación: cada fila está vigente.",
    columnas: columnasVisibles(tabla).map((columna) => {
      const partes = [
        columna.clase === "directa" ? "Se edita en la app." : null,
        columna.clase === "accion" ? (columna.acciones ? `Cambia con: ${columna.acciones.join(", ")}.` : "Su acción está por construirse.") : null,
        columna.clase === "fija" ? `${columna.razon}.` : null,
        columna.clase === "sin_uso" ? "Sin uso todavía." : null,
        destinos.has(columna.nombre) ? `Une con ${destinos.get(columna.nombre)}.` : null,
        equipo.has(columna.nombre) ? "Nula si no ves al equipo comercial." : null,
      ];
      const drizzle = definicion.columns.find((c) => c.name === columna.nombre)!;
      return { nombre: columna.nombre, tipo: tipoDe(drizzle), descripcion: partes.filter(Boolean).join(" ") };
    }),
  };
}
