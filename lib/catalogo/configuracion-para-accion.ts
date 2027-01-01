import { and, eq, inArray, isNull } from "drizzle-orm";
import { NOMBRE_DE_AREA } from "@/lib/atribucion/canal";
import { cohorts, objetivos, programs, umbralesAlerta } from "@/lib/db/schema";
import { huellaDeEstado } from "@/lib/db/huella";
import type { Db } from "@/lib/db/tipos";
import { num } from "@/lib/format";
import { membresiasParaSetter } from "@/lib/deals/setter-por-defecto";
import type { MapeoColumnas } from "@/lib/ingesta/mapeo-de-columnas";
import { DEFINICION_METRICAS_OBJETIVO, type MetricaObjetivo } from "@/lib/objetivos/metricas";
import { NOMBRE_DE_METRICA_CON_UMBRAL, type MetricaConUmbral } from "./umbrales";

/**
 * Lecturas de objetivos y umbrales para las acciones del MCP (ticket 386, configuración): el estado que se muestra
 * antes de confirmar y la huella que detecta un cambio entre la vista previa y el sí. Vive aquí y no en `lib/mcp/`
 * porque el guardián del MCP prohíbe el SQL fuera de token, sesión, bitácora y vistas previas.
 */


export async function leerCohorteParaAccion(db: Db, id: string) {
  const [cohorte] = await db
    .select({ id: cohorts.id, programId: cohorts.programId, codigo: cohorts.codigo })
    .from(cohorts)
    .where(eq(cohorts.id, id));
  return cohorte ?? null;
}

/**
 * El objetivo por lo que lo identifica ante una persona: cohorte, métrica y área (el índice único de la tabla). Ninguna
 * lectura del MCP lista ids de objetivos, así que las acciones se piden por esta clave y no por un id que nadie tiene.
 */
export async function leerObjetivoPorClaveParaAccion(
  db: Db,
  clave: { cohortId: string; metrica: MetricaObjetivo; area: string | null },
  bloquear = false,
) {
  const consulta = db.select().from(objetivos).where(and(
    eq(objetivos.cohortId, clave.cohortId),
    eq(objetivos.metrica, clave.metrica),
    clave.area === null ? isNull(objetivos.area) : eq(objetivos.area, clave.area),
  ));
  const [fila] = bloquear ? await consulta.for("update") : await consulta;
  return fila ?? null;
}

type FilaObjetivo = { metrica: MetricaObjetivo; area: string | null; meta: string | number; aceptable: string | number | null };

/** Un valor con su unidad visible: la moneda se dice (COP), nunca se convierte. */
export function valorDeObjetivoConUnidad(metrica: MetricaObjetivo, valor: string | number): string {
  const { unidad } = DEFINICION_METRICAS_OBJETIVO[metrica];
  const numero = Number(valor);
  if (unidad === "COP") return `${num(numero)} COP`;
  if (unidad === "razon") return `${num(numero, 2)} ×`;
  if (unidad === "porcentaje") return `${num(numero, 2)}%`;
  return num(numero, 2);
}

/** Cómo lo lee la pantalla: «verde hasta/desde X», «amarillo hasta/desde Y», con el área como ella (Total si no hay). */
export function resumenDeObjetivo(fila: FilaObjetivo) {
  const definicion = DEFINICION_METRICAS_OBJETIVO[fila.metrica];
  const preposicion = definicion.sentido === "menor_es_mejor" ? "hasta" : "desde";
  return {
    metrica: definicion.nombre,
    area: fila.area === null ? "Total" : NOMBRE_DE_AREA[fila.area as keyof typeof NOMBRE_DE_AREA] ?? fila.area,
    verde: `${preposicion} ${valorDeObjetivoConUnidad(fila.metrica, fila.meta)}`,
    amarillo: fila.aceptable === null ? null : `${preposicion} ${valorDeObjetivoConUnidad(fila.metrica, fila.aceptable)}`,
  };
}

/**
 * La huella de un objetivo: su cohorte y la fila de esa cohorte, métrica y área, o su ausencia (un alta concurrente la
 * cambia). Solo esa fila: un lote de varias métricas de la misma cohorte no se rechaza porque aplicar una cambió otra.
 */
export async function huellaDeObjetivoParaAccion(
  db: Db,
  clave: { cohortId: string; metrica: MetricaObjetivo; area: string | null },
  bloquear?: true,
): Promise<string | null> {
  const consulta = db.select({ id: cohorts.id }).from(cohorts).where(eq(cohorts.id, clave.cohortId));
  const [cohorte] = bloquear ? await consulta.for("update") : await consulta;
  if (!cohorte) return null;
  return huellaDeEstado({ cohorte, objetivo: await leerObjetivoPorClaveParaAccion(db, clave, bloquear === true) });
}

/** Copiar mira las dos cohortes: la de origen (lo que se copia) y la de destino (que debe seguir vacía). */
export async function huellaDeCopiaDeObjetivos(
  db: Db,
  ids: { desdeCohorteId: string; haciaCohorteId: string },
  bloquear?: true,
): Promise<string | null> {
  const consulta = db.select({ id: cohorts.id }).from(cohorts).where(inArray(cohorts.id, [ids.desdeCohorteId, ids.haciaCohorteId]));
  const encontradas = bloquear ? await consulta.for("update") : await consulta;
  if (encontradas.length < new Set([ids.desdeCohorteId, ids.haciaCohorteId]).size) return null;
  const consultaFilas = db.select().from(objetivos).where(inArray(objetivos.cohortId, [ids.desdeCohorteId, ids.haciaCohorteId]));
  const filas = bloquear ? await consultaFilas.for("update") : await consultaFilas;
  return huellaDeEstado(filas.sort((a, b) => a.id.localeCompare(b.id)));
}

export async function leerUmbralParaAccion(db: Db, programId: string, metrica: MetricaConUmbral, bloquear = false) {
  const consulta = db.select().from(umbralesAlerta)
    .where(and(eq(umbralesAlerta.programId, programId), eq(umbralesAlerta.metrica, metrica)));
  const [fila] = bloquear ? await consulta.for("update") : await consulta;
  return fila ?? null;
}

export function resumenDeUmbral(fila: { metrica: MetricaConUmbral; aceptable: string | number; diasSeguidos: number; activo: boolean }) {
  return {
    metrica: NOMBRE_DE_METRICA_CON_UMBRAL[fila.metrica],
    // Como la pantalla (`bajo ${aceptable}%`): 80 sin ceros sobrantes.
    aceptable: `${Number(fila.aceptable)}% de cumplimiento`,
    dias_seguidos: `${fila.diasSeguidos} días hábiles seguidos`,
    activo: fila.activo,
  };
}

/** Un solo umbral por programa y métrica: la huella es esa fila (o su ausencia, que también es un estado). */
export async function huellaDeUmbral(db: Db, programId: string, metrica: MetricaConUmbral, bloquear?: true): Promise<string> {
  return huellaDeEstado(await leerUmbralParaAccion(db, programId, metrica, bloquear === true));
}

// ─────────────────────────────────────────────── programa y setter por defecto (386, configuración, tanda 2)

/** Los datos generales del programa que la pestaña Programa edita; nunca el token ni la clave de Calendly. */
export async function leerProgramaGeneralParaAccion(db: Db, id: string, bloquear = false) {
  const consulta = db.select({
    id: programs.id,
    nombre: programs.nombre,
    slug: programs.slug,
    webUrl: programs.webUrl,
    calendlyUrl: programs.calendlyUrl,
    diasSinActividad: programs.diasSinActividad,
    muestraMinimaConversion: programs.muestraMinimaConversion,
    cortePagoRapidoDias: programs.cortePagoRapidoDias,
    metaLeadsDia: programs.metaLeadsDia,
    exigeCedula: programs.exigeCedula,
    fluxiRuleKey: programs.fluxiRuleKey,
  }).from(programs).where(eq(programs.id, id));
  const [fila] = bloquear ? await consulta.for("update") : await consulta;
  return fila ?? null;
}

type FilaProgramaGeneral = NonNullable<Awaited<ReturnType<typeof leerProgramaGeneralParaAccion>>>;

/**
 * Las etiquetas en español de lo que la edición del programa muestra, una sola vez: las llaves son las de la entrada de
 * `editar_programa` y la persona nunca ve nombres de campo. Es la fuente de la vista previa (`resumenDePrograma`) y de la frase del
 * cambio (`etiquetaDeCampoDePrograma`).
 */
const ETIQUETA_DE_CAMPO_DE_PROGRAMA = {
  nombre: "Nombre",
  web_url: "Página web",
  dias_sin_actividad: "Estancado tras",
  muestra_minima_conversion: "Muestra mínima de conversión",
  corte_pago_rapido_dias: "Pago rápido",
  meta_leads_dia: "Meta de leads por día",
  exige_cedula: "Exige cédula",
  identificador_fluxi: "Identificador de Fluxi",
} as const;

export type CampoDeProgramaVisible = keyof typeof ETIQUETA_DE_CAMPO_DE_PROGRAMA;

export const etiquetaDeCampoDePrograma = (campo: CampoDeProgramaVisible) => ETIQUETA_DE_CAMPO_DE_PROGRAMA[campo];

/** Como lo lee la pestaña Programa: valores con su unidad y lo no definido dicho como «sin definir», no callado. */
export function resumenDePrograma(fila: Pick<FilaProgramaGeneral, "nombre" | "webUrl" | "diasSinActividad" | "muestraMinimaConversion" | "cortePagoRapidoDias" | "metaLeadsDia" | "exigeCedula" | "fluxiRuleKey">): Record<CampoDeProgramaVisible, string> {
  return {
    nombre: fila.nombre,
    web_url: fila.webUrl ?? "sin definir",
    dias_sin_actividad: `${fila.diasSinActividad} días hábiles sin actividad`,
    muestra_minima_conversion: `${fila.muestraMinimaConversion} personas con cita`,
    corte_pago_rapido_dias: fila.cortePagoRapidoDias == null ? "sin definir" : `hasta ${fila.cortePagoRapidoDias} días hábiles tras la cita`,
    meta_leads_dia: fila.metaLeadsDia == null ? "sin meta" : `${fila.metaLeadsDia} leads por día hábil`,
    exige_cedula: fila.exigeCedula ? "sí" : "no",
    identificador_fluxi: fila.fluxiRuleKey ?? "sin definir",
  };
}

/** La huella del programa es su fila de datos generales: una edición concurrente la cambia. */
export async function huellaDeProgramaGeneral(db: Db, id: string, bloquear?: true): Promise<string | null> {
  const fila = await leerProgramaGeneralParaAccion(db, id, bloquear === true);
  return fila ? huellaDeEstado(fila) : null;
}

/** Lo del programa que se cambia aparte de sus datos generales: si está activo y su plantilla del lead. */
export async function leerEstadoYPlantillaParaAccion(db: Db, id: string, bloquear = false) {
  const consulta = db.select({ id: programs.id, nombre: programs.nombre, activo: programs.activo, plantillaLead: programs.plantillaLead })
    .from(programs).where(eq(programs.id, id));
  const [fila] = bloquear ? await consulta.for("update") : await consulta;
  return fila ? { ...fila, plantillaLead: (fila.plantillaLead ?? {}) as MapeoColumnas } : null;
}

export async function huellaDeEstadoYPlantilla(db: Db, id: string, bloquear?: true): Promise<string | null> {
  const fila = await leerEstadoYPlantillaParaAccion(db, id, bloquear === true);
  return fila ? huellaDeEstado(fila) : null;
}

/** Crear un programa no tiene fila previa: su huella son los nombres y slugs ya usados, para ver un alta concurrente. */
export async function huellaDeProgramasExistentes(db: Db): Promise<string> {
  const filas = await db.select({ nombre: programs.nombre, slug: programs.slug }).from(programs).orderBy(programs.slug);
  return huellaDeEstado(filas);
}

/**
 * La huella del setter: las membresías del programa, con la marca y los datos que deciden si alguien puede serlo.
 * Lee las filas marcadas crudas a propósito: es control de concurrencia (detecta cualquier cambio entre la vista previa y el sí),
 * no una cifra de negocio; «quién es el setter» lo dice `setterPorDefectoDelPrograma`, la definición única.
 */
export async function huellaDeSetterPorDefecto(db: Db, programId: string, bloquear?: true): Promise<string | null> {
  const [programa] = await db.select({ id: programs.id }).from(programs).where(eq(programs.id, programId));
  if (!programa) return null;
  const filas = await membresiasParaSetter(db, programId, bloquear === true);
  return huellaDeEstado(filas.sort((a, b) => a.userId.localeCompare(b.userId)));
}
