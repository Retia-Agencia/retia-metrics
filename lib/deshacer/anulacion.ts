import { and, asc, eq, gte, inArray } from "drizzle-orm";
import { aplicarEventoDeCalendly } from "@/lib/calendly/eventos-de-cita";
import { uuidDeHuella } from "@/lib/calendly/huella";
import { editarConRastro, type OrigenOperativo } from "@/lib/crm/rastro";
import { abonos, calls, changeLog, dealActividades, dealEtapaHistorial, dealLineas, deals } from "@/lib/db/schema";
import { textoDeBitacora } from "@/lib/db/texto-de-bitacora";
import type { Db } from "@/lib/db/tipos";
import { congelarComisionDeLineas } from "@/lib/deals/comision-de-linea";
import { exigirSinOtroDealAbierto, ocupaElCupo } from "@/lib/deals/deal-abierto";
import { llamadaYaPudoOcurrir } from "@/lib/deals/estado-de-llamada";
import { recalcularEtapaTrasAnularAbono } from "@/lib/deals/etapa-por-abonos";
import { aceptaAbono, esEtapaVendida, NOMBRE_DE_ETAPA, type EtapaDeal } from "@/lib/deals/etapas";
import { estadoDePagoPorLineas, recalcularDealPorLineas, type Actor } from "@/lib/deals/lineas";
import { moverEtapa } from "@/lib/deals/mover-etapa";
import { reajustarFechaLimiteAlInicio } from "@/lib/deals/pago";
import { ErrorDeApp } from "@/lib/errors";
import { fecha, fechaHoraEnBogota, monto } from "@/lib/format";
import { saldosDeLineas } from "@/lib/queries/saldo";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { esAlta, esCambioDeSku, type AbonoDelDeal, type EventosDelDeal, type FilaCambio } from "./grupos";
import type { TablaDeshacible } from "./registro";

/**
 * Deshacer una anulación (ADR 0117 punto 5b): qué vuelve, cuándo no puede volver y cómo se recalcula. Es la misma
 * respuesta para lo que la ficha y el asistente ofrecen y para lo que se escribe.
 */

type Grupo = readonly FilaCambio[];

const SIN_MARCA = { anuladoEn: null, anuladoPor: null, motivoAnulacion: null } as const;
const MARCAS = {
  deals: { tabla: deals, campo: "anuladoEn", sinMarca: SIN_MARCA },
  deal_lineas: { tabla: dealLineas, campo: "anuladaEn", sinMarca: { anuladaEn: null, anuladaPor: null } },
  calls: { tabla: calls, campo: "anuladoEn", sinMarca: SIN_MARCA },
  abonos: { tabla: abonos, campo: "anuladoEn", sinMarca: SIN_MARCA },
  deal_actividades: { tabla: dealActividades, campo: "anuladoEn", sinMarca: SIN_MARCA },
} as const satisfies Record<TablaDeshacible, object>;

const tablaDe = (grupo: Grupo) => grupo[0].tabla as TablaDeshacible;
const filaDeLaMarca = (filas: readonly Pick<FilaCambio, "tabla" | "campo" | "valorAnterior" | "valorNuevo">[]) =>
  filas.find((fila) => fila.tabla in MARCAS && fila.campo === MARCAS[fila.tabla as TablaDeshacible].campo);

/** El grupo que puso la marca de anulado. */
export function esAnulacion(filas: Parameters<typeof filaDeLaMarca>[0]): boolean {
  const marca = filaDeLaMarca(filas);
  return marca != null && marca.valorAnterior === null && marca.valorNuevo !== null;
}

/** El grupo que la quitó. */
export function esRecuperacion(filas: Parameters<typeof filaDeLaMarca>[0]): boolean {
  const marca = filaDeLaMarca(filas);
  return marca != null && marca.valorAnterior !== null && marca.valorNuevo === null;
}

/** La anulación es la que el registro tiene hoy: no la recuperaron ni la reemplazó otra posterior. */
function sigueEnPie(eventos: EventosDelDeal, grupo: Grupo): boolean {
  const registro = eventos.registros.get(grupo[0].registroId ?? "");
  return registro?.anuladoEn != null && filaDeLaMarca(grupo)?.valorNuevo === textoDeBitacora(registro.anuladoEn);
}

/** `detectado_en` es la hora de la transacción: la comparten todas las filas que una persona escribió de una vez. */
const mismaEscritura = (a: FilaCambio, b: FilaCambio) =>
  a.detectadoEn.getTime() === b.detectadoEn.getTime() && a.userId === b.userId;

/** Una línea también se anula dentro de «Cambiar SKU», que crea otra en la misma escritura: eso no es una anulación suelta. */
function esParteDeCambiarSku(eventos: EventosDelDeal, grupo: Grupo): boolean {
  return eventos.grupos.some((otro) => otro[0].tabla === "deal_lineas" && esAlta(otro) && mismaEscritura(otro[0], grupo[0]));
}

/** Por qué esta anulación no se puede deshacer, o `null` si se puede. El permiso se pregunta aparte. */
export function razonParaNoRecuperar(eventos: EventosDelDeal, grupo: Grupo): string | null {
  const tabla = tablaDe(grupo);
  if (!sigueEnPie(eventos, grupo)) return "Esto ya se deshizo.";
  if (grupo[0].userId == null) return "Este cambio no se puede deshacer.";
  if (tabla === "deal_lineas" && esParteDeCambiarSku(eventos, grupo)) {
    return "Esta línea se anuló al cambiar el SKU: para volver atrás, usa Cambiar SKU otra vez.";
  }
  const lineaId = tabla === "abonos" ? eventos.abonos.find((abono) => abono.id === grupo[0].registroId)?.lineaId : undefined;
  const anulacionDeSuLinea = eventos.grupos.find((otro) => otro[0].registroId === lineaId && esAnulacion(otro) && sigueEnPie(eventos, otro));
  if (anulacionDeSuLinea && esParteDeCambiarSku(eventos, anulacionDeSuLinea)) {
    return "La línea que pagaba este abono cambió de SKU: si el pago cuenta, regístralo otra vez.";
  }
  if (tabla !== "deals" && eventos.deal.anuladoEn) return "El deal está anulado: recupera primero el deal.";
  if (lineaId && eventos.registros.get(lineaId)?.anuladoEn) return "La línea que paga este abono está anulada: recupera primero la línea.";
  return loQueTomoSuLugar(eventos, grupo);
}

/** Lo que esa anulación tocó y sigue anulado por ella. Sin `operacion_id` (anulaciones viejas) solo se sabe del registro mismo. */
export function gruposQueVuelven(eventos: EventosDelDeal, grupo: Grupo): Grupo[] {
  const { operacionId } = grupo[0];
  return operacionId == null
    ? [grupo]
    : eventos.grupos.filter((otro) => otro[0].operacionId === operacionId && esAnulacion(otro) && sigueEnPie(eventos, otro));
}

const queVuelven = <T extends { id: string }>(filas: readonly T[], eventos: EventosDelDeal, grupo: Grupo): T[] => {
  const ids = new Set(gruposQueVuelven(eventos, grupo).map((otro) => otro[0].registroId));
  return filas.filter((fila) => ids.has(fila.id));
};

/** Los abonos vigentes que entraron después de esta anulación: registrados desde entonces o recuperados desde entonces. */
function abonosPosteriores(eventos: EventosDelDeal, grupo: Grupo): AbonoDelDeal[] {
  const { detectadoEn } = grupo[0];
  const recuperados = new Set(eventos.grupos
    .filter((otro) => otro[0].tabla === "abonos" && otro[0].detectadoEn > detectadoEn && esRecuperacion(otro))
    .map((otro) => otro[0].registroId));
  return eventos.abonos.filter((abono) => abono.anuladoEn == null && (abono.createdAt > detectadoEn || recuperados.has(abono.id)));
}

/** De los posteriores, los del mismo monto que uno que volvería. Con la misma fecha es el mismo pago; con otra puede ser una cuota igual. */
function abonosIguales(eventos: EventosDelDeal, grupo: Grupo): { otro: AbonoDelDeal; mismaFecha: boolean }[] {
  const posteriores = abonosPosteriores(eventos, grupo);
  return queVuelven(eventos.abonos, eventos, grupo).flatMap((abono) => posteriores
    .filter((otro) => otro.monto === abono.monto && otro.moneda === abono.moneda)
    .map((otro) => ({ otro, mismaFecha: otro.fecha === abono.fecha })));
}

type AbonoNombrado = Pick<AbonoDelDeal, "monto" | "moneda" | "fecha">;
const nombrarAbono = (abono: AbonoNombrado) => `${monto(Number(abono.monto), abono.moneda)} del ${fecha(abono.fecha)}`;

/** Lo que volvería contaría dos veces: el deal ya tiene otra línea del mismo SKU, es una cortesía o el pago se registró de nuevo. */
function loQueTomoSuLugar(eventos: EventosDelDeal, grupo: Grupo): string | null {
  const { deal } = eventos;
  const lineas = queVuelven(eventos.lineas, eventos, grupo);
  const otraLinea = eventos.lineas.find((otra) => otra.anuladoEn == null && lineas.some((linea) => linea.skuId === otra.skuId));
  if (otraLinea) {
    return `El deal ya tiene otra línea vigente del mismo SKU (${otraLinea.codigoSku}, ${monto(Number(otraLinea.valorVendidoUsd), "USD")}): anula esa primero si la que vale es esta.`;
  }
  if (deal.cortesia && queVuelven(eventos.abonos, eventos, grupo).length > 0) {
    return "El deal es una cortesía y una cortesía no lleva pagos: deshaz primero la cortesía si este pago cuenta.";
  }
  const repetido = abonosIguales(eventos, grupo).find(({ mismaFecha }) => mismaFecha);
  if (repetido) {
    const salida = aceptaAbono(deal.etapa) ? " Si son dos pagos distintos, registra otra vez el que falta." : "";
    return `Después de esta anulación entró otro abono igual (${nombrarAbono(repetido.otro)}): si es el mismo pago, no hay nada que recuperar.${salida}`;
  }
  return null;
}

/** Las líneas de los abonos que vuelven que, después de la anulación, pasaron a otro SKU. */
function lineasConOtroSku(eventos: EventosDelDeal, grupo: Grupo): { antes: string; ahora: string }[] {
  const vuelven = queVuelven(eventos.abonos, eventos, grupo);
  return eventos.lineas.filter((linea) => vuelven.some((abono) => abono.lineaId === linea.id)).flatMap((linea) => {
    // Los eventos van del más reciente al más antiguo: el último es el primer cambio, y trae el SKU que el abono pagaba.
    const skuPagado = eventos.grupos.flat()
      .findLast((fila) => esCambioDeSku(fila) && fila.registroId === linea.id && fila.detectadoEn > grupo[0].detectadoEn)?.valorAnterior;
    return skuPagado && skuPagado !== linea.skuId
      ? [{ antes: eventos.skusAnteriores.get(skuPagado) ?? "otro SKU", ahora: linea.codigoSku }]
      : [];
  });
}

/** Las líneas que quedarían con más abonado que su valor vendido. Con otra moneda no se puede saber: el valor está en USD. */
function lineasPagadasDeMas(eventos: EventosDelDeal, grupo: Grupo): { codigoSku: string; exceso: number }[] {
  const vuelven = queVuelven(eventos.abonos, eventos, grupo);
  return eventos.lineas.filter((linea) => vuelven.some((abono) => abono.lineaId === linea.id)).flatMap((linea) => {
    const pagos = eventos.abonos.filter((abono) => abono.lineaId === linea.id && (abono.anuladoEn == null || vuelven.includes(abono)));
    const exceso = Math.round((pagos.reduce((total, abono) => total + Number(abono.monto), 0) - Number(linea.valorVendidoUsd)) * 100) / 100;
    return exceso > 0 && pagos.every((abono) => abono.moneda === "USD") ? [{ codigoSku: linea.codigoSku, exceso }] : [];
  });
}

interface AlcanceDeAnulacion {
  llamadas: number;
  abonos: number;
}

export interface LoQueDiceUnaAnulacion {
  /** Cuántos registros vuelven con el pedido. */
  vuelven: AlcanceDeAnulacion;
  /** Cuántos se anularon con él pero hay que recuperar aparte. */
  noVuelven: AlcanceDeAnulacion;
  /** Abonos del mismo monto y otra fecha que entraron después: se puede recuperar, pero la persona lo sabe antes. */
  parecidos: AbonoNombrado[];
  otroSku: ReturnType<typeof lineasConOtroSku>;
  pagadasDeMas: ReturnType<typeof lineasPagadasDeMas>;
}

export function alcanceDeAnulacion(eventos: EventosDelDeal, grupo: Grupo): LoQueDiceUnaAnulacion {
  const otros = (grupos: readonly Grupo[]): AlcanceDeAnulacion => {
    const resto = grupos.filter((otro) => otro[0].registroId !== grupo[0].registroId);
    return {
      llamadas: resto.filter((otro) => tablaDe(otro) === "calls").length,
      abonos: resto.filter((otro) => tablaDe(otro) === "abonos").length,
    };
  };
  const arrastra = tablaDe(grupo) === "deals" || tablaDe(grupo) === "deal_lineas";
  return {
    vuelven: otros(gruposQueVuelven(eventos, grupo)),
    noVuelven: otros(arrastra && grupo[0].operacionId == null
      ? eventos.grupos.filter((otro) => otro[0].operacionId == null && esAnulacion(otro)
        && mismaEscritura(otro[0], grupo[0]) && sigueEnPie(eventos, otro))
      : []),
    parecidos: abonosIguales(eventos, grupo).filter(({ mismaFecha }) => !mismaFecha).map(({ otro }) => otro),
    otroSku: lineasConOtroSku(eventos, grupo),
    pagadasDeMas: lineasPagadasDeMas(eventos, grupo),
  };
}

const contar = (cuantos: number, uno: string, varios: string) => cuantos > 0 ? `${cuantos} ${cuantos === 1 ? uno : varios}` : null;

function nombrarAlcance({ llamadas, abonos: pagos }: AlcanceDeAnulacion): string | null {
  return [contar(llamadas, "llamada", "llamadas"), contar(pagos, "abono", "abonos")].filter(Boolean).join(" y ") || null;
}

/** Lo que se lee antes de confirmar: qué más vuelve con el registro, qué no y qué conviene revisar del dinero que vuelve. */
export function avisosDeAlcance({ vuelven, noVuelven, parecidos, otroSku, pagadasDeMas }: LoQueDiceUnaAnulacion): string[] {
  const [conEl, aparte] = [nombrarAlcance(vuelven), nombrarAlcance(noVuelven)];
  return [
    ...(conEl ? [`También vuelve lo que se anuló con él: ${conEl}.`] : []),
    ...(aparte ? [`No vuelve lo que se anuló al mismo tiempo: ${aparte}. Esta anulación es de antes de que el CRM guardara qué iba junto: deshaz cada una aparte.`] : []),
    ...new Set(parecidos.map((abono) =>
      `Después de esta anulación entró otro abono del mismo monto (${nombrarAbono(abono)}): revisa que no sea el mismo pago, porque contarían los dos.`)),
    ...otroSku.map(({ antes, ahora }) =>
      `Después de esta anulación el deal pasó de ${antes} a ${ahora}: el abono vuelve pagando ${ahora}, con su precio y su comisión. Revisa que sea lo que la persona compró.`),
    ...pagadasDeMas.map(({ codigoSku, exceso }) =>
      `${codigoSku} quedaría pagado de más por ${monto(exceso, "USD")}: sus abonos sumarían más que su valor vendido.`),
  ];
}

export type EstadoDeReserva = "vigente" | "cancelada" | "sin_respuesta";
/** Por id de llamada, lo que Calendly respondió antes de abrir la transacción (`reservasDeLoQueVuelve`). */
export type ReservasDeCitas = ReadonlyMap<string, EstadoDeReserva>;

type Llamada = typeof calls.$inferSelect;

/** También una cita que ya pasó: si la reserva se canceló mientras estaba anulada, volvería como si la persona hubiera faltado. */
export const pideRevisarSuReserva = (llamada: Llamada) =>
  llamada.resultado === "agendada" && uuidDeHuella(llamada.huellaFila) !== null;

const nombrarCita = (llamada: Pick<Llamada, "fechaAgenda">) =>
  llamada.fechaAgenda ? `la cita del ${fechaHoraEnBogota(llamada.fechaAgenda)}` : "la llamada sin fecha";

async function exigirLugarDeLasLlamadas(tx: Db, dealId: string, vuelven: readonly Llamada[], reservas: ReservasDeCitas): Promise<void> {
  if (vuelven.length === 0) return;
  const vivas = await tx.select().from(calls).where(and(eq(calls.dealId, dealId), vigente(calls)));
  const ahora = new Date();
  // Una cita que ya pasó no ocupa el lugar de otra, aunque nadie le haya puesto resultado.
  const porVenir = (llamada: Llamada) => llamada.resultado === "agendada" && !llamadaYaPudoOcurrir(llamada.fechaAgenda, ahora);
  const conCredito = vivas.find((llamada) => llamada.setterUserId);
  if (conCredito && vuelven.some((llamada) => llamada.setterUserId)) {
    throw new ErrorDeApp(`El crédito de setteo del deal ya lo tiene ${nombrarCita(conCredito)}.`, 409);
  }
  const agendada = vivas.find(porVenir);
  if (agendada && vuelven.some((llamada) => porVenir(llamada) && reservas.get(llamada.id) !== "cancelada")) {
    throw new ErrorDeApp(`El deal ya tiene agendada ${nombrarCita(agendada)}: márcala como cancelada primero si la que vale es esta.`, 409);
  }
}

/** El saldo que el abono dejó libre ya lo tomó otro posterior: recuperarlo lo dejaría pagado de más. */
async function exigirSaldoLibre(tx: Db, eventos: EventosDelDeal, grupo: Grupo): Promise<void> {
  const posteriores = abonosPosteriores(eventos, grupo);
  for (const abono of queVuelven(eventos.abonos, eventos, grupo)) {
    const posterior = posteriores.find((otro) => otro.lineaId === abono.lineaId);
    if (!posterior) continue;
    const saldo = (await saldosDeLineas(tx, [eventos.deal.id])).get(abono.lineaId)?.saldo;
    if (saldo != null && Number(abono.monto) > saldo) {
      throw new ErrorDeApp(
        `Después de esta anulación entró otro abono (${nombrarAbono(posterior)}) que ya ocupa ese saldo: si es el mismo pago, no hay nada que recuperar.`,
        409,
      );
    }
  }
}

/** La etapa que tenía el deal cuando se anuló: de donde salió el primer movimiento desde entonces o, si no se ha movido, la de hoy. */
async function etapaAlAnular(tx: Db, deal: EventosDelDeal["deal"], grupo: Grupo): Promise<EtapaDeal> {
  const [movimiento] = await tx.select({ de: dealEtapaHistorial.de }).from(dealEtapaHistorial)
    .innerJoin(changeLog, eq(changeLog.id, grupo[0].id))
    .where(and(eq(dealEtapaHistorial.dealId, deal.id), gte(dealEtapaHistorial.fecha, changeLog.detectadoEn)))
    .orderBy(asc(dealEtapaHistorial.fecha), asc(dealEtapaHistorial.id)).limit(1);
  return movimiento?.de ?? deal.etapa;
}

/** Con la línea o el abono otra vez vigentes: valor vendido, cohorte, fecha límite y etapa, con las funciones que usó la anulación. */
async function recalcularVenta(tx: Db, eventos: EventosDelDeal, grupo: Grupo, actor: Actor & { origen: OrigenOperativo }): Promise<void> {
  const { deal } = eventos;
  const etapaAnterior = await etapaAlAnular(tx, deal, grupo);
  if (tablaDe(grupo) === "deal_lineas") {
    const bajada = eventos.grupos.flat().find((fila) => fila.tabla === "deals" && fila.campo === "fechaLimitePago"
      && mismaEscritura(fila, grupo[0]) && fila.valorNuevo === deal.fechaLimitePago);
    if (bajada) {
      await editarConRastro({ ...actor, db: tx, tabla: deals, nombreTabla: "deals" }, deal.id, { fechaLimitePago: bajada.valorAnterior });
    }
  }
  await recalcularDealPorLineas(tx, deal.id, actor);
  await reajustarFechaLimiteAlInicio(tx, deal.id, actor);
  // El dinero no mueve un deal perdido, ni uno que no era una venta cuando se anuló y sigue sin serlo.
  const eraVenta = esEtapaVendida(etapaAnterior);
  if (deal.etapa === "cierre_perdido" || (!eraVenta && !esEtapaVendida(deal.etapa))) return;

  const hayAbonos = [...(await saldosDeLineas(tx, [deal.id])).values()].some((linea) => linea.abonosVigentes > 0);
  if (hayAbonos) {
    if (deal.etapa !== "ganado_completo" && !aceptaAbono(deal.etapa)) {
      throw new ErrorDeApp(
        `Desde ${NOMBRE_DE_ETAPA[deal.etapa]} un abono no puede volver a contar: mueve primero el deal a una etapa donde el lead ya hable de pagar.`,
        409,
      );
    }
    if (deal.etapa === "ganado_completo" && (await estadoDePagoPorLineas(tx, deal.id)).destino === "ganado_parcial") {
      await exigirSinOtroDealAbierto(tx, deal, "esto lo devolvería a Ganado Pago Parcial y quedarían dos abiertos.");
    }
    await recalcularEtapaTrasAnularAbono(tx, deal, actor.origen);
    // Una línea que no estaba vendida cuando se anuló puede volver a un deal que ya lo está.
    if (!eraVenta) await congelarComisionDeLineas(tx, deal.id, actor);
  } else if (deal.cortesia && eraVenta && !esEtapaVendida(deal.etapa)) {
    // El saldo no reconoce una cortesía: vuelve a la única etapa que tiene.
    await moverEtapa(tx, { dealId: deal.id, a: "ganado_completo", actor: { tipo: "sistema" }, origen: actor.origen });
  }
  await recalcularDealPorLineas(tx, deal.id, actor);
}

/** La reserva que se canceló mientras la cita estaba anulada: el CRM no se enteró, así que se aplica ahora el mismo evento. */
async function ponerAlDiaLasCitas(tx: Db, llamadas: readonly Llamada[], reservas: ReservasDeCitas): Promise<string[]> {
  const avisos: string[] = [];
  for (const llamada of llamadas) {
    if (!pideRevisarSuReserva(llamada)) continue;
    const estado = reservas.get(llamada.id) ?? "sin_respuesta";
    if (estado === "cancelada") {
      await aplicarEventoDeCalendly(tx, llamada.programId, {
        tipo: "cancelada", uuidInvitado: uuidDeHuella(llamada.huellaFila)!, reagendada: false, claveEvento: `recuperacion:${llamada.id}`,
      });
      avisos.push(`La reserva de ${nombrarCita(llamada)} ya está cancelada en Calendly: vuelve como cancelada. Agenda otra si la persona sigue interesada.`);
    } else if (estado === "sin_respuesta") {
      avisos.push(`No se pudo comprobar en Calendly si se canceló la reserva de ${nombrarCita(llamada)}: revísala antes de contar con esa cita.`);
    }
  }
  return avisos;
}

/** Quita la marca de todo lo que esa anulación tocó y deja el deal como estaba. Devuelve lo que la persona debe saber. */
export async function recuperarAnulacion(
  tx: Db,
  actorId: string,
  entrada: { eventos: EventosDelDeal; grupo: Grupo; reversionId: string; origen: OrigenOperativo; reservas: ReservasDeCitas },
): Promise<string[]> {
  const { eventos, grupo, reversionId, origen, reservas } = entrada;
  const { deal } = eventos;
  const tabla = tablaDe(grupo);
  const vuelven = gruposQueVuelven(eventos, grupo);
  const idsDeLlamadas = vuelven.filter((otro) => tablaDe(otro) === "calls").map((otro) => otro[0].registroId!);
  const llamadas = idsDeLlamadas.length > 0
    ? await tx.select().from(calls).where(and(inArray(calls.id, idsDeLlamadas), incluyendoAnulados(calls)))
    : [];

  if (tabla === "deals" && ocupaElCupo(deal.etapa)) {
    await exigirSinOtroDealAbierto(tx, deal, "si este vuelve, quedarían dos abiertos.");
  }
  await exigirSaldoLibre(tx, eventos, grupo);
  await exigirLugarDeLasLlamadas(tx, deal.id, llamadas, reservas);

  for (const otro of vuelven) {
    const marca = MARCAS[tablaDe(otro)];
    await editarConRastro(
      { db: tx, tabla: marca.tabla, nombreTabla: tablaDe(otro), actorId, etiqueta: otro[0].etiqueta ?? otro[0].registroId!, reversionId, origen },
      otro[0].registroId!,
      marca.sinMarca,
    );
  }
  if (tabla === "abonos" || tabla === "deal_lineas") {
    await recalcularVenta(tx, eventos, grupo, { actorId, etiqueta: grupo[0].etiqueta ?? deal.id, reversionId, origen });
  }
  return ponerAlDiaLasCitas(tx, llamadas, reservas);
}
