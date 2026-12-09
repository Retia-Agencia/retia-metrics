"use server";

import { z } from "zod";
import type { Session } from "next-auth";
import { requireOperacion, requireOperacionDeLectura } from "@/lib/auth/guards";
import { esRolValido } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { db } from "@/lib/db";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import { MovimientoRechazado, type RevisionDeMovimiento } from "@/lib/deals/mover-etapa";
import type { RequisitoFaltante } from "@/lib/deals/requisitos";
import { crearDealAMano, DealYaAbierto, type EntradaDealAMano } from "@/lib/deals/crear-a-mano";
import { esquemaMover, esquemaRevisar, moverDealComo, revisarMovimientoComo, type EntradaMover, type EntradaRevisar } from "@/lib/deals/mover-deal";
import { alcanceDeDeals } from "@/lib/auth/alcance-deals";
import { programaOperativoPorSlug } from "@/lib/auth/operacion";
import { COLUMNAS_DE_VISTA, ETAPAS, VISTAS_DEL_TABLERO } from "@/lib/deals/etapas";
import { permisosDeTarjetas, type PermisosDeTarjetas } from "@/lib/deals/tablero-por-columna";
import { masDeLaColumna, parsearFiltros, type TarjetaDeal } from "@/lib/queries/kanban";

/**
 * Server action del Kanban (ticket 069): mover un deal de etapa.
 *
 * Todo movimiento pasa por `moverEtapa()` (ADR 0037), que valida la flecha, quien
 * puede tomarla y lo que le falta al deal, y escribe el historial en una transaccion.
 *
 * 🔒 **El actor SIEMPRE sale de la sesion, nunca del input.** El `dealId` y los `datos`
 * vienen del cliente; el `userId` y el `rol` los pone el servidor. Aunque el cliente
 * mande un `userId`, se ignora: `moverEtapa` recibe el actor que arma esta accion.
 *
 * En un rechazo (`MovimientoRechazado`) se devuelven los `faltantes` con su `.mensaje`
 * para que la UI diga QUE falta, no un generico "no se puede" (ticket 044). La base NO
 * se mueve en un rechazo: lo garantiza el motor (la transaccion se deshace).
 *
 * El resultado es serializable (una server action viaja por red y una excepcion no
 * lleva su tipo), mismo patron que `mi-dia/acciones.ts`.
 */

export type { EntradaMover } from "@/lib/deals/mover-deal";

export type ResultadoMover =
  | { ok: true }
  | { ok: false; error: string; faltantes: { codigo: string; mensaje: string }[]; status: number };

/** El actor del movimiento, armado desde la sesion. El rol es el DE VISTA (ticket 028). */
async function actorDe(session: Session): Promise<{ tipo: "usuario"; userId: string; rol: import("@/lib/auth/roles").Rol; operaComoCloser: boolean }> {
  const rol = await rolDeVista(session);
  if (!esRolValido(rol)) throw new ErrorDeApp("Rol inválido.", 403);
  return { tipo: "usuario", userId: session.user.id, rol, operaComoCloser: session.user.operaComoCloser };
}

export async function moverDeal(entrada: EntradaMover): Promise<ResultadoMover> {
  // La ruta la ve quien `abreOperacion` (ADR 0149; developer por esAccesoTotal); quien puede mover
  // ESTE deal lo decide `moverEtapa` (dueno o administrador). La guarda de aca es el
  // acceso a la accion, no al deal.
  try {
    const session = await requireOperacion();
    const mov = await normalizando(async () => esquemaMover.parse(entrada));
    const actor = await actorDe(session);
    await normalizando(() => moverDealComo(db, actor, mov, { origen: "app" }));
    return { ok: true };
  } catch (error) {
    return aResultado(error);
  }
}

export type { EntradaRevisar } from "@/lib/deals/mover-deal";

export type ResultadoRevisar =
  | ({ ok: true } & RevisionDeMovimiento)
  | { ok: false; error: string; faltantes: { codigo: string; mensaje: string }[]; status: number };

/**
 * Lo que el deal tiene y le falta para un movimiento, sin moverlo (ADR 0072 punto 2):
 * la lista en verde y rojo de la pregunta de la etapa. Misma guarda que `moverDeal`, y
 * el mismo motor: es un ensayo de `moverEtapa` que se deshace (`revisarMovimiento`).
 */
export async function revisarMovimientoAccion(entrada: EntradaRevisar): Promise<ResultadoRevisar> {
  try {
    // SOLO LECTURA (ticket 177): es un ensayo del motor que se deshace, no muta nada. Por
    // eso usa `requireOperacionDeLectura`, para que un developer que suplanta a un closer pueda
    // ver qué le falta a un deal para moverse. Está en `ACCIONES_DE_SOLO_LECTURA`.
    const session = await requireOperacionDeLectura();
    const mov = await normalizando(async () => esquemaRevisar.parse(entrada));
    const actor = await actorDe(session);
    const revision = await normalizando(() => revisarMovimientoComo(db, actor, mov));
    return { ok: true, ...revision };
  } catch (error) {
    return aResultado(error);
  }
}

function aResultado(error: unknown): { ok: false; error: string; faltantes: RequisitoFaltante[]; status: number } {
  if (error instanceof MovimientoRechazado) {
    return { ok: false, error: error.message, faltantes: error.faltantes, status: error.status };
  }
  if (error instanceof ErrorDeApp) return { ok: false, error: error.message, faltantes: [], status: error.status };
  console.error("[deals] error no controlado al mover", error);
  return { ok: false, error: "Error interno.", faltantes: [], status: 500 };
}

export type ResultadoCrearDeal =
  | { ok: true; dealId: string; leadCreado: boolean }
  /** `dealExistenteId`: el deal abierto que ya tiene el lead, para enlazarlo (ticket 140). */
  | { ok: false; error: string; status: number; dealExistenteId?: string };

/**
 * Crear un deal a mano (ticket 140). La guarda de la ruta es la misma del Kanban; el
 * alcance del programa, el lead y la reja del deal abierto los decide `crearDealAMano`,
 * que abre el deal por el motor (`abrirDeal`). El actor sale de la sesion con el ROL DE
 * VISTA (ticket 028), y el `users.id` de la sesion, nunca del input.
 */
export async function crearDeal(entrada: EntradaDealAMano): Promise<ResultadoCrearDeal> {
  try {
    const session = await requireOperacion();
    const { userId, rol, operaComoCloser } = await actorDe(session);
    const r = await crearDealAMano(db, { userId, rol, operaComoCloser }, entrada);
    return { ok: true, dealId: r.dealId, leadCreado: r.leadCreado };
  } catch (error) {
    if (error instanceof DealYaAbierto) {
      return { ok: false, error: error.message, status: error.status, dealExistenteId: error.dealId };
    }
    if (error instanceof ErrorDeApp) return { ok: false, error: error.message, status: error.status };
    if (error instanceof z.ZodError) {
      return { ok: false, error: error.issues[0]?.message ?? "Petición inválida.", status: 400 };
    }
    console.error("[deals] error no controlado al crear", error);
    return { ok: false, error: "Error interno.", status: 500 };
  }
}

export type ResultadoMasDeLaColumna =
  | ({ ok: true; tarjetas: TarjetaDeal[]; hayMas: boolean; siguienteOffset: number } & PermisosDeTarjetas)
  | { ok: false; error: string; status: number };

const esquemaMasDeLaColumna = z.object({
  programaSlug: z.string().min(1).max(200),
  /** La query string de la pantalla tal como la ve el cliente: se vuelve a parsear y validar aquí. */
  busqueda: z.string().max(4000),
  /**
   * La vista que la página ya resolvió (URL o cookie recordada). Viaja con la petición y no se vuelve a leer la
   * cookie: si otra pestaña cambia la vista recordada, esta pestaña sigue bajando por la vista que muestra.
   */
  vista: z.enum(VISTAS_DEL_TABLERO, { message: "Vista inválida." }),
  columna: z.enum(ETAPAS, { message: "Columna inválida." }),
  offset: z.number().int("Offset inválido.").min(0, "Offset inválido.").max(1_000_000, "Offset inválido."),
}).strict();
export type EntradaMasDeLaColumna = z.input<typeof esquemaMasDeLaColumna>;

/**
 * Las siguientes tarjetas de UNA columna del Kanban, cuando la pantalla baja cerca del final de lo cargado
 * (la primera página llega con la página, `primerasPaginasDelTablero`).
 *
 * La misma cadena de la página, en su forma de acción: la operación (`abreOperacion`, aquí sin redirigir),
 * el rol de vista y el programa operativo (`programaOperativoPorSlug`, que es lo que decide
 * `programaDeOperacion`; un programa ajeno responde 404). El alcance sale de la sesión (`alcanceDeDeals`),
 * nunca del cliente; los filtros se vuelven a leer de la query string con `parsearFiltros`, la vista es la que la
 * página ya resolvió (validada contra `VISTAS_DEL_TABLERO`; no es permiso, solo decide columnas, ADR 0103) y la
 * columna se valida contra las de esa vista. Los
 * permisos de cada tarjeta (`permisosDeTarjetas`) se deciden aquí con el actor de la sesión.
 *
 * SOLO LECTURA (ticket 177): no muta nada, así que un developer que suplanta a un closer puede bajar por el
 * tablero. Está en `ACCIONES_DE_SOLO_LECTURA`.
 */
export async function masTarjetasDeColumnaAccion(entrada: EntradaMasDeLaColumna): Promise<ResultadoMasDeLaColumna> {
  try {
    const session = await requireOperacionDeLectura();
    const pedido = await normalizando(async () => esquemaMasDeLaColumna.parse(entrada));
    const rol = await rolDeVista(session);
    const actor = { userId: session.user.id, rol, operaComoCloser: session.user.operaComoCloser };
    const programa = await programaOperativoPorSlug(db, actor, pedido.programaSlug);
    if (!programa) throw new ErrorDeApp("No existe ese programa.", 404);
    const parametros = new URLSearchParams(pedido.busqueda);
    const busqueda: Record<string, string | string[]> = {};
    for (const clave of new Set(parametros.keys())) {
      const valores = parametros.getAll(clave);
      busqueda[clave] = valores.length === 1 ? valores[0]! : valores;
    }
    const vista = pedido.vista;
    if (!COLUMNAS_DE_VISTA[vista].includes(pedido.columna)) throw new ErrorDeApp("Esa columna no está en la vista.", 400);
    const alcance = await alcanceDeDeals(session);
    const filtros = { ...parsearFiltros(busqueda), vista };
    const pagina = await masDeLaColumna(db, programa.id, alcance, filtros, pedido.columna, pedido.offset);
    return { ok: true, ...pagina, ...permisosDeTarjetas(actor, pagina.tarjetas) };
  } catch (error) {
    if (error instanceof ErrorDeApp) return { ok: false, error: error.message, status: error.status };
    console.error("[deals] error no controlado al traer más tarjetas", error);
    return { ok: false, error: "Error interno.", status: 500 };
  }
}
