import {
  etapaDealEnum,
  pendienteDealEnum,
  tipoMotivoEnum,
  type EtapaDeal,
  type PendienteVigente,
} from "@/lib/db/schema";

export type { EtapaDeal };
/** Los pendientes que existen hoy (ADR 0153): `reagenda | seguimiento`. Es el tipo de todo el codigo vivo. */
export type PendienteDeal = PendienteVigente;
/** Lo que puede leerse en una fila vieja de historial: ademas de los vigentes, `proxima_cohorte` (ADR 0153). */
export type PendienteHistorico = (typeof pendienteDealEnum.enumValues)[number];
export type TipoMotivo = (typeof tipoMotivoEnum.enumValues)[number];
export type QuienMueve = "sistema" | "closer" | "ambos";

export const ETAPAS: readonly EtapaDeal[] = etapaDealEnum.enumValues;
export const PENDIENTES = ["reagenda", "seguimiento"] as const satisfies readonly PendienteDeal[];
export const ETAPAS_EN_ORDEN: readonly EtapaDeal[] = [
  "potencial", "registrado", "en_gestion", "contactado", "calificado", "agendado",
  "atendido", "compromiso_verbal", "ganado_parcial", "ganado_completo", "cierre_perdido", "a_futuro",
];
export const ETAPAS_DE_SETTEO: readonly EtapaDeal[] = [
  "potencial", "registrado", "en_gestion", "contactado", "calificado",
];
export const ETAPAS_VENDIDAS: readonly EtapaDeal[] = ["ganado_parcial", "ganado_completo"];

/**
 * Gemela en memoria del predicado de venta (352, DA-1): un deal es venta HOY si su etapa actual es
 * Abonado o Completo. La gemela SQL es `etapaVendida()` en `lib/queries/metricas-filtros.ts`; quien
 * cuente ventas pregunta aqui o alla, nunca con su propia lista de etapas.
 */
export function esEtapaVendida(etapa: EtapaDeal | string): boolean {
  return (ETAPAS_VENDIDAS as readonly string[]).includes(etapa);
}

export const NOMBRE_DE_ETAPA: Readonly<Record<EtapaDeal, string>> = {
  potencial: "Potencial", registrado: "Registrado", en_gestion: "En gestión",
  contactado: "Contactado", calificado: "Calificado", agendado: "Agendado",
  atendido: "Atendido", compromiso_verbal: "Compromiso Verbal",
  ganado_parcial: "Ganado Pago Parcial", ganado_completo: "Ganado Pagado Completo",
  cierre_perdido: "Cierre perdido",
  a_futuro: "A futuro",
};
export const NOMBRE_DE_PENDIENTE: Readonly<Record<PendienteDeal, string>> = {
  reagenda: "Reagendar", seguimiento: "Hacer seguimiento",
};
/**
 * Solo para LEER historia: el `change_log` y las notas viejas conservan `proxima_cohorte` (ADR 0153) y la ficha
 * sigue mostrándolo con su nombre. El código vivo nunca pone ese valor; usa `NOMBRE_DE_PENDIENTE`.
 */
export const NOMBRE_DE_PENDIENTE_HISTORICO: Readonly<Record<PendienteHistorico, string>> = {
  ...NOMBRE_DE_PENDIENTE, proxima_cohorte: "Próxima cohorte",
};

export type ColumnaDelTablero = EtapaDeal;

/**
 * Las vistas del Kanban (ADR 0103): qué columnas se muestran. No son permisos ni filtros: no
 * esconden datos ni cambian las cifras de una columna. Una vista nueva es una fila más aquí.
 */
export const VISTAS_DEL_TABLERO = ["llamada", "setteo", "todo"] as const;
export type VistaDelTablero = (typeof VISTAS_DEL_TABLERO)[number];
export const VISTA_PREDETERMINADA: VistaDelTablero = "todo";
export const NOMBRE_DE_VISTA: Readonly<Record<VistaDelTablero, string>> = {
  llamada: "Llamada", setteo: "Setteo", todo: "Todo",
};
/** Lo que cierra un deal sin pasar por llamada: el setter negocia y cobra por chat (E5, E6). */
const CIERRE_SIN_LLAMADA: readonly EtapaDeal[] = ["compromiso_verbal", "ganado_parcial", "ganado_completo", "cierre_perdido", "a_futuro"];
export const COLUMNAS_DE_VISTA: Readonly<Record<VistaDelTablero, readonly ColumnaDelTablero[]>> = {
  llamada: ETAPAS_EN_ORDEN.slice(ETAPAS_EN_ORDEN.indexOf("agendado")),
  setteo: [...ETAPAS_DE_SETTEO, ...CIERRE_SIN_LLAMADA],
  todo: ETAPAS_EN_ORDEN,
};

export interface FlechaBase {
  readonly id: string;
  readonly quien: QuienMueve;
  readonly exigeMotivo: boolean;
  readonly tipoDeMotivo: TipoMotivo | null;
}
export interface Transicion extends FlechaBase {
  readonly tipo: "etapa";
  readonly de: EtapaDeal;
  readonly a: EtapaDeal;
  readonly soloConPendiente: boolean;
}
export interface TransicionPendiente extends FlechaBase {
  readonly tipo: "pendiente";
  readonly etapa: EtapaDeal;
  readonly pone: PendienteDeal | null;
}
export interface FlechaCorreccion extends FlechaBase {
  readonly tipo: "etapa";
  readonly id: "CORR";
  readonly soloConPendiente: false;
}

export const FLECHA_CORRECCION: FlechaCorreccion = {
  tipo: "etapa",
  id: "CORR",
  quien: "closer",
  exigeMotivo: false,
  tipoDeMotivo: null,
  soloConPendiente: false,
};

/** Destinos libres de una corrección manual o de un deshacer. */
export function destinosDeCorreccion(etapaActual: EtapaDeal): EtapaDeal[] {
  if ((ETAPAS_VENDIDAS as readonly EtapaDeal[]).includes(etapaActual)
    || etapaActual === "cierre_perdido"
    || etapaActual === "a_futuro") return [];
  return ETAPAS.filter((etapa) =>
    etapa !== etapaActual
    && etapa !== "ganado_parcial"
    && etapa !== "ganado_completo"
    && etapa !== "cierre_perdido"
    && etapa !== "a_futuro");
}

/** Deshacer un movimiento es volver a la etapa de antes: solo se puede si esa etapa es un destino libre desde la de hoy. */
export function puedeVolverALaEtapa(etapaDeHoy: EtapaDeal, etapaDeAntes: EtapaDeal | null): boolean {
  return etapaDeAntes != null && destinosDeCorreccion(etapaDeHoy).includes(etapaDeAntes);
}

type FilaEtapa = readonly [string, EtapaDeal | readonly EtapaDeal[], EtapaDeal | readonly EtapaDeal[], QuienMueve,
  { motivo?: TipoMotivo; soloConPendiente?: boolean }?];
type FilaPendiente = readonly [string, EtapaDeal | readonly EtapaDeal[], PendienteDeal, QuienMueve, TipoMotivo?];

const SE_PUEDEN_PERDER: readonly EtapaDeal[] = [
  "potencial", "registrado", "en_gestion", "contactado", "calificado", "agendado",
  "atendido", "compromiso_verbal", "ganado_parcial",
];
const FILAS_ETAPA: readonly FilaEtapa[] = [
  ["S1", "potencial", "registrado", "sistema"],
  ["S2", "potencial", "calificado", "sistema"],
  ["S3", "registrado", "calificado", "sistema"],
  ["E1", ["potencial", "registrado"], "en_gestion", "ambos"],
  ["E2", "en_gestion", "contactado", "sistema"],
  ["E3", ["en_gestion", "contactado"], "calificado", "closer"],
  ["E4", ETAPAS_DE_SETTEO, "agendado", "ambos"],
  ["E5", ["contactado", "calificado"], "compromiso_verbal", "closer"],
  ["E6", ["contactado", "calificado"], ["ganado_parcial", "ganado_completo"], "sistema"],
  ["E7", "agendado", "agendado", "ambos"],
  ["E8", "agendado", "atendido", "ambos"],
  ["E9", "atendido", "agendado", "ambos", { soloConPendiente: true }],
  ["E10", "atendido", "compromiso_verbal", "closer"],
  ["E11", "atendido", ["ganado_parcial", "ganado_completo"], "sistema"],
  ["E12", "compromiso_verbal", ["ganado_parcial", "ganado_completo"], "sistema"],
  ["E13", "ganado_parcial", "ganado_completo", "sistema"],
  ["E14", "atendido", "atendido", "sistema", { soloConPendiente: true }],
  ["RETRO", "compromiso_verbal", ["atendido", "contactado", "calificado"], "closer", { motivo: "retroceso" }],
  ["F", [...SE_PUEDEN_PERDER, "cierre_perdido"], "a_futuro", "closer", { motivo: "a_futuro" }],
  ["RF", "a_futuro", ["en_gestion", "agendado"], "closer", { motivo: "recuperacion" }],
  ["P", [...SE_PUEDEN_PERDER, "a_futuro"], "cierre_perdido", "closer", { motivo: "perdida" }],
  ["R", "cierre_perdido", ["en_gestion", "agendado"], "closer", { motivo: "recuperacion" }],
  ["A1", "ganado_parcial", ["contactado", "calificado", "atendido", "compromiso_verbal"], "sistema"],
  ["A2", "ganado_completo", "ganado_parcial", "sistema"],
];
/**
 * S4 vive fuera de `FILAS_ETAPA`: Calificado → Ganado ya pertenece a E6 y el índice
 * general rechaza correctamente dos flechas para el mismo par. Esta tabla solo la
 * consulta la puerta explícita de venta directa.
 */
const FILAS_VENTA_DIRECTA: readonly FilaEtapa[] = [
  ["S4", ["potencial", "registrado", "calificado"], ["ganado_parcial", "ganado_completo"], "sistema"],
];
/**
 * DV (ticket 242, D-3): una devolución TOTAL deja el deal en Cierre perdido. Vive fuera de `FILAS_ETAPA` por lo mismo
 * que S4: Ganado Pago Parcial → Cierre perdido ya es la P del closer, y desde Ganado Pagado Completo ninguna persona
 * pierde un deal. La toma solo el sistema, por la puerta explícita de `registrarDevolucion`, con el motivo de pérdida
 * que elige quien registra la devolución (el código no decide por el nombre de una fila del catálogo).
 */
const FILAS_DEVOLUCION: readonly FilaEtapa[] = [
  ["DV", ["ganado_parcial", "ganado_completo"], "cierre_perdido", "sistema", { motivo: "perdida" }],
];
const FILAS_PENDIENTE: readonly FilaPendiente[] = [
  ["PR1", "agendado", "reagenda", "sistema"],
  ["PR2", "atendido", "reagenda", "closer", "reagenda"],
  ["PS1", "atendido", "seguimiento", "closer"],
  ["PS2", "calificado", "seguimiento", "closer"],
  ["PS3", "compromiso_verbal", "seguimiento", "closer"],
];

const comoLista = <T>(valor: T | readonly T[]): readonly T[] => Array.isArray(valor) ? valor as readonly T[] : [valor as T];
export const TRANSICIONES: readonly Transicion[] = FILAS_ETAPA.flatMap(([id, de, a, quien, opciones]) =>
  comoLista(de).flatMap((origen) => comoLista(a).map((destino) => ({
    tipo: "etapa" as const, id, de: origen, a: destino, quien,
    exigeMotivo: opciones?.motivo != null, tipoDeMotivo: opciones?.motivo ?? null,
    soloConPendiente: opciones?.soloConPendiente ?? false,
  }))),
);
const TRANSICIONES_VENTA_DIRECTA: readonly Transicion[] = FILAS_VENTA_DIRECTA.flatMap(
  ([id, de, a, quien, opciones]) => comoLista(de).flatMap((origen) => comoLista(a).map((destino) => ({
    tipo: "etapa" as const, id, de: origen, a: destino, quien,
    exigeMotivo: opciones?.motivo != null, tipoDeMotivo: opciones?.motivo ?? null,
    soloConPendiente: opciones?.soloConPendiente ?? false,
  }))),
);
const TRANSICIONES_DEVOLUCION: readonly Transicion[] = FILAS_DEVOLUCION.flatMap(
  ([id, de, a, quien, opciones]) => comoLista(de).flatMap((origen) => comoLista(a).map((destino) => ({
    tipo: "etapa" as const, id, de: origen, a: destino, quien,
    exigeMotivo: opciones?.motivo != null, tipoDeMotivo: opciones?.motivo ?? null,
    soloConPendiente: opciones?.soloConPendiente ?? false,
  }))),
);
export const TRANSICIONES_PENDIENTE: readonly TransicionPendiente[] = FILAS_PENDIENTE.flatMap(
  ([id, etapa, pone, quien, motivo]) => comoLista(etapa).map((e) => ({
    tipo: "pendiente" as const, id, etapa: e, pone, quien,
    exigeMotivo: motivo != null, tipoDeMotivo: motivo ?? null,
  })),
);

/** Las listas de motivos que alguna flecha exige: sin un motivo activo de cada una, esa flecha no se puede usar. */
export const TIPOS_DE_MOTIVO_EXIGIDOS: ReadonlySet<TipoMotivo> = new Set(
  [...TRANSICIONES, ...TRANSICIONES_PENDIENTE].flatMap((t) => t.tipoDeMotivo ?? []),
);

const claveEtapa = (de: EtapaDeal, a: EtapaDeal) => `${de}>${a}`;
const clavePendiente = (etapa: EtapaDeal, pone: PendienteDeal | null) => `${etapa}>${pone ?? "null"}`;
const INDICE_ETAPA = new Map<string, Transicion>();
for (const t of TRANSICIONES) {
  const clave = claveEtapa(t.de, t.a);
  if (INDICE_ETAPA.has(clave)) throw new Error(`Transición duplicada ${t.de} → ${t.a}.`);
  INDICE_ETAPA.set(clave, t);
}
const INDICE_PENDIENTE = new Map<string, TransicionPendiente>();
for (const t of TRANSICIONES_PENDIENTE) {
  const clave = clavePendiente(t.etapa, t.pone);
  if (INDICE_PENDIENTE.has(clave)) throw new Error(`Transición de pendiente duplicada ${t.etapa} → ${t.pone}.`);
  INDICE_PENDIENTE.set(clave, t);
}

export function transicion(de: EtapaDeal, a: EtapaDeal): Transicion | null {
  return INDICE_ETAPA.get(claveEtapa(de, a)) ?? null;
}
export function transicionDeVentaDirecta(de: EtapaDeal, a: EtapaDeal): Transicion | null {
  return TRANSICIONES_VENTA_DIRECTA.find((t) => t.de === de && t.a === a) ?? null;
}
export function transicionDeDevolucion(de: EtapaDeal, a: EtapaDeal): Transicion | null {
  return TRANSICIONES_DEVOLUCION.find((t) => t.de === de && t.a === a) ?? null;
}
/**
 * ¿La devolución es TOTAL (242, D-3)? Lo es si deja en cero lo abonado NETO de todo el deal (`saldosDeLineas`, abonos
 * menos devoluciones vigentes). Pura y sin base: el servidor y la pantalla deciden con la misma regla. En centavos, para
 * que 299.99 + 0.01 no quede en 1e-14.
 */
export function esDevolucionTotal(abonadoNetoDelDeal: number, monto: number): boolean {
  return Math.round(monto * 100) >= Math.round(abonadoNetoDelDeal * 100);
}
/**
 * ¿Esta devolución cierra el deal? Total y desde una etapa con la flecha DV (Ganado). Es la que exige el motivo de
 * pérdida: la pantalla muestra el selector con esta misma pregunta.
 */
export function devolucionCierraElDeal(etapa: EtapaDeal, abonadoNetoDelDeal: number, monto: number): boolean {
  return esDevolucionTotal(abonadoNetoDelDeal, monto) && transicionDeDevolucion(etapa, "cierre_perdido") != null;
}
export function transicionPendiente(etapa: EtapaDeal, pone: PendienteDeal): TransicionPendiente | null {
  return INDICE_PENDIENTE.get(clavePendiente(etapa, pone)) ?? null;
}
/** Pendientes que el gesto Anotar puede ofrecer, derivados de las flechas PS* y PR*. */
export function pendientesParaAnotar(etapa: EtapaDeal): PendienteDeal[] {
  return TRANSICIONES_PENDIENTE
    .filter((t) => t.etapa === etapa
      && t.pone != null
      && /^(PS|PR)/.test(t.id))
    .map((t) => t.pone as PendienteDeal);
}
export function unaCitaMueveAAgendado(etapa: EtapaDeal, pendiente: PendienteDeal | null): boolean {
  return ETAPAS_DE_SETTEO.includes(etapa) || ((etapa === "agendado" || etapa === "atendido") && pendiente != null);
}
export function esTransicionPermitida(de: EtapaDeal, a: EtapaDeal): boolean { return INDICE_ETAPA.has(claveEtapa(de, a)); }
export function siguientesDe(de: EtapaDeal): EtapaDeal[] { return ETAPAS.filter((a) => esTransicionPermitida(de, a)); }
export function aceptaAbono(etapa: EtapaDeal): boolean {
  return etapa === "ganado_parcial"
    || transicion(etapa, "ganado_parcial") != null
    || transicion(etapa, "ganado_completo") != null;
}
