import type { z } from "zod";
import type { Db } from "@/lib/db/tipos";
import type { AnotarReserva } from "@/lib/deals/agendar-llamada";
import type { ActorDeMovimiento } from "@/lib/deals/mover-deal";
import type { ReservasDeCitas } from "@/lib/deshacer/anulacion";
import type { EventoDeshacible } from "@/lib/deshacer/deshacer";
import type { SujetoDeAccionMcp } from "@/lib/mcp/herramientas/tipos";
import type { PuertaDelPrograma } from "@/lib/deals/alcance";
import type { CreadoMcp } from "./creados";
import { identidadDeComprobante } from "@/lib/abonos/comprobante-repetido";

/** Antepuesta a los textos de un `ejemplo` que, tal cual, crearía datos basura: `preparar_accion` no los acepta. */
export const MARCA_DE_EJEMPLO = "(ejemplo)";

export function usaValoresDeEjemplo(valor: unknown): boolean {
  if (typeof valor === "string") return valor.startsWith(MARCA_DE_EJEMPLO);
  if (Array.isArray(valor)) return valor.some(usaValoresDeEjemplo);
  return valor !== null && typeof valor === "object" && Object.values(valor).some(usaValoresDeEjemplo);
}

export interface ObjetivoAccionMcp {
  id: string;
  [clave: string]: unknown;
}

export interface RevisionAccionMcp {
  antes: Record<string, unknown> | null;
  despues: Record<string, unknown> | null;
  sePuedeAplicar: boolean;
  razon: string | null;
  /**
   * Lo que la persona lee antes de confirmar (`texto_para_la_persona`). `resumen` es obligatorio, en todo retorno de
   * `revisar` también cuando no se puede aplicar: una frase que nombra cada valor que se guardará, así nadie confirma a ciegas.
   */
  detalle: { resumen: string; aviso?: string; [clave: string]: unknown };
  /**
   * El dinero que la fila cambia, cada monto con su moneda: el centro lo nombra en el texto y en `dinero` de la fila, como
   * hace con la etapa. Todo monto sin unidad en `antes` o `despues` (`saldo`, `comision`...) va aquí, o la vista previa falla;
   * también si la fila no se puede aplicar (`despues: null`), y entonces el centro no lo nombra.
   */
  dinero?: DineroDeLaRevisionMcp;
  efectoExterno?: boolean;
  /** Qué hace afuera esta fila, si difiere de `queHaceAfuera` de la acción (cancela la cita de una fecha concreta). */
  queHaceAfuera?: string;
  aviso?: string;
}

export interface DineroMcp {
  valor: number;
  moneda: string;
}

/** Cómo lee la persona cada concepto de dinero de una vista previa, en el orden en que se nombran. */
export const CONCEPTOS_DE_DINERO = {
  valor_vendido: "valor vendido",
  descuento: "descuento",
  saldo: "saldo",
  comision: "comisión",
} as const;
export type ConceptoDeDineroMcp = keyof typeof CONCEPTOS_DE_DINERO;
/** `null` es «sin calcular» (sin valor vendido, o abonos en otra moneda), nunca cero. */
export type DineroDeLaRevisionMcp = Partial<Record<ConceptoDeDineroMcp, { antes: DineroMcp | null; despues: DineroMcp | null }>>;

/**
 * Lo que una fila de un lote cambia y otra fila no puede repetir: el registro que cambia y lo que no se repite
 * entre filas, como un comprobante. `nombre` es cómo lo lee la persona («la llamada»).
 */
export interface LlaveDeRepetidoMcp {
  nombre: string;
  valor: string;
}

/** Un id sin mayúsculas ni espacios de borde: el mismo id escrito distinto es la misma llave. */
export const llave = (nombre: string, valor: unknown): LlaveDeRepetidoMcp => ({ nombre, valor: String(valor).trim().toLowerCase() });
/** Un comprobante por su identidad (`identidadDeComprobante`): dos rutas que solo difieren en mayúsculas son dos comprobantes. */
export const llaveDeComprobante = (url: string): LlaveDeRepetidoMcp => ({ nombre: "el comprobante", valor: identidadDeComprobante(url) });
/** El registro que cambia es el objetivo mismo (un deal, un SKU, un programa). */
export const llaveDelObjetivo = (nombre: string) => (objetivo: ObjetivoAccionMcp): LlaveDeRepetidoMcp[] => [llave(nombre, objetivo.id)];
export const LLAVE_DEL_DEAL = llaveDelObjetivo("el deal");
/**
 * El registro del deal que la fila cambia (una llamada, un abono), leído del campo del objetivo. El deal no va: el lote ya
 * rechaza un objetivo repetido.
 */
export const llaveDelCampo = (nombre: string, campo: string) => (objetivo: ObjetivoAccionMcp): LlaveDeRepetidoMcp[] =>
  [llave(nombre, objetivo[campo])];

/** Dónde vive el objetivo de una acción que no es un deal (un SKU, un programa): lo que preparar_accion necesita para ubicarlo. */
export interface UbicacionDeObjetivoMcp {
  programId: string;
  nombre: string | null;
  antes: Record<string, unknown> | null;
  ownerUserId?: string | null;
  /** La persona del objetivo, cuando aplicar la cambia entera (separar un contacto mueve los envíos de la persona). */
  personaId?: string;
}

export interface AplicacionAccionMcp {
  /** Lo que la persona debe saber después de aplicar, aunque haya salido bien. */
  avisos?: string[];
  /** Corre después del commit. `aviso` reemplaza los de arriba con cómo terminó; sin él, `pendiente` habla de la cita de Calendly. */
  diferido?: (db: Db) => Promise<{ pendiente: boolean; aviso?: string }>;
}

/** Cada fila va en su transacción y la ruta del MCP se corta a los 60 s: más de 100 no alcanzan (ADR 0119 punto 12). */
export const TOPE_DE_LOTE_POR_ACCION = 100;

/**
 * Si `preparar_accion` la acepta con `lote` o `seleccion`: con su tope de filas, o por qué va de a una. `listaTodas`: la
 * vista previa del lote nombra cada fila en vez de resumirlas: lo que anula, descarta o borra, y el deshacer.
 */
export type LoteDeAccionMcp = {
  tope: number;
  listaTodas?: true;
  /** Cómo es una fila del lote cuando no es un objetivo plano (los argumentos son una lista): `capacidades` lo dice junto al tope. */
  forma?: string;
} | { no: string };

export const EN_LOTE: LoteDeAccionMcp = { tope: TOPE_DE_LOTE_POR_ACCION };
export const EN_LOTE_NOMBRANDO_CADA_FILA: LoteDeAccionMcp = { tope: TOPE_DE_LOTE_POR_ACCION, listaTodas: true };
/** Su objetivo es el programa de la llamada: dos filas de un lote serían siempre el mismo registro. */
export const SIN_LOTE_POR_PROGRAMA: LoteDeAccionMcp = {
  no: "Cambia o crea algo del programa: va de a una vez por llamada.",
};

/** Los valores de un catálogo o los recursos: cada cambio se pide y se confirma por separado. */
export const SIN_LOTE_POR_VALOR: LoteDeAccionMcp = {
  no: "Cada valor o recurso se cambia de a uno por llamada, para que cada cambio se confirme por separado.",
};

/** `R` es lo que devuelve `aplicar`: `creados` lo lee tipado, sin casts. */
export interface AccionMcp<E extends z.ZodObject = z.ZodObject, R = unknown> {
  clave: string;
  titulo: string;
  cuandoUsarla: string;
  argumentos: E;
  ejemplo: z.input<E>;
  /** Propiedad (no método) para que el compilador rechace un `puede` que lea más que `SujetoDeAccionMcp`. */
  puede: (contexto: SujetoDeAccionMcp) => boolean;
  /**
   * Qué se pregunta del programa en preparar y confirmar: por defecto el OPERATIVO (ADR 0149). La puerta es la de la
   * pantalla dueña del dato (ADR 0119 punto 7): una acción de operación deja el valor por defecto; una que corresponde a una
   * pantalla que se abre por rol y valida el programa contra el alcance pide la suya: `"alcance"` (onboarding, que usa
   * los visibles) o `"ficha"` (la pestaña Programa, que además deja entrar a quien administra a programas inactivos). Solo se declara
   * si la función de `lib/` que llama ya exige ese alcance.
   */
  puerta?: PuertaDelPrograma;
  /**
   * Sin esto el objetivo es un deal. Con esto, preparar_accion lo ubica aquí y rechaza si es de otro programa.
   * Recibe a quien actúa: un objetivo que es propio de una persona (una novedad) responde como inexistente a las demás.
   */
  ubicar?(db: Db, objetivo: ObjetivoAccionMcp, actor: ActorDeMovimiento): Promise<UbicacionDeObjetivoMcp | null>;
  /** Razón cuando el objetivo no existe o es de otro programa; por defecto habla de un deal. */
  objetivoAusente?: string;
  objetivos(argumentos: z.output<E>): ObjetivoAccionMcp[];
  /** Obligatorio en toda acción, para que ninguna olvide contestar si va en lote. */
  lote: LoteDeAccionMcp;
  /**
   * Obligatorio en toda acción: el registro que cambia y lo que no se repite entre filas. Dos filas de un lote con la misma llave
   * se rechazan al preparar, porque aplicar la primera cambia lo que la vista previa revisó de la segunda.
   * Recibe la ubicación del objetivo para lo que solo se sabe en la base (la persona de un contacto).
   */
  llaveDeRepetido(objetivo: ObjetivoAccionMcp, ubicacion: UbicacionDeObjetivoMcp): readonly LlaveDeRepetidoMcp[];
  /**
   * Una sola llamada que nombra un lote guardado (deshacer una vista previa entera): devuelve los argumentos de cada fila,
   * que `preparar_accion` revisa como un lote. Nulo si la llamada es de un solo objetivo.
   */
  desplegar?(db: Db, argumentos: z.output<E>, quien: { userId: string; programId: string }): Promise<Record<string, unknown>[] | null>;
  revisar(db: Db, actor: ActorDeMovimiento, objetivo: ObjetivoAccionMcp): Promise<RevisionAccionMcp>;
  huella(db: Db, objetivo: ObjetivoAccionMcp, opciones?: { bloquear?: true }): Promise<string | null>;
  /** Lo que hay que preguntarle a Calendly para aplicar, leído ANTES de la transacción: adentro no hay red. Llega en `opciones.reservas`. */
  leerReservas?(db: Db, objetivo: ObjetivoAccionMcp): Promise<ReservasDeCitas>;
  /**
   * `db` es la transacción de `confirmar_cambio`. Una acción que reserva en Calendly anota la reserva con
   * `anotarReserva`, para que un fallo posterior diga que la cita sí quedó (ticket 530).
   */
  aplicar(db: Db, actor: ActorDeMovimiento, objetivo: ObjetivoAccionMcp, opciones: { origen: "mcp"; anotarReserva: AnotarReserva; reservas?: ReservasDeCitas }): Promise<R>;
  /**
   * Las filas que esta aplicación CREÓ (ticket 386), a partir de lo que `aplicar` devolvió. Obligatorio en toda
   * acción: las que solo editan declaran `sinCreados`, así ninguna olvida contestar la pregunta.
   */
  creados(resultado: R, objetivo: ObjetivoAccionMcp): CreadoMcp[];
  eventoDeshacer?(nuevos: EventoDeshacible[], objetivo: ObjetivoAccionMcp): EventoDeshacible | undefined;
  /**
   * Una acción que se deshace y cuyo objetivo no es un deal (la persona) no tiene eventos en la bitácora de un deal: el
   * evento con que se deshace sale de lo que aplicó, y `comoDeshacer` le dice a confirmar_cambio con qué acción.
   */
  eventoDelResultado?(resultado: R): string;
  comoDeshacer?: string;
  seDeshace: boolean;
  /** Cómo volver atrás cuando `seDeshace` es falso, en palabras de negocio: el índice de `capacidades` lo publica como `como_revertir`. */
  comoRevertir?: string;
  efectoExterno: boolean;
  /** Obligatorio si `efectoExterno`: qué hace afuera del CRM, en una frase para la persona (`que_hace_afuera` de la fila). */
  queHaceAfuera?: string;
  /** Aplicarla reserva en Calendly antes del commit: si se corta en medio, la cita puede existir sin estar en el CRM. */
  reservaEnCalendly?(objetivo: ObjetivoAccionMcp): boolean;
}
