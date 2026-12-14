import type { z } from "zod";
import type { Db } from "@/lib/db/tipos";
import type { AnotarReserva } from "@/lib/deals/agendar-llamada";
import type { ActorDeMovimiento } from "@/lib/deals/mover-deal";
import type { ReservasDeCitas } from "@/lib/deshacer/anulacion";
import type { EventoDeshacible } from "@/lib/deshacer/deshacer";
import type { SujetoDeAccionMcp } from "@/lib/mcp/herramientas/tipos";
import type { PuertaDelPrograma } from "@/lib/deals/alcance";
import type { CreadoMcp } from "./creados";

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
  efectoExterno?: boolean;
  aviso?: string;
}

/** Dónde vive el objetivo de una acción que no es un deal (un SKU, un programa): lo que preparar_accion necesita para ubicarlo. */
export interface UbicacionDeObjetivoMcp {
  programId: string;
  nombre: string | null;
  antes: Record<string, unknown> | null;
  ownerUserId?: string | null;
  /**
   * Lo que aplicar cambia además del objetivo y su huella cubre: dos objetivos de un lote con la misma llave se rechazan al
   * preparar, porque aplicar el primero cambia la huella del segundo (separar dos contactos de la misma persona).
   */
  llaveDeRepetido?: string;
}

export interface AplicacionAccionMcp {
  /** Lo que la persona debe saber después de aplicar, aunque haya salido bien. */
  avisos?: string[];
  diferido?: (db: Db) => Promise<{ pendiente: boolean }>;
}

/** Cada fila va en su transacción y la ruta del MCP se corta a los 60 s: más de 100 no alcanzan (ADR 0119 punto 12). */
export const TOPE_DE_LOTE_POR_ACCION = 100;

/**
 * Si `preparar_accion` la acepta con `lote` o `seleccion`: con su tope de filas, o por qué va de a una. `listaTodas`: la
 * vista previa del lote nombra cada fila en vez de resumirlas: lo que anula, descarta o borra, y el deshacer.
 */
export type LoteDeAccionMcp = { tope: number; listaTodas?: true } | { no: string };

export const EN_LOTE: LoteDeAccionMcp = { tope: TOPE_DE_LOTE_POR_ACCION };
export const EN_LOTE_NOMBRANDO_CADA_FILA: LoteDeAccionMcp = { tope: TOPE_DE_LOTE_POR_ACCION, listaTodas: true };
/** Su objetivo es el programa de la llamada: dos filas de un lote serían siempre el mismo registro. */
export const SIN_LOTE_POR_PROGRAMA: LoteDeAccionMcp = {
  no: "Cambia o crea algo del programa: va de a una vez por llamada.",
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
  seDeshace: boolean;
  efectoExterno: boolean;
  /** Aplicarla reserva en Calendly antes del commit: si se corta en medio, la cita puede existir sin estar en el CRM. */
  reservaEnCalendly?(objetivo: ObjetivoAccionMcp): boolean;
}
