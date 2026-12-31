import { and, asc, between, count, desc, eq, inArray, isNull, notInArray, or, sql, type SQL } from "drizzle-orm";
import type { SelectedFieldsFlat } from "drizzle-orm/pg-core";
import { deals, leadContactos, leads, submissions, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { EtapaDeal } from "@/lib/deals/etapas";
import { vigente } from "@/lib/queries/vigente";
import { casaSinTildes } from "@/lib/busqueda-sin-tildes";
import { leadsQueCasan } from "@/lib/queries/busqueda-de-leads";
import type { Rango } from "@/lib/queries/dashboard";
import { diaEnBogota } from "@/lib/queries/hechos/fechas";
import { fechaDeEntradaDelLead } from "@/lib/queries/metricas-filtros";

/**
 * La tab Leads (ticket 072, ADR 0050): la base del programa, sobre todo lo que existe y todavía
 * no es una oportunidad (el 98% de los leads no tiene deal). El programa es frontera (ADR 0043):
 * la consulta recibe UNO y no admite "todos".
 *
 * Los filtros son hechos, nada se adivina:
 * - **deal:** con o sin deal vigente (cualquier etapa; un deal anulado no cuenta, ADR 0038).
 * - **calidad:** el `lead_quality` que mandó el formulario (High, Mid, Low), o "sin calidad".
 *   Es lo que decide la etapa de entrada desde el ADR 0069; la variable `estado` ya no filtra.
 * - **abandonó el formulario:** todos sus envíos son parciales (ADR 0061 punto 6).
 * - **posible duplicado:** tiene un correo que entró por teléfono y nadie confirmó (ADR 0035).
 * - **fecha (141):** la de creación o la del último envío, en días de Bogotá, dentro del periodo A
 *   del selector. Creado es la primera aplicación; un lead dado de alta a mano (sin formulario)
 *   no tiene, y usa su alta. No es el ancla del dashboard (`fechaAnclaLead`), que solo cuenta
 *   los del formulario: aquí la pregunta es "¿cuándo entró a la base?".
 *
 * La búsqueda de esta lista viaja en `?q=`: es la única excepción de dato personal permitida
 * en un query string (ADR 0116), y se resuelve con `leadsQueCasan`.
 */

export interface FiltroLeads {
  /** Texto de búsqueda de la lista; menos de dos caracteres no filtran. */
  q?: string;
  /** Quien no ve la cédula (`veCedula`) tampoco busca por ella. */
  sinCedula?: boolean;
  deal?: "con" | "sin" | null;
  /** High, Mid o Low (sin importar mayúsculas), o "sin_calidad". */
  calidad?: CalidadDeLead | null;
  abandono?: boolean;
  duplicado?: boolean;
  /** Sobre qué fecha y en qué días `YYYY-MM-DD` de Bogotá, inclusive (ticket 141). */
  fecha?: { campo: CampoDeFechaDeLead; rango: Rango } | null;
  orden?: { campo: OrdenDeLeads; sentido: SentidoDeOrdenDeLeads };
  /** Desde 0. */
  pagina?: number;
  /** Tamaño interno de página; la pantalla conserva 100 y el MCP usa 50. */
  porPagina?: number;
}

export const LEADS_POR_PAGINA = 100;
/** El tope de `porPagina`: la pantalla usa `LEADS_POR_PAGINA`; `buscar_leads` del MCP pide hasta 200. */
const MAXIMO_DE_LEADS_POR_PAGINA = 200;
export const ORDENES_DE_LEADS = ["actividad", "creado", "nombre"] as const;
export const SENTIDOS_DE_ORDEN_DE_LEADS = ["asc", "desc"] as const;
type OrdenDeLeads = (typeof ORDENES_DE_LEADS)[number];
type SentidoDeOrdenDeLeads = (typeof SENTIDOS_DE_ORDEN_DE_LEADS)[number];

/** Las calidades que manda un formulario (ADR 0069; 30X tiene tres) y la cubeta de las que faltan. */
export const CALIDADES_DE_LEAD = ["high", "mid", "low", "sin_calidad"] as const;
type CalidadDeLead = (typeof CALIDADES_DE_LEAD)[number];

/** Sobre qué fecha filtra la base de leads (ticket 141). */
export const CAMPOS_DE_FECHA_DE_LEAD = ["creado", "ultimo_envio"] as const;
export type CampoDeFechaDeLead = (typeof CAMPOS_DE_FECHA_DE_LEAD)[number];

export interface FilaLead {
  id: string;
  nombre: string | null;
  email: string;
  telefono: string | null;
  calificacion: string | null;
  leadQuality: string | null;
  leadValue: string | null;
  fechaUltimaAplicacion: Date | null;
  numAplicaciones: number;
  tieneDeal: boolean;
  soloParciales: boolean;
  correosSinConfirmar: number;
  etapa: EtapaDeal | null;
  /** Dueño del deal de `etapa`; el de otro closer se nombra sin abrirlo (decisión 2 del 561). */
  duenoDelDeal: string | null;
  canal: string | null;
}

export interface LeadEncontrado {
  id: string;
  nombre: string | null;
  emailNormalizado: string;
  telefono: string | null;
}

const MINIMO_TEXTO = 2;
const MAXIMO_FILAS = 20;

/** Busca dentro de UN programa; el texto viaja en el cuerpo de una server action, nunca en la URL. */
export async function buscarLeads(db: Db, programId: string, texto: string): Promise<LeadEncontrado[]> {
  const termino = texto.trim();
  if (termino.length < MINIMO_TEXTO) return [];

  return db
    .select({
      id: leads.id,
      nombre: leads.nombre,
      emailNormalizado: leads.emailNormalizado,
      telefono: leads.telefono,
    })
    .from(leads)
    .where(and(
      eq(leads.programId, programId),
      or(casaSinTildes(leads.nombre, termino), casaSinTildes(leads.emailNormalizado, termino), casaSinTildes(leads.telefono, termino)),
    ))
    .orderBy(asc(leads.nombre), asc(leads.emailNormalizado))
    .limit(MAXIMO_FILAS);
}

/** Los leads con al menos un deal vigente. */
function conDeal(db: Db) {
  return db.select({ leadId: deals.leadId }).from(deals).where(vigente(deals));
}

/** Los leads cuyos envíos son TODOS parciales. */
function soloParciales(db: Db) {
  return db
    .select({ leadId: submissions.leadId })
    .from(submissions)
    .groupBy(submissions.leadId)
    .having(sql`bool_and(${submissions.esParcial})`);
}

/** Los leads con un correo que entró por teléfono y sigue sin confirmar. */
function conCorreoSinConfirmar(db: Db) {
  return db
    .select({ leadId: leadContactos.leadId })
    .from(leadContactos)
    .where(and(eq(leadContactos.tipo, "correo"), eq(leadContactos.confirmado, false)));
}

export async function leadsDelPrograma(
  db: Db,
  programId: string,
  filtro: FiltroLeads = {},
): Promise<{ total: number; filas: FilaLead[] }> {
  const calidadDelLead = sql<string>`lower(trim(${leads.leadQuality}))`;
  const fechaDeActividad = leads.fechaUltimaAplicacion;
  const fechaDeCreacion = fechaDeEntradaDelLead();
  const condiciones: (SQL | undefined)[] = [eq(leads.programId, programId)];
  const leadsCasan = await leadsQueCasan(db, programId, filtro.q ?? "", { porCedula: !filtro.sinCedula });
  if (leadsCasan !== null) {
    condiciones.push(leadsCasan.size > 0 ? inArray(leads.id, [...leadsCasan]) : sql`false`);
  }
  if (filtro.deal === "con") condiciones.push(inArray(leads.id, conDeal(db)));
  if (filtro.deal === "sin") condiciones.push(notInArray(leads.id, conDeal(db)));
  if (filtro.calidad === "sin_calidad") {
    condiciones.push(or(isNull(leads.leadQuality), eq(calidadDelLead, "")));
  } else if (filtro.calidad) {
    condiciones.push(eq(calidadDelLead, filtro.calidad));
  }
  if (filtro.abandono) condiciones.push(inArray(leads.id, soloParciales(db)));
  if (filtro.duplicado) condiciones.push(inArray(leads.id, conCorreoSinConfirmar(db)));
  if (filtro.fecha) {
    const dia = filtro.fecha.campo === "creado"
      ? diaEnBogota(fechaDeCreacion)
      : diaEnBogota(fechaDeActividad);
    condiciones.push(between(dia, filtro.fecha.rango.desde, filtro.fecha.rango.hasta));
  }
  const donde = and(...condiciones);

  const [{ total }] = await db.select({ total: count() }).from(leads).where(donde);
  const pagina = Math.max(0, filtro.pagina ?? 0);
  const porPagina = Math.max(1, Math.min(MAXIMO_DE_LEADS_POR_PAGINA, filtro.porPagina ?? LEADS_POR_PAGINA));
  const orden = filtro.orden ?? { campo: "actividad", sentido: "desc" };
  const columnaDeOrden = orden.campo === "actividad"
    ? fechaDeActividad
    : orden.campo === "creado"
      ? fechaDeCreacion
      : sql`nullif(lower(trim(${leads.nombre})), '')`;
  const ordenPrimario = orden.sentido === "asc"
    ? sql`${columnaDeOrden} asc nulls last`
    : sql`${columnaDeOrden} desc nulls last`;
  const base = await db
    .select({
      id: leads.id,
      nombre: leads.nombre,
      email: leads.emailNormalizado,
      telefono: leads.telefono,
      calificacion: leads.calificacion,
      leadQuality: leads.leadQuality,
      leadValue: leads.leadValue,
      fechaUltimaAplicacion: leads.fechaUltimaAplicacion,
      numAplicaciones: leads.numAplicaciones,
    })
    .from(leads)
    .where(donde)
    .orderBy(ordenPrimario, desc(leads.createdAt), asc(leads.id))
    .limit(porPagina)
    .offset(pagina * porPagina);
  if (base.length === 0) return { total, filas: [] };

  // Las marcas de la página, en lecturas por lote sobre SUS ids (no subconsultas correlacionadas).
  const ids = base.map((b) => b.id);
  const [dealsVigentes, parciales, marcas, envios] = await Promise.all([
    db
      .select({ leadId: deals.leadId, etapa: deals.etapa, dueno: users.nombre })
      .from(deals)
      .leftJoin(users, eq(users.id, deals.ownerUserId))
      .where(and(inArray(deals.leadId, ids), vigente(deals)))
      .orderBy(
        sql`case when ${deals.etapa} not in ('ganado_completo', 'cierre_perdido') then 0 else 1 end`,
        desc(deals.createdAt),
      ),
    db
      .select({ leadId: submissions.leadId, todosParciales: sql<boolean>`bool_and(${submissions.esParcial})` })
      .from(submissions)
      .where(inArray(submissions.leadId, ids))
      .groupBy(submissions.leadId),
    db
      .select({ leadId: leadContactos.leadId, n: count() })
      .from(leadContactos)
      .where(and(inArray(leadContactos.leadId, ids), eq(leadContactos.tipo, "correo"), eq(leadContactos.confirmado, false)))
      .groupBy(leadContactos.leadId),
    db
      .select({
        leadId: submissions.leadId,
        utmSource: submissions.utmSource,
        utmMedium: submissions.utmMedium,
      })
      .from(submissions)
      .where(inArray(submissions.leadId, ids))
      .orderBy(sql`${submissions.fechaEnvio} desc nulls last`, desc(submissions.createdAt)),
  ]);
  const dealPorLead = new Map<string, { etapa: EtapaDeal; dueno: string | null }>();
  for (const deal of dealsVigentes) if (!dealPorLead.has(deal.leadId)) dealPorLead.set(deal.leadId, deal);
  const canalPorLead = new Map<string, string | null>();
  for (const envio of envios) {
    if (envio.leadId && !canalPorLead.has(envio.leadId)) {
      canalPorLead.set(envio.leadId, envio.utmSource && envio.utmMedium ? `${envio.utmSource} / ${envio.utmMedium}` : null);
    }
  }
  const tienenDeal = new Set(dealsVigentes.map((d) => d.leadId));
  const soloPar = new Set(parciales.filter((p) => p.todosParciales).map((p) => p.leadId));
  const sinConfirmar = new Map(marcas.map((m) => [m.leadId, m.n]));

  return {
    total,
    filas: base.map((b) => ({
      ...b,
      tieneDeal: tienenDeal.has(b.id),
      soloParciales: soloPar.has(b.id),
      correosSinConfirmar: sinConfirmar.get(b.id) ?? 0,
      etapa: dealPorLead.get(b.id)?.etapa ?? null,
      duenoDelDeal: dealPorLead.get(b.id)?.dueno ?? null,
      canal: canalPorLead.get(b.id) ?? null,
    })),
  };
}

/**
 * El techo de envíos que se miran para armar la lista de preguntas disponibles del programa
 * (ticket 209). No es el universo de preguntas de siempre, sino las que aparecen en los envíos
 * recientes: con N=500 basta para cubrir el formulario vigente sin recorrer el historial entero.
 * ponytail: si un formulario cambia sus preguntas y las viejas dejan de verse, subir N o mirar
 * por fuente, no quitar el techo (el historial de un programa activo crece sin fin).
 */
export const ENVIOS_PARA_PREGUNTAS = 500;

/** Pasa un valor crudo de `respuestas` a texto, o `null` si no dice nada (misma regla que la ficha). */
function textoDeRespuesta(valor: unknown): string | null {
  if (valor === null || valor === "") return null;
  if (typeof valor === "string") return valor;
  if (typeof valor === "number" || typeof valor === "boolean") return String(valor);
  if (Array.isArray(valor)) {
    const partes = valor.map(textoDeRespuesta).filter((x): x is string => x !== null);
    return partes.length > 0 ? partes.join(", ") : null;
  }
  if (typeof valor === "object") return JSON.stringify(valor);
  return String(valor);
}

const esLlaveUtm = (llave: string): boolean => llave.trim().toLowerCase().startsWith("utm_");

/** Las llaves de respuesta de un envío que son preguntas de verdad (sin las UTM promovidas). */
function preguntasDeRespuestas(respuestas: unknown): [string, unknown][] {
  if (respuestas === null || typeof respuestas !== "object" || Array.isArray(respuestas)) return [];
  return Object.entries(respuestas as Record<string, unknown>).filter(
    ([llave]) => !esLlaveUtm(llave),
  );
}

/**
 * Las preguntas que el setter puede pedir como columnas extra en la lista de Leads (ticket 209):
 * las llaves distintas de `respuestas` que aparecen en los últimos `ENVIOS_PARA_PREGUNTAS` envíos
 * del programa. NUNCA se escribe un título de pregunta en el código (guardián de
 * `tests/ingesta-estado.test.ts`): salen de los datos. El programa es frontera (ADR 0043): solo
 * los envíos de leads de ESTE programa. Las UTM se omiten (ya tienen su propia columna, "Canal").
 */
export async function preguntasDisponiblesDelPrograma(db: Db, programId: string): Promise<string[]> {
  // Las llaves se sacan EN la base: antes se traian los 500 jsonb enteros (~450 KB) solo para
  // armar un Set de ~20 textos, y ese viaje era el 90 % del costo (la consulta en si, ~10 ms).
  // El corte de 500 envios y su orden son los mismos; solo cambia lo que viaja por la red.
  const recientes = db
    .select({ respuestas: submissions.respuestas })
    .from(submissions)
    .innerJoin(leads, eq(leads.id, submissions.leadId))
    .where(and(eq(leads.programId, programId), sql`jsonb_typeof(${submissions.respuestas}) = 'object'`))
    .orderBy(sql`${submissions.fechaEnvio} desc nulls last`, desc(submissions.createdAt))
    .limit(ENVIOS_PARA_PREGUNTAS)
    .as("recientes");
  const filas = await db
    .selectDistinct({ llave: sql<string>`jsonb_object_keys(${recientes.respuestas})` })
    .from(recientes);
  // El filtro de UTM se queda en JS (la misma regla que `preguntasDeRespuestas`, con su trim de Unicode).
  const llaves = filas.map((f) => f.llave).filter((llave) => !esLlaveUtm(llave));
  return llaves.sort((a, b) => a.localeCompare(b, "es"));
}

/**
 * Las respuestas del ÚLTIMO envío de cada lead pedido (ticket 209), para pintar las columnas extra
 * de la lista. Solo para los leads de la página en curso (`leadIds`): una consulta agrupada por
 * lote, sin subconsulta correlacionada dentro de una plantilla `sql` (se agrupa en memoria, que a
 * esta escala es gratis). El "último" se decide igual que el Canal de la lista: `fechaEnvio` y, en
 * empate, `createdAt`. El programa es frontera (ADR 0043): un envío cuyo lead es de otro programa
 * NO entra, aunque alguien pase un id ajeno. Las UTM se omiten (ya salen como "Canal").
 *
 * Devuelve, por lead, el mapa `pregunta -> texto` del último envío. Una pregunta que el envío no
 * trajo (o que vino vacía) simplemente no está en el mapa.
 */
export async function respuestasDelUltimoEnvio(
  db: Db,
  programId: string,
  leadIds: string[],
): Promise<Map<string, Record<string, string>>> {
  const resultado = new Map<string, Record<string, string>>();
  if (leadIds.length === 0) return resultado;
  const envios = await db
    .select({ leadId: submissions.leadId, respuestas: submissions.respuestas })
    .from(submissions)
    .innerJoin(leads, eq(leads.id, submissions.leadId))
    .where(and(eq(leads.programId, programId), inArray(submissions.leadId, leadIds)))
    .orderBy(sql`${submissions.fechaEnvio} desc nulls last`, desc(submissions.createdAt));
  // Gana el primero de cada lead: la consulta ya los trae del más nuevo al más viejo.
  for (const envio of envios) {
    if (!envio.leadId || resultado.has(envio.leadId)) continue;
    const porPregunta: Record<string, string> = {};
    for (const [llave, valor] of preguntasDeRespuestas(envio.respuestas)) {
      const texto = textoDeRespuesta(valor);
      if (texto !== null) porPregunta[llave] = texto;
    }
    resultado.set(envio.leadId, porPregunta);
  }
  return resultado;
}

/**
 * El teléfono por el que se sospecha un duplicado, por lead: el del resumen del lead y, si no lo
 * tiene, su teléfono de `lead_contactos` (el principal primero, luego el más antiguo). UNA respuesta
 * para la lista de Leads, Mi espacio y la ficha del deal (A-12): si dos lugares muestran la razón de
 * la misma sospecha, la sacan de aquí. Agrupa en memoria, sin subconsultas correlacionadas.
 */
export async function telefonosEnComun(db: Db, programId: string, leadIds: string[]): Promise<Map<string, string>> {
  const unicos = [...new Set(leadIds)];
  const telefonos = new Map<string, string>();
  if (unicos.length === 0) return telefonos;
  const resumen = await db
    .select({ leadId: leads.id, telefono: leads.telefono })
    .from(leads)
    .where(and(eq(leads.programId, programId), inArray(leads.id, unicos)));
  for (const r of resumen) if (r.telefono) telefonos.set(r.leadId, r.telefono);
  const faltan = unicos.filter((id) => !telefonos.has(id));
  if (faltan.length === 0) return telefonos;
  const contactos = await db
    .select({ leadId: leadContactos.leadId, valor: leadContactos.valor })
    .from(leadContactos)
    .where(and(
      eq(leadContactos.programId, programId),
      eq(leadContactos.tipo, "telefono"),
      inArray(leadContactos.leadId, faltan),
    ))
    .orderBy(desc(leadContactos.esPrincipal), asc(leadContactos.createdAt));
  for (const c of contactos) if (!telefonos.has(c.leadId)) telefonos.set(c.leadId, c.valor);
  return telefonos;
}

/** Un correo que entró por teléfono y nadie confirmó: la lista de "posibles duplicados" (072). */
export interface PosibleDuplicado {
  contactoId: string;
  leadId: string;
  nombreLead: string | null;
  correoPrincipal: string;
  correoSinConfirmar: string;
  /** La razón de la sospecha: el teléfono del lead por el que entró el correo (A-12, P-1). */
  telefonoEnComun: string | null;
  creadoEn: Date;
  /** El dueño del deal abierto del lead, o `null` si no hay deal abierto o no tiene dueño (186). */
  duenoUserId?: string | null;
}

/** Por defecto 25 por página, como la lista de Leads (ticket 186, decisión 3). */
export const DUPLICADOS_POR_PAGINA = 25;

export interface OpcionesDuplicados {
  /** El closer ve solo los duplicados cuyo deal abierto es SUYO; administra no pasa nada (todos). */
  duenoUserId?: string;
  /** Desde 0. */
  pagina?: number;
  porPagina?: number;
}

/** From, joins y predicado unicos de la lista y sus conteos. */
function posiblesDuplicadosDesde(
  db: Db,
  seleccion: SelectedFieldsFlat,
  programIds: string[],
  duenoUserId?: string,
) {
  const condiciones: (SQL | undefined)[] = [
    inArray(leadContactos.programId, programIds),
    inArray(leads.programId, programIds),
    eq(leadContactos.tipo, "correo"),
    eq(leadContactos.confirmado, false),
  ];
  if (duenoUserId) condiciones.push(eq(deals.ownerUserId, duenoUserId));
  return db
    .select(seleccion)
    .from(leadContactos)
    .innerJoin(leads, eq(leads.id, leadContactos.leadId))
    .leftJoin(deals, and(
      eq(deals.leadId, leads.id),
      eq(deals.programId, leads.programId),
      notInArray(deals.etapa, ["ganado_completo", "cierre_perdido"]),
      vigente(deals),
    ))
    .where(and(...condiciones));
}

/** Cuantos leads tienen un posible duplicado, por programa. Misma condicion que la lista; una consulta. */
export async function leadsConPosibleDuplicado(db: Db, programIds: string[]): Promise<Map<string, number>> {
  if (programIds.length === 0) return new Map();
  const filas = await posiblesDuplicadosDesde(db, {
    programId: leads.programId,
    n: sql<number>`count(distinct ${leads.id})::int`,
  }, programIds).groupBy(leads.programId) as { programId: string; n: number }[];
  return new Map(filas.map((fila) => [fila.programId, fila.n]));
}

/**
 * Los posibles duplicados del programa (072, 186), paginados en el servidor. El closer ve solo
 * los de SUS deals (`duenoUserId`); quien administra ve los del programa (sin `duenoUserId`).
 * El dueño es el del deal abierto del lead (misma frontera que
 * `deals_uno_abierto_por_lead_y_programa_idx`: etapa no en Completo/Cierre Perdido, no anulado).
 */
export async function posiblesDuplicadosDelPrograma(
  db: Db,
  programId: string,
  opciones: OpcionesDuplicados = {},
): Promise<{ total: number; filas: PosibleDuplicado[] }> {
  const porPagina = opciones.porPagina ?? DUPLICADOS_POR_PAGINA;
  const pagina = Math.max(0, opciones.pagina ?? 0);

  const seleccion = {
    contactoId: leadContactos.id,
    leadId: leads.id,
    nombreLead: leads.nombre,
    correoPrincipal: leads.emailNormalizado,
    correoSinConfirmar: leadContactos.valor,
    creadoEn: leadContactos.createdAt,
    duenoUserId: deals.ownerUserId,
  };
  const [{ total }] = await posiblesDuplicadosDesde(
    db,
    { total: count() },
    [programId],
    opciones.duenoUserId,
  ) as { total: number }[];
  const filas = await posiblesDuplicadosDesde(db, seleccion, [programId], opciones.duenoUserId)
    .orderBy(desc(leadContactos.createdAt))
    .limit(porPagina)
    .offset(pagina * porPagina) as Omit<PosibleDuplicado, "telefonoEnComun">[];

  const telefonos = await telefonosEnComun(db, programId, filas.map((f) => f.leadId));
  return { total, filas: filas.map((f) => ({ ...f, telefonoEnComun: telefonos.get(f.leadId) ?? null })) };
}
