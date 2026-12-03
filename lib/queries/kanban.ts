import { and, asc, between, desc, eq, gte, inArray, isNull, lt, max, notInArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import {
  cohorts,
  calls,
  dealActividades,
  dealEtapaHistorial,
  dealLineas,
  deals,
  leadContactos,
  leads,
  motivos,
  skus,
  submissions,
  users,
} from "@/lib/db/schema";
import { preciosDeReferenciaDeCiclos } from "@/lib/cohortes/precio-de-referencia";
import type { Db } from "@/lib/db/tipos";
import {
  COLUMNAS_DE_VISTA,
  ETAPAS_VENDIDAS,
  VISTA_PREDETERMINADA,
  VISTAS_DEL_TABLERO,
  type ColumnaDelTablero,
  type EtapaDeal,
  type PendienteDeal,
  type VistaDelTablero,
} from "@/lib/deals/etapas";
import { carteraVencida } from "@/lib/queries/cartera";
import { cohorteActiva } from "@/lib/queries/cohortes";
import { saldosDeDeals, saldosDeLineas } from "@/lib/queries/saldo";
import { leadsQueCasan } from "@/lib/queries/busqueda-de-leads";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { hoyEnBogota } from "@/lib/format";
import { conNombresVigentes } from "@/lib/filtros-alias";
import { disponibilidadParaMarcarAtendida } from "@/lib/queries/disponibilidad-de-llamada";
import { diaDeCalendario } from "@/lib/dias-habiles";
import { filtroDeFechaDeLaUrl, type FiltroDeFecha } from "@/lib/periodo";
import { atajosDePeriodo, type AtajoDePeriodo } from "@/lib/periodo";
import { cerradosEn, fechaAnclaCall, fechaAnclaDealCreado } from "@/lib/queries/metricas-filtros";
import { ultimaActividadPorDeal, ultimaActividadSql } from "@/lib/queries/ultima-actividad";
import { casaSinTildes } from "@/lib/busqueda-sin-tildes";
import { dealsConAbonoSinComprobante } from "@/lib/deals/abono-sin-comprobante";
import type { AlcanceDeals } from "@/lib/auth/alcance-deals";
import { linkEnviadoSinCita } from "@/lib/deals/handoff";
import { esContactoRegistrado, hechosDeLlamadas } from "@/lib/deals/mover-etapa";
import { propiedadesQueLeFaltan } from "@/lib/deals/requisitos";
import { proximoContactoVencido } from "@/lib/deals/proximo-contacto";
import { redondearUsd } from "@/lib/dinero";
import { plataformasDelPrograma } from "@/lib/catalogo/plataformas";
import { nombreDelSku, opcionesDeSkuYCiclo } from "@/lib/queries/opciones-de-sku";

/**
 * Los deals de un programa agrupados por etapa, para el Kanban (ticket 069).
 *
 * - **El programa es frontera** (ADR 0043): la funcion recibe UN programId y jamas
 *   cruza a otro. No admite "todos los programas": un tablero es de un programa.
 * - **Solo deals vigentes** (`vigente(deals)`, ADR 0026/0038): un deal anulado no
 *   aparece en NINGUNA columna. Los cerrados (Completo, Cierre Perdido) SI aparecen,
 *   en su columna: el tablero muestra el estado completo, no solo lo abierto.
 * - **El saldo sale de `saldosDeDeals`** (ADR 0024), nunca se recalcula aqui.
 * - **La cartera vencida sale de `carteraVencida`** (ADR 0053): el mismo predicado que
 *   la lista de cartera, no una copia.
 * - **Nada de subconsultas correlacionadas** dentro de una plantilla `sql` (AGENTS.md):
 *   se agrupa cada cosa aparte y se une en memoria, que a esta escala (~2 programas,
 *   miles de filas) es gratis y se lee correcto.
 * - **Ninguna fecha se interpola en una plantilla `sql`**: se comparan `YYYY-MM-DD`
 *   como texto (fechas de negocio de Bogota) contra `hoyEnBogota()`.
 *
 * Las columnas de la vista salen SIEMPRE, en el orden del recorrido (`COLUMNAS_DE_VISTA`), aunque
 * esten vacias: un tablero con una columna que desaparece porque no tiene tarjetas confunde.
 * Cada deal cae en la columna de su etapa. Sus pendientes se muestran como tags (ADR 0142).
 */

/** Los avisos de una tarjeta. Cada uno se pinta con su `<Badge variant>` en la UI. */
export interface AvisosDeTarjeta {
  /** Propiedades acumuladas que exige la etapa actual (rojo). */
  faltanALaEtapa: number;
  /** Compromiso Verbal con fecha limite de pago ya pasada (rojo). */
  compromisoVencido: boolean;
  /** Deal en cartera vencida: Abonado, saldo > 0, fecha limite pasada (rojo). */
  carteraVencida: boolean;
  /** Seguimiento con fecha de seguimiento ya pasada. */
  seguimientoVencido: boolean;
  /** El lead tiene un contacto sin confirmar: "unido por telefono" (ADR 0035 punto 4). */
  leadUnidoPorTelefono: boolean;
  /** Hay plata vigente sin soporte: no bloquea la venta, pero exige atención. */
  abonoSinComprobante: boolean;
  /** El setter marcó el link y llegó el siguiente hábil sin cita. */
  linkSinCita: boolean;
}

export interface TarjetaDeal {
  dealId: string;
  leadId: string;
  envios: number;
  nombreLead: string | null;
  emailLead: string;
  etapa: EtapaDeal;
  pendiente: PendienteDeal | null;
  tieneCitaVigente: boolean;
  cohorteDestinoTexto: string | null;
  ownerUserId: string | null;
  ownerNombre: string | null;
  /** Solo la ve el dueño en su alcance personal; para equipo siempre es false. */
  esNuevo: boolean;
  /** El saldo tal como lo da `saldosDeDeals`: `null` sin total vendido. */
  saldo: number | null;
  moneda: string | null;
  cohortId: string | null;
  /** Todos los ciclos de sus líneas vigentes; el deal pertenece a cada uno. */
  ciclosIds: string[];
  /** UTM del LEAD, para el filtro por canal (source + medium). */
  utmSource: string | null;
  utmMedium: string | null;
  leadQuality: string | null;
  leadValue: string | null;
  /** Dias que el deal lleva en su etapa actual (dia de Bogota). */
  diasEnEtapa: number;
  creadoEn: Date;
  ultimaActividadEn: Date;
  potencialUsd: number;
  confirmadoUsd: number;
  llamada: {
    id: string;
    fecha: Date | null;
    closerNombre: string | null;
    notas: string | null;
    linkCalendly: string | null;
    origen: string;
    puedeMarcarAtendida: boolean;
    mensajeNoPuedeMarcarAtendida: string | null;
  } | null;
  avisos: AvisosDeTarjeta;
}

/** Lo confirmado de una columna: solo existe en las etapas donde se abona; en el resto, `null`. */
function confirmadoDeColumna(clave: ColumnaDelTablero, tarjetas: readonly TarjetaDeal[]): number | null {
  if (!(ETAPAS_VENDIDAS as readonly ColumnaDelTablero[]).includes(clave)) return null;
  return redondearUsd(tarjetas.reduce((total, tarjeta) => total + tarjeta.confirmadoUsd, 0));
}

/** Una columna del tablero: la etapa y sus tarjetas. */
export interface ColumnaKanban {
  clave: ColumnaDelTablero;
  tarjetas: TarjetaDeal[];
  potencialUsd: number;
  /** Solo en las etapas donde se abona (Pago Parcial y Pagado Completo); en el resto, `null`: no aplica. */
  confirmadoUsd: number | null;
}

export interface TableroKanban {
  columnas: ColumnaKanban[];
  /** El total de tarjetas visibles tras aplicar los filtros, en las columnas de la vista. */
  total: number;
  /**
   * Los deals con el pendiente Próxima Cohorte (ADR 0104): no van a ninguna columna, pero el
   * tablero los devuelve aparte, sin el filtro de cohorte, para el contador y para Mi espacio.
   */
  enProximaCohorte: TarjetaDeal[];
}

/** Una asignación sigue nueva solo dentro del alcance personal de su dueño. */
export function esNuevoPara(
  alcance: AlcanceDeals,
  fila: { ownerUserId: string | null; ownerNovedadEn: Date | null },
): boolean {
  return alcance.tipo === "dueno" &&
    fila.ownerUserId === alcance.userId &&
    fila.ownerNovedadEn != null;
}

export const CAMPOS_DE_ORDEN_KANBAN = ["actividad", "creado", "nombre", "agenda"] as const;

export interface OrdenKanban {
  campo: (typeof CAMPOS_DE_ORDEN_KANBAN)[number];
  sentido: "desc" | "asc";
}

/** Los filtros del tablero salen de la URL, nunca de la sesion (ADR 0023). */
export interface FiltrosKanban {
  /** Texto de búsqueda de la lista; menos de dos caracteres no filtran. */
  q?: string;
  /** Dueno del deal (`owner_user_id`). */
  ownerUserId?: string | null;
  /** Cohorte de origen del deal (`cohort_id`). */
  cohorteId?: string | null;
  sku?: string;
  nombreSku?: string;
  /** Canal del envio de origen del deal: `utm_source|utm_medium` (par exacto, ADR 0060). */
  canal?: string | null;
  /** Antiguedad minima en la etapa, en dias. */
  antiguedadMinima?: number | null;
  leadQuality?: string | null;
  leadValue?: string | null;
  /** Pendiente visible como tag, o ausencia de pendiente. */
  tag?: TagDeDeal | null;
  /** Fecha de creacion, de ultima actividad o de cierre en el periodo A del selector (ticket 141). */
  fecha?: FiltroDeFecha<CampoDeFechaDeDeal> | null;
  /** Que columnas salen (ADR 0103). No filtra tarjetas ni cambia la cifra de una columna. */
  vista?: VistaDelTablero;
  orden: OrdenKanban;
}

type FiltrosDeEntradaKanban = Omit<FiltrosKanban, "orden"> & { orden?: OrdenKanban };

const ordenSchema = z.object({
  campo: z.enum(CAMPOS_DE_ORDEN_KANBAN),
  sentido: z.enum(["desc", "asc"]),
});
const ORDEN_PREDETERMINADO = { campo: "actividad", sentido: "desc" } as const;

const vistaSchema = z.enum(VISTAS_DEL_TABLERO);
export const TAGS_DE_DEAL = ["por_reagendar", "seguimiento", "sin"] as const;
export type TagDeDeal = (typeof TAGS_DE_DEAL)[number];
const tagSchema = z.enum(TAGS_DE_DEAL);

/**
 * La vista del tablero (ADR 0103): la de la URL; sin ella, la ultima que uso la persona
 * (`recordada`, de su cookie); y si ninguna es valida, "todo". Un valor raro nunca revienta.
 */
export function vistaDelTablero(
  busqueda: Record<string, string | string[] | undefined>,
  recordada: string | null = null,
): VistaDelTablero {
  const deLaUrl = vistaSchema.safeParse(busqueda.vista);
  if (deLaUrl.success) return deLaUrl.data;
  if (busqueda.vista !== undefined) return VISTA_PREDETERMINADA;
  const deLaCookie = vistaSchema.safeParse(recordada);
  return deLaCookie.success ? deLaCookie.data : VISTA_PREDETERMINADA;
}

/** Sobre que fecha filtra la lista de deals (ticket 141), como en HubSpot. */
export const CAMPOS_DE_FECHA_DE_DEAL = ["creado", "actividad", "cierre", "llamada", "seguimiento"] as const;
export type CampoDeFechaDeDeal = (typeof CAMPOS_DE_FECHA_DE_DEAL)[number];

const fechaBogota = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Usa una fecha AAAA-MM-DD de Bogotá.");
const PERIODOS_DE_FILTRO_KANBAN = [...Object.keys(atajosDePeriodo) as AtajoDePeriodo[], "custom"] as const;

/** Los parámetros que acepta la pantalla Deals, compartidos con `tablero_de_deals`. */
export const camposDeFiltrosKanban = {
  q: z.string().max(300).optional(),
  closer: z.string().max(300).optional(),
  cohorte: z.string().max(300).optional(),
  sku: z.string().max(300).optional(),
  nombre_sku: z.string().max(300).optional(),
  canal: z.string().max(300).optional(),
  calidad: z.string().max(300).optional(),
  valor: z.string().max(300).optional(),
  tag: tagSchema.optional(),
  antiguedad: z.number().int().min(1).optional(),
  orden: z.enum(CAMPOS_DE_ORDEN_KANBAN).optional(),
  sentido: z.enum(["asc", "desc"]).optional(),
  fecha: z.enum(CAMPOS_DE_FECHA_DE_DEAL).optional(),
  periodo: z.enum(PERIODOS_DE_FILTRO_KANBAN).optional(),
  a_desde: fechaBogota.optional(),
  a_hasta: fechaBogota.optional(),
  vista: vistaSchema.optional(),
};

const MS_POR_DIA = 24 * 60 * 60 * 1000;

/** Dias de calendario entre dos instantes, medidos por su dia de Bogota. */
function diasDesde(instante: Date, hoy: string): number {
  const diaEntrada = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(instante);
  return Math.max(0, Math.round((Date.parse(`${hoy}T00:00:00Z`) - Date.parse(`${diaEntrada}T00:00:00Z`)) / MS_POR_DIA));
}

/** El par canal de un lead, o `null` si le falta alguna mitad. */
export function canalDeLead(utmSource: string | null, utmMedium: string | null): string | null {
  if (!utmSource || !utmMedium) return null;
  return `${utmSource}|${utmMedium}`;
}

/** Gemela SQL de `canalDeLead`. */
export function canalDeLeadSql(): ReturnType<typeof sql<string | null>> {
  return sql<string | null>`case when ${submissions.utmSource} is null or ${submissions.utmMedium} is null then null else ${submissions.utmSource} || '|' || ${submissions.utmMedium} end`;
}

type RangosDelTablero = ReturnType<typeof rangosDeFecha>;

function condicionDeNombreSku(db: Db, programId: string, nombreSku: string) {
  const conNombre = db.select({ dealId: dealLineas.dealId })
    .from(dealLineas)
    .innerJoin(skus, and(eq(skus.id, dealLineas.skuId), eq(skus.programId, dealLineas.programId)))
    .where(and(
      eq(dealLineas.programId, programId),
      vigente(dealLineas),
      eq(nombreDelSku.slug, nombreSku),
    ));
  return inArray(deals.id, conNombre);
}

function condicionDeCohorte(db: Db, programId: string, cohortId: string) {
  const conCiclo = db.select({ dealId: dealLineas.dealId })
    .from(dealLineas)
    .innerJoin(skus, and(eq(skus.id, dealLineas.skuId), eq(skus.programId, dealLineas.programId)))
    .where(and(
      eq(dealLineas.programId, programId),
      vigente(dealLineas),
      eq(skus.cohortId, cohortId),
    ));
  return or(eq(deals.cohortId, cohortId), inArray(deals.id, conCiclo));
}

/** El WHERE común de la pantalla y de la página operativa. */
function condicionesBaseDelTablero(
  db: Db,
  programId: string,
  alcance: AlcanceDeals,
  rangos: RangosDelTablero,
  filtros: FiltrosDeEntradaKanban,
  previos: { cerrados: string[] | null; conLlamadaEnRango: string[] | null },
  soloDeals?: readonly string[],
) {
  const sku = filtros.sku;
  const conLineaVigente = sku ? db.select({ dealId: dealLineas.dealId })
    .from(dealLineas)
    .where(and(
      eq(dealLineas.programId, programId),
      vigente(dealLineas),
      sku === "sin" ? undefined : z.guid().safeParse(sku).success ? eq(dealLineas.skuId, sku) : sql`false`,
    )) : undefined;
  return and(
    eq(deals.programId, programId),
    conLineaVigente
      ? (sku === "sin" ? notInArray(deals.id, conLineaVigente) : inArray(deals.id, conLineaVigente))
      : undefined,
    filtros.nombreSku ? condicionDeNombreSku(db, programId, filtros.nombreSku) : undefined,
    soloDeals ? (soloDeals.length > 0 ? inArray(deals.id, [...soloDeals]) : sql`false`) : undefined,
    alcance.tipo === "dueno" ? eq(deals.ownerUserId, alcance.userId) : undefined,
    rangos.creado ? between(fechaAnclaDealCreado(), rangos.creado.desde, rangos.creado.hasta) : undefined,
    previos.cerrados ? (previos.cerrados.length > 0 ? inArray(deals.id, previos.cerrados) : sql`false`) : undefined,
    previos.conLlamadaEnRango
      ? (previos.conLlamadaEnRango.length > 0 ? inArray(deals.id, previos.conLlamadaEnRango) : sql`false`)
      : undefined,
  );
}

/**
 * El universo mínimo del contador de Mi espacio: la misma frontera del tablero
 * predeterminado, sin construir tarjetas ni leer sus relaciones.
 */
export function dealsDelUniversoDelTablero(
  db: Db,
  programId: string,
  alcance: AlcanceDeals,
) {
  return db
    .select({
      dealId: deals.id,
      pendiente: deals.pendiente,
      fechaSeguimiento: deals.fechaSeguimiento,
      ownerUserId: deals.ownerUserId,
      ownerNovedadEn: deals.ownerNovedadEn,
    })
    .from(deals)
    .where(and(
      condicionesBaseDelTablero(
        db,
        programId,
        alcance,
        rangosDeFecha({}),
        {},
        { cerrados: null, conLlamadaEnRango: null },
        undefined,
      ),
      vigente(deals),
      or(
        inArray(deals.etapa, COLUMNAS_DE_VISTA[VISTA_PREDETERMINADA]),
        eq(deals.pendiente, "proxima_cohorte"),
      ),
    ));
}

/**
 * Los filtros del tablero leidos de los parametros de la URL (ADR 0023: nunca de la
 * sesion). Un parametro ausente o vacio no filtra. `antiguedad` solo cuenta si es un
 * entero >= 1; cualquier otra cosa se ignora en vez de reventar la pantalla.
 *
 * Es puro para poder probarlo: recibe un objeto de strings y devuelve `FiltrosKanban`.
 */
export function parsearFiltros(
  busquedaCruda: Record<string, string | string[] | undefined>,
  hoy: string = hoyEnBogota(),
): FiltrosKanban {
  // Los enlaces viejos (`owner`, `leadQuality`, `leadValue`) siguen funcionando (ticket 360).
  const busqueda = conNombresVigentes(busquedaCruda);
  const fecha = filtroDeFechaDeLaUrl(busqueda, CAMPOS_DE_FECHA_DE_DEAL, hoy);
  const texto = (v: string | string[] | undefined): string | undefined =>
    typeof v === "string" && v !== "" ? v : undefined;
  const antiguedadCruda = texto(busqueda.antiguedad);
  const antiguedad = antiguedadCruda != null && /^\d+$/.test(antiguedadCruda) ? Number(antiguedadCruda) : null;
  const orden = ordenSchema.safeParse({ campo: texto(busqueda.orden), sentido: texto(busqueda.sentido) });
  const tag = tagSchema.safeParse(texto(busqueda.tag));
  const cohorte = texto(busqueda.cohorte);
  return {
    q: texto(busqueda.q),
    ownerUserId: texto(busqueda.closer) ?? null,
    cohorteId: cohorte === "todas" ? null : cohorte ?? null,
    sku: texto(busqueda.sku),
    nombreSku: texto(busqueda.nombre_sku),
    canal: texto(busqueda.canal) ?? null,
    ...(texto(busqueda.calidad) !== undefined ? { leadQuality: texto(busqueda.calidad) } : {}),
    ...(texto(busqueda.valor) !== undefined ? { leadValue: texto(busqueda.valor) } : {}),
    ...(tag.success ? { tag: tag.data } : {}),
    antiguedadMinima: antiguedad != null && antiguedad >= 1 ? antiguedad : null,
    orden: orden.success ? orden.data : ORDEN_PREDETERMINADO,
    ...(fecha ? { fecha } : {}),
  };
}

export async function tableroKanban(
  db: Db,
  programId: string,
  alcance: AlcanceDeals,
  filtros: FiltrosDeEntradaKanban = {},
  hoy: string = hoyEnBogota(),
  ahora: Date = new Date(),
  opcionesInternas: { soloDeals?: readonly string[] } = {},
): Promise<TableroKanban> {
  // Un deal + su lead + su dueno, en una sola lectura de la tabla `deals`
  // con joins (sin subconsultas correlacionadas: son joins directos, no plantillas).
  const rangos = rangosDeFecha(filtros);
  const { actividad, cierre, llamada, seguimiento } = rangos;
  // Los filtros previos no dependen entre si: una sola ida a la base, no una por filtro.
  const [cerrados, conLlamadaEnRango] = await Promise.all([
    cierre ? cerradosEn(db, programId, cierre) : null,
    llamada ? llamadasEn(db, programId, llamada) : null,
  ]);
  // La cartera vencida y la busqueda de texto solo dependen del programa: corren a la vez que la lectura
  // de los deals (la latencia a la base, no el SQL, es lo que cuesta; el SQL tarda milisegundos).
  const carteraPendiente = carteraVencida(db, programId, hoy);
  carteraPendiente.catch(() => {}); // si el tablero sale antes de esperarla, que no quede un rechazo sin atender
  const leadsCasanPendiente = leadsQueCasan(db, programId, filtros.q ?? "");
  const filasPendientes = db
    .select({
      dealId: deals.id,
      cortesia: deals.cortesia,
      leadId: deals.leadId,
      etapa: deals.etapa,
      pendiente: deals.pendiente,
      cohorteDestinoTexto: deals.cohorteDestinoTexto,
      ownerUserId: deals.ownerUserId,
      ownerNovedadEn: deals.ownerNovedadEn,
      fechaLimitePago: deals.fechaLimitePago,
      fechaSeguimiento: deals.fechaSeguimiento,
      cohortId: deals.cohortId,
      valorVendidoUsd: deals.valorVendidoUsd,
      motivoId: deals.motivoId,
      createdAt: deals.createdAt,
      handoffEn: deals.handoffEn,
      nombreLead: leads.nombre,
      emailLead: leads.emailNormalizado,
      envios: leads.numAplicaciones,
      // El origen es del envio que abrio el deal (ADR 0060), nunca un resumen del lead.
      utmSource: submissions.utmSource,
      utmMedium: submissions.utmMedium,
        leadQuality: leads.leadQuality,
        leadValue: leads.leadValue,
      ownerNombre: users.nombre,
    })
    .from(deals)
    .innerJoin(leads, eq(leads.id, deals.leadId))
    .leftJoin(submissions, eq(submissions.id, deals.submissionOrigenId))
    .leftJoin(users, eq(users.id, deals.ownerUserId))
    .where(and(
      condicionesBaseDelTablero(db, programId, alcance, rangos, filtros, { cerrados, conLlamadaEnRango }, opcionesInternas.soloDeals),
      vigente(deals),
    ));
  const [filasLeidas, leadsCasan] = await Promise.all([filasPendientes, leadsCasanPendiente]);
  let filas = filasLeidas;
  if (leadsCasan !== null) filas = filas.filter((fila) => leadsCasan.has(fila.leadId));

  const columnasDeLaVista = COLUMNAS_DE_VISTA[filtros.vista ?? VISTA_PREDETERMINADA];
  const columnasVacias = (): ColumnaKanban[] =>
    columnasDeLaVista.map((clave) => ({ clave, tarjetas: [], potencialUsd: 0, confirmadoUsd: confirmadoDeColumna(clave, []) }));
  const orden = filtros.orden ?? ORDEN_PREDETERMINADO;
  const necesitaActividad = actividad != null || orden.campo === "actividad";
  // La ultima actividad sale de la funcion que decide "estancado" en el Inbox, no de una copia.
  // Solo lo que ya ocurrio: una cita agendada para el martes no es actividad de hoy.
  // Si filtra, hay que tenerla ANTES de lo demas (el filtro cambia que deals quedan); si solo
  // ordena, corre junto con el resto.
  let actividadPendiente: Promise<Map<string, Date>> | null = null;
  if (necesitaActividad && filas.length > 0) {
    actividadPendiente = ultimaActividadPorDeal(db, filas.map((f) => f.dealId), filas, ahora);
    actividadPendiente.catch(() => {}); // idem: si el tablero sale vacio antes de esperarla
  }
  let ultimaActividad = new Map<string, Date>();
  if (actividad && actividadPendiente) {
    ultimaActividad = await actividadPendiente;
    actividadPendiente = null;
  }
  if (actividad) {
    filas = filas.filter((f) => {
      const dia = diaDeCalendario(ultimaActividad.get(f.dealId) ?? f.createdAt);
      return dia >= actividad.desde && dia <= actividad.hasta;
    });
  }
  if (seguimiento) {
    // Proximo contacto: deals.fecha_seguimiento (ya seleccionada) por su dia de Bogota.
    filas = filas.filter((f) => {
      if (!f.fechaSeguimiento) return false;
      const dia = diaDeCalendario(f.fechaSeguimiento);
      return dia >= seguimiento.desde && dia <= seguimiento.hasta;
    });
  }
  if (filas.length === 0) return { columnas: columnasVacias(), total: 0, enProximaCohorte: [] };

  const dealIds = filas.map((f) => f.dealId);
  const leadIds = [...new Set(filas.map((f) => f.leadId))];

  // Todo lo que sigue depende solo de los deals elegidos: se pide junto, no uno tras otro.
  // El saldo y la cartera salen de sus modulos (ADR 0024, 0053), nunca se recalculan.
  // - entradas: la entrada a la etapa actual, para "dias en etapa" (se agrupa aparte).
  // - sinConfirmar: contactos sin confirmar por lead, "unido por telefono" (ADR 0035 punto 4).
  const [saldos, saldosPorLinea, ciclosDeLineas, cartera, entradas, sinConfirmar, sinComprobante, llamadas, actividades, actividadOrdenando] =
    await Promise.all([
      saldosDeDeals(db, dealIds),
      saldosDeLineas(db, dealIds),
      db.select({ dealId: dealLineas.dealId, cohortId: skus.cohortId })
        .from(dealLineas)
        .innerJoin(skus, and(eq(skus.id, dealLineas.skuId), eq(skus.programId, dealLineas.programId)))
        .where(and(inArray(dealLineas.dealId, dealIds), vigente(dealLineas))),
      carteraPendiente,
      entradasAEtapaActual(db, filas),
      leadsConContactoSinConfirmar(db, leadIds),
      dealsConAbonoSinComprobante(db, dealIds),
      db
        .select({
          id: calls.id,
          dealId: calls.dealId,
          resultado: calls.resultado,
          fechaAgenda: calls.fechaAgenda,
          closerNombre: users.nombre,
          notas: calls.notas,
          linkCalendly: calls.linkCalendly,
          origen: calls.origen,
          createdAt: calls.createdAt,
        })
        .from(calls)
        .leftJoin(users, eq(users.id, calls.closerUserId))
        .where(and(inArray(calls.dealId, dealIds), vigente(calls)))
        .orderBy(desc(calls.createdAt)),
      db
        .select({ dealId: dealActividades.dealId, tipo: dealActividades.tipo, canal: dealActividades.canal })
        .from(dealActividades)
        .where(and(inArray(dealActividades.dealId, dealIds), vigente(dealActividades))),
      actividadPendiente,
    ]);
  if (actividadOrdenando) ultimaActividad = actividadOrdenando;
  const enCartera = new Set(cartera.vencidos.map((v) => v.dealId));
  const conCitaVigente = new Set(llamadas.flatMap((c) => c.dealId && c.resultado === "agendada" ? [c.dealId] : []));
  const llamadasPorDeal = new Map<string, typeof llamadas>();
  for (const llamada of llamadas) {
    if (!llamada.dealId) continue;
    const suyas = llamadasPorDeal.get(llamada.dealId) ?? [];
    suyas.push(llamada);
    llamadasPorDeal.set(llamada.dealId, suyas);
  }
  const contactos = new Set(actividades.filter(esContactoRegistrado).map((a) => a.dealId));
  // Sin líneas, el potencial del deal es el precio de referencia de su ciclo (461, una sola definición).
  const precioDelCiclo = await preciosDeReferenciaDeCiclos(db, filas.flatMap((f) => f.cohortId ? [f.cohortId] : []));
  const valorDeLineasPorDeal = new Map<string, number>();
  for (const linea of saldosPorLinea.values()) {
    valorDeLineasPorDeal.set(linea.dealId, (valorDeLineasPorDeal.get(linea.dealId) ?? 0) + linea.precio);
  }
  const ciclosPorDeal = new Map<string, Set<string>>();
  for (const linea of ciclosDeLineas) {
    const ciclos = ciclosPorDeal.get(linea.dealId) ?? new Set<string>();
    ciclos.add(linea.cohortId);
    ciclosPorDeal.set(linea.dealId, ciclos);
  }

  const tarjetas: TarjetaDeal[] = filas.map((f) => {
    const saldo = saldos.get(f.dealId);
    const entrada = entradas.get(f.dealId) ?? f.createdAt;
    const compromisoVencido =
      f.etapa === "compromiso_verbal" && f.fechaLimitePago != null && f.fechaLimitePago < hoy;
    const seguimientoVencido = proximoContactoVencido(f, hoy);
    const llamadasDelDeal = llamadasPorDeal.get(f.dealId) ?? [];
    const { tieneLlamadaConFecha, llamadaSucedio } = hechosDeLlamadas(llamadasDelDeal);
    const llamadaActiva = llamadasDelDeal
      .filter((llamada) => llamada.resultado === "agendada")
      .sort((a, b) => (b.fechaAgenda?.getTime() ?? Number.NEGATIVE_INFINITY) - (a.fechaAgenda?.getTime() ?? Number.NEGATIVE_INFINITY))[0] ?? null;
    const faltanALaEtapa = propiedadesQueLeFaltan(f.etapa, {
      cortesia: f.cortesia,
      tieneCohorte: f.cohortId != null,
      tieneDueno: f.ownerUserId != null,
      tieneContactoRegistrado: contactos.has(f.dealId),
      tieneLlamadaConFecha,
      llamadaSucedio,
      fechaLimitePago: f.fechaLimitePago,
      valorVendidoUsd: f.valorVendidoUsd == null ? null : Number(f.valorVendidoUsd),
      abonosVigentes: saldo?.abonosVigentes ?? 0,
      saldo: saldo?.saldo ?? null,
      motivoId: f.motivoId,
    }).length;
    return {
      dealId: f.dealId,
      leadId: f.leadId,
      envios: f.envios,
      nombreLead: f.nombreLead,
      emailLead: f.emailLead,
      etapa: f.etapa,
      pendiente: f.pendiente,
      tieneCitaVigente: conCitaVigente.has(f.dealId),
      cohorteDestinoTexto: f.cohorteDestinoTexto,
      ownerUserId: f.ownerUserId,
      ownerNombre: f.ownerNombre,
      esNuevo: esNuevoPara(alcance, f),
      saldo: saldo?.saldo ?? null,
      moneda: saldo?.moneda ?? null,
      cohortId: f.cohortId,
      ciclosIds: [...(ciclosPorDeal.get(f.dealId) ?? [])],
      utmSource: f.utmSource,
      utmMedium: f.utmMedium,
      leadQuality: f.leadQuality,
      leadValue: f.leadValue,
      diasEnEtapa: diasDesde(entrada, hoy),
      creadoEn: f.createdAt,
      ultimaActividadEn: ultimaActividad.get(f.dealId) ?? f.createdAt,
      potencialUsd: redondearUsd(
        valorDeLineasPorDeal.get(f.dealId) ?? ((f.cohortId ? precioDelCiclo.get(f.cohortId) : null) ?? 0),
      ),
      confirmadoUsd: redondearUsd(saldo?.abonado ?? 0),
      llamada: llamadaActiva
        ? {
            id: llamadaActiva.id,
            fecha: llamadaActiva.fechaAgenda,
            closerNombre: llamadaActiva.closerNombre,
            notas: llamadaActiva.notas,
            linkCalendly: llamadaActiva.linkCalendly,
            origen: llamadaActiva.origen,
            ...disponibilidadParaMarcarAtendida(llamadaActiva.fechaAgenda, new Date()),
          }
        : null,
      avisos: {
        faltanALaEtapa,
        compromisoVencido,
        carteraVencida: enCartera.has(f.dealId),
        seguimientoVencido,
        leadUnidoPorTelefono: sinConfirmar.has(f.leadId),
        abonoSinComprobante: sinComprobante.has(f.dealId),
        linkSinCita: linkEnviadoSinCita({
          handoffEn: f.handoffEn,
          tieneCitaVigente: conCitaVigente.has(f.dealId),
          hoy,
        }),
      },
    };
  });

  const filtrosVisibles = alcance.tipo === "dueno" ? { ...filtros, ownerUserId: null } : filtros;
  const enProximaCohorte = tarjetas.filter((t) =>
    t.pendiente === "proxima_cohorte" && pasaFiltros(t, { ...filtrosVisibles, cohorteId: null }),
  );
  const filtradas = tarjetas.filter((t) => t.pendiente !== "proxima_cohorte" && pasaFiltros(t, filtrosVisibles));

  // Cada deal va a UNA columna; las que la vista no muestra simplemente no salen.
  const porColumna = new Map<ColumnaDelTablero, TarjetaDeal[]>();
  for (const clave of columnasDeLaVista) porColumna.set(clave, []);
  for (const t of filtradas) porColumna.get(t.etapa)?.push(t);
  for (const lista of porColumna.values()) lista.sort((a, b) => compararTarjetas(a, b, orden));

  const columnas = columnasDeLaVista.map((clave) => {
    const tarjetas = porColumna.get(clave)!;
    return {
      clave,
      tarjetas,
      potencialUsd: redondearUsd(tarjetas.reduce((total, tarjeta) => total + tarjeta.potencialUsd, 0)),
      confirmadoUsd: confirmadoDeColumna(clave, tarjetas),
    };
  });
  return { columnas, total: columnas.reduce((total, columna) => total + columna.tarjetas.length, 0), enProximaCohorte };
}

export interface PaginaDelTablero {
  ids: string[];
  total: number;
  tablero: TableroKanban;
}

/**
 * Página operativa del Kanban. El armado final vuelve a `tableroKanban` limitado a los ids
 * elegidos para conservar exactamente avisos, saldos y llamadas de la pantalla.
 */
export async function paginaDelTablero(
  db: Db,
  programId: string,
  alcance: AlcanceDeals,
  filtros: FiltrosDeEntradaKanban,
  pagina: { limite: number; offset: number },
  hoy: string = hoyEnBogota(),
  ahora: Date = new Date(),
): Promise<PaginaDelTablero> {
  const rangos = rangosDeFecha(filtros);
  const [cerrados, conLlamadaEnRango] = await Promise.all([
    rangos.cierre ? cerradosEn(db, programId, rangos.cierre) : null,
    rangos.llamada ? llamadasEn(db, programId, rangos.llamada) : null,
  ]);
  const entrada = entradaAEtapaActualSql(db);
  const agenda = fechaLlamadaAgendadaVigenteSql(db);
  const actividad = ultimaActividadSql(db, ahora);
  const canal = canalDeLeadSql();
  const fechaEntrada = sql<Date>`coalesce("entrada_etapa_actual"."fecha", ${deals.createdAt})`.mapWith(deals.createdAt);
  const filtrosVisibles = alcance.tipo === "dueno" ? { ...filtros, ownerUserId: null } : filtros;
  const columnas = COLUMNAS_DE_VISTA[filtros.vista ?? VISTA_PREDETERMINADA];
  const orden = filtros.orden ?? ORDEN_PREDETERMINADO;
  const inicioDeDia = (dia: string) => new Date(`${dia}T00:00:00-05:00`);
  const diaSiguiente = (dia: string) => new Date(inicioDeDia(dia).getTime() + MS_POR_DIA);
  const fechaSiguiente = (dia: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(diaSiguiente(dia));
  const instanteSql = (fecha: Date) => sql<Date>`${fecha.toISOString()}::timestamptz`;
  const limiteAntiguedad = filtrosVisibles.antiguedadMinima == null
    ? undefined
    : new Date(inicioDeDia(hoy).getTime() - (filtrosVisibles.antiguedadMinima - 1) * MS_POR_DIA);
  const q = filtrosVisibles.q?.trim();
  const condiciones = and(
    condicionesBaseDelTablero(db, programId, alcance, rangos, filtros, { cerrados, conLlamadaEnRango }),
    filtrosVisibles.ownerUserId ? eq(deals.ownerUserId, filtrosVisibles.ownerUserId) : undefined,
    filtrosVisibles.cohorteId ? condicionDeCohorte(db, programId, filtrosVisibles.cohorteId) : undefined,
    filtrosVisibles.canal ? eq(canal, filtrosVisibles.canal) : undefined,
    filtrosVisibles.leadQuality ? eq(leads.leadQuality, filtrosVisibles.leadQuality) : undefined,
    filtrosVisibles.leadValue ? eq(leads.leadValue, filtrosVisibles.leadValue) : undefined,
    condicionDeTag(filtrosVisibles.tag),
    limiteAntiguedad ? lt(fechaEntrada, instanteSql(limiteAntiguedad)) : undefined,
    rangos.actividad ? gte(actividad.fecha, instanteSql(inicioDeDia(rangos.actividad.desde))) : undefined,
    rangos.actividad ? lt(actividad.fecha, instanteSql(diaSiguiente(rangos.actividad.hasta))) : undefined,
    rangos.seguimiento ? gte(deals.fechaSeguimiento, rangos.seguimiento.desde) : undefined,
    rangos.seguimiento ? lt(deals.fechaSeguimiento, fechaSiguiente(rangos.seguimiento.hasta)) : undefined,
    q && q.length >= 2 ? or(casaSinTildes(leads.nombre, q), casaSinTildes(leads.emailNormalizado, q)) : undefined,
    sql`${deals.pendiente} is distinct from 'proxima_cohorte'`,
    inArray(deals.etapa, [...columnas]),
  );
  const ordenColumna = sql<number>`case ${sql.join(columnas.map((clave, indice) => sql`when ${deals.etapa} = ${clave} then ${indice}`), sql.raw(" "))} else ${columnas.length} end`;
  const principal = orden.campo === "actividad" ? actividad.fecha
    : orden.campo === "creado" ? deals.createdAt
      : orden.campo === "agenda" ? sql<Date>`"llamada_agendada_vigente"."fecha"`
        : sql<string>`nullif(trim(${leads.nombre}), '')`;
  const ordenPrincipal = orden.sentido === "asc" ? asc(principal) : desc(principal);
  const filas = await db.select({ id: deals.id, total: sql<number>`count(*) over()` })
    .from(deals)
    .innerJoin(leads, eq(leads.id, deals.leadId))
    .leftJoin(submissions, eq(submissions.id, deals.submissionOrigenId))
    .leftJoin(entrada, and(eq(entrada.dealId, deals.id), eq(entrada.etapa, deals.etapa)))
    .leftJoin(agenda, eq(agenda.dealId, deals.id))
    .leftJoin(actividad.actividades, eq(actividad.actividades.dealId, deals.id))
    .leftJoin(actividad.llamadasCreadas, eq(actividad.llamadasCreadas.dealId, deals.id))
    .leftJoin(actividad.llamadasAgendadas, eq(actividad.llamadasAgendadas.dealId, deals.id))
    .leftJoin(actividad.pagos, eq(actividad.pagos.dealId, deals.id))
    .leftJoin(actividad.movimientos, eq(actividad.movimientos.dealId, deals.id))
    .where(and(
      condiciones,
      vigente(deals),
      incluyendoAnulados(entrada),
      incluyendoAnulados(agenda),
      incluyendoAnulados(actividad.actividades),
      incluyendoAnulados(actividad.llamadasCreadas),
      incluyendoAnulados(actividad.llamadasAgendadas),
      incluyendoAnulados(actividad.pagos),
      incluyendoAnulados(actividad.movimientos),
    ))
    .orderBy(asc(ordenColumna), asc(sql`${principal} is null`), ordenPrincipal, desc(deals.createdAt), asc(deals.id))
    .limit(pagina.limite).offset(pagina.offset);
  const ids = filas.map((fila) => fila.id);
  const total = Number(filas[0]?.total ?? 0);
  const tablero = await tableroKanban(db, programId, alcance, filtros, hoy, ahora, { soloDeals: ids });
  return { ids, total, tablero };
}

function compararTarjetas(
  a: TarjetaDeal,
  b: TarjetaDeal,
  orden: OrdenKanban,
): number {
  if (orden.campo === "nombre") {
    const nombreA = a.nombreLead?.trim() || null;
    const nombreB = b.nombreLead?.trim() || null;
    if (nombreA === null && nombreB !== null) return 1;
    if (nombreA !== null && nombreB === null) return -1;
    if (nombreA !== null && nombreB !== null) {
      const porNombre = nombreA.localeCompare(nombreB, "es", { sensitivity: "base" });
      if (porNombre !== 0) return orden.sentido === "asc" ? porNombre : -porNombre;
    }
  } else if (orden.campo === "agenda") {
    // Fecha de la llamada agendada vigente. Los deals sin ella van siempre al final, en cualquier sentido.
    const agendaA = a.llamada?.fecha?.getTime() ?? null;
    const agendaB = b.llamada?.fecha?.getTime() ?? null;
    if (agendaA === null && agendaB !== null) return 1;
    if (agendaA !== null && agendaB === null) return -1;
    if (agendaA !== null && agendaB !== null && agendaA !== agendaB) {
      return orden.sentido === "asc" ? agendaA - agendaB : agendaB - agendaA;
    }
  } else {
    const fechaA = orden.campo === "actividad" ? a.ultimaActividadEn : a.creadoEn;
    const fechaB = orden.campo === "actividad" ? b.ultimaActividadEn : b.creadoEn;
    const porFecha = fechaA.getTime() - fechaB.getTime();
    if (porFecha !== 0) return orden.sentido === "asc" ? porFecha : -porFecha;
  }
  const porCreacion = b.creadoEn.getTime() - a.creadoEn.getTime();
  return porCreacion || a.dealId.localeCompare(b.dealId);
}

/** `true` si la tarjeta pasa todos los filtros dados. */
function pasaFiltros(t: TarjetaDeal, f: FiltrosDeEntradaKanban): boolean {
  if (f.ownerUserId && t.ownerUserId !== f.ownerUserId) return false;
  if (f.cohorteId && t.cohortId !== f.cohorteId && !t.ciclosIds.includes(f.cohorteId)) return false;
  if (f.canal && canalDeLead(t.utmSource, t.utmMedium) !== f.canal) return false;
  if (f.antiguedadMinima != null && t.diasEnEtapa < f.antiguedadMinima) return false;
  if (f.leadQuality && t.leadQuality !== f.leadQuality) return false;
  if (f.leadValue && t.leadValue !== f.leadValue) return false;
  if (f.tag === "por_reagendar" && t.pendiente !== "reagenda") return false;
  if (f.tag === "seguimiento" && t.pendiente !== "seguimiento") return false;
  if (f.tag === "sin" && t.pendiente !== null) return false;
  return true;
}

/** Gemela SQL del filtro por el tag que representa `deals.pendiente`. */
function condicionDeTag(tag: TagDeDeal | null | undefined) {
  if (tag === "por_reagendar") return eq(deals.pendiente, "reagenda");
  if (tag === "seguimiento") return eq(deals.pendiente, "seguimiento");
  if (tag === "sin") return isNull(deals.pendiente);
  return undefined;
}

/**
 * La fecha en que cada deal entro a la etapa que tiene AHORA: su ultimo movimiento de
 * historial hacia esa etapa. Se trae el historial de los deals y se resuelve en memoria
 * (nada de subconsultas correlacionadas). Un deal sin fila que case usa su `createdAt`.
 */
export async function entradasAEtapaActual(
  db: Db,
  filas: { dealId: string; etapa: EtapaDeal }[],
): Promise<Map<string, Date>> {
  const dealIds = filas.map((f) => f.dealId);
  const historial = await db
    .select({ dealId: dealEtapaHistorial.dealId, a: dealEtapaHistorial.a, fecha: dealEtapaHistorial.fecha })
    .from(dealEtapaHistorial)
    .where(inArray(dealEtapaHistorial.dealId, dealIds))
    .orderBy(desc(dealEtapaHistorial.fecha));

  const etapaDeDeal = new Map(filas.map((f) => [f.dealId, f.etapa] as const));
  const entrada = new Map<string, Date>();
  // El historial viene de mas nuevo a mas viejo: el primer movimiento hacia la etapa
  // actual que veamos por deal es el ultimo en el tiempo.
  for (const h of historial) {
    if (entrada.has(h.dealId)) continue;
    if (h.a === etapaDeDeal.get(h.dealId)) entrada.set(h.dealId, h.fecha);
  }
  return entrada;
}

/** Gemela pública usada por la página SQL y por su prueba de paridad. */
export function entradaAEtapaActualSql(db: Db) {
  return db.select({
    dealId: dealEtapaHistorial.dealId,
    etapa: dealEtapaHistorial.a,
    fecha: max(dealEtapaHistorial.fecha).as("fecha"),
  }).from(dealEtapaHistorial)
    .groupBy(dealEtapaHistorial.dealId, dealEtapaHistorial.a)
    .as("entrada_etapa_actual");
}

/** Fecha más reciente de una llamada agendada vigente, agrupada por deal. */
export function fechaLlamadaAgendadaVigenteSql(db: Db) {
  return db.select({ dealId: calls.dealId, fecha: max(calls.fechaAgenda).as("fecha") }).from(calls)
    .where(and(eq(calls.resultado, "agendada"), vigente(calls)))
    .groupBy(calls.dealId).as("llamada_agendada_vigente");
}

/** Los leads (de la lista dada) que tienen al menos un contacto SIN confirmar. */
async function leadsConContactoSinConfirmar(db: Db, leadIds: string[]): Promise<Set<string>> {
  if (leadIds.length === 0) return new Set();
  const filas = await db
    .select({ leadId: leadContactos.leadId })
    .from(leadContactos)
    .where(and(inArray(leadContactos.leadId, leadIds), eq(leadContactos.confirmado, false)));
  return new Set(filas.map((f) => f.leadId));
}

/** Las opciones que el tablero ofrece: para los filtros y para los dialogos de arrastre. */
export interface OpcionCatalogo {
  id: string;
  nombre: string;
}
export interface OpcionCanal {
  /** El valor del filtro: `utm_source|utm_medium`. */
  clave: string;
  utmSource: string;
  utmMedium: string;
}
export interface OpcionesDeTablero {
  owners: OpcionCatalogo[];
  cohortes: OpcionCatalogo[];
  cohortesDestino: OpcionCatalogo[];
  ciclos: OpcionCatalogo[];
  skus: OpcionCatalogo[];
  nombresDeSku: { slug: string; nombre: string }[];
  canales: OpcionCanal[];
  leadQualities: string[];
  leadValues: string[];
  /**
   * Inicio de clases (`YYYY-MM-DD`) de cada cohorte con deals, y el de la cohorte activa:
   * con ellos el dialogo de Compromiso Verbal prellena la fecha limite (ticket 074, la
   * misma `fechaLimiteMaxima` de la reja del motor).
   */
  inicioDeClases: Record<string, string>;
  inicioDeLaCohorteActiva: string | null;
  /** Motivos activos por tipo (para las flechas que exigen motivo). */
  motivos: { id: string; nombre: string; tipo: string; pideTexto: boolean }[];
  plataformas: OpcionCatalogo[];
}

/** Dueños que tienen deals vigentes; es también el catálogo visible del tablero. */
export async function duenosConDealsDelPrograma(db: Db, programId: string): Promise<OpcionCatalogo[]> {
  const filas = await db.selectDistinct({ id: users.id, nombre: users.nombre })
    .from(deals)
    .innerJoin(users, eq(users.id, deals.ownerUserId))
    .where(and(eq(deals.programId, programId), vigente(deals)));
  return filas.map((fila) => ({
    id: fila.id,
    nombre: fila.nombre ?? "Sin nombre",
  })).sort((a, b) => a.nombre.localeCompare(b.nombre));
}

/**
 * Las opciones del programa para poblar los selectores del Kanban: los duenos que
 * tienen algun deal, las cohortes con deals, los canales presentes, y los catalogos
 * (motivos activos) que los diálogos de arrastre necesitan.
 *
 * El programa es frontera (ADR 0043): todo se acota a `programId`. Los owners y las
 * cohortes salen de los deals del programa (no de la tabla entera) para no ofrecer
 * filtros que no filtran nada.
 */
export async function opcionesDeTablero(db: Db, programId: string): Promise<OpcionesDeTablero> {
  const hoy = hoyEnBogota();
  // Las lecturas son independientes y van juntas para evitar viajes en serie a la base.
  const [
    ownerFilas,
    cohorteFilas,
    activa,
    cicloFilas,
    canalFilas,
    etiquetasFilas,
    motivoFilas,
    plataformasDelProg,
  ] = await Promise.all([
    duenosConDealsDelPrograma(db, programId),
    // Cohortes con deals vigentes en el programa.
    db
      .selectDistinct({ id: cohorts.id, codigo: cohorts.codigo, inicio: cohorts.fechaInicioClases })
      .from(deals)
      .innerJoin(cohorts, eq(cohorts.id, deals.cohortId))
      .where(and(eq(deals.programId, programId), vigente(deals))),
    cohorteActiva(programId, db),
    // Los tres filtros y los destinos de arrastre comparten una lectura del catálogo.
    opcionesDeSkuYCiclo(db, programId, hoy),
    // Canales presentes: pares source+medium del envio de origen de los deals vigentes.
    db
      .selectDistinct({ utmSource: submissions.utmSource, utmMedium: submissions.utmMedium })
      .from(deals)
      .innerJoin(submissions, eq(submissions.id, deals.submissionOrigenId))
      .where(and(eq(deals.programId, programId), vigente(deals))),
    db
      .selectDistinct({ leadQuality: leads.leadQuality, leadValue: leads.leadValue })
      .from(deals)
      .innerJoin(leads, eq(leads.id, deals.leadId))
      .where(and(eq(deals.programId, programId), vigente(deals))),
    // Los motivos son un catalogo GLOBAL (no por programa): la flecha decide la lista por
    // su tipo, y el dialogo la filtra en el cliente.
    db
      .select({ id: motivos.id, nombre: motivos.nombre, tipo: motivos.tipo, pideTexto: motivos.pideTexto })
      .from(motivos)
      .where(eq(motivos.activo, true)),
    plataformasDelPrograma(db, programId),
  ]);

  const porNombre = (a: { nombre: string }, b: { nombre: string }) => a.nombre.localeCompare(b.nombre);
  const ciclosConSku = new Map<string, OpcionCatalogo>();
  const destinosFuturos = new Map<string, OpcionCatalogo>();
  const nombresPorSlug = new Map<string, { slug: string; nombre: string }>();
  const opcionesSku: OpcionCatalogo[] = [];
  for (const fila of cicloFilas) {
    const ciclo = { id: fila.cicloId, nombre: fila.cicloCodigo };
    if (fila.estado === "futuro") destinosFuturos.set(ciclo.id, ciclo);
    if (fila.id == null || fila.codigo == null || fila.slug == null || fila.nombre == null) continue;
    ciclosConSku.set(ciclo.id, ciclo);
    opcionesSku.push({ id: fila.id, nombre: fila.codigo });
    nombresPorSlug.set(fila.slug, { slug: fila.slug, nombre: fila.nombre });
  }
  const ciclos = [...ciclosConSku.values()].sort(porNombre);
  const nombresDeSku = [...nombresPorSlug.values()].sort(porNombre);
  const owners = ownerFilas;
  const cohortes = cohorteFilas.map((c) => ({ id: c.id, nombre: c.codigo }));
  if (activa && !cohortes.some((c) => c.id === activa.id)) cohortes.push({ id: activa.id, nombre: activa.codigo });
  cohortes.sort((a, b) => a.nombre.localeCompare(b.nombre));
  const cohortesDestino = [...destinosFuturos.values()].sort(porNombre);
  const canales = canalFilas
    .filter((c) => c.utmSource && c.utmMedium)
    .map((c) => ({ clave: `${c.utmSource}|${c.utmMedium}`, utmSource: c.utmSource!, utmMedium: c.utmMedium! }))
    .sort((a, b) => a.clave.localeCompare(b.clave));
  const leadQualities = etiquetasFilas.map((f) => f.leadQuality).filter((v): v is string => v !== null).sort();
  const leadValues = etiquetasFilas.map((f) => f.leadValue).filter((v): v is string => v !== null).sort();
  const listaMotivos = motivoFilas.sort((a, b) => a.nombre.localeCompare(b.nombre));
  const inicioDeClases = Object.fromEntries(
    cohorteFilas
      .filter((c): c is typeof c & { inicio: string } => c.inicio != null)
      .map((c) => [c.id, c.inicio] as const),
  );
  if (activa?.fechaInicioClases) inicioDeClases[activa.id] = activa.fechaInicioClases;
  const inicioDeLaCohorteActiva = activa?.fechaInicioClases ?? null;
  const plataformas = plataformasDelProg.map((p) => ({ id: p.id, nombre: String(p.nombre) }));

  return { owners, cohortes, cohortesDestino, ciclos, skus: opcionesSku, nombresDeSku, canales, leadQualities, leadValues, inicioDeClases, inicioDeLaCohorteActiva, motivos: listaMotivos, plataformas };
}

/** El rango del filtro de fecha, bajo la llave del campo que filtra; los otros, ausentes. */
function rangosDeFecha(f: FiltrosDeEntradaKanban): Partial<Record<CampoDeFechaDeDeal, { desde: string; hasta: string }>> {
  return f.fecha ? { [f.fecha.campo]: f.fecha.periodo.a } : {};
}

/**
 * Los deals del programa con al menos una llamada VIGENTE cuya fecha ancla cae en el rango.
 * `fechaAnclaCall()` comparte la definicion `coalesce(fechaAgenda, fechaLlamada)` convertida al
 * dia de Bogota. Cualquier resultado cuenta —no-show incluido—; una llamada anulada no, por
 * `vigente(calls)` (ADR 0026, lo exige el guardian de vigencia).
 *
 * El programa es frontera: solo llamadas de ESTE programa. Se agrupa aparte, sin subconsultas
 * correlacionadas y sin interpolar un `Date` en una plantilla `sql` (AGENTS.md).
 */
async function llamadasEn(db: Db, programId: string, rango: { desde: string; hasta: string }): Promise<string[]> {
  const filas = await db
    .select({ dealId: calls.dealId })
    .from(calls)
    .where(and(
      eq(calls.programId, programId),
      vigente(calls),
      between(fechaAnclaCall(), rango.desde, rango.hasta),
    ));
  const dealIds = new Set<string>();
  for (const f of filas) {
    if (f.dealId) dealIds.add(f.dealId);
  }
  return [...dealIds];
}
