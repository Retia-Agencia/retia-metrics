import { and, asc, between, desc, eq, gte, inArray, isNull, lt, max, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import {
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
import { inicioClasesDelDealSql } from "@/lib/cohortes/del-sku";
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
import { compromisoVencido as compromisoVencidoDeDeal } from "@/lib/queries/compromisos-verbales";
import { cohorteActiva } from "@/lib/queries/cohortes";
import { saldosDeDeals, saldosDeLineas, type SaldoDeDeal, type SaldoDeLinea } from "@/lib/queries/saldo";
import { leadsQueCasan } from "@/lib/queries/busqueda-de-leads";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { fechaDeInstanteEnBogota, hoyEnBogota, medianocheDeBogota } from "@/lib/format";
import { conNombresVigentes } from "@/lib/filtros-alias";
import { disponibilidadParaMarcarAtendida } from "@/lib/queries/disponibilidad-de-llamada";
import { diaDeCalendario, diasEntre, sumarDias } from "@/lib/dias-habiles";
import { filtroDeFechaDeLaUrl, type FiltroDeFecha } from "@/lib/periodo";
import { atajosDePeriodo, type AtajoDePeriodo } from "@/lib/periodo";
import { cerradosEn, fechaAnclaCall, fechaAnclaDealCreado } from "@/lib/queries/metricas-filtros";
import { ultimaActividadPorDeal, ultimaActividadSql } from "@/lib/queries/ultima-actividad";
import { dealsConAbonoSinComprobante } from "@/lib/deals/abono-sin-comprobante";
import type { AlcanceDeals } from "@/lib/auth/alcance-deals";
import { linkEnviadoSinCita } from "@/lib/deals/handoff";
import { esContactoRegistrado, hechosDeLlamadas } from "@/lib/deals/mover-etapa";
import { propiedadesQueLeFaltan } from "@/lib/deals/requisitos";
import { proximoContactoVencido } from "@/lib/deals/proximo-contacto";
import { redondearUsd } from "@/lib/dinero";
import { plataformasDelPrograma } from "@/lib/catalogo/plataformas";
import { nombreDelSku, opcionesDeSkuYCiclo } from "@/lib/queries/opciones-de-sku";
import { cohortesDelFiltro, dealEnCiclo, type FiltroDeCohorte } from "@/lib/queries/deal-en-ciclo";
import { cohortesDeLaUrl } from "@/lib/queries/cohorte-del-hub";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { sinTildesSql } from "@/lib/busqueda-sin-tildes";
import { TARJETAS_POR_PAGINA_DE_COLUMNA } from "@/lib/deals/tablero-por-columna";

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
interface AvisosDeTarjeta {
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
  ownerUserId: string | null;
  ownerNombre: string | null;
  /** Fecha de seguimiento pactada (`YYYY-MM-DD`, día de Bogotá), o `null`. */
  fechaSeguimiento: string | null;
  /** Solo la ve el dueño en su alcance personal; para equipo siempre es false. */
  esNuevo: boolean;
  /** El saldo tal como lo da `saldosDeDeals`: `null` sin total vendido. */
  saldo: number | null;
  moneda: string | null;
  cohortId: string | null;
  /**
   * Inicio de clases del deal (`YYYY-MM-DD`): el más temprano de los SKUs de sus líneas vigentes
   * (ADR 0151, `inicioClasesDelDealSql`, la misma que usa la reja `fechaLimiteMaxima`). Con él el
   * diálogo de Compromiso Verbal prellena la fecha límite.
   */
  inicioDeClases: string | null;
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

/** Lo que vale y lo abonado de un deal: lo mismo para su tarjeta y para el pie de su columna. */
interface MontosDeDeal {
  potencialUsd: number;
  confirmadoUsd: number;
}

/** El potencial de una columna: la suma de los potenciales de sus deals. */
function potencialDeColumna(montos: readonly MontosDeDeal[]): number {
  return redondearUsd(montos.reduce((total, monto) => total + monto.potencialUsd, 0));
}

/** Lo confirmado de una columna: solo existe en las etapas donde se abona; en el resto, `null`. */
function confirmadoDeColumna(clave: ColumnaDelTablero, montos: readonly MontosDeDeal[]): number | null {
  if (!(ETAPAS_VENDIDAS as readonly ColumnaDelTablero[]).includes(clave)) return null;
  return redondearUsd(montos.reduce((total, monto) => total + monto.confirmadoUsd, 0));
}

/** La suma de los precios de las líneas vigentes de cada deal (saldo de `saldosDeLineas`, ADR 0024). */
function valorDeLineasPorDeal(saldosPorLinea: Map<string, SaldoDeLinea>): Map<string, number> {
  const valor = new Map<string, number>();
  for (const linea of saldosPorLinea.values()) {
    valor.set(linea.dealId, (valor.get(linea.dealId) ?? 0) + linea.precio);
  }
  return valor;
}

/**
 * Los montos de UN deal: una sola definición para la tarjeta y para el pie de la columna paginada.
 * Sin líneas, el potencial es el precio de referencia de su ciclo (461); lo confirmado, lo abonado de su saldo.
 */
function montosDeDeal(
  deal: { dealId: string; cohortId: string | null },
  saldo: SaldoDeDeal | undefined,
  valorDeLineas: Map<string, number>,
  precioDelCiclo: Map<string, number | null>,
): MontosDeDeal {
  return {
    potencialUsd: redondearUsd(
      valorDeLineas.get(deal.dealId) ?? ((deal.cohortId ? precioDelCiclo.get(deal.cohortId) : null) ?? 0),
    ),
    confirmadoUsd: redondearUsd(saldo?.abonado ?? 0),
  };
}

/**
 * Cuántos deals lee `montosDeDeals` por vuelta. Las cifras del pie cubren la columna ENTERA (miles de ids en
 * los programas grandes, y diez veces más si crecen): por lotes acotados cada lectura y cada `inArray` tienen
 * techo y caben en una función de Vercel (AGENTS.md: operaciones sobre el set completo por lotes).
 */
const DEALS_POR_LOTE_DE_MONTOS = 1_000;

/**
 * Los montos de muchos deals con las lecturas de la tarjeta (`saldosDeDeals`, `saldosDeLineas`,
 * `preciosDeReferenciaDeCiclos`), por lotes de `DEALS_POR_LOTE_DE_MONTOS`, uno tras otro: tres lecturas por
 * lote. Se recuerdan por solicitud, así que si `tableroKanban` pide los mismos ids (un solo lote) no vuelven a la base.
 */
async function montosDeDeals(
  db: Db,
  filas: readonly { dealId: string; cohortId: string | null }[],
): Promise<Map<string, MontosDeDeal>> {
  const montos = new Map<string, MontosDeDeal>();
  for (let inicio = 0; inicio < filas.length; inicio += DEALS_POR_LOTE_DE_MONTOS) {
    const lote = filas.slice(inicio, inicio + DEALS_POR_LOTE_DE_MONTOS);
    const dealIds = lote.map((fila) => fila.dealId);
    const [saldos, saldosPorLinea, precioDelCiclo] = await Promise.all([
      saldosDeDeals(db, dealIds),
      saldosDeLineas(db, dealIds),
      preciosDeReferenciaDeCiclos(db, lote.flatMap((fila) => fila.cohortId ? [fila.cohortId] : [])),
    ]);
    const valorDeLineas = valorDeLineasPorDeal(saldosPorLinea);
    for (const fila of lote) montos.set(fila.dealId, montosDeDeal(fila, saldos.get(fila.dealId), valorDeLineas, precioDelCiclo));
  }
  return montos;
}

/**
 * La llave SQL del orden por nombre, con el contrato de la pantalla (`localeCompare(..., "es", { sensitivity: "base" })`):
 * sin mayúsculas ni tildes (`sinTildesSql`, la misma normalización de la búsqueda) y comparada byte a byte
 * (`collate "C"`), para que no dependa de la colación de la base: igual en Postgres y en PGlite. El nombre vacío es
 * `null` y va al final. Diferencia conocida con `localeCompare`: la ñ se ordena como n y la puntuación por su byte.
 */
function nombreParaOrdenarSql() {
  return sql<string>`nullif(${sinTildesSql(sql`trim(${leads.nombre})`)}, '') collate "C"`;
}

/** Una columna del tablero: la etapa y sus tarjetas. */
interface ColumnaKanban {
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

const CAMPOS_DE_ORDEN_KANBAN = ["actividad", "creado", "nombre", "agenda", "seguimiento"] as const;
/** El sentido de cada campo cuando la URL o el MCP piden el campo sin sentido (H-CLO-2): fechas que pasaron, lo último primero; lo que viene, lo próximo primero. */
const SENTIDO_POR_DEFECTO = { actividad: "desc", creado: "desc", nombre: "asc", agenda: "asc", seguimiento: "asc" } as const satisfies Record<(typeof CAMPOS_DE_ORDEN_KANBAN)[number], "asc" | "desc">;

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
  /** Solo los deals sin dueño (H-OPE-4). Se combina con el alcance: un closer ve los suyos y los sin dueño. */
  sinDueno?: boolean;
  /** Solo la columna de esta etapa, dentro de la vista (H-OPE-3). */
  etapa?: ColumnaDelTablero | null;
  /** Las cohortes del filtro: el deal pertenece si está en alguna (`dealEnCiclo`, ADR 0147). */
  cohorteId?: FiltroDeCohorte;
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
const TAGS_DE_DEAL = ["por_reagendar", "seguimiento", "sin"] as const;
type TagDeDeal = (typeof TAGS_DE_DEAL)[number];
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
  cohorte: z.string().max(400).optional().describe("Una o varias cohortes separadas por coma, por código (C3) o identificador opaco; «todas» no filtra. Con varias, entra el deal que está en alguna."),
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

/** Dias de calendario entre dos instantes, medidos por su dia de Bogota. */
function diasDesde(instante: Date, hoy: string): number {
  return Math.max(0, diasEntre(fechaDeInstanteEnBogota(instante), hoy));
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
      inArray(deals.etapa, COLUMNAS_DE_VISTA[VISTA_PREDETERMINADA]),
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
  /** El día en que arranca "Desde el inicio" (`inicioDeDesdeElInicio`); sin él ese atajo cae a Hoy. */
  inicio: string | null = null,
): FiltrosKanban {
  // Los enlaces viejos (`owner`, `leadQuality`, `leadValue`) siguen funcionando (ticket 360).
  const busqueda = conNombresVigentes(busquedaCruda);
  const fecha = filtroDeFechaDeLaUrl(busqueda, CAMPOS_DE_FECHA_DE_DEAL, hoy, inicio);
  const texto = (v: string | string[] | undefined): string | undefined =>
    typeof v === "string" && v !== "" ? v : undefined;
  const antiguedadCruda = texto(busqueda.antiguedad);
  const antiguedad = antiguedadCruda != null && /^\d+$/.test(antiguedadCruda) ? Number(antiguedadCruda) : null;
  const campoDeOrden = texto(busqueda.orden);
  const orden = ordenSchema.safeParse({
    campo: campoDeOrden,
    sentido: texto(busqueda.sentido) ?? (campoDeOrden && campoDeOrden in SENTIDO_POR_DEFECTO ? SENTIDO_POR_DEFECTO[campoDeOrden as keyof typeof SENTIDO_POR_DEFECTO] : undefined),
  });
  const tag = tagSchema.safeParse(texto(busqueda.tag));
  return {
    q: texto(busqueda.q),
    ownerUserId: texto(busqueda.closer) ?? null,
    cohorteId: cohortesDeLaUrl(busqueda.cohorte),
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
  // Un deal + su lead + su dueno, en una sola lectura de la tabla `deals` con joins. La única
  // subconsulta correlacionada es el inicio de clases del deal (ADR 0151): una definición compartida
  // con la ficha y la reja, por índice de `deal_lineas.deal_id`.
  const rangos = rangosDeFecha(filtros);
  const { actividad, cierre, llamada, seguimiento } = rangos;
  // Los filtros previos no dependen entre si: una sola ida a la base, no una por filtro.
  const [cerrados, conLlamadaEnRango] = await Promise.all([
    cierre ? cerradosDelTablero(db, programId, cierre) : null,
    llamada ? llamadasDelTablero(db, programId, llamada) : null,
  ]);
  // La cartera vencida y la busqueda de texto solo dependen del programa: corren a la vez que la lectura
  // de los deals (la latencia a la base, no el SQL, es lo que cuesta; el SQL tarda milisegundos).
  const carteraPendiente = carteraVencida(db, programId, hoy);
  carteraPendiente.catch(() => {}); // si el tablero sale antes de esperarla, que no quede un rechazo sin atender
  const leadsCasanPendiente = leadsQueCasanDelTablero(db, programId, alcance, filtros.q);
  const filasPendientes = db
    .select({
      dealId: deals.id,
      cortesia: deals.cortesia,
      leadId: deals.leadId,
      etapa: deals.etapa,
      pendiente: deals.pendiente,
      ownerUserId: deals.ownerUserId,
      ventaDirectaEn: deals.ventaDirectaEn,
      ownerNovedadEn: deals.ownerNovedadEn,
      fechaLimitePago: deals.fechaLimitePago,
      fechaSeguimiento: deals.fechaSeguimiento,
      cohortId: deals.cohortId,
      inicioDeClases: inicioClasesDelDealSql(),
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
  if (filas.length === 0) return { columnas: columnasVacias(), total: 0 };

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
  const valorDeLineas = valorDeLineasPorDeal(saldosPorLinea);
  const ciclosPorDeal = new Map<string, Set<string>>();
  for (const linea of ciclosDeLineas) {
    const ciclos = ciclosPorDeal.get(linea.dealId) ?? new Set<string>();
    ciclos.add(linea.cohortId);
    ciclosPorDeal.set(linea.dealId, ciclos);
  }

  const tarjetas: TarjetaDeal[] = filas.map((f) => {
    const saldo = saldos.get(f.dealId);
    const entrada = entradas.get(f.dealId) ?? f.createdAt;
    const compromisoVencido = compromisoVencidoDeDeal(f, hoy);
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
      esVentaDirecta: f.ventaDirectaEn != null,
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
      ownerUserId: f.ownerUserId,
      ownerNombre: f.ownerNombre,
      fechaSeguimiento: f.fechaSeguimiento,
      esNuevo: esNuevoPara(alcance, f),
      saldo: saldo?.saldo ?? null,
      moneda: saldo?.moneda ?? null,
      cohortId: f.cohortId,
      inicioDeClases: f.inicioDeClases,
      ciclosIds: [...(ciclosPorDeal.get(f.dealId) ?? [])],
      utmSource: f.utmSource,
      utmMedium: f.utmMedium,
      leadQuality: f.leadQuality,
      leadValue: f.leadValue,
      diasEnEtapa: diasDesde(entrada, hoy),
      creadoEn: f.createdAt,
      ultimaActividadEn: ultimaActividad.get(f.dealId) ?? f.createdAt,
      ...montosDeDeal(f, saldo, valorDeLineas, precioDelCiclo),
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
  const filtradas = tarjetas.filter((t) => pasaFiltros(t, filtrosVisibles));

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
      potencialUsd: potencialDeColumna(tarjetas),
      confirmadoUsd: confirmadoDeColumna(clave, tarjetas),
    };
  });
  return { columnas, total: columnas.reduce((total, columna) => total + columna.tarjetas.length, 0) };
}

export interface PaginaDelTablero {
  ids: string[];
  total: number;
  tablero: TableroKanban;
  /** true en la primera página: el pie de cada columna es la columna entera. Desde la segunda, el pie no viene. */
  totalesDeColumna: boolean;
}

/** Qué filas pide la consulta ordenada del tablero. */
type UniversoDeFilas =
  /** Las tarjetas de las columnas de la vista. */
  | { tipo: "tablero" }
  /** Las tarjetas de UNA columna de la vista. */
  | { tipo: "columna"; clave: ColumnaDelTablero };

interface FilaOrdenada {
  id: string;
  etapa: EtapaDeal;
  cohortId: string | null;
  /** Cuántas filas tiene el universo pedido, sin la página (`count(*) over()`). */
  total: number;
}

/**
 * LA consulta ordenada del tablero: los ids que pasan los filtros de la pantalla, en el orden de
 * `compararTarjetas` (columna de la vista, después el campo de orden con los vacíos al final, después
 * `createdAt` desc y el id), resuelta en SQL. La usan la página del MCP (`paginaDelTablero`), la primera
 * página de cada columna (`primerasPaginasDelTablero`) y "más de esta columna" (`masDeLaColumna`): un solo
 * WHERE para las tres, con la búsqueda de toda pantalla (`leadsQueCasan`, ADR 0119 punto 15). Las tarjetas las arma
 * siempre `tableroKanban` con `soloDeals`: una sola definición de tarjeta.
 */
async function filasOrdenadasDelTablero(
  db: Db,
  programId: string,
  alcance: AlcanceDeals,
  filtros: FiltrosDeEntradaKanban,
  universo: UniversoDeFilas,
  pagina: { limite: number; offset: number } | null,
  hoy: string,
  ahora: Date,
): Promise<FilaOrdenada[]> {
  const rangos = rangosDeFecha(filtros);
  const [cerrados, conLlamadaEnRango, leadsCasan] = await Promise.all([
    rangos.cierre ? cerradosDelTablero(db, programId, rangos.cierre) : null,
    rangos.llamada ? llamadasDelTablero(db, programId, rangos.llamada) : null,
    leadsQueCasanDelTablero(db, programId, alcance, filtros.q),
  ]);
  const entrada = entradaAEtapaActualSql(db);
  const agenda = fechaLlamadaAgendadaVigenteSql(db);
  const actividad = ultimaActividadSql(db, ahora);
  const canal = canalDeLeadSql();
  const fechaEntrada = sql<Date>`coalesce("entrada_etapa_actual"."fecha", ${deals.createdAt})`.mapWith(deals.createdAt);
  const filtrosVisibles = alcance.tipo === "dueno" ? { ...filtros, ownerUserId: null } : filtros;
  const columnas = COLUMNAS_DE_VISTA[filtros.vista ?? VISTA_PREDETERMINADA];
  const orden = filtros.orden ?? ORDEN_PREDETERMINADO;
  const inicioDeDia = medianocheDeBogota;
  const diaSiguiente = (dia: string) => medianocheDeBogota(sumarDias(dia, 1));
  const fechaSiguiente = (dia: string) => sumarDias(dia, 1);
  const instanteSql = (fecha: Date) => sql<Date>`${fecha.toISOString()}::timestamptz`;
  const limiteAntiguedad = filtrosVisibles.antiguedadMinima == null
    ? undefined
    : inicioDeDia(sumarDias(hoy, -(filtrosVisibles.antiguedadMinima - 1)));
  const comunes = and(
    condicionesBaseDelTablero(db, programId, alcance, rangos, filtros, { cerrados, conLlamadaEnRango }),
    filtrosVisibles.ownerUserId ? eq(deals.ownerUserId, filtrosVisibles.ownerUserId) : undefined,
    filtrosVisibles.sinDueno ? isNull(deals.ownerUserId) : undefined,
    filtrosVisibles.etapa ? eq(deals.etapa, filtrosVisibles.etapa) : undefined,
    filtrosVisibles.canal ? eq(canal, filtrosVisibles.canal) : undefined,
    filtrosVisibles.leadQuality ? eq(leads.leadQuality, filtrosVisibles.leadQuality) : undefined,
    filtrosVisibles.leadValue ? eq(leads.leadValue, filtrosVisibles.leadValue) : undefined,
    condicionDeTag(filtrosVisibles.tag),
    limiteAntiguedad ? lt(fechaEntrada, instanteSql(limiteAntiguedad)) : undefined,
    rangos.actividad ? gte(actividad.fecha, instanteSql(inicioDeDia(rangos.actividad.desde))) : undefined,
    rangos.actividad ? lt(actividad.fecha, instanteSql(diaSiguiente(rangos.actividad.hasta))) : undefined,
    rangos.seguimiento ? gte(deals.fechaSeguimiento, rangos.seguimiento.desde) : undefined,
    rangos.seguimiento ? lt(deals.fechaSeguimiento, fechaSiguiente(rangos.seguimiento.hasta)) : undefined,
    leadsCasan === null ? undefined : leadsCasan.size > 0 ? inArray(deals.leadId, [...leadsCasan]) : sql`false`,
  );
  const delTablero = and(
    filtrosVisibles.cohorteId != null ? dealEnCiclo(db, filtrosVisibles.cohorteId) : undefined,
    inArray(deals.etapa, universo.tipo === "columna" ? [universo.clave] : [...columnas]),
  );
  const ordenColumna = sql<number>`case ${sql.join(columnas.map((clave, indice) => sql`when ${deals.etapa} = ${clave} then ${indice}`), sql.raw(" "))} else ${columnas.length} end`;
  const principal = orden.campo === "actividad" ? actividad.fecha
    : orden.campo === "creado" ? deals.createdAt
      : orden.campo === "agenda" ? sql<Date>`"llamada_agendada_vigente"."fecha"`
        : orden.campo === "seguimiento" ? deals.fechaSeguimiento
          : nombreParaOrdenarSql();
  const ordenPrincipal = orden.sentido === "asc" ? asc(principal) : desc(principal);
  const consulta = db.select({
    id: deals.id,
    etapa: deals.etapa,
    cohortId: deals.cohortId,
    total: sql<number>`count(*) over()`,
  })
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
      comunes,
      delTablero,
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
    .$dynamic();
  const filas = pagina ? await consulta.limit(pagina.limite).offset(pagina.offset) : await consulta;
  return filas.map((fila) => ({ ...fila, total: Number(fila.total) }));
}

/**
 * Las tarjetas de `ids` armadas por `tableroKanban` (una sola definición de tarjeta), en el orden de `ids`:
 * el orden de la consulta SQL manda, para que paginar sea estable aunque el orden en memoria empate distinto.
 */
async function tarjetasEnOrden(
  db: Db,
  programId: string,
  alcance: AlcanceDeals,
  filtros: FiltrosDeEntradaKanban,
  ids: readonly string[],
  hoy: string,
  ahora: Date,
): Promise<TarjetaDeal[]> {
  if (ids.length === 0) return [];
  const tablero = await tableroKanban(db, programId, alcance, filtros, hoy, ahora, { soloDeals: ids });
  const porId = new Map(tablero.columnas.flatMap((columna) => columna.tarjetas).map((tarjeta) => [tarjeta.dealId, tarjeta]));
  return ids.flatMap((id) => porId.get(id) ?? []);
}

/**
 * Página operativa del Kanban. El armado final vuelve a `tableroKanban` limitado a los ids
 * elegidos para conservar exactamente avisos, saldos y llamadas de la pantalla.
 *
 * El potencial y el recaudado de cada columna son los de la columna ENTERA (H-OPE-8) y solo vienen en la primera
 * página: se leen todos los ids filtrados (id, etapa y cohorte) y todos sus montos con `montosDeDeals`, la misma lectura y
 * la misma fórmula del pie de la pantalla (`primerasPaginasDelTablero`), así que la página 1 cuesta lo que la pantalla y
 * no hay una segunda definición del dinero (ADR 0024). Desde la página 2 se pagina en SQL y `totalesDeColumna` es false.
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
  if (pagina.offset > 0) {
    const filas = await filasOrdenadasDelTablero(db, programId, alcance, filtros, { tipo: "tablero" }, pagina, hoy, ahora);
    const ids = filas.map((fila) => fila.id);
    // El total viaja en cada fila (`count(*) over()`): pasada la última página no hay filas y se cuenta aparte, para no decir 0.
    const total = filas[0]?.total
      ?? (await filasOrdenadasDelTablero(db, programId, alcance, filtros, { tipo: "tablero" }, { limite: 1, offset: 0 }, hoy, ahora))[0]?.total ?? 0;
    const tablero = await tableroKanban(db, programId, alcance, filtros, hoy, ahora, { soloDeals: ids });
    return { ids, total, tablero, totalesDeColumna: false };
  }
  const todas = await filasOrdenadasDelTablero(db, programId, alcance, filtros, { tipo: "tablero" }, null, hoy, ahora);
  const ids = todas.slice(0, pagina.limite).map((fila) => fila.id);
  const porColumna = new Map<EtapaDeal, FilaOrdenada[]>();
  for (const fila of todas) porColumna.set(fila.etapa, [...(porColumna.get(fila.etapa) ?? []), fila]);
  const [tablero, montos] = await Promise.all([
    tableroKanban(db, programId, alcance, filtros, hoy, ahora, { soloDeals: ids }),
    montosDeDeals(db, todas.map((fila) => ({ dealId: fila.id, cohortId: fila.cohortId }))),
  ]);
  const columnas = tablero.columnas.map((columna) => {
    const montosDeLaColumna = (porColumna.get(columna.clave) ?? []).flatMap((fila) => montos.get(fila.id) ?? []);
    return { ...columna, potencialUsd: potencialDeColumna(montosDeLaColumna), confirmadoUsd: confirmadoDeColumna(columna.clave, montosDeLaColumna) };
  });
  return { ids, total: todas.length, tablero: { ...tablero, columnas }, totalesDeColumna: true };
}

/** Una columna de la pantalla Deals: su primera página de tarjetas y las cifras de la columna ENTERA. */
export interface ColumnaPaginada extends ColumnaKanban {
  /** Cuántos deals tiene la columna con los filtros, no cuántas tarjetas llegaron. */
  cantidad: number;
}

/** El tablero de la pantalla Deals, cargado por columna (la primera página de cada una). */
export interface TableroPaginado {
  columnas: ColumnaPaginada[];
  /** El total de deals de las columnas de la vista con los filtros (como `TableroKanban.total`). */
  total: number;
}

/**
 * La pantalla Deals sin montar el programa entero: de cada columna llegan las primeras
 * `TARJETAS_POR_PAGINA_DE_COLUMNA` tarjetas, y la cantidad, el Potencial y el Recaudado de la columna ENTERA
 * (con las mismas lecturas y fórmulas de la tarjeta, sobre todos los ids filtrados). El resto de una columna lo
 * pide la pantalla al bajar, con `masDeLaColumna`. Medido el 9-dic: el tablero entero eran ~2.200 tarjetas y
 * ~2,1 MB de props por programa; el servidor iba bien, el navegador no.
 */
export async function primerasPaginasDelTablero(
  db: Db,
  programId: string,
  alcance: AlcanceDeals,
  filtros: FiltrosDeEntradaKanban,
  hoy: string = hoyEnBogota(),
  ahora: Date = new Date(),
): Promise<TableroPaginado> {
  const columnas = COLUMNAS_DE_VISTA[filtros.vista ?? VISTA_PREDETERMINADA];
  const filas = await filasOrdenadasDelTablero(db, programId, alcance, filtros, { tipo: "tablero" }, null, hoy, ahora);
  const porColumna = new Map<ColumnaDelTablero, FilaOrdenada[]>(columnas.map((clave) => [clave, []]));
  for (const fila of filas) porColumna.get(fila.etapa)?.push(fila);
  const enColumnas = [...porColumna.values()].flat();
  const idsDePagina = [...porColumna.values()].flatMap((lista) => lista.slice(0, TARJETAS_POR_PAGINA_DE_COLUMNA).map((fila) => fila.id));
  const [tarjetas, montos] = await Promise.all([
    tarjetasEnOrden(db, programId, alcance, filtros, idsDePagina, hoy, ahora),
    montosDeDeals(db, enColumnas.map((fila) => ({ dealId: fila.id, cohortId: fila.cohortId }))),
  ]);
  const tarjetaPorId = new Map(tarjetas.map((tarjeta) => [tarjeta.dealId, tarjeta]));
  const columnasPaginadas = columnas.map((clave): ColumnaPaginada => {
    const todas = porColumna.get(clave)!;
    const montosDeLaColumna = todas.flatMap((fila) => montos.get(fila.id) ?? []);
    return {
      clave,
      tarjetas: todas.slice(0, TARJETAS_POR_PAGINA_DE_COLUMNA).flatMap((fila) => tarjetaPorId.get(fila.id) ?? []),
      cantidad: todas.length,
      potencialUsd: potencialDeColumna(montosDeLaColumna),
      confirmadoUsd: confirmadoDeColumna(clave, montosDeLaColumna),
    };
  });
  return { columnas: columnasPaginadas, total: enColumnas.length };
}

/**
 * Las siguientes `TARJETAS_POR_PAGINA_DE_COLUMNA` tarjetas de UNA columna desde `offset`, con los mismos
 * filtros y el mismo orden de `primerasPaginasDelTablero`. `hayMas` dice si la columna sigue después y
 * `siguienteOffset`, desde dónde pedir la próxima.
 * Quien llama valida que la columna sea de la vista y que el offset sea un entero no negativo.
 *
 * Límite conocido: el offset se cuenta sobre el orden de AHORA. Si otra persona mueve un deal o le cambia la llave
 * de orden entre una página y la siguiente, una tarjeta puede saltarse o repetirse (la pantalla muestra una vez la
 * repetida); recargar lo arregla. Un cursor por llave no sirve: la llave de orden es calculada (última actividad,
 * agenda, nombre normalizado), no una columna.
 */
export async function masDeLaColumna(
  db: Db,
  programId: string,
  alcance: AlcanceDeals,
  filtros: FiltrosDeEntradaKanban,
  clave: ColumnaDelTablero,
  offset: number,
  hoy: string = hoyEnBogota(),
  ahora: Date = new Date(),
): Promise<{ tarjetas: TarjetaDeal[]; hayMas: boolean; siguienteOffset: number }> {
  const filas = await filasOrdenadasDelTablero(
    db, programId, alcance, filtros, { tipo: "columna", clave }, { limite: TARJETAS_POR_PAGINA_DE_COLUMNA, offset }, hoy, ahora,
  );
  if (filas.length === 0) return { tarjetas: [], hayMas: false, siguienteOffset: offset };
  const tarjetas = await tarjetasEnOrden(db, programId, alcance, filtros, filas.map((fila) => fila.id), hoy, ahora);
  // El siguiente offset cuenta las filas de la consulta, no las tarjetas: así la pantalla siempre avanza.
  const siguienteOffset = offset + filas.length;
  return { tarjetas, hayMas: siguienteOffset < filas[0]!.total, siguienteOffset };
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
  } else if (orden.campo === "seguimiento") {
    // Fecha de seguimiento (día de Bogotá). Los deals sin ella van siempre al final, como en la agenda.
    if (a.fechaSeguimiento !== b.fechaSeguimiento) {
      if (a.fechaSeguimiento === null) return 1;
      if (b.fechaSeguimiento === null) return -1;
      const porDia = a.fechaSeguimiento < b.fechaSeguimiento ? -1 : 1;
      return orden.sentido === "asc" ? porDia : -porDia;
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
  if (f.sinDueno && t.ownerUserId !== null) return false;
  if (f.etapa && t.etapa !== f.etapa) return false;
  const cohortes = cohortesDelFiltro(f.cohorteId);
  if (cohortes.length > 0 && !cohortes.some((id) => t.cohortId === id || t.ciclosIds.includes(id))) return false;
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
  ciclos: OpcionCatalogo[];
  skus: OpcionCatalogo[];
  nombresDeSku: { slug: string; nombre: string }[];
  canales: OpcionCanal[];
  leadQualities: string[];
  leadValues: string[];
  /**
   * Inicio de clases (`YYYY-MM-DD`) de la cohorte activa: el diálogo de Compromiso Verbal lo
   * sugiere a un deal sin ciclo (ticket 074). El de un deal con ciclo viaja en su tarjeta.
   */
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
    activa,
    cicloFilas,
    canalFilas,
    etiquetasFilas,
    motivoFilas,
    plataformasDelProg,
  ] = await Promise.all([
    duenosConDealsDelPrograma(db, programId),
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
  const nombresPorSlug = new Map<string, { slug: string; nombre: string }>();
  const opcionesSku: OpcionCatalogo[] = [];
  for (const fila of cicloFilas) {
    const ciclo = { id: fila.cicloId, nombre: fila.cicloCodigo };
    if (fila.id == null || fila.codigo == null || fila.slug == null || fila.nombre == null) continue;
    ciclosConSku.set(ciclo.id, ciclo);
    opcionesSku.push({ id: fila.id, nombre: fila.codigo });
    nombresPorSlug.set(fila.slug, { slug: fila.slug, nombre: fila.nombre });
  }
  const ciclos = [...ciclosConSku.values()].sort(porNombre);
  const nombresDeSku = [...nombresPorSlug.values()].sort(porNombre);
  const owners = ownerFilas;
  const canales = canalFilas
    .filter((c) => c.utmSource && c.utmMedium)
    .map((c) => ({ clave: `${c.utmSource}|${c.utmMedium}`, utmSource: c.utmSource!, utmMedium: c.utmMedium! }))
    .sort((a, b) => a.clave.localeCompare(b.clave));
  // El distinct es por par (calidad, valor): cada lista se deduplica sola (557, H-MET-25).
  const leadQualities = [...new Set(etiquetasFilas.map((f) => f.leadQuality).filter((v): v is string => v !== null))].sort();
  const leadValues = [...new Set(etiquetasFilas.map((f) => f.leadValue).filter((v): v is string => v !== null))].sort();
  const listaMotivos = motivoFilas.sort((a, b) => a.nombre.localeCompare(b.nombre));
  const inicioDeLaCohorteActiva = activa?.fechaInicioClases ?? null;
  const plataformas = plataformasDelProg.map((p) => ({ id: p.id, nombre: String(p.nombre) }));

  return { owners, ciclos, skus: opcionesSku, nombresDeSku, canales, leadQualities, leadValues, inicioDeLaCohorteActiva, motivos: listaMotivos, plataformas };
}

/** El rango del filtro de fecha, bajo la llave del campo que filtra; los otros, ausentes. */
function rangosDeFecha(f: FiltrosDeEntradaKanban): Partial<Record<CampoDeFechaDeDeal, { desde: string; hasta: string }>> {
  return f.fecha ? { [f.fecha.campo]: f.fecha.periodo.a } : {};
}

/**
 * Los filtros previos del tablero, recordados por solicitud: la página paginada los pide para ordenar los ids y
 * otra vez `tableroKanban` al armar esas tarjetas; con la memoria, la segunda vez no vuelve a la base.
 */
function cerradosDelTablero(db: Db, programId: string, rango: { desde: string; hasta: string }) {
  return unaVezPorSolicitud(db, claveDe("tablero:cerrados", programId, rango), () => cerradosEn(db, { programId }, rango));
}

function llamadasDelTablero(db: Db, programId: string, rango: { desde: string; hasta: string }) {
  return unaVezPorSolicitud(db, claveDe("tablero:llamadas", programId, rango), () => llamadasEn(db, programId, rango));
}

/** La búsqueda del tablero es `leadsQueCasan` (nombre, correo, teléfono por dígitos, cédula si la ve): la de toda pantalla. */
function leadsQueCasanDelTablero(db: Db, programId: string, { sinCedula }: AlcanceDeals, q: string | undefined) {
  const texto = q?.trim() ?? "";
  return unaVezPorSolicitud(db, claveDe("tablero:leadsQueCasan", programId, texto, sinCedula ?? false), () => leadsQueCasan(db, programId, texto, { porCedula: !sinCedula }));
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
