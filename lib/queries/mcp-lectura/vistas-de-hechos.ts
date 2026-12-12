import type { VistaDeLectura } from "./catalogo";
import { condicionDeAudiencia, filtroDeDeal, filtroDeLlamada, llamadaPropia, type DealDeLaFila, type LlamadaDeLaFila } from "./tablas";

/**
 * Las nueve vistas de hechos de `mcp_lectura` (ADR 0135): la definición de `crm_definicion` con el alcance de quien lee.
 * Su filtro sale de las mismas funciones que las vistas por tabla (`tablas.ts`), así que un hecho y su tabla nunca
 * discrepan en qué filas ve un rol; `tests/mcp-lectura-tablas.test.ts` compara la base con lo que genera este módulo.
 */

interface VistaDeHecho {
  nombre: VistaDeLectura;
  /** Columnas en orden; las de `equipo` llegan nulas a quien no ve al equipo comercial, salvo en sus filas (`propia`). */
  columnas: readonly string[];
  equipo?: readonly string[];
  propia?: string;
  desde: string;
  filtro: string | null;
}

const DEAL_DEL_HECHO: DealDeLaFila = { dueno: "d.dueno", vigente: "TRUE", etapa: "d.etapa::text" };
const LLAMADA_DEL_HECHO: LlamadaDeLaFila = { dueno: "d.dueno", closer: "c.closer_user_id", conDeal: "d.id_del_deal IS NOT NULL", llamada: "c" };
const DE_LA_DEFINICION = (hecho: string, conLlamada = false) =>
  `FROM crm_definicion.${hecho} d${conLlamada ? "\nJOIN public.calls c ON c.id = d.id_de_la_llamada" : ""}`;
const CARTERA = { tablero: true, estudiantes: true };
const DUENO = ["dueno", "dueno_nombre"];
const DEAL_PROPIO = `${DEAL_DEL_HECHO.dueno} = al.persona`;
const LLAMADA_PROPIA = llamadaPropia(LLAMADA_DEL_HECHO);

const VISTAS: readonly VistaDeHecho[] = [
  { nombre: "programas", columnas: ["p.id AS programa_id", "p.slug AS programa", "p.nombre"], desde: "FROM public.programs p", filtro: null },
  {
    nombre: "envios",
    columnas: ["id_del_envio", "programa_id", "programa", "dia", "semana", "mes", "area", "canal", "cuenta", "tipo", "campana", "fuente_id",
      "utm_source", "utm_medium", "utm_content", "utm_term", "categoria", "id_del_lead", "correo", "nombre", "es_primer_envio_del_correo"],
    desde: DE_LA_DEFINICION("envios"),
    filtro: "al.personas",
  },
  {
    nombre: "leads",
    columnas: ["id_del_lead", "programa_id", "programa", "correo", "nombre", "telefono", "entrada", "cuenta_como_lead",
      "dia_primera_aplicacion", "dia_de_entrada", "num_aplicaciones", "calificacion", "puntaje", "lead_quality", "lead_value", "traido_por"],
    equipo: ["traido_por"],
    desde: DE_LA_DEFINICION("leads"),
    filtro: "al.personas",
  },
  {
    nombre: "gasto",
    columnas: ["id_del_gasto", "programa_id", "programa", "dia", "semana", "mes", "moneda", "monto", "objeto_de_pauta", "cuenta_meta",
      "id_meta", "objeto_nombre", "nivel", "impresiones", "alcance", "clics_enlace", "vistas_landing", "registros_meta", "agendas_meta"],
    desde: DE_LA_DEFINICION("gasto"),
    filtro: "al.pauta",
  },
  {
    nombre: "deals",
    columnas: ["id_del_deal", "id_del_lead", "programa_id", "programa", "etapa", "pendiente", "etapa_vendida", "cortesia", "dia_de_creacion",
      "dueno", "dueno_nombre", "cohorte_id", "cohorte", "valor_vendido_usd", "fecha_limite_pago", "correo", "nombre", "telefono"],
    equipo: DUENO,
    propia: DEAL_PROPIO,
    desde: DE_LA_DEFINICION("deals"),
    filtro: filtroDeDeal(DEAL_DEL_HECHO, CARTERA),
  },
  {
    nombre: "ventas",
    columnas: ["id_del_deal", "id_del_lead", "programa_id", "programa", "dia", "semana", "mes", "area", "canal", "cuenta", "dueno",
      "dueno_nombre", "cohorte_id", "cohorte", "etapa", "valor_vendido_usd", "dia_de_venta", "dia_de_etapa", "correo", "nombre"],
    equipo: DUENO,
    propia: DEAL_PROPIO,
    desde: DE_LA_DEFINICION("ventas"),
    filtro: filtroDeDeal(DEAL_DEL_HECHO, CARTERA),
  },
  {
    nombre: "abonos",
    columnas: ["id_del_abono", "id_del_deal", "programa_id", "programa", "dia", "semana", "mes", "moneda", "monto", "plataforma",
      "registrado_por", "registrado_por_nombre", "dueno", "dueno_nombre", "cohorte_id", "cohorte", "etapa_del_deal", "deal_vigente",
      "correo", "nombre"],
    equipo: ["registrado_por", "registrado_por_nombre", ...DUENO],
    propia: DEAL_PROPIO,
    desde: DE_LA_DEFINICION("abonos"),
    filtro: filtroDeDeal({ dueno: "d.dueno", vigente: "d.deal_vigente", etapa: "d.etapa_del_deal::text" }, CARTERA),
  },
  {
    nombre: "agendas",
    columnas: ["id_de_la_llamada", "id_del_deal", "programa_id", "programa", "dia", "semana", "mes", "hora", "hora_minuto", "area", "canal",
      "cuenta", "utm_source", "utm_medium", "categoria", "tiene_envio", "universo_paid", "dueno", "dueno_nombre", "cohorte_id", "cohorte",
      "etapa", "resultado", "correo", "nombre"],
    equipo: DUENO,
    propia: LLAMADA_PROPIA,
    desde: DE_LA_DEFINICION("agendas", true),
    filtro: filtroDeLlamada(LLAMADA_DEL_HECHO, { tablero: true, sueltas: true }),
  },
  {
    nombre: "citas",
    columnas: ["id_de_la_llamada", "id_del_deal", "programa_id", "programa", "dia", "semana", "mes", "area", "canal", "cuenta",
      "universo_paid", "dueno", "dueno_nombre", "cohorte_id", "cohorte", "etapa", "resultado", "ocurrio", "correo", "nombre",
      "confirmacion", "confirmada_antes_de_la_hora", "cuenta_en_citas", "tipo"],
    equipo: DUENO,
    propia: LLAMADA_PROPIA,
    desde: DE_LA_DEFINICION("citas", true),
    filtro: filtroDeLlamada(LLAMADA_DEL_HECHO, { tablero: true, sueltas: true }),
  },
];

const NOMBRE_SUELTO = /^[a-z_]+$/;

function vistaDeHecho(vista: VistaDeHecho, esquemaDestino: string): string {
  // Solo un nombre suelto es una columna de la definición (`d.`); lo que ya trae su tabla o su alias va tal cual.
  const columnas = vista.columnas.map((columna) => {
    if (!NOMBRE_SUELTO.test(columna)) return columna;
    return vista.equipo?.includes(columna)
      ? `CASE WHEN ${condicionDeAudiencia("equipo", vista.propia ?? null)} THEN d.${columna} END AS ${columna}`
      : `d.${columna}`;
  });
  const programa = vista.nombre === "programas" ? "p.id" : "d.programa_id";
  return [
    `CREATE OR REPLACE VIEW ${esquemaDestino}.${vista.nombre} WITH (security_barrier = true) AS`,
    `SELECT ${columnas.join(", ")}`,
    vista.desde,
    `JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = ${programa}`,
    ...(vista.filtro ? [`WHERE ${vista.filtro}`] : []),
  ].join("\n") + ";";
}

/** Un CREATE OR REPLACE VIEW por hecho, en `esquemaDestino` (el test los crea en otro esquema para compararlos). */
export function sqlDeLasVistasDeHechos(esquemaDestino = "mcp_lectura"): string[] {
  return VISTAS.map((vista) => vistaDeHecho(vista, esquemaDestino));
}
