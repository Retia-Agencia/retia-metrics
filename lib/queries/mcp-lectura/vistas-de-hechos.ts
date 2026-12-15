import type { CapacidadDeLectura, CapacidadesDeLectura } from "@/lib/auth/lectura";
import { CATALOGO_DE_VISTAS, VISTAS_DE_LECTURA, type VistaDeLectura } from "./catalogo";
import { accesoDeDeal, accesoDeLlamada, condicionDeAudiencia, dealDeStudent, leeAlguna, llamadaPropia, type Acceso, type DealDeLaFila, type LlamadaDeLaFila } from "./tablas";

/**
 * Las nueve vistas de hechos de `mcp_lectura` (ADR 0135): la definición de `crm_definicion` con el alcance de quien lee.
 * Su filtro sale de las mismas funciones que las vistas por tabla (`tablas.ts`), así que un hecho y su tabla nunca
 * discrepan en qué filas ve un rol; `tests/mcp-lectura-tablas.test.ts` compara la base con lo que genera este módulo.
 */

interface VistaDeHecho {
  nombre: VistaDeLectura;
  /**
   * Las columnas salen del catálogo, en su orden (la única copia de sus nombres); cada una es la de la definición (`d.`)
   * salvo que `expresiones` diga otra. Las de `equipo` llegan nulas a quien no ve al equipo comercial, salvo en sus filas;
   * las de `cartera`, igual, salvo que customer success también las ve en los students (`estudiante`), como en Students.
   */
  expresiones?: Readonly<Record<string, string>>;
  equipo?: readonly string[];
  cartera?: readonly string[];
  propia?: string;
  estudiante?: string;
  desde: string;
  /** Nulo: toda fila del alcance. */
  acceso: Acceso | null;
}

const POR = (capacidad: CapacidadDeLectura): Acceso => ({ filtro: `al.${capacidad}`, lectores: [capacidad] });
const DEAL_DEL_HECHO: DealDeLaFila = { dueno: "d.dueno", vigente: "TRUE", etapa: "d.etapa::text" };
const LLAMADA_DEL_HECHO: LlamadaDeLaFila = { dueno: "d.dueno", closer: "c.closer_user_id", conDeal: "d.id_del_deal IS NOT NULL", llamada: "c" };
const DE_LA_DEFINICION = (hecho: string, conLlamada = false) =>
  `FROM crm_definicion.${hecho} d${conLlamada ? "\nJOIN public.calls c ON c.id = d.id_de_la_llamada" : ""}`;
const CARTERA = { tablero: true, estudiantes: true };
const DUENO = ["dueno", "dueno_nombre"];
const DEAL_PROPIO = `${DEAL_DEL_HECHO.dueno} = al.persona`;
const ABONO_DEL_HECHO: DealDeLaFila = { dueno: "d.dueno", vigente: "d.deal_vigente", etapa: "d.etapa_del_deal::text" };
const LLAMADA_PROPIA = llamadaPropia(LLAMADA_DEL_HECHO);

const VISTAS: readonly VistaDeHecho[] = [
  { nombre: "programas", expresiones: { programa_id: "p.id", programa: "p.slug", nombre: "p.nombre" }, desde: "FROM public.programs p", acceso: null },
  {
    nombre: "envios",
    desde: DE_LA_DEFINICION("envios"),
    acceso: POR("personas"),
  },
  {
    nombre: "leads",
    equipo: ["traido_por"],
    desde: DE_LA_DEFINICION("leads"),
    acceso: POR("personas"),
  },
  {
    nombre: "gasto",
    desde: DE_LA_DEFINICION("gasto"),
    acceso: POR("pauta"),
  },
  {
    nombre: "deals",
    cartera: DUENO,
    propia: DEAL_PROPIO,
    estudiante: dealDeStudent(DEAL_DEL_HECHO),
    desde: DE_LA_DEFINICION("deals"),
    acceso: accesoDeDeal(DEAL_DEL_HECHO, CARTERA),
  },
  {
    nombre: "ventas",
    cartera: DUENO,
    propia: DEAL_PROPIO,
    estudiante: dealDeStudent(DEAL_DEL_HECHO),
    desde: DE_LA_DEFINICION("ventas"),
    acceso: accesoDeDeal(DEAL_DEL_HECHO, CARTERA),
  },
  {
    nombre: "abonos",
    equipo: ["registrado_por", "registrado_por_nombre"],
    cartera: DUENO,
    propia: DEAL_PROPIO,
    estudiante: dealDeStudent(ABONO_DEL_HECHO),
    desde: DE_LA_DEFINICION("abonos"),
    acceso: accesoDeDeal(ABONO_DEL_HECHO, CARTERA),
  },
  {
    nombre: "agendas",
    equipo: DUENO,
    propia: LLAMADA_PROPIA,
    desde: DE_LA_DEFINICION("agendas", true),
    acceso: accesoDeLlamada(LLAMADA_DEL_HECHO, { tablero: true, sueltas: true }),
  },
  {
    nombre: "citas",
    equipo: DUENO,
    propia: LLAMADA_PROPIA,
    desde: DE_LA_DEFINICION("citas", true),
    acceso: accesoDeLlamada(LLAMADA_DEL_HECHO, { tablero: true, sueltas: true }),
  },
];

function vistaDeHecho(vista: VistaDeHecho, esquemaDestino: string): string {
  const columnas = Object.keys(CATALOGO_DE_VISTAS[vista.nombre].columnas).map((columna) => {
    const valor = vista.expresiones?.[columna] ?? `d.${columna}`;
    const audiencia = vista.cartera?.includes(columna) ? "cartera" : vista.equipo?.includes(columna) ? "equipo" : null;
    return audiencia
      ? `CASE WHEN ${condicionDeAudiencia(audiencia, vista.propia ?? null, vista.estudiante ?? null)} THEN ${valor} END AS ${columna}`
      : `${valor} AS ${columna}`;
  });
  const programa = vista.nombre === "programas" ? "p.id" : "d.programa_id";
  return [
    `CREATE OR REPLACE VIEW ${esquemaDestino}.${vista.nombre} WITH (security_barrier = true) AS`,
    `SELECT ${columnas.join(", ")}`,
    vista.desde,
    `JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = ${programa}`,
    ...(vista.acceso ? [`WHERE ${vista.acceso.filtro}`] : []),
  ].join("\n") + ";";
}

/** Un CREATE OR REPLACE VIEW por hecho, en `esquemaDestino` (el test los crea en otro esquema para compararlos). */
export function sqlDeLasVistasDeHechos(esquemaDestino = "mcp_lectura"): string[] {
  return VISTAS.map((vista) => vistaDeHecho(vista, esquemaDestino));
}

/** Las vistas de las que quien lee puede ver alguna fila, con el mismo acceso que las filtra (como `tablasQueLee`). */
export function vistasQueLee(quien: CapacidadesDeLectura): VistaDeLectura[] {
  const leidas = new Set(VISTAS.filter((vista) => !vista.acceso || leeAlguna(vista.acceso.lectores, quien)).map((vista) => vista.nombre));
  return VISTAS_DE_LECTURA.filter((vista) => leidas.has(vista));
}
