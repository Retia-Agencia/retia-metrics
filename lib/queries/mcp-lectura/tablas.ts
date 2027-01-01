import { getTableConfig, PgTable, type PgColumn } from "drizzle-orm/pg-core";
import * as esquema from "@/lib/db/schema";
import { ROLES, esAccesoTotal } from "@/lib/auth/roles";
import { ORIGENES_DE_SUELTA_ASIGNABLE } from "@/lib/calendly/suelta";
import type { CapacidadDeLectura, CapacidadesDeLectura } from "@/lib/auth/lectura";
import { LECTURAS_COMPARTIDAS, TABLAS_CLASIFICADAS, type Audiencia, type LecturaDeTabla } from "@/lib/crm/columnas";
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

/** Las llaves a `users`: en una tabla compartida, el registro debe declararlas del equipo (lo comprueba `vistaDe`). */
function llavesAUsuarios(nombre: string): Set<string> {
  return new Set(config(nombre).foreignKeys.flatMap((llave) => {
    const referencia = llave.reference();
    return referencia.columns.length === 1 && getTableConfig(referencia.foreignTable).name === "users" ? [referencia.columns[0].name] : [];
  }));
}

const COMPARTIDAS: ReadonlySet<LecturaDeTabla> = new Set(LECTURAS_COMPARTIDAS);

/** Por dónde llega el programa a una tabla sin `program_id`, en el orden en que se prueba. */
const PADRES = [
  { columna: "source_id", tabla: "sources", alias: "so", saltos: [] },
  { columna: "cuenta_id", tabla: "cuentas_publicitarias", alias: "cu", saltos: [] },
  { columna: "cohort_id", tabla: "cohorts", alias: "co", saltos: [] },
  { columna: "creador_id", tabla: "creadores", alias: "cr", saltos: [] },
  { columna: "tematica_id", tabla: "tematicas", alias: "te", saltos: [{ columna: "creador_id", tabla: "creadores", alias: "cr" }] },
  { columna: "grabacion_id", tabla: "grabaciones", alias: "gr", saltos: [{ columna: "creador_id", tabla: "creadores", alias: "cr" }] },
  { columna: "pieza_id", tabla: "piezas", alias: "pi", saltos: [] },
  { columna: "coleccion_id", tabla: "colecciones", alias: "col", saltos: [{ columna: "creador_id", tabla: "creadores", alias: "cr" }] },
] as const;

interface Origen {
  joins: string[];
  /** Expresión con el programa de la fila; nula si la tabla no tiene programa (lee la fila ancla del alcance). */
  programa: string | null;
  /** La expresión puede ser nula: solo entonces se cruza con `coalesce` (sin él, el índice del programa sirve). */
  nulable: boolean;
}

const obligatoria = (tabla: string, columna: string) => config(tabla).columns.find((c) => c.name === columna)?.notNull === true;

function caminoAlPrograma(tabla: Tabla): Origen {
  if (tabla.nombre === "programs") return { joins: [], programa: "t.id", nulable: false };
  if (tieneColumna(tabla.nombre, "program_id")) return { joins: [], programa: "t.program_id", nulable: !obligatoria(tabla.nombre, "program_id") };
  const padre = PADRES.find((candidato) => tieneColumna(tabla.nombre, candidato.columna));
  if (padre) {
    // Un camino de llaves obligatorias hasta un programa obligatorio va con JOIN y sin coalesce; si no, LEFT JOIN.
    const eslabones = [{ desde: "t", tablaDesde: tabla.nombre, columna: padre.columna, tabla: padre.tabla, alias: padre.alias as string }];
    for (const salto of padre.saltos) {
      const previo = eslabones[eslabones.length - 1];
      eslabones.push({ desde: previo.alias, tablaDesde: previo.tabla, columna: salto.columna, tabla: salto.tabla, alias: salto.alias });
    }
    const ultimo = eslabones[eslabones.length - 1];
    const firme = eslabones.every((e) => obligatoria(e.tablaDesde, e.columna)) && obligatoria(ultimo.tabla, "program_id");
    return {
      joins: eslabones.map((e) => `${firme ? "JOIN" : "LEFT JOIN"} public.${e.tabla} ${e.alias} ON ${e.alias}.id = ${e.desde}.${e.columna}`),
      programa: `${ultimo.alias}.program_id`,
      nulable: !firme,
    };
  }
  if (tabla.lectura !== "contenido" && ["programa", "dueno", "propia"].includes(tabla.filas)) {
    throw new Error(`${tabla.nombre}: sus filas son de un programa pero no hay camino a él; agrégalo a PADRES.`);
  }
  return { joins: [], programa: null, nulable: false };
}

const lista = (valores: readonly string[]) => valores.map((valor) => `'${valor}'`).join(", ");

/** Una rama de un filtro: la capacidad que la abre y lo que además exige la fila. */
interface Puerta { capacidad: CapacidadDeLectura; y?: string }

const sqlDePuertas = (puertas: readonly Puerta[]) =>
  `(${puertas.map(({ capacidad, y }) => (y ? `(al.${capacidad} AND ${y})` : `al.${capacidad}`)).join(" OR ")})`;

/** Quién lee alguna fila de una tabla: quien tenga alguna de esas capacidades, o todos (sus filas propias, un catálogo). */
type Lectores = readonly CapacidadDeLectura[] | "todos";

/** El filtro de una vista y quién lee alguna fila con él; salen de las mismas puertas para que no discrepen. */
export interface Acceso { filtro: string; lectores: Lectores }
const accesoDe = (puertas: readonly Puerta[]): Acceso => ({ filtro: sqlDePuertas(puertas), lectores: capacidadesDe(puertas) });

/** Si quien lee tiene alguna de las capacidades que abren filas, en todo su alcance o en alguno de sus programas. */
export function leeAlguna(lectores: Lectores, { capacidades, soloEn }: CapacidadesDeLectura): boolean {
  if (lectores === "todos") return true;
  return lectores.some((capacidad) => capacidades.includes(capacidad) || (soloEn[capacidad] ?? []).length > 0);
}
const capacidadesDe = (puertas: readonly Puerta[]): CapacidadDeLectura[] => puertas.map((puerta) => puerta.capacidad);

/** Cómo se nombra, en la consulta de una vista, el deal de la fila. */
export interface DealDeLaFila {
  dueno: string;
  /** Verdadero si el deal está vigente. */
  vigente: string;
  /** La etapa, como texto. */
  etapa: string;
}

/** La fila es de un student: la misma condición que abre la cartera de Students (`puertasDeDeal`). */
export const dealDeStudent = (d: DealDeLaFila) => `${d.vigente} AND ${d.etapa} IN (${lista(ETAPAS_VENDIDAS)})`;

/**
 * Las filas de un deal que ve la persona: todos si `alcanceDeDealsDeRol` es «todos»; los propios y los sin dueño
 * (`dealVisiblePara`); con `tablero`, los del tablero del programa; con `estudiantes`, los students de `estudiantesDe`.
 */
export function filtroDeDeal(d: DealDeLaFila, o: { tablero: boolean; estudiantes: boolean }): string {
  return sqlDePuertas(puertasDeDeal(d, o));
}

export const accesoDeDeal = (d: DealDeLaFila, o: { tablero: boolean; estudiantes: boolean }): Acceso => accesoDe(puertasDeDeal(d, o));

function puertasDeDeal(d: DealDeLaFila, o: { tablero: boolean; estudiantes: boolean }): Puerta[] {
  return [
    { capacidad: "deals_todos" },
    ...(o.tablero ? [{ capacidad: "tablero" } as const] : []),
    { capacidad: "deals_propios", y: `(${d.dueno} = al.persona OR ${d.dueno} IS NULL)` },
    ...(o.estudiantes ? [{ capacidad: "estudiantes", y: dealDeStudent(d) } as const] : []),
  ];
}

/** Cómo se nombran, en la consulta de una vista, la llamada de la fila y su deal. */
export interface LlamadaDeLaFila {
  dueno: string;
  closer: string;
  /** Verdadero si la llamada cuelga de un deal. */
  conDeal: string;
  /** La llamada: su `deal_id` y su `origen`. */
  llamada: string;
}

/**
 * `llamadaVisiblePara`, más las de un deal sin dueño (su ficha se abre para reclamarlo); con `sueltas`, las sueltas que el
 * Inbox muestra a todo closer del programa (`sueltaPorAsignar`). Lo que cuelga de una llamada (su transcripción) no las
 * incluye: ninguna pantalla abre lo de la cita suelta de otro.
 */
export function filtroDeLlamada(c: LlamadaDeLaFila, o: { tablero: boolean; sueltas: boolean }): string {
  return sqlDePuertas(puertasDeLlamada(c, o));
}

export const accesoDeLlamada = (c: LlamadaDeLaFila, o: { tablero: boolean; sueltas: boolean }): Acceso => accesoDe(puertasDeLlamada(c, o));

function puertasDeLlamada(c: LlamadaDeLaFila, o: { tablero: boolean; sueltas: boolean }): Puerta[] {
  const propias = [
    `${c.dueno} = al.persona`,
    `${c.closer} = al.persona`,
    `(${c.conDeal} AND ${c.dueno} IS NULL)`,
    ...(o.sueltas ? [`(${c.llamada}.deal_id IS NULL AND ${c.llamada}.origen = ANY (ARRAY[${lista(ORIGENES_DE_SUELTA_ASIGNABLE)}]))`] : []),
  ];
  return [
    { capacidad: "deals_todos" },
    ...(o.tablero ? [{ capacidad: "tablero" } as const] : []),
    { capacidad: "deals_propios", y: `(${propias.join(" OR ")})` },
  ];
}

/** Lo que se abre desde la ficha del deal: sin el tablero de pauta ni la cartera de Students. */
const OPERACION = { tablero: false, estudiantes: false };
const DEAL_DE_TABLA: DealDeLaFila = { dueno: "d.owner_user_id", vigente: "d.anulado_en IS NULL", etapa: "d.etapa::text" };
const llamadaDeTabla = (c: string): LlamadaDeLaFila => ({ dueno: "d.owner_user_id", closer: `${c}.closer_user_id`, conDeal: "d.id IS NOT NULL", llamada: c });

/** La cita es de quien lee si es dueño de su deal o su closer. */
export const llamadaPropia = (c: Pick<LlamadaDeLaFila, "dueno" | "closer">) => `(${c.dueno} = al.persona OR ${c.closer} = al.persona)`;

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
function tablasConDealEnLaBitacora(): string[] {
  return TABLAS_CLASIFICADAS.filter((tabla) =>
    tabla.nombre !== "deals" && ["deal", "deal_operativo", "llamada"].includes(tabla.lectura) && tieneColumna(tabla.nombre, "deal_id"))
    .map((tabla) => tabla.nombre);
}

interface Rama {
  joins: string[];
  programa: string | null;
  nulable: boolean;
  filtro: string;
  lectores: Lectores;
  /** Verdadero si la fila es de quien lee (su deal, su cita): ahí ve lo del equipo aunque no vea al equipo comercial. */
  propia: string | null;
  /** Verdadero si la fila es de un student (`estudiantesDe`): ahí customer success ve lo de `cartera`. Nulo si la lectura no abre Students. */
  estudiante?: string | null;
}

/** Los recursos los lee todo rol de la casa. Quien solo consulta lo comercial (ADR 0167) no tiene ninguna de estas. */
const RECURSOS: readonly Puerta[] = (["deals_propios", "estudiantes", "pauta", "contenido"] as const).map((capacidad) => ({ capacidad }));

const soloCon = (capacidad: CapacidadDeLectura) => ({ filtro: `al.${capacidad}`, lectores: [capacidad] });

function armar(tabla: Tabla & { lectura: Lectura }): Rama {
  switch (tabla.lectura) {
    case "deal":
    case "deal_operativo": {
      const esDeals = tabla.nombre === "deals";
      if (!esDeals && !tieneColumna(tabla.nombre, "deal_id")) throw new Error(`${tabla.nombre}: la lectura ${tabla.lectura} necesita deal_id.`);
      const conCartera = tabla.lectura === "deal";
      const deal: DealDeLaFila = esDeals ? { dueno: "t.owner_user_id", vigente: "t.anulado_en IS NULL", etapa: "t.etapa::text" } : DEAL_DE_TABLA;
      return {
        estudiante: conCartera ? dealDeStudent(deal) : null,
        joins: esDeals ? [] : ["JOIN public.deals d ON d.id = t.deal_id"],
        programa: esDeals ? "t.program_id" : "d.program_id",
        nulable: false,
        filtro: filtroDeDeal(deal, { tablero: conCartera, estudiantes: conCartera }),
        lectores: capacidadesDe(puertasDeDeal(deal, { tablero: conCartera, estudiantes: conCartera })),
        propia: `${deal.dueno} = al.persona`,
      };
    }
    case "llamada":
      return {
        joins: ["LEFT JOIN public.deals d ON d.id = t.deal_id"], programa: "t.program_id", nulable: false,
        filtro: filtroDeLlamada(llamadaDeTabla("t"), { tablero: true, sueltas: true }),
        lectores: capacidadesDe(puertasDeLlamada(llamadaDeTabla("t"), { tablero: true, sueltas: true })),
        propia: llamadaPropia(llamadaDeTabla("t")),
      };
    case "llamada_operativa":
      return {
        joins: ["JOIN public.calls c ON c.id = t.call_id", "LEFT JOIN public.deals d ON d.id = c.deal_id"],
        programa: "c.program_id",
        nulable: false,
        filtro: filtroDeLlamada(llamadaDeTabla("c"), { tablero: false, sueltas: false }),
        lectores: capacidadesDe(puertasDeLlamada(llamadaDeTabla("c"), { tablero: false, sueltas: false })),
        propia: llamadaPropia(llamadaDeTabla("c")),
      };
    case "comprobante": {
      // El comprobante se abre desde el abono que lo cita: quien trabaja ese deal (sin el tablero de pauta ni quien solo
      // consulta, `abreArchivosDelLead`: por eso «todos» exige además `deals_propios`).
      const puertas: Puerta[] = [
        { capacidad: "deals_propios", y: `(al.deals_todos OR ${DEAL_DE_TABLA.dueno} = al.persona OR ${DEAL_DE_TABLA.dueno} IS NULL)` },
        { capacidad: "estudiantes", y: dealDeStudent(DEAL_DE_TABLA) },
      ];
      return {
        joins: [], programa: "t.program_id", nulable: !obligatoria(tabla.nombre, "program_id"),
        filtro: `EXISTS (SELECT 1 FROM public.abonos ab JOIN public.deals d ON d.id = ab.deal_id
  WHERE ab.comprobante_archivo_id = t.id AND ${sqlDePuertas(puertas)})`,
        lectores: capacidadesDe(puertas),
        propia: null,
      };
    }
    case "propia":
      return { ...caminoAlPrograma(tabla), filtro: "(al.administra OR t.user_id = al.persona)", lectores: "todos", propia: "t.user_id = al.persona" };
    case "persona":
      return { ...caminoAlPrograma(tabla), ...soloCon("personas"), propia: null };
    case "catalogo":
      return { ...caminoAlPrograma(tabla), filtro: "true", lectores: "todos", propia: null };
    case "recurso":
      return { ...caminoAlPrograma(tabla), ...accesoDe(RECURSOS), propia: null };
    case "plataforma":
      return {
        joins: [],
        programa: null,
        nulable: false,
        filtro: `(al.administra OR EXISTS (SELECT 1 FROM public.plataformas_programa pp
  JOIN mcp_lectura.alcance a2 ON a2.txid = txid_current() AND a2.programa_id = pp.program_id WHERE pp.plataforma_id = t.id))`,
        lectores: "todos",
        propia: null,
      };
    case "change_log":
      throw new Error("change_log se arma por ramas (vistaDeLaBitacora).");
    case "salud":
      // La pantalla Salud es de `administraGlobal`, y `usuarios_global` es esa misma pregunta ya guardada en la base.
      return { ...caminoAlPrograma(tabla), ...soloCon("usuarios_global"), propia: null };
    case "gerencia":
      return { ...caminoAlPrograma(tabla), ...soloCon("administra"), propia: null };
    case "pauta":
      return { ...caminoAlPrograma(tabla), ...soloCon("pauta"), propia: null };
    case "equipo": {
      const esUsers = tabla.nombre === "users";
      return {
        joins: esUsers ? [] : ["JOIN public.users u ON u.id = t.user_id"],
        programa: null,
        nulable: false,
        filtro: filtroDeEquipo(esUsers ? "t" : "u"),
        lectores: ["usuarios_global", "usuarios_limitado"],
        propia: null,
      };
    }
    case "contenido": {
      // Un catálogo global de media (tipos de pieza) lo lee todo media; lo demás sin programa, solo sin alcance limitado
      // (`creadoresVisibles`).
      if (tabla.filas === "global") return { joins: [], programa: null, nulable: false, ...soloCon("contenido"), propia: null };
      const camino = caminoAlPrograma(tabla);
      const fueraDePrograma = camino.programa ? `(${camino.programa} IS NOT NULL OR al.sin_limite)` : "al.sin_limite";
      return { ...camino, filtro: `(al.contenido AND ${fueraDePrograma})`, lectores: ["contenido"], propia: null };
    }
    case "developer":
      return { joins: [], programa: null, nulable: false, ...soloCon("acceso_total"), propia: null };
  }
}

const esLeida = (tabla: Tabla): tabla is Tabla & { lectura: Lectura } => tabla.lectura !== "nadie";

/** Las tablas que tienen vista en `mcp_tablas`, en el orden del registro. */
export const TABLAS_DE_LECTURA = TABLAS_CLASIFICADAS.filter(esLeida).map((tabla) => tabla.nombre) as [string, ...string[]];

function columnasVisibles(tabla: Tabla) {
  return tabla.columnas.filter((columna) => columna.clase !== "secreta");
}

/**
 * Cuándo ve una columna quien lee su fila, según su audiencia (`lib/crm/columnas.ts`). `propia` es la condición de que la
 * fila sea suya: ahí ve lo del equipo comercial aunque no lo vea en general (su deal, su cita, lo que él escribió).
 * `estudiante` es la de que la fila sea de un student: ahí customer success ve lo de `cartera`, como en Students.
 */
export function condicionDeAudiencia(audiencia: Exclude<Audiencia, "todos">, propia: string | null, estudiante: string | null = null): string {
  const al = (capacidad: CapacidadDeLectura) => `al.${capacidad}`;
  switch (audiencia) {
    case "equipo":
      return propia ? `(${al("ve_equipo")} OR ${propia})` : al("ve_equipo");
    case "cartera": {
      const equipo = condicionDeAudiencia("equipo", propia);
      return estudiante ? `(${equipo} OR (${al("estudiantes")} AND ${estudiante}))` : equipo;
    }
    case "programa":
      return al("lee_programa");
    case "comision":
      return `(${al("ve_equipo")} AND ${al("lee_programa")})`;
    case "comprobante": {
      const equipo = condicionDeAudiencia("operacion", propia);
      return estudiante ? `(${equipo} OR (${al("estudiantes")} AND ${estudiante}))` : equipo;
    }
    case "ficha":
      // `veCedula` con las capacidades que ya guarda la base: abre la ficha porque trabaja leads o students, no porque solo consulta.
      return `(${al("ficha_de_lead")} AND (${al("deals_propios")} OR ${al("estudiantes")}))`;
    case "operacion":
      return propia ? `((${al("ve_equipo")} AND ${al("deals_propios")}) OR ${propia})` : `(${al("ve_equipo")} AND ${al("deals_propios")})`;
    case "developer":
      return al("acceso_total");
  }
}

/** La audiencia que aplica la vista: solo las tablas compartidas ocultan columnas. */
function audienciaDe(tabla: Tabla, columna: Tabla["columnas"][number]): Audiencia {
  return COMPARTIDAS.has(tabla.lectura) ? columna.audiencia : "todos";
}

const BITACORA_VALORES = ["valor_anterior", "valor_nuevo"];

/**
 * Un valor de la bitácora de `registrada` repite su columna: llega solo a quien la ve en esa tabla. `change_log.campo` guarda
 * el nombre del schema de Drizzle y, en las filas viejas, el de la base: se ocultan los dos. Una columna secreta nunca llega.
 */
function valorDeLaBitacora(registrada: Tabla, columna: string, propia: string | null): string {
  const ocultas = registrada.columnas.flatMap((c) => {
    const campos = [...new Set([c.campo, c.nombre])];
    if (c.clase === "secreta") return campos.map((campo) => ({ campo, condicion: "false" }));
    const audiencia = audienciaDe(registrada, c);
    return audiencia === "todos" ? [] : campos.map((campo) => ({ campo, condicion: condicionDeAudiencia(audiencia, propia) }));
  });
  if (ocultas.length === 0) return `t."${columna}"`;
  const porCondicion = new Map<string, string[]>();
  for (const { campo, condicion } of ocultas) porCondicion.set(condicion, [...(porCondicion.get(condicion) ?? []), campo]);
  const casos = [...porCondicion].map(([condicion, campos]) =>
    `WHEN t.campo IN (${lista(campos)}) THEN (CASE WHEN ${condicion} THEN t."${columna}" END)`);
  return `CASE ${casos.join(" ")} ELSE t."${columna}" END AS "${columna}"`;
}

function columnasDeLaVista(tabla: Tabla, propia: string | null, fila: { registrada?: Tabla; estudiante?: string | null } = {}): string {
  const { registrada, estudiante = null } = fila;
  if (COMPARTIDAS.has(tabla.lectura)) {
    const sinDeclarar = [...llavesAUsuarios(tabla.nombre)].filter((llave) =>
      tabla.columnas.find((columna) => columna.nombre === llave)?.audiencia === "todos");
    if (sinDeclarar.length > 0) throw new Error(`${tabla.nombre}: ${sinDeclarar.join(", ")} nombra al equipo; decláralo en AUDIENCIA de lib/crm/columnas.ts.`);
  }
  return columnasVisibles(tabla).map((columna) => {
    if (registrada && BITACORA_VALORES.includes(columna.nombre)) return valorDeLaBitacora(registrada, columna.nombre, propia);
    const audiencia = audienciaDe(tabla, columna);
    return audiencia === "todos"
      ? `t."${columna.nombre}"`
      : `CASE WHEN ${condicionDeAudiencia(audiencia, propia, estudiante)} THEN t."${columna.nombre}" END AS "${columna.nombre}"`;
  }).join(", ");
}

const cruceConElAlcance = (programa: string | null, nulable: boolean) =>
  `JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = ${programa ? (nulable ? `coalesce(${programa}, ${NULO})` : programa) : NULO}`;

/**
 * La bitácora por ramas: cada tabla con deal cruza con su deal con un JOIN simple, y lo que no es de un deal (ni la
 * fila que nombra cuelga de uno) lo lee solo quien tiene acceso total, como la pantalla Bitácora.
 */
function cuerpoDeLaBitacora(tabla: Tabla): string[] {
  const operativo = filtroDeDeal(DEAL_DE_TABLA, OPERACION);
  const propia = `${DEAL_DE_TABLA.dueno} = al.persona`;
  const conDeal = tablasConDealEnLaBitacora();
  const registrada = (nombre: string) => TABLAS_CLASIFICADAS.find((candidata) => candidata.nombre === nombre)!;
  const ramas = [
    { tabla: "deals", joins: ["JOIN public.deals d ON d.id = t.registro_id"] },
    ...conDeal.map((nombre) => ({ tabla: nombre, joins: [`JOIN public.${nombre} x ON x.id = t.registro_id`, "JOIN public.deals d ON d.id = x.deal_id"] })),
  ].map((rama) => [
    `SELECT ${columnasDeLaVista(tabla, propia, { registrada: registrada(rama.tabla) })}`,
    "FROM public.change_log t",
    ...rama.joins,
    cruceConElAlcance("d.program_id", false),
    `WHERE t.tabla = '${rama.tabla}' AND ${operativo}`,
  ].join("\n"));
  const dealNombrado = `CASE t.tabla WHEN 'deals' THEN t.registro_id ${conDeal.map((nombre) =>
    `WHEN '${nombre}' THEN (SELECT x.deal_id FROM public.${nombre} x WHERE x.id = t.registro_id)`).join(" ")} END`;
  // Solo el developer, que tiene todas las capacidades: lee las columnas como son.
  const sinDeal = [
    `SELECT ${columnasDeLaVista(tabla, null)}`,
    "FROM public.change_log t",
    cruceConElAlcance(null, false),
    `WHERE al.acceso_total AND NOT EXISTS (SELECT 1 FROM public.deals d WHERE d.id = ${dealNombrado})`,
  ].join("\n");
  return [[...ramas, sinDeal].join("\nUNION ALL\n")];
}

/**
 * Las lecturas que muestran sus filas sin programa: un recurso global, un creador sin programa, y la entrega que llegó a una
 * fuente que no existe, que Salud muestra aparte.
 */
const SIN_PROGRAMA_A_LA_VISTA: ReadonlySet<LecturaDeTabla> = new Set(["catalogo", "recurso", "contenido", "salud"]);

function vistaDe(tabla: Tabla & { lectura: Lectura }, esquemaDestino: string): string {
  const cuerpo = tabla.lectura === "change_log"
    ? cuerpoDeLaBitacora(tabla)
    : (() => {
      const { joins, programa, nulable, filtro, propia, estudiante } = armar(tabla);
      // Una fila sin programa la lee todo el alcance (cae en la fila ancla): solo las lecturas de esa lista lo admiten.
      if (nulable && !SIN_PROGRAMA_A_LA_VISTA.has(tabla.lectura)) {
        throw new Error(`${tabla.nombre}: su camino al programa puede ser nulo y la lectura ${tabla.lectura} no admite filas sin programa.`);
      }
      return [
        `SELECT ${columnasDeLaVista(tabla, propia, { estudiante })}`,
        `FROM public.${tabla.nombre} t`,
        ...joins,
        cruceConElAlcance(programa, nulable),
        `WHERE ${filtro}`,
      ];
    })();
  return [`CREATE VIEW ${esquemaDestino}.${tabla.nombre} WITH (security_barrier = true) AS`, ...cuerpo].join("\n") + ";";
}

/** Un CREATE VIEW por tabla leída, en `esquemaDestino` (el test los crea en otro esquema para compararlos). */
export function sqlDeLasVistasDeTablas(esquemaDestino = "mcp_tablas"): string[] {
  return TABLAS_CLASIFICADAS.filter(esLeida).map((tabla) => vistaDe(tabla, esquemaDestino));
}

/** Las tablas cuya vista filtra por programa (las demás son globales y leen la fila ancla). */
export function tablasConPrograma(): string[] {
  return TABLAS_CLASIFICADAS.filter(esLeida).filter((tabla) =>
    tabla.lectura === "change_log" || armar(tabla).programa !== null).map((tabla) => tabla.nombre);
}

/**
 * Las tablas de las que quien lee puede ver alguna fila, con las mismas ramas que filtran sus vistas: el índice de
 * `definiciones_de_metricas` no ofrece una tabla que siempre llegaría vacía.
 */
export function tablasQueLee(quien: CapacidadesDeLectura): string[] {
  return TABLAS_CLASIFICADAS.filter(esLeida).filter((tabla) => {
    const lectores: Lectores = tabla.lectura === "change_log"
      ? [...capacidadesDe(puertasDeDeal(DEAL_DE_TABLA, OPERACION)), "acceso_total"]
      : armar(tabla).lectores;
    return leeAlguna(lectores, quien);
  }).map((tabla) => tabla.nombre);
}

const LECTURA_EN_PALABRAS: Record<Lectura, string> = {
  deal: "Los deals que ves en Deals (todos si administras; los tuyos y los sin dueño si eres closer), los de tu tablero y, en Customer Success, los students vendidos.",
  deal_operativo: "Lo de los deals que abres en su ficha: todos si administras; los tuyos y los sin dueño si eres closer.",
  llamada: "Las citas que ves en Calls: todas si administras o ves el tablero; las de tus deals, las tuyas como closer, las de deals sin dueño y las sueltas del Inbox.",
  llamada_operativa: "Lo de las citas que abres: todas si administras; las de tus deals, las tuyas como closer y las de deals sin dueño.",
  propia: "Las tuyas; todas si administras.",
  persona: "Todas las personas de tus programas, como la pantalla Leads.",
  comprobante: "Los comprobantes de los abonos de los deals que abres (todos si administras; los tuyos y los sin dueño si eres closer; los students en Customer Success).",
  catalogo: "Las de tus programas; las que no tienen programa, todos.",
  recurso: "Los de tus programas y los que no tienen programa, si trabajas leads, pauta, students o contenido.",
  plataforma: "Todas si administras; si no, las de tus programas.",
  change_log: "Los cambios de los deals que abres; los que no son de un deal, solo desarrollo.",
  salud: "Como Salud: solo gerencia sin alcance limitado y desarrollo, en sus programas; también lo que llegó sin programa.",
  gerencia: "Solo gerencia y desarrollo, en sus programas.",
  equipo: "Como Usuarios: todo si administras sin límite; con alcance limitado, quien tiene todos sus programas dentro del tuyo.",
  pauta: "Gerencia, pauta y desarrollo, en sus programas.",
  contenido: "Gerencia, media y desarrollo, en sus programas; lo que no tiene programa, solo sin alcance limitado, salvo los catálogos de media, que lee todo media.",
  developer: "Solo desarrollo.",
};

const AUDIENCIA_EN_PALABRAS: Record<Exclude<Audiencia, "todos">, string> = {
  equipo: "Nula si no ves al equipo comercial, salvo en tus propios deals y citas.",
  cartera: "Nula si no ves al equipo comercial, salvo en tus propios deals y, en Customer Success, en los students.",
  programa: "Nula si no lees la ficha del programa.",
  comision: "Nula si no ves al equipo comercial en la ficha del programa.",
  comprobante: "Como la de la cartera, y nula también si solo consultas lo comercial.",
  ficha: "Nula si no abres la ficha del lead en ese programa, y también si solo consultas lo comercial.",
  operacion: "Como las del equipo comercial, y nula también si solo consultas lo comercial.",
  developer: "Nula salvo para desarrollo.",
};

function tipoDe(columna: PgColumn): TipoDeColumna {
  if (columna.columnType === "PgUUID") return "id";
  if (/Timestamp|Date/.test(columna.columnType)) return "fecha";
  if (columna.dataType === "number" || columna.dataType === "bigint" || /Numeric|Integer|Real|Double/.test(columna.columnType)) return "numero";
  if (columna.dataType === "boolean") return "si_no";
  return "texto";
}

const ANULACION = ["anulado_en", "anulada_en"];
/** Lo que deja de estar vigente sin anularse: el catálogo dice que la vista también lo trae. */
const VIGENCIA = ["vigente", "activo"];

function vigenciaDe(nombre: string): string {
  const anulacion = ANULACION.find((columna) => tieneColumna(nombre, columna));
  const marcas = VIGENCIA.filter((columna) => tieneColumna(nombre, columna));
  const partes = [
    anulacion ? `Trae también lo anulado: filtra \`${anulacion} is null\` para lo vigente.` : null,
    marcas.length > 0 ? `Trae también lo que no está vigente: filtra ${marcas.map((marca) => `\`${marca}\``).join(" y ")} para lo que muestra la app.` : null,
  ].filter(Boolean);
  return partes.length > 0 ? partes.join(" ") : "La tabla no tiene anulación ni vigencia: cada fila está vigente.";
}

/** Lo que `definiciones_de_metricas` dice de una tabla: sale del registro y del schema, sin texto escrito a mano. */
export function describirTabla(nombre: string) {
  const tabla = TABLAS_CLASIFICADAS.find((candidata) => candidata.nombre === nombre);
  if (!tabla || !esLeida(tabla)) throw new Error(`${nombre} no tiene vista de lectura.`);
  const definicion = config(nombre);
  const destinos = new Map(definicion.foreignKeys.flatMap((llave) => {
    const referencia = llave.reference();
    return referencia.columns.map((columna) => [columna.name, getTableConfig(referencia.foreignTable).name] as const);
  }));
  return {
    nombre,
    lee: LECTURA_EN_PALABRAS[tabla.lectura],
    vigencia: vigenciaDe(nombre),
    columnas: columnasVisibles(tabla).map((columna) => {
      const audiencia = audienciaDe(tabla, columna);
      const partes = [
        columna.clase === "directa" ? "Se edita en la app." : null,
        columna.clase === "accion" ? (columna.acciones ? `Cambia con: ${columna.acciones.join(", ")}.` : "Su acción está por construirse.") : null,
        columna.clase === "fija" ? `${columna.razon}.` : null,
        columna.clase === "sin_uso" ? "Sin uso todavía." : null,
        destinos.has(columna.nombre) ? `Une con ${destinos.get(columna.nombre)}.` : null,
        audiencia === "todos" ? null : AUDIENCIA_EN_PALABRAS[audiencia],
        tabla.lectura === "change_log" && BITACORA_VALORES.includes(columna.nombre)
          ? "Nulo si el campo que cambió es una columna que no ves en su tabla." : null,
      ];
      const drizzle = definicion.columns.find((c) => c.name === columna.nombre)!;
      return { nombre: columna.nombre, tipo: tipoDe(drizzle), descripcion: partes.filter(Boolean).join(" ") };
    }),
  };
}
