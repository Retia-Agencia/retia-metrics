import { and, desc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { ocurrio } from "./resultados-de-llamada";
import {
  calls,
  changeLog,
  cohorts,
  dealActividades,
  dealEtapaHistorial,
  deals,
  leads,
  motivos,
  submissions,
} from "@/lib/db/schema";
import type { PgInsertValue } from "drizzle-orm/pg-core";
import { crearConRastro, crearVariosConRastro, editarConRastro, type OrigenOperativo } from "@/lib/crm/rastro";
import { esViolacionUnica } from "@/lib/db/errores";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import type { Rol } from "@/lib/auth/roles";
import { saldosDeDeals } from "@/lib/queries/saldo";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { exigirFechaLimiteValida } from "./pago";
import { puedeTrabajarDeal } from "./permiso";
import {
  NOMBRE_DE_ETAPA,
  NOMBRE_DE_PENDIENTE,
  ETAPAS_VENDIDAS,
  FLECHA_CORRECCION,
  destinosDeCorreccion as destinosDeCorreccionPuros,
  transicion,
  transicionDeVentaDirecta,
  transicionPendiente,
  type EtapaDeal,
  type FlechaBase,
  type FlechaCorreccion,
  type PendienteDeal,
  type TipoMotivo,
  type Transicion,
  type TransicionPendiente,
} from "./etapas";
import {
  MENSAJES,
  queLeFalta,
  queLeFaltaTransicion,
  requisitosDeTransicion,
  type CodigoRequisito,
  type HechosDelDeal,
  type RequisitoFaltante,
} from "./requisitos";
import { congelarValorVendido } from "./valor-vendido";
import { camposDeDueno, reclamarAlMoverPorE1 } from "./cambiar-dueno";
import { encolarVenta } from "@/lib/meta-capi/disparo";
import { encolarAvisoDeEstudiante } from "@/lib/avisos-cs/encolar";
import { asignarLinea, asignarLineasPredeterminadas, asegurarLineaConCupo } from "./lineas";
import { congelarComisionDeLineas } from "./comision-de-linea";

/**
 * `moverEtapa()`: el UNICO camino para cambiar `deals.etapa` (ADR 0037 punto 4,
 * ticket 045).
 *
 * Hay tres escritores —la ingesta, el closer y el sistema al registrar una llamada o
 * un abono— y si cada uno validara por su cuenta divergirian en silencio, como ya
 * paso con el saldo (ADR 0024) y con la vigencia (ADR 0026). Aqui se valida la flecha
 * (043), quien puede tomarla, y lo que le falta al deal (044), y se escribe la etapa
 * **y** su fila de `deal_etapa_historial` en la misma transaccion (ADR 0047).
 *
 * **Los hechos los lee este modulo, nunca el llamador.** Si el llamador pudiera
 * pasar "ya tiene valor vendido", cada escritor podria afirmar algo distinto y la reja no
 * seria una reja.
 *
 * El rastro del movimiento es `deal_etapa_historial`, no `change_log`: la etapa no es
 * "un campo que cambio" sino el hecho del que salen la conversion y el tiempo en
 * etapa, y duplicarlo en los dos rastros crearia la divergencia que el ADR 0042
 * prohibe. Por eso este archivo es la excepcion nombrada del guardian de
 * `tests/rastro-operativo.test.ts`.
 */

/**
 * Quien mueve. El usuario sale SIEMPRE de la sesion (o de `actorDelScript()`), nunca
 * del input: este modulo lo recibe aparte y no lo busca en ningun otro lado. Trae su
 * ROL de vista para que el motor —y no quien lo llame— decida si esta persona puede
 * mover ESTE deal (Mani, 27-sep, ticket 103): "quien puede mover que deal" era la
 * segunda puerta que alguien olvidaba, asi que vive con la reja y no afuera.
 */
export type Actor =
  /**
   * `porUsuario`: la flecha es del sistema, pero la disparó una persona (una actividad
   * registrada desde "Mover a", ticket 176). El historial la nombra, y por eso ese
   * movimiento se puede corregir (ADR 0078).
   */
  | { tipo: "sistema"; porUsuario?: string }
  | { tipo: "usuario"; userId: string; rol: Rol; operaComoCloser: boolean; /** Alcance explícito de la sesión; solo lo leen las funciones de configuración que distinguen lo global (MCP). */ alcanceLimitado?: boolean };

/**
 * Fila del historial de etapas: el origen es OBLIGATORIO en el tipo (migración 0135). Nulo
 * queda solo para las filas anteriores al 13-nov, cuando no se guardaba; ninguna fila nueva
 * sale sin él. Es el único lugar que inserta en `deal_etapa_historial`.
 */
type FilaDeHistorial = PgInsertValue<typeof dealEtapaHistorial> & { origen: OrigenOperativo };

async function insertarHistorial(tx: Db, filas: FilaDeHistorial | FilaDeHistorial[]): Promise<void> {
  await tx.insert(dealEtapaHistorial).values(Array.isArray(filas) ? filas : [filas]);
}

/**
 * Datos que la flecha PIDE y que se escriben en el mismo movimiento (Mani, 27-sep,
 * ticket 103, punto 6; como en HubSpot). Antes la pantalla tenia que escribir la
 * fecha —u otro campo— en una operacion y mover en otra: si la segunda fallaba, el
 * campo quedaba puesto y el deal sin mover. Aqui van juntos en la MISMA transaccion.
 *
 * 🎯 **Nada que PRUEBE un hecho entra por aca.** Las llamadas, los contactos y los
 * abonos se leen de la base, nunca del input: si el llamador pudiera afirmar "ya tiene
 * abono", la reja no seria una reja (mismo principio que los hechos). Estos son datos
 * del propio deal (descuento, fechas, acuerdo, cohorte destino), no evidencia de un
 * evento.
 */
export interface DatosMovimiento {
  descuentoUsd?: number;
  fechaLimitePago?: string | null;
  acuerdoPago?: string | null;
  /** La cohorte a la que quiere entrar (Proxima Cohorte). `deals.cohorte_destino_id`. */
  cohorteDestinoId?: string | null;
  /** Texto libre de Esperando corte cuando la cohorte todavía no existe (ticket 293). */
  cohorteDestinoTexto?: string | null;
  fechaSeguimiento?: string | null;
}

export interface Movimiento {
  dealId: string;
  a: EtapaDeal;
  /** Pendiente DESPUES del movimiento. Todo cambio de etapa lo limpia por defecto. */
  pendiente?: PendienteDeal | null;
  actor: Actor;
  /** Del catalogo `motivos`. Lo exigen las flechas con `exigeMotivo` (043). */
  motivoId?: string | null;
  /** Deshace el último movimiento hecho por una persona. El destino se valida contra el historial. */
  correccion?: boolean;
  /** Reversión que causó esta corrección y todas sus filas de rastro. */
  reversionId?: string;
  /** Excepción interna: deshacer una cortesía debe sacar el deal de Completo. */
  permitirSalirDeGanado?: true;
  /** Excepción S4: pago confirmado de un deal que todavía no tiene dueño. */
  ventaDirecta?: true;
  /**
   * Los campos que la flecha pide, escritos en la misma transaccion que el movimiento
   * (punto 6). Opcional: una flecha que no pide nada no los necesita.
   */
  datos?: DatosMovimiento;
  /** Borde que pidió el movimiento; solo cambia la procedencia del rastro. */
  origen?: OrigenOperativo;
}

/** El movimiento no se hizo, y dice por que con lo que le falta al deal. */
export class MovimientoRechazado extends ErrorDeApp {
  constructor(
    mensaje: string,
    readonly faltantes: RequisitoFaltante[],
    status = 422,
  ) {
    super(mensaje, status);
  }
}

export interface MovimientoHecho {
  de: EtapaDeal;
  a: EtapaDeal;
  pendienteDe: PendienteDeal | null;
  pendienteA: PendienteDeal | null;
  transicion: Transicion | TransicionPendiente | FlechaCorreccion;
}

type Transaccion = { transaction: <T>(fn: (tx: Db) => Promise<T>) => Promise<T> };

/**
 * Qué flecha toma un movimiento y con qué pendiente queda el deal. Pura: la usan
 * `moverEtapa` y `revisarMovimiento`, así que la vista previa y el motor no pueden
 * resolver distinto. Si `a` es otra etapa, es una flecha de etapa (el pendiente queda
 * nulo, salvo RETRO, que deja Seguimiento). Si es la misma etapa con un pendiente,
 * es una flecha de pendiente. Si es la misma sin pendiente, usa la flecha de etapa
 * declarada para limpiar el pendiente (E7 en Agendado, E14 en Atendido).
 */
export function resolverTransicion(
  de: EtapaDeal,
  pendienteDe: PendienteDeal | null,
  a: EtapaDeal,
  pendiente: PendienteDeal | null,
): { transicion: Transicion | TransicionPendiente | null; pendienteA: PendienteDeal | null } {
  if (a !== de) {
    const t = transicion(de, a);
    if (t?.id === "RETRO") return { transicion: t, pendienteA: "seguimiento" };
    return { transicion: t, pendienteA: null };
  }
  if (pendiente != null) return { transicion: transicionPendiente(de, pendiente), pendienteA: pendiente };
  return { transicion: transicion(de, de), pendienteA: null };
}

/**
 * Limpia el pendiente que deja de existir al cambiar de cohorte en el acto (ticket 231).
 * Vive en el motor porque `pendiente` es estado del deal; deja el diff en `change_log`
 * sin fabricar una transición RET ni cambiar la etapa.
 */
export async function limpiarPendientePorCambioDeCohorte(
  tx: Db,
  deal: FilaDeal,
  actorId: string,
  etiqueta: string,
  reversionId?: string,
  origen: OrigenOperativo = "app",
): Promise<void> {
  if (deal.pendiente == null && deal.cohorteDestinoId == null && deal.cohorteDestinoTexto == null) return;
  await tx
    .update(deals)
    .set({ pendiente: null, cohorteDestinoId: null, cohorteDestinoTexto: null, updatedAt: new Date() })
    .where(eq(deals.id, deal.id));
  await tx.insert(changeLog).values([
    ...(deal.pendiente != null
      ? [{
          tabla: "deals",
          registroId: deal.id,
          etiqueta,
          campo: "pendiente",
          valorAnterior: deal.pendiente,
          valorNuevo: null,
          origen,
          userId: actorId,
          reversionId: reversionId ?? null,
        }]
      : []),
    ...(deal.cohorteDestinoId != null
      ? [{
          tabla: "deals",
          registroId: deal.id,
          etiqueta,
          campo: "cohorteDestinoId",
          valorAnterior: deal.cohorteDestinoId,
          valorNuevo: null,
          origen,
          userId: actorId,
          reversionId: reversionId ?? null,
        }]
      : []),
    ...(deal.cohorteDestinoTexto != null
      ? [{
          tabla: "deals",
          registroId: deal.id,
          etiqueta,
          campo: "cohorteDestinoTexto",
          valorAnterior: deal.cohorteDestinoTexto,
          valorNuevo: null,
          origen,
          userId: actorId,
          reversionId: reversionId ?? null,
        }]
      : []),
  ]);
}

export async function moverEtapa(db: Db, mov: Movimiento): Promise<MovimientoHecho> {
  return (db as unknown as Transaccion).transaction(async (tx) => {
    const [deal] = await tx
      .select()
      .from(deals)
      .where(and(eq(deals.id, mov.dealId), incluyendoAnulados(deals)));
    if (!deal) throw new ErrorDeApp("No existe el deal.", 404);
    if (deal.anuladoEn) {
      throw new ErrorDeApp("El deal está anulado: no cuenta en ninguna métrica y no se mueve.", 409);
    }

    const de = deal.etapa;
    const pendienteDe = deal.pendiente;
    if (mov.correccion && !mov.permitirSalirDeGanado && !destinosDeCorreccionPuros(de).includes(mov.a)) {
      throw new MovimientoRechazado("Ese destino no está permitido para corregir la etapa.", [], 409);
    }
    const pendienteCorregido = mov.correccion ? (mov.pendiente ?? null) : null;
    const esperaRestaurada = mov.correccion && pendienteCorregido === "proxima_cohorte"
      ? await datosDeEsperaParaCorreccion(tx, deal.id)
      : null;
    const resuelta = mov.correccion
      ? { transicion: FLECHA_CORRECCION, pendienteA: pendienteCorregido }
      : mov.ventaDirecta
        ? { transicion: transicionDeVentaDirecta(de, mov.a), pendienteA: null }
        : resolverTransicion(de, pendienteDe, mov.a, mov.pendiente ?? null);
    const { transicion: t, pendienteA } = resuelta;
    if (!t) {
      const faltantes = mov.a === de
        ? [{ codigo: "transicion_no_permitida" as const, mensaje: `Este movimiento no está permitido en ${NOMBRE_DE_ETAPA[de]}.` }]
        : queLeFalta(de, mov.a, HECHOS_VACIOS);
      throw new MovimientoRechazado(faltantes[0].mensaje, faltantes);
    }
    if (mov.ventaDirecta && mov.actor.tipo !== "sistema") {
      throw new MovimientoRechazado("Una venta directa solo la mueve el sistema.", [], 403);
    }
    if (mov.ventaDirecta && deal.ownerUserId != null) {
      throw new MovimientoRechazado("Una venta directa solo aplica a un deal sin dueño.", [], 409);
    }
    if (t.tipo === "etapa" && t.soloConPendiente && pendienteDe == null) {
      const faltantes = [{ codigo: "transicion_no_permitida" as const, mensaje: "Este movimiento solo está permitido cuando el deal tiene un pendiente." }];
      throw new MovimientoRechazado(faltantes[0].mensaje, faltantes, 409);
    }
    if (t.id === "PC" && de === "agendado" && pendienteDe == null) {
      const faltantes = [{ codigo: "transicion_no_permitida" as const, mensaje: `Agendado solo pasa a ${NOMBRE_DE_PENDIENTE.proxima_cohorte} cuando ya tiene un pendiente.` }];
      throw new MovimientoRechazado(faltantes[0].mensaje, faltantes, 409);
    }

    // Quien puede tomar la flecha: primero la clase (sistema vs persona), y para una
    // persona ademas si es el dueño o administra (punto 3). Un 403 sin escribir nada.
    const rechazoPorActor = quienNoPuede(t, mov.actor, deal);
    if (rechazoPorActor) throw new MovimientoRechazado(rechazoPorActor, [], 403);

    // Punto 6: los datos que la flecha pide se escriben AHORA, en esta transaccion, y
    // por `editarConRastro` (asi quedan en `change_log`). Se hace ANTES de leer los
    // hechos para que el requisito se mida contra lo recien escrito, y como todo va en
    // la misma transaccion, si el requisito falla mas abajo esta escritura tambien se
    // deshace. La etapa NUNCA se toca aca: la mueve el update de mas abajo.
    const dealActualizado = await escribirDatos(tx, deal, mov);

    if (t.id === "E8" && mov.actor.tipo === "usuario") {
      await darPorAtendida(tx, dealActualizado, mov.actor.userId);
    }

    const hechos = await leerHechos(tx, dealActualizado, mov.motivoId ?? null, t.tipoDeMotivo);
    // Al anular el último abono, D15 deja cero líneas vendidas. A2 sigue siendo el
    // primer paso histórico de la reversión A2 → A1, aunque ya no exista saldo.
    const faltantes = t.id === "A2" && hechos.abonosVigentes === 0
      ? []
      : queLeFaltaTransicion(t, hechos);
    if (faltantes.length > 0) {
      throw new MovimientoRechazado(faltantes.map((f) => f.mensaje).join(" "), faltantes);
    }

    // A1: al anular el unico abono, Ganado Pago Parcial vuelve a la etapa de donde vino.
    // dice el historial, no quien llama.
    if (t.id === "A1") {
      const previa = await etapaALaQueVuelve(tx, deal.id);
      if (previa !== mov.a) {
        throw new MovimientoRechazado(
          `Al anular el abono, el deal vuelve a ${NOMBRE_DE_ETAPA[previa]}, no a ${NOMBRE_DE_ETAPA[mov.a]}.`,
          [],
          409,
        );
      }
    }
    if (t.id === "RETRO") {
      const previa = await etapaAntesDeCompromiso(tx, deal.id);
      if (previa == null) {
        throw new MovimientoRechazado("El historial no dice desde qué etapa entró a Compromiso Verbal.", [], 409);
      }
      if (previa !== mov.a) {
        throw new MovimientoRechazado(
          `El deal vuelve a ${NOMBRE_DE_ETAPA[previa]}, no a ${NOMBRE_DE_ETAPA[mov.a]}.`,
          [],
          409,
        );
      }
    }

    // La condicion `etapa = de` es la reja contra dos movimientos simultaneos: si otro
    // movio el deal entre la lectura y esta escritura, no se pisa, se rechaza.
    // Al perder (P) se escribe `deals.motivo_id` en la misma transaccion (punto 5): la
    // ficha del deal muestra el motivo, no solo el historial.
    const saleDeProximaCohorte = pendienteDe === "proxima_cohorte" && pendienteA !== "proxima_cohorte";
    const textoDestino = mov.datos?.cohorteDestinoTexto;
    const escritas = await tx
      .update(deals)
      .set({
        etapa: mov.a,
        pendiente: pendienteA,
        ...(esperaRestaurada ?? {}),
        ...(textoDestino !== undefined ? { cohorteDestinoTexto: textoDestino } : {}),
        ...(saleDeProximaCohorte ? { cohorteDestinoId: null, cohorteDestinoTexto: null } : {}),
        updatedAt: new Date(),
        ...(mov.a === "cierre_perdido" || mov.a === "a_futuro" ? { motivoId: mov.motivoId ?? null } : {}),
        ...(t.id === "S4" ? { ventaDirectaEn: sql`clock_timestamp()` } : {}),
      })
      .where(and(eq(deals.id, deal.id), eq(deals.etapa, de), sql`${deals.pendiente} IS NOT DISTINCT FROM ${pendienteDe}`))
      .returning();
    if (escritas.length === 0) {
      throw new ErrorDeApp("El deal cambió de etapa mientras tanto. Vuelve a cargarlo.", 409);
    }
    if ((ETAPAS_VENDIDAS as readonly EtapaDeal[]).includes(mov.a)) {
      await congelarComisionDeLineas(tx, deal.id, {
        actorId: mov.actor.tipo === "usuario" ? mov.actor.userId : null,
        etiqueta: deal.id,
        origen: mov.origen ?? "app",
        reversionId: mov.reversionId,
      });
    }
    const cambiosDeEspera = [
      ...(textoDestino !== undefined && textoDestino !== deal.cohorteDestinoTexto
        ? [{ campo: "cohorteDestinoTexto", valorAnterior: deal.cohorteDestinoTexto, valorNuevo: textoDestino }]
        : []),
      ...(saleDeProximaCohorte && deal.cohorteDestinoId != null
        ? [{ campo: "cohorteDestinoId", valorAnterior: deal.cohorteDestinoId, valorNuevo: null }]
        : []),
      ...(saleDeProximaCohorte && deal.cohorteDestinoTexto != null
        ? [{ campo: "cohorteDestinoTexto", valorAnterior: deal.cohorteDestinoTexto, valorNuevo: null }]
        : []),
      ...(esperaRestaurada?.cohorteDestinoId != null
        ? [{ campo: "cohorteDestinoId", valorAnterior: deal.cohorteDestinoId, valorNuevo: esperaRestaurada.cohorteDestinoId }]
        : []),
      ...(esperaRestaurada?.cohorteDestinoTexto != null
        ? [{ campo: "cohorteDestinoTexto", valorAnterior: deal.cohorteDestinoTexto, valorNuevo: esperaRestaurada.cohorteDestinoTexto }]
        : []),
    ];
    if (cambiosDeEspera.length > 0) {
      await tx.insert(changeLog).values(cambiosDeEspera.map((cambio) => ({
        tabla: "deals",
        registroId: deal.id,
        etiqueta: deal.id,
        ...cambio,
        origen: mov.origen ?? "app",
        userId: mov.actor.tipo === "usuario" ? mov.actor.userId : null,
        reversionId: mov.reversionId ?? null,
      })));
    }
    if ((ETAPAS_VENDIDAS as readonly EtapaDeal[]).includes(mov.a)) {
      await encolarVenta(tx, escritas[0]);
      await encolarAvisoDeEstudiante(tx, { programId: deal.programId, dealId: deal.id });
    }

    await insertarHistorial(tx, {
      origen: mov.origen ?? "app",
      dealId: deal.id,
      de,
      a: mov.a,
      pendienteDe,
      pendienteA,
      userId: mov.actor.tipo === "usuario" ? mov.actor.userId : (mov.actor.porUsuario ?? null),
      motivoId: mov.motivoId ?? null,
      reversionId: mov.reversionId ?? null,
      fecha: sql`clock_timestamp()`,
    });

    const actorId = mov.actor.tipo === "usuario" ? mov.actor.userId : null;
    const cambiosDeEstado = [
      ...(
        mov.correccion
          ? [{
          tabla: "deals",
          registroId: deal.id,
          etiqueta: deal.id,
          campo: "etapa",
          valorAnterior: de,
          valorNuevo: mov.a,
          origen: mov.origen ?? "app",
          userId: actorId,
          reversionId: mov.reversionId ?? null,
          }]
          : []
      ),
      ...(
        pendienteDe !== pendienteA
          ? [{
              tabla: "deals",
              registroId: deal.id,
              etiqueta: deal.id,
              campo: "pendiente",
              valorAnterior: pendienteDe,
              valorNuevo: pendienteA,
              origen: mov.origen ?? "app",
              userId: actorId,
              reversionId: mov.reversionId ?? null,
            }]
          : []
      ),
    ];
    if (cambiosDeEstado.length > 0) await tx.insert(changeLog).values(cambiosDeEstado);

    return { de, a: mov.a, pendienteDe, pendienteA, transicion: t };
  });
}

/**
 * Una corrección que revive Próxima cohorte también revive el dato que ese movimiento
 * limpió. La bitácora es la fuente porque el historial de etapas solo guarda el pendiente.
 */
async function datosDeEsperaParaCorreccion(
  tx: Db,
  dealId: string,
): Promise<{ cohorteDestinoId: string | null; cohorteDestinoTexto: string | null }> {
  const filas = await tx
    .select({ campo: changeLog.campo, valorAnterior: changeLog.valorAnterior })
    .from(changeLog)
    .where(and(
      eq(changeLog.tabla, "deals"),
      eq(changeLog.registroId, dealId),
      inArray(changeLog.campo, ["cohorteDestinoId", "cohorteDestinoTexto"]),
      sql`${changeLog.valorNuevo} is null`,
    ))
    .orderBy(desc(changeLog.detectadoEn), desc(changeLog.id));
  const ultimo = (campo: string) => filas.find((fila) => fila.campo === campo)?.valorAnterior ?? null;
  const cohorteDestinoId = ultimo("cohorteDestinoId");
  const cohorteDestinoTexto = ultimo("cohorteDestinoTexto");
  if (cohorteDestinoId == null && !cohorteDestinoTexto?.trim()) {
    throw new ErrorDeApp("No se puede restaurar Próxima cohorte: falta a qué cohorte iba.", 409);
  }
  return { cohorteDestinoId, cohorteDestinoTexto };
}

/**
 * Escribe en el deal, dentro de la transaccion del movimiento, los datos que trae el
 * movimiento (punto 6). No filtra por flecha: quien puede mover el deal (su dueño o
 * quien administra) tambien puede editarlo, asi que un dato de mas no abre ninguna
 * puerta; lo que la flecha EXIGE lo sigue midiendo `queLeFalta`. Valida cada uno antes:
 *  - **descuento**: se calcula contra el ticket de la cohorte y congela el total.
 *  - **cohorte destino**: del mismo programa (ADR 0043) y distinta de la de origen
 *    (`cohort_id`); no se exige estado `futuro` (Mani, 27-sep: no decidido).
 *
 * Pasa por `editarConRastro` para que quede en `change_log`, y usa la `tx` como base
 * asi la escritura vive o muere con el movimiento. Devuelve el deal con los valores ya
 * aplicados, para que `leerHechos` mida el requisito contra lo recien escrito sin
 * re-consultar la fila.
 */
async function escribirDatos(tx: Db, deal: FilaDeal, mov: Movimiento): Promise<FilaDeal> {
  const datos = mov.datos;
  if (!datos) return deal;
  return escribirDatosDelDeal(tx, deal, datos, mov.actor, mov.origen ?? "app");
}

/**
 * Lo mismo que el movimiento escribe con sus `datos`, para el camino donde la etapa la
 * decide un HECHO y no la flecha: el abono (`moverConHecho`). Ahí el descuento y la
 * fecha límite tienen que quedar escritos ANTES de registrar el pago, porque el saldo
 * que deja el abono decide entre Ganado Pago Parcial y Ganado Pagado.
 */
export async function escribirDatosDelDeal(
  tx: Db,
  deal: FilaDeal,
  datos: DatosMovimiento,
  actor: Actor,
  origen: OrigenOperativo = "app",
): Promise<FilaDeal> {
  const mov = { actor };

  const cambios: Record<string, unknown> = {};
  const aplicar = <K extends keyof FilaDeal>(campo: K, valor: FilaDeal[K]) => {
    cambios[campo as string] = valor;
  };

  if (datos.descuentoUsd !== undefined) {
    const congelado = await congelarValorVendido(tx, {
      deal,
      descuentoUsd: datos.descuentoUsd,
      actorId: mov.actor.tipo === "usuario" ? mov.actor.userId : null,
      etiqueta: deal.id,
      origen,
    });
    deal = { ...deal, cohortId: congelado.cohortId, valorVendidoUsd: String(congelado.valorVendidoUsd) };
  }
  if (datos.fechaLimitePago !== undefined) {
    // El inicio de clases de la cohorte es el tope del plazo de pago (ticket 061).
    if (datos.fechaLimitePago !== null) await exigirFechaLimiteValida(tx, deal, datos.fechaLimitePago);
    aplicar("fechaLimitePago", datos.fechaLimitePago);
  }
  if (datos.acuerdoPago !== undefined) aplicar("acuerdoPago", datos.acuerdoPago);
  if (datos.fechaSeguimiento !== undefined) aplicar("fechaSeguimiento", datos.fechaSeguimiento);
  if (datos.cohorteDestinoId !== undefined) {
    if (datos.cohorteDestinoId !== null) {
      // El programa es frontera (ADR 0043): la cohorte destino tiene que ser del mismo
      // programa del deal, o mezclaria dos economias sin lanzar ningun error.
      const [coh] = await tx
        .select({ id: cohorts.id })
        .from(cohorts)
        .where(and(eq(cohorts.id, datos.cohorteDestinoId), eq(cohorts.programId, deal.programId)));
      if (!coh) {
        throw new MovimientoRechazado("La cohorte destino no existe o es de otro programa.", [], 422);
      }
      // Mudarse a la MISMA cohorte de origen no es Proxima Cohorte: es un no-op que
      // dejaria el deal apuntando a si mismo.
      if (datos.cohorteDestinoId === deal.cohortId) {
        throw new MovimientoRechazado("La cohorte destino tiene que ser distinta a la de origen.", [], 422);
      }
    }
    aplicar("cohorteDestinoId", datos.cohorteDestinoId);
  }
  // Se escribe junto con `pendiente` en el update final de `moverEtapa`: el CHECK de
  // Esperando corte no admite que el texto exista ni un instante sin ese pendiente.
  if (datos.cohorteDestinoTexto !== undefined) {
    deal = { ...deal, cohorteDestinoTexto: datos.cohorteDestinoTexto };
  }

  if (Object.keys(cambios).length === 0) return deal;

  await editarConRastro(
    {
      db: tx,
      tabla: deals,
      nombreTabla: "deals",
      actorId: mov.actor.tipo === "usuario" ? mov.actor.userId : null,
      etiqueta: deal.id,
      origen,
    },
    deal.id,
    cambios,
  );

  return { ...deal, ...cambios } as FilaDeal;
}

/**
 * Donde puede NACER un deal, y quien puede abrirlo ahi (ticket 047; `structure.md` §2.1).
 *
 * Una persona abre a mano en En gestión, con ella como dueña. El sistema abre en
 * Potencial, Registrado, Calificado o Agendado.
 */
const NACIMIENTOS: Readonly<Record<Actor["tipo"], readonly EtapaDeal[]>> = {
  usuario: ["en_gestion"],
  sistema: ["potencial", "registrado", "calificado", "agendado"],
};

export interface AltaDeDeal {
  leadId: string;
  programId: string;
  etapa: EtapaDeal;
  actor: Actor;
  fechaLimitePago?: string | null;
  cohortId?: string | null;
  /** Una pasarela que ya resolvió el SKU no recibe además los predeterminados. */
  skuId?: string;
  submissionOrigenId?: string | null;
  /** Solo el sistema lo pasa (host de Calendly o setter por defecto). A mano, el dueño es quien crea. */
  ownerUserId?: string | null;
  /** Borde que originó el alta (rastro, historial y líneas); la app conserva "app". */
  origen?: OrigenOperativo;
}

/**
 * Abre un deal en su etapa de nacimiento y escribe su PRIMERA fila de historial (`de`
 * nulo), junto con el rastro de la creacion, en una transaccion. Es el otro escritor de
 * la etapa, y por eso vive aqui y no en quien lo llama.
 *
 * Reaplicar despues de un Cierre Perdido pasa por aqui: abre un deal NUEVO (ADR 0037
 * punto 1). Si el lead ya tiene un deal abierto en el programa, la base lo rechaza
 * (`deals_uno_abierto_por_lead_y_programa_idx`) y se devuelve un 409 que lo dice.
 */
export async function abrirDeal(db: Db, alta: AltaDeDeal): Promise<string> {
  if (!NACIMIENTOS[alta.actor.tipo].includes(alta.etapa)) {
    const quien = alta.actor.tipo === "usuario" ? "A mano" : "Automáticamente";
    throw new MovimientoRechazado(`${quien}, un deal no puede nacer en ${NOMBRE_DE_ETAPA[alta.etapa]}.`, [], 422);
  }
  return (db as unknown as Transaccion).transaction(async (tx) => {
    // El programa es frontera (ADR 0043): un deal de un programa sobre un lead de otro
    // mezclaria las dos economias sin lanzar ningun error.
    const [lead] = await tx.select().from(leads).where(eq(leads.id, alta.leadId));
    if (!lead) throw new ErrorDeApp("No existe el lead.", 404);
    if (lead.programId !== alta.programId) {
      throw new ErrorDeApp("El lead es de otro programa: el deal tiene que abrirse en el programa del lead.", 422);
    }
    const cohortId = alta.cohortId ?? null;
    if (alta.fechaLimitePago) {
      // El deal todavía no nace: el tope es el inicio de clases del ciclo que se le asigna.
      await exigirFechaLimiteValida(tx, { id: null, programId: alta.programId, cohortId }, alta.fechaLimitePago);
    }
    // El origen de la venta (ADR 0060): la FK solo mira que el envio exista, y uno de otro
    // lead le atribuiria a este deal el clic de otra persona sin ningun error.
    if (alta.submissionOrigenId) {
      const [env] = await tx
        .select({ id: submissions.id })
        .from(submissions)
        .where(and(eq(submissions.id, alta.submissionOrigenId), eq(submissions.leadId, alta.leadId)));
      if (!env) throw new ErrorDeApp("El envío de origen no existe o es de otro lead.", 422);
    }

    const usuario = alta.actor.tipo === "usuario" ? alta.actor.userId : null;
    let id: string;
    try {
      id = await crearConRastro(
        {
          db: tx,
          tabla: deals,
          nombreTabla: "deals",
          actorId: usuario,
          etiqueta: lead.nombre ?? lead.emailNormalizado,
          desdeElMotor: true,
          origen: alta.origen,
        },
        {
          leadId: alta.leadId,
          programId: alta.programId,
          etapa: alta.etapa,
          ...camposDeDueno(usuario ?? alta.ownerUserId ?? null, {
            // Quien crea a mano ya está mirando su Deal; una asignación del sistema sí
            // necesita avisar al dueño.
            esNovedad: alta.actor.tipo === "sistema" && alta.ownerUserId != null,
          }),
          fechaLimitePago: alta.fechaLimitePago ?? null,
          cohortId: null,
          submissionOrigenId: alta.submissionOrigenId ?? null,
          creadoPor: usuario,
        },
      );
    } catch (e) {
      if (esViolacionUnica(e)) {
        throw new ErrorDeApp("Este lead ya tiene un deal abierto en el programa: trabaja ese.", 409);
      }
      throw e;
    }

    // El alta usa el mismo origen que su rastro en change_log (crearConRastro).
    await insertarHistorial(tx, {
      origen: alta.origen ?? "app",
      dealId: id,
      de: null,
      a: alta.etapa,
      pendienteDe: null,
      pendienteA: null,
      userId: usuario,
      fecha: sql`clock_timestamp()`,
    });
    const [dealCreado] = await tx.select().from(deals).where(and(eq(deals.id, id), vigente(deals)));
    if (alta.skuId) {
      await asignarLinea(tx, {
        deal: dealCreado, skuId: alta.skuId, actorId: usuario,
        etiqueta: lead.nombre ?? lead.emailNormalizado, origen: alta.origen,
      });
    } else if (alta.cohortId !== undefined && cohortId) {
      await asegurarLineaConCupo(tx, {
        deal: dealCreado, cohortId, actorId: usuario,
        etiqueta: lead.nombre ?? lead.emailNormalizado, origen: alta.origen,
      });
    } else if (alta.cohortId === undefined) {
      await asignarLineasPredeterminadas(tx, {
        deal: dealCreado, actorId: usuario,
        etiqueta: lead.nombre ?? lead.emailNormalizado, origen: alta.origen,
      });
    }
    return id;
  });
}

/**
 * Un deal que viene de las pestañas de gestion de la hoja (ADR 0059, ticket 078).
 *
 * `actorId` es quien corrio la migracion (`actorDelScript()`) y va SOLO a `change_log`:
 * el historial y las notas son del sistema (`user_id` nulo), porque lo que hizo un closer
 * en la hoja no se le atribuye a quien corre el script.
 */
export interface AltaHistorica {
  leadId: string;
  programId: string;
  /** La que dice la hoja. Cualquiera de las once: no se recorre el motor (ADR 0059 punto 1). */
  etapa: EtapaDeal;
  /** Pendiente con el que nació según el histórico. */
  pendiente?: PendienteDeal | null;
  /** A qué corte iba, si nació en Esperando corte (293): la base lo exige con ese pendiente. */
  cohorteDestinoTexto?: string | null;
  /** `sheets:<programa>:<pestaña>:<llave>`. La garantia contra la segunda corrida (punto 2). */
  huella: string;
  actorId: string;
  /** Cuando entro a esa etapa, si la hoja lo sabe. Sin fecha, el momento de la migracion. */
  fechaEtapa?: Date | null;
  /** Solo si el nombre de la hoja es un usuario del CRM (`duenoDesdeLaHoja`); si no, sin dueño. */
  ownerUserId?: string | null;
  cohortId?: string | null;
  acuerdoPago?: string | null;
  onboardedAt?: Date | null;
  /**
   * El envío más reciente del lead al migrar (`enviosDeOrigenPorLead`), o nulo si no tiene
   * ninguno (ADR 0060 punto 3). Tiene que ser un envío de ESTE lead.
   */
  submissionOrigenId?: string | null;
  /** Los `Registro 1-5` de Setteo. Toda actividad migrada es una `nota` (punto 5). */
  notas?: readonly { texto: string; fecha?: Date | null }[];
}

export type DealHistorico =
  | { estado: "creado"; dealId: string }
  /** La segunda corrida: esta fila de la hoja ya entro. No se toca nada. */
  | { estado: "ya_migrado"; dealId: string }
  /** El lead ya tiene un deal abierto en el programa: gana el vivo (punto 3). Es una rareza. */
  | { estado: "lead_con_deal_vivo"; dealVivoId: string };

/**
 * Abre un deal HISTORICO directamente en la etapa que dice la hoja, con UNA fila de
 * historial (`de` nulo), su rastro y sus notas, en una transaccion (ADR 0059).
 *
 * Es el otro camino de nacimiento, al lado de `abrirDeal`, y vive en el motor porque
 * escribe la etapa. **No pasa por `queLeFalta`**: lo que la hoja no trae (valor vendido,
 * fecha limite) le falta al deal y la Ficha lo dice, como a cualquier otro. Lo usa solo
 * la migracion, y la regla de lint en `eslint.config.mjs` lo fija.
 *
 * Las dos formas de chocar las decide la BASE (ADR 0005) y aqui solo se nombran: la huella
 * repetida es la segunda corrida, y el cupo ocupado es el deal vivo que gana.
 */
export async function abrirDealHistorico(db: Db, alta: AltaHistorica): Promise<DealHistorico> {
  const [r] = await abrirDealesHistoricos(db, [alta]);
  return r;
}

/**
 * `abrirDealHistorico` para todo un programa: las mismas reglas, en lote (ticket 078). Fila
 * por fila eran ~20 viajes a la base por deal, y la corrida de un programa tardo 40 minutos
 * con una transaccion abierta en produccion; en lote son unas diez consultas por cada 500.
 *
 * Todo en una transaccion: la frontera de programa se valida para TODAS las altas antes de
 * escribir (una sola mala tumba el lote, como tumbaba la corrida), y los choques los sigue
 * decidiendo el indice (`ON CONFLICT DO NOTHING`, ADR 0005); despues solo se pregunta cual
 * de los dos fue. Devuelve un resultado por alta, en el mismo orden.
 */
export async function abrirDealesHistoricos(db: Db, altas: readonly AltaHistorica[]): Promise<DealHistorico[]> {
  for (const alta of altas) {
    if (alta.huella.trim() === "") {
      throw new Error("Un deal historico sin huella no se puede volver a encontrar: la migracion la tiene que dar.");
    }
  }
  if (altas.length === 0) return [];
  const actorId = altas[0].actorId;
  if (altas.some((a) => a.actorId !== actorId)) throw new Error("Un lote historico tiene un solo actor.");

  const leadIds = unicos(altas.map((a) => a.leadId));
  const cohortIds = unicos(altas.map((a) => a.cohortId));
  const envioIds = unicos(altas.map((a) => a.submissionOrigenId));

  return (db as unknown as Transaccion).transaction(async (tx) => {
    // Las tres lecturas de la frontera viajan juntas.
    const [filasLead, filasCoh, filasEnv] = await Promise.all([
      tx
        .select({ id: leads.id, programId: leads.programId, nombre: leads.nombre, email: leads.emailNormalizado })
        .from(leads)
        .where(inArray(leads.id, leadIds)),
      cohortIds.length > 0
        ? tx.select({ id: cohorts.id, programId: cohorts.programId }).from(cohorts).where(inArray(cohorts.id, cohortIds))
        : Promise.resolve([]),
      envioIds.length > 0
        ? tx.select({ id: submissions.id, leadId: submissions.leadId }).from(submissions).where(inArray(submissions.id, envioIds))
        : Promise.resolve([]),
    ]);
    const lead = new Map(filasLead.map((l) => [l.id, l]));
    const programaDeCohorte = new Map(filasCoh.map((c) => [c.id, c.programId]));
    const leadDeEnvio = new Map(filasEnv.map((s) => [s.id, s.leadId]));

    const etiquetas = altas.map((alta) => {
      const l = lead.get(alta.leadId);
      if (!l) throw new ErrorDeApp("No existe el lead.", 404);
      if (l.programId !== alta.programId) {
        throw new ErrorDeApp("El lead es de otro programa: el deal tiene que abrirse en el programa del lead.", 422);
      }
      // La frontera tambien vale para la cohorte: la FK solo mira que exista.
      if (alta.cohortId && programaDeCohorte.get(alta.cohortId) !== alta.programId) {
        throw new ErrorDeApp("La cohorte no existe o es de otro programa.", 422);
      }
      // El origen de la venta (ADR 0060): la FK solo mira que el envío exista, y uno de otro
      // lead le atribuiría a esta venta el clic de otra persona sin ningún error.
      if (alta.submissionOrigenId && leadDeEnvio.get(alta.submissionOrigenId) !== alta.leadId) {
        throw new ErrorDeApp("El envío de origen no existe o es de otro lead.", 422);
      }
      return l.nombre ?? l.email;
    });

    const ids = await crearVariosConRastro(
      { db: tx, tabla: deals, nombreTabla: "deals", actorId, desdeElMotor: true, omitirChoques: true },
      altas.map((alta, i) => ({
        etiqueta: etiquetas[i],
        valores: {
          leadId: alta.leadId,
          programId: alta.programId,
          etapa: alta.etapa,
          pendiente: alta.pendiente ?? null,
          cohorteDestinoTexto: alta.cohorteDestinoTexto ?? null,
          ownerUserId: alta.ownerUserId ?? null,
          cohortId: null,
          acuerdoPago: alta.acuerdoPago ?? null,
          onboardedAt: alta.onboardedAt ?? null,
          submissionOrigenId: alta.submissionOrigenId ?? null,
          huellaMigracion: alta.huella,
          creadoPor: null,
        },
      })),
    );

    // Los que chocaron: se pregunta cual de los dos indices fue. La huella repetida es la
    // segunda corrida; el cupo ocupado es el deal vivo que gana.
    const chocados = altas.filter((_, i) => ids[i] == null);
    const migrados = new Map<string, string>();
    const vivos = new Map<string, string>();
    if (chocados.length > 0) {
      const [porHuella, abiertos] = await Promise.all([
        tx
          .select({ id: deals.id, huella: deals.huellaMigracion })
          .from(deals)
          .where(and(inArray(deals.huellaMigracion, chocados.map((a) => a.huella)), incluyendoAnulados(deals))),
        tx
          .select({ id: deals.id, leadId: deals.leadId, programId: deals.programId })
          .from(deals)
          .where(
            and(
              inArray(deals.leadId, unicos(chocados.map((a) => a.leadId))),
              notInArray(deals.etapa, ["ganado_completo", "cierre_perdido"]),
              vigente(deals),
            ),
          ),
      ]);
      for (const d of porHuella) if (d.huella) migrados.set(d.huella, d.id);
      for (const d of abiertos) vivos.set(`${d.leadId}:${d.programId}`, d.id);
    }

    const creados = altas.flatMap((alta, i) => {
      const dealId = ids[i];
      return dealId ? [{ alta, dealId, etiqueta: etiquetas[i] }] : [];
    });
    for (const creado of creados) {
      if (!creado.alta.cohortId) continue;
      const [dealCreado] = await tx.select().from(deals).where(and(eq(deals.id, creado.dealId), vigente(deals)));
      await asegurarLineaConCupo(tx, {
        deal: dealCreado,
        cohortId: creado.alta.cohortId,
        actorId,
        etiqueta: creado.etiqueta,
        asignadaEn: creado.alta.fechaEtapa ?? undefined,
      });
    }
    for (let i = 0; i < creados.length; i += 500) {
      // Mismo origen que el rastro de este traslado en change_log (crearVariosConRastro, "app").
      await insertarHistorial(tx,
        creados.slice(i, i + 500).map(({ alta, dealId }) => ({
          origen: "app" as const,
          dealId,
          de: null,
          a: alta.etapa,
          pendienteDe: null,
          pendienteA: alta.pendiente ?? null,
          userId: null,
          ...(alta.fechaEtapa ? { fecha: alta.fechaEtapa } : {}),
        })),
      );
    }
    await crearVariosConRastro(
      { db: tx, tabla: dealActividades, nombreTabla: "deal_actividades", actorId },
      creados.flatMap(({ alta, dealId, etiqueta }) =>
        (alta.notas ?? [])
          .filter((n) => n.texto.trim() !== "")
          .map((nota) => ({
            etiqueta,
            valores: { dealId, tipo: "nota", userId: null, nota: nota.texto, ...(nota.fecha ? { fecha: nota.fecha } : {}) },
          })),
      ),
    );

    return altas.map((alta, i): DealHistorico => {
      const dealId = ids[i];
      if (dealId) return { estado: "creado", dealId };
      const migrado = migrados.get(alta.huella);
      if (migrado) return { estado: "ya_migrado", dealId: migrado };
      const vivo = vivos.get(`${alta.leadId}:${alta.programId}`);
      if (vivo) return { estado: "lead_con_deal_vivo", dealVivoId: vivo };
      throw new Error("Un deal historico choco con un indice unico que no es su huella ni el cupo del lead.");
    });
  });
}

function unicos(xs: readonly (string | null | undefined)[]): string[] {
  return [...new Set(xs.filter((x): x is string => !!x))];
}

/**
 * Una flecha del sistema la toma el CRM cuando pasa el evento (se pega el Grain,
 * entra un abono); una de closer la toma una persona. Que una persona "mueva a
 * Ganado Pago Parcial" sin abono, o que el sistema decida por el closer que alguien dijo que no,
 * es justo lo que la tabla prohibe.
 *
 * Y para una PERSONA hay una segunda reja (Mani, 27-sep, punto 3): solo mueve el deal
 * su dueño o quien administra (`esAdministrador`, ADR 0025 — nunca `rol === "gerente"`
 * a mano, o el developer quedaria afuera). Un deal sin dueño no lo mueve una persona
 * que no administra: lo mueve el sistema hasta que alguien lo reclame. La reja vive
 * aca, en el motor, y no en quien lo llama, que era la puerta que alguien olvidaba.
 */
function quienNoPuede(t: FlechaBase & { a?: EtapaDeal }, actor: Actor, deal: FilaDeal): string | null {
  if (t.quien === "sistema" && actor.tipo === "usuario") {
    return `${t.a ? `A ${NOMBRE_DE_ETAPA[t.a]}` : "Ese pendiente"} no se mueve a mano: lo mueve el CRM cuando pasa el hecho (${t.id}).`;
  }
  if (t.quien === "closer" && actor.tipo === "sistema") {
    return `${t.a ? `A ${NOMBRE_DE_ETAPA[t.a]}` : "Ese pendiente"} lo mueve una persona, no el sistema (${t.id}).`;
  }
  if (actor.tipo === "usuario" && !puedeTrabajarDeal(actor, deal)) {
    if (deal.ownerUserId == null) {
      return "Este deal no tiene dueño: hasta que alguien lo reclame, solo lo mueve el sistema.";
    }
    return "Solo el dueño del deal o un administrador pueden moverlo.";
  }
  return null;
}

const HECHOS_VACIOS: HechosDelDeal = {
  cortesia: false,
  tieneDueno: false,
  tieneActividadComercial: false,
  tieneContactoRegistrado: false,
  pendienteActual: null,
  tieneLlamadaConFecha: false,
  llamadaSucedio: false,
  llamadaFallida: false,
  valorVendidoUsd: null,
  esHistorico: false,
  fechaLimitePago: null,
  cohorteDestinoId: null,
  fechaInicioVentasCohorteDestino: null,
  fechaUltimoContacto: null,
  fechaSeguimiento: null,
  abonosVigentes: 0,
  saldo: null,
  motivoId: null,
};

async function darPorAtendida(tx: Db, deal: FilaDeal, actorUserId: string): Promise<void> {
  // Import diferido: llamadas.ts usa moverEtapa; cargarlo aquí evita un ciclo de módulos.
  const { porQueAunNoOcurrio } = await import("./llamadas");
  const [call] = await tx
    .select()
    .from(calls)
    .where(and(eq(calls.dealId, deal.id), vigente(calls)))
    .orderBy(desc(calls.createdAt))
    .limit(1);

  const fechaAgenda = call?.fechaAgenda ?? null;
  const mensaje = porQueAunNoOcurrio(fechaAgenda, new Date());
  if (!call || mensaje != null) {
    // Sin llamada, la fecha es nula y el mensaje nunca es null; el `??` es solo para el tipo.
    const texto = mensaje ?? "La llamada no tiene fecha de agenda: todavía no se puede marcar como atendida.";
    throw new MovimientoRechazado(texto, [{ codigo: "llamada_con_fecha", mensaje: texto }], 409);
  }

  if (ocurrio(call.resultado)) return;

  await editarConRastro(
    {
      db: tx,
      tabla: calls,
      nombreTabla: "calls",
      actorId: actorUserId,
      etiqueta: call.emailLead ?? call.id,
    },
    call.id,
    {
      resultado: "show" as const,
      ...(call.fechaLlamada == null ? { fechaLlamada: fechaAgenda } : {}),
    },
  );
}

/**
 * Los dos resultados de una llamada fallida (ADR 0015): el motor los lee para el hecho
 * `llamada_fallida`. La lista es UNA y vive aquí; `lib/deals/llamadas.ts` la re-exporta
 * para su schema de `marcarFallida` y para la server action de acciones de deal. Estuvo
 * copiada en los dos módulos (hallazgo A3 del ticket 114).
 */
export const RESULTADOS_FALLIDOS = ["no_show", "cancelada"] as const;

type FilaDeal = typeof deals.$inferSelect;

/**
 * "¿Esta actividad es un contacto registrado?" y "¿qué dicen las llamadas del deal?": UNA
 * respuesta para el motor (`leerHechos`) y para el Kanban (143), que las arma por lote.
 * Si divergieran, la ficha y la tarjeta dirían cosas distintas del mismo deal sin un error.
 */
export function esContactoRegistrado(a: { tipo: string; canal: string | null }): boolean {
  return a.tipo === "contacto" && a.canal != null;
}

/** Los hechos de llamada de un deal. `llamadas` llega de la más reciente a la más vieja. */
export function hechosDeLlamadas(llamadas: readonly { resultado: string; fechaAgenda: Date | null }[]) {
  // "Sucedió" mira SOLO la última (punto 4, Mani 27-sep), no `some()` sobre todas. Con "un
  // deal, muchas llamadas" (ADR 0037), un `show` viejo no puede llevar a Atendido si la
  // última llamada —una agenda nueva— todavía no ocurrió.
  const ultima = llamadas[0];
  return {
    tieneLlamadaConFecha: llamadas.some((l) => l.resultado === "agendada" && l.fechaAgenda != null),
    llamadaSucedio: ultima != null && ocurrio(ultima.resultado),
    llamadaFallida: ultima != null && (RESULTADOS_FALLIDOS as readonly string[]).includes(ultima.resultado),
  };
}

/** Los hechos del deal, leidos de la base dentro de la misma transaccion. */
export async function leerHechos(
  tx: Db,
  deal: FilaDeal,
  motivoId: string | null,
  tipoEsperado: TipoMotivo | null,
): Promise<HechosDelDeal> {
  const actividades = await tx
    .select({ tipo: dealActividades.tipo, canal: dealActividades.canal, fecha: dealActividades.fecha, userId: dealActividades.userId })
    .from(dealActividades)
    .where(and(eq(dealActividades.dealId, deal.id), vigente(dealActividades)))
    .orderBy(desc(dealActividades.fecha));
  const contacto = actividades.find(esContactoRegistrado);

  const llamadas = await tx
    .select({ resultado: calls.resultado, fechaAgenda: calls.fechaAgenda })
    .from(calls)
    .where(and(eq(calls.dealId, deal.id), vigente(calls)))
    .orderBy(desc(calls.createdAt));

  // Un motivo cuenta solo si existe, esta activo y es de la LISTA que la flecha pide
  // (punto 2, Mani 27-sep): un motivo de perdida no sirve para una re-agenda. Un motivo
  // inactivo o de otra lista es "no motivo" —el requisito lo reporta como faltante— sin
  // un error aparte, igual que ya pasaba con el desactivado.
  const motivoValido =
    motivoId && tipoEsperado
      ? await tx
          .select({ id: motivos.id })
          .from(motivos)
          .where(and(eq(motivos.id, motivoId), eq(motivos.activo, true), eq(motivos.tipo, tipoEsperado)))
      : motivoId
        ? await tx
            .select({ id: motivos.id })
            .from(motivos)
            .where(and(eq(motivos.id, motivoId), eq(motivos.activo, true)))
        : [];

  const saldo = (await saldosDeDeals(tx, [deal.id])).get(deal.id);
  const [cohorteDestino] = deal.cohorteDestinoId
    ? await tx.select({ fechaInicioVentas: cohorts.fechaInicioVentas }).from(cohorts).where(eq(cohorts.id, deal.cohorteDestinoId))
    : [];

  return {
    cortesia: deal.cortesia,
    tieneDueno: deal.ownerUserId != null,
    tieneActividadComercial: actividades.some((a) => a.tipo === "contacto" || a.tipo === "intento" || (a.tipo === "nota" && a.userId != null)),
    tieneContactoRegistrado: contacto != null,
    pendienteActual: deal.pendiente,
    // `llamadas` ya viene ordenada de la más reciente a la más vieja.
    ...hechosDeLlamadas(llamadas),
    valorVendidoUsd: deal.valorVendidoUsd == null ? null : Number(deal.valorVendidoUsd),
    esHistorico: deal.huellaMigracion != null,
    fechaLimitePago: deal.fechaLimitePago,
    // La cohorte destino es la columna aparte (Mani 27-sep, punto 1): `cohort_id` sigue
    // siendo la de origen y no se toca al ir a Proxima Cohorte, asi la conversion de la
    // cohorte de origen no pierde el deal. Ya no se exige que sea una cohorte `futuro`.
    cohorteDestinoId: deal.cohorteDestinoId,
    cohorteDestinoTexto: deal.cohorteDestinoTexto,
    fechaInicioVentasCohorteDestino: cohorteDestino?.fechaInicioVentas ?? null,
    fechaUltimoContacto: contacto?.fecha ?? null,
    fechaSeguimiento: deal.fechaSeguimiento,
    abonosVigentes: saldo?.abonosVigentes ?? 0,
    saldo: saldo?.saldo ?? null,
    motivoId: motivoValido[0]?.id ?? null,
  };
}

/**
 * La etapa a la que vuelve un deal cuando se anula su ultimo abono (A1): de donde venia
 * la última vez que entró a una etapa ganada desde Contactado, Calificado, Atendido o
 * Compromiso Verbal. Se miran las dos etapas ganadas porque un pago total puede entrar
 * directamente a Ganado Pagado Completo. Las entradas de A2 quedan fuera por `de`.
 *
 * Un deal sin historial de pago (los que trae la migracion, ticket 080) vuelve a
 * **Compromiso Verbal** (Mani, 28-sep): es donde esta un lead que ya dijo que si.
 */
export async function etapaALaQueVuelve(tx: Db, dealId: string): Promise<EtapaDeal> {
  const [fila] = await tx
    .select({ de: dealEtapaHistorial.de })
    .from(dealEtapaHistorial)
    .where(
      and(
        eq(dealEtapaHistorial.dealId, dealId),
        inArray(dealEtapaHistorial.a, ["ganado_parcial", "ganado_completo"]),
        inArray(dealEtapaHistorial.de, ["contactado", "calificado", "atendido", "compromiso_verbal"]),
      ),
    )
    .orderBy(desc(dealEtapaHistorial.fecha))
    .limit(1);
  return fila?.de ?? "compromiso_verbal";
}

export async function etapaAntesDeCompromiso(tx: Db, dealId: string): Promise<EtapaDeal | null> {
  const [fila] = await tx
    .select({ de: dealEtapaHistorial.de })
    .from(dealEtapaHistorial)
    .where(and(
      eq(dealEtapaHistorial.dealId, dealId),
      eq(dealEtapaHistorial.a, "compromiso_verbal"),
      inArray(dealEtapaHistorial.de, ["atendido", "contactado", "calificado"]),
    ))
    .orderBy(desc(dealEtapaHistorial.fecha))
    .limit(1);
  return fila?.de ?? null;
}

/** Un requisito de la flecha y si el deal ya lo cumple. */
export interface RequisitoRevisado {
  codigo: CodigoRequisito;
  mensaje: string;
  cumple: boolean;
}

export interface RevisionDeMovimiento {
  /** Lo que la flecha pide, en verde (cumple) y en rojo (falta). */
  requisitos: RequisitoRevisado[];
  /** Por qué no se puede aunque se llene todo: no hay flecha, o no le toca a este actor. */
  bloqueo: string | null;
  /** RETRO: la etapa a la que vuelve, según el historial. */
  destinoRetro: EtapaDeal | null;
}

/** El ensayo termina siempre deshaciendo: este error lo marca. */
class EnsayoDeshecho extends Error {}

/**
 * Lo que el deal tiene y le falta para un movimiento, sin moverlo (ADR 0072 punto 2).
 *
 * Es un ENSAYO de `moverEtapa`: corre el movimiento de verdad dentro de una transaccion
 * que siempre se deshace, y devuelve lo que el motor contesto. Asi la vista previa no
 * puede decir algo distinto de lo que el motor acepta o rechaza: es el mismo codigo,
 * con los mismos datos. Para el retroceso de Compromiso Verbal (`retroceso`), el destino
 * lo dice el historial, no quien llama.
 */
export async function revisarMovimiento(
  db: Db,
  mov: Omit<Movimiento, "a"> & { a: EtapaDeal | "retroceso" },
): Promise<RevisionDeMovimiento> {
  const [deal] = await db
    .select({ etapa: deals.etapa, pendiente: deals.pendiente, ownerUserId: deals.ownerUserId })
    .from(deals)
    .where(and(eq(deals.id, mov.dealId), incluyendoAnulados(deals)));
  if (!deal) throw new ErrorDeApp("No existe el deal.", 404);

  let a: EtapaDeal;
  let destinoRetro: EtapaDeal | null = null;
  if (mov.a === "retroceso") {
    destinoRetro = await etapaAntesDeCompromiso(db, mov.dealId);
    if (destinoRetro == null) {
      return { requisitos: [], bloqueo: "El historial no dice desde qué etapa entró a Compromiso Verbal.", destinoRetro };
    }
    a = destinoRetro;
  } else {
    a = mov.a;
  }

  const t = mov.correccion
    ? FLECHA_CORRECCION
    : resolverTransicion(deal.etapa, deal.pendiente, a, mov.pendiente ?? null).transicion;
  const codigos = t ? requisitosDeTransicion(t) : [];

  let faltan: RequisitoFaltante[] = [];
  let bloqueo: string | null = null;
  try {
    await (db as unknown as Transaccion).transaction(async (tx) => {
      // Igual que `moverConHecho`: E1 reclama el deal sin dueño antes de mover (ticket 229).
      // Va dentro del ensayo, que se deshace entero.
      if (mov.actor.tipo === "usuario") {
        await reclamarAlMoverPorE1(tx, {
          idFlecha: t?.id,
          dealId: mov.dealId,
          ownerUserId: deal.ownerUserId,
          actor: mov.actor,
          etiqueta: mov.dealId,
        });
      }
      await moverEtapa(tx, { ...mov, a });
      throw new EnsayoDeshecho();
    });
  } catch (e) {
    if (e instanceof MovimientoRechazado) {
      faltan = e.faltantes;
      // Un rechazo sin faltantes de la flecha (403, 409, sin flecha) no se arregla
      // llenando campos: se dice tal cual.
      if (faltan.length === 0 || faltan.every((f) => !codigos.includes(f.codigo))) bloqueo = e.message;
    } else if (!(e instanceof EnsayoDeshecho)) {
      throw e;
    }
  }

  const requisitos = codigos.map((codigo) => {
    const falta = faltan.find((f) => f.codigo === codigo);
    return {
      codigo,
      mensaje: falta?.mensaje ?? (codigo === "transicion_no_permitida" ? "" : MENSAJES[codigo]),
      cumple: !falta,
    };
  });
  return { requisitos, bloqueo, destinoRetro };
}
