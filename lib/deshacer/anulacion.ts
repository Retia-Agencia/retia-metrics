import { and, asc, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { dejarRastroDeRepetido } from "@/lib/abonos/comprobante-repetido";
import { aplicarEventoDeCalendly } from "@/lib/calendly/eventos-de-cita";
import { uuidDeHuella } from "@/lib/calendly/huella";
import { editarConRastro, type OrigenOperativo } from "@/lib/crm/rastro";
import { abonos, calls, changeLog, dealEtapaHistorial, dealLineas, deals, type ComisionSoltada } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { congelarComisionDeLineas } from "@/lib/deals/comision-de-linea";
import { pasarCitasPendientes } from "@/lib/deals/cambiar-dueno";
import { exigirSinOtroDealAbierto, ocupaElCupo } from "@/lib/deals/deal-abierto";
import { recalcularEtapaTrasAnularAbono } from "@/lib/deals/etapa-por-abonos";
import { aceptaAbono, esEtapaVendida, NOMBRE_DE_ETAPA, type EtapaDeal } from "@/lib/deals/etapas";
import { estadoDePagoPorLineas, recalcularDealPorLineas, type Actor } from "@/lib/deals/lineas";
import { moverEtapa } from "@/lib/deals/mover-etapa";
import { reajustarFechaLimiteAlInicio } from "@/lib/deals/pago";
import { estaAgendada } from "@/lib/deals/resultados-de-llamada";
import { ErrorDeApp } from "@/lib/errors";
import { monto } from "@/lib/format";
import { saldosDeLineas } from "@/lib/queries/saldo";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { quitarReagendaDeLaAnulacion } from "./reagenda";
import { esAlta, esAnulacion, esCambioDeSku, gruposQueVuelven, MARCAS, queVuelven, quitoLaCortesia, sigueEnPie, tablaDe, type AbonoDelDeal, type EventosDelDeal, type FilaCambio, type Grupo } from "./grupos";
import {
  abonosIguales, citaPorVenirDelDeal, comprobantesRepetidos, exigirEnvioDeOrigenLibre, exigirLugarDeLasLlamadas, exigirSaldoLibre, loQueTomoSuLugar, nombrarAbono,
  nombrarCita,
  type AbonoNombrado, type ComprobanteRepetido,
} from "./lugar-ocupado";

/**
 * Deshacer una anulación (ADR 0117 punto 5b): qué vuelve, cuándo no puede volver y cómo se recalcula. Es la misma
 * respuesta para lo que la ficha y el asistente ofrecen y para lo que se escribe.
 */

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
  /** Abonos cuyo comprobante ya está vigente en otro deal. */
  repetidos: ComprobanteRepetido[];
}

export async function alcanceDeAnulacion(db: Db, eventos: EventosDelDeal, grupo: Grupo): Promise<LoQueDiceUnaAnulacion> {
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
    // Solo se pregunta de una anulación que se puede deshacer: cada comprobante es una consulta.
    repetidos: razonParaNoRecuperar(eventos, grupo) == null ? await comprobantesRepetidos(db, eventos, grupo) : [],
  };
}

const contar = (cuantos: number, uno: string, varios: string) => cuantos > 0 ? `${cuantos} ${cuantos === 1 ? uno : varios}` : null;

function nombrarAlcance({ llamadas, abonos: pagos }: AlcanceDeAnulacion): string | null {
  return [contar(llamadas, "llamada", "llamadas"), contar(pagos, "abono", "abonos")].filter(Boolean).join(" y ") || null;
}

const avisoDeRepetido = ({ abono, deQuien }: ComprobanteRepetido) =>
  `El comprobante del abono de ${nombrarAbono(abono)} ya está en el deal de ${deQuien}: revisa que no sea el mismo pago, porque contaría en los dos.`;

/** Lo que se lee antes de confirmar: qué más vuelve con el registro, qué no y qué conviene revisar del dinero que vuelve. */
export function avisosDeAlcance({ vuelven, noVuelven, parecidos, otroSku, pagadasDeMas, repetidos }: LoQueDiceUnaAnulacion): string[] {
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
    ...repetidos.map(avisoDeRepetido),
  ];
}

export type EstadoDeReserva = "vigente" | "cancelada" | "sin_respuesta";
/** Por id de llamada, lo que Calendly respondió antes de abrir la transacción (`reservasDeLoQueVuelve`). */
export type ReservasDeCitas = ReadonlyMap<string, EstadoDeReserva>;

type Llamada = typeof calls.$inferSelect;

/** También una cita que ya pasó: si la reserva se canceló mientras estaba anulada, volvería como si la persona hubiera faltado. */
export const pideRevisarSuReserva = (llamada: Llamada) =>
  estaAgendada(llamada.resultado) && uuidDeHuella(llamada.huellaFila) !== null;

/**
 * La etapa que tenía el deal cuando se anuló: de donde salió el primer movimiento desde entonces o, si no se ha movido, la de hoy.
 * «Desde entonces» es por orden de escritura y no por hora: si el reloj no separa la venta de su anulación (PGlite mide en
 * milisegundos), la venta empata con `detectado_en` y su `de` no es una venta. El orden lo da el xid que escribió cada fila
 * (`xmin`; las dos tablas solo reciben inserts), comparado con `age`.
 * Límite: `age` solo ordena filas separadas por menos de ~2 mil millones de transacciones.
 */
async function etapaAlAnular(tx: Db, deal: EventosDelDeal["deal"], grupo: Grupo): Promise<EtapaDeal> {
  const [h, c] = [sql`${dealEtapaHistorial}.xmin`, sql`${changeLog}.xmin`];
  // La fila de la marca y no `grupo[0]`: el % que soltó la anulación se escribe en el mismo evento después de moverlo.
  const marca = grupo.find((fila) => fila.campo === MARCAS[tablaDe(grupo)].campo) ?? grupo[0];
  const [movimiento] = await tx.select({ de: dealEtapaHistorial.de }).from(dealEtapaHistorial)
    .innerJoin(changeLog, eq(changeLog.id, marca.id))
    .where(and(eq(dealEtapaHistorial.dealId, deal.id), sql`age(${h}) <= age(${c})`))
    .orderBy(desc(sql`age(${h})`), asc(dealEtapaHistorial.fecha), asc(dealEtapaHistorial.id)).limit(1);
  return movimiento?.de ?? deal.etapa;
}

/** Escribe en cada línea vigente que sigue en su SKU el primer % que la nombra; `pisa` reemplaza un % que ya tiene. */
async function aplicarComisionSoltada(
  tx: Db, mapas: readonly (ComisionSoltada | null)[], pisa: boolean, actor: Actor & { origen: OrigenOperativo }, soloLineas?: readonly string[],
): Promise<void> {
  const porLinea = new Map(mapas.flatMap((mapa) => Object.entries(mapa ?? {}))
    .filter(([lineaId]) => !soloLineas || soloLineas.includes(lineaId)).reverse());
  if (porLinea.size === 0) return;
  const lineas = await tx.select({ id: dealLineas.id, skuId: dealLineas.skuId, porcentaje: dealLineas.comisionPorcentaje }).from(dealLineas)
    .where(and(inArray(dealLineas.id, [...porLinea.keys()]), vigente(dealLineas)));
  for (const { id, skuId, porcentaje } of lineas) {
    const soltado = porLinea.get(id)!;
    // En otro SKU vuelve pagando el suyo: la venta congela su %.
    if (soltado.skuId !== skuId || porcentaje === soltado.pct || (porcentaje !== null && !pisa)) continue;
    await editarConRastro({ ...actor, db: tx, tabla: dealLineas, nombreTabla: "deal_lineas" }, id, { comisionPorcentaje: soltado.pct });
  }
}

/**
 * Recuperar un abono devuelve el % que soltó su anulación o, si el deal siguió vendido, la de otro abono anulado después
 * (`abonos.comision_soltada`), aunque el deal se haya perdido o salido de la venta. Si reabre la venta (es anterior a todos
 * los vigentes), ese % reemplaza al que congeló un pago posterior: el pago que abre la venta fija el %.
 */
async function devolverComisionDelAbono(tx: Db, eventos: EventosDelDeal, grupo: Grupo, actor: Actor & { origen: OrigenOperativo }): Promise<void> {
  const vuelven = queVuelven(eventos.abonos, eventos, grupo);
  const desde = Math.min(...vuelven.map((abono) => abono.anuladoEn?.getTime() ?? Infinity));
  const candidatos = [...vuelven, ...eventos.abonos.filter((abono) => !vuelven.includes(abono) && (abono.anuladoEn?.getTime() ?? -1) >= desde)
    .sort((a, b) => a.anuladoEn!.getTime() - b.anuladoEn!.getTime())];
  if (candidatos.length === 0) return;
  const mapas = new Map((await tx.select({ id: abonos.id, mapa: abonos.comisionSoltada }).from(abonos)
    .where(and(inArray(abonos.id, candidatos.map((abono) => abono.id)), incluyendoAnulados(abonos)))).map((fila) => [fila.id, fila.mapa]));
  const antes = (a: AbonoDelDeal, b: AbonoDelDeal) => a.fecha < b.fecha || (a.fecha === b.fecha && a.createdAt < b.createdAt);
  const vigentes = eventos.abonos.filter((abono) => abono.anuladoEn == null && !vuelven.includes(abono));
  const reabreLaVenta = vuelven.some((abono) => vigentes.every((otro) => antes(abono, otro)));
  await aplicarComisionSoltada(tx, candidatos.map((abono) => mapas.get(abono.id) ?? null), reabreLaVenta, actor);
}

/** Una línea que vuelve a un deal con pagos toma el % del último abono que la soltó; sin él, la venta congela el de hoy. */
async function devolverComisionALaLinea(tx: Db, eventos: EventosDelDeal, grupo: Grupo, actor: Actor & { origen: OrigenOperativo }): Promise<void> {
  const filas = await tx.select({ mapa: abonos.comisionSoltada }).from(abonos)
    .where(and(eq(abonos.dealId, eventos.deal.id), isNotNull(abonos.comisionSoltada), incluyendoAnulados(abonos)))
    .orderBy(sql`${abonos.anuladoEn} desc nulls last`, desc(abonos.createdAt));
  const vuelven = queVuelven(eventos.lineas, eventos, grupo).map((linea) => linea.id);
  await aplicarComisionSoltada(tx, filas.map((fila) => fila.mapa), false, actor, vuelven);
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
  const cortesia = deal.cortesia || quitoLaCortesia(eventos, grupo);
  await recalcularDealPorLineas(tx, deal.id, actor);
  // Antes de la salida temprana: un deal que se perdió o salió de la venta mientras tanto conserva el % de su venta, y la
  // siguiente no congela el de ese día.
  if (tablaDe(grupo) === "abonos") await devolverComisionDelAbono(tx, eventos, grupo, actor);
  await reajustarFechaLimiteAlInicio(tx, deal.id, actor);
  // El dinero no mueve un deal perdido, ni uno que no era una venta cuando se anuló y sigue sin serlo. Una cortesía que se
  // perdió o pasó a A futuro mientras tanto vuelve sin la marca: con ella quedaría fuera de Completo.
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
    await recalcularEtapaTrasAnularAbono(tx, deal, actor);
    if (tablaDe(grupo) === "deal_lineas") await devolverComisionALaLinea(tx, eventos, grupo, actor);
    // Una línea que no estaba vendida cuando se anuló puede volver a un deal que ya lo está.
    if (!eraVenta || tablaDe(grupo) === "deal_lineas") await congelarComisionDeLineas(tx, deal.id, actor);
  } else if (cortesia && eraVenta && !esEtapaVendida(deal.etapa) && deal.etapa !== "a_futuro") {
    // El saldo no reconoce una cortesía: vuelve con la marca de `marcarCortesia` (valor cero) a la única etapa que tiene.
    if (!deal.cortesia) {
      await editarConRastro({ ...actor, db: tx, tabla: deals, nombreTabla: "deals" }, deal.id, { cortesia: true, valorVendidoUsd: "0" });
    }
    await moverEtapa(tx, { dealId: deal.id, a: "ganado_completo", actor: { tipo: "sistema" }, origen: actor.origen, reversionId: actor.reversionId });
  }
  await recalcularDealPorLineas(tx, deal.id, actor);
}

/** La reserva que se canceló mientras la cita estaba anulada: el CRM no se enteró, así que se aplica ahora el mismo evento. */
async function ponerAlDiaLasCitas(
  tx: Db,
  llamadas: readonly Llamada[],
  { dealId, reservas, reversionId, origen }: { dealId: string; reservas: ReservasDeCitas; reversionId: string; origen: OrigenOperativo },
): Promise<string[]> {
  const avisos: string[] = [];
  for (const llamada of llamadas) {
    if (!pideRevisarSuReserva(llamada)) continue;
    const estado = reservas.get(llamada.id) ?? "sin_respuesta";
    const laQueCuenta = estado === "cancelada" ? await citaPorVenirDelDeal(tx, dealId, reservas) : undefined;
    if (laQueCuenta) {
      // Con otra cita por venir no hay nada que reagendar: aplicar el evento dejaría la novedad y el pendiente Re-agenda.
      await editarConRastro(
        { db: tx, tabla: calls, nombreTabla: "calls", actorId: null, etiqueta: llamada.emailLead ?? llamada.id, reversionId, origen },
        llamada.id,
        { resultado: "cancelada" },
      );
      avisos.push(`La reserva de ${nombrarCita(llamada)} ya está cancelada en Calendly: vuelve como cancelada. La que cuenta es ${nombrarCita(laQueCuenta)}.`);
    } else if (estado === "cancelada") {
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
  if (tabla === "deals") await exigirEnvioDeOrigenLibre(tx, deal);
  await exigirSaldoLibre(tx, eventos, grupo);
  await exigirLugarDeLasLlamadas(tx, deal, llamadas, reservas);
  const repetidos = await comprobantesRepetidos(tx, eventos, grupo);

  for (const otro of vuelven) {
    const marca = MARCAS[tablaDe(otro)];
    await editarConRastro(
      { db: tx, tabla: marca.tabla, nombreTabla: tablaDe(otro), actorId, etiqueta: otro[0].etiqueta ?? otro[0].registroId!, reversionId, origen },
      otro[0].registroId!,
      marca.sinMarca,
    );
  }
  if (tabla === "calls") await quitarReagendaDeLaAnulacion(tx, actorId, deal, grupo[0], reversionId, origen);
  if (tabla === "abonos" || tabla === "deal_lineas") {
    await recalcularVenta(tx, eventos, grupo, { actorId, etiqueta: grupo[0].etiqueta ?? deal.id, reversionId, origen });
  }
  for (const { abono, deQuien } of repetidos) {
    await dejarRastroDeRepetido(tx, { abonoId: abono.id, etiqueta: grupo[0].etiqueta ?? deal.id, deQuien, actorId, origen, reversionId });
  }
  const cambioDeDueno = eventos.grupos.flat().some((fila) =>
    fila.tabla === "deals" && fila.campo === "ownerUserId" && fila.detectadoEn > grupo[0].detectadoEn);
  if (deal.ownerUserId && cambioDeDueno && idsDeLlamadas.length > 0) {
    await pasarCitasPendientes(tx, {
      dealId: deal.id, closerNuevo: deal.ownerUserId, soloLlamadas: idsDeLlamadas, actorId, etiqueta: grupo[0].etiqueta ?? deal.id, reversionId, origen,
    });
  }
  return [
    ...repetidos.map(avisoDeRepetido),
    ...await ponerAlDiaLasCitas(tx, llamadas, { dealId: deal.id, reservas, reversionId, origen }),
  ];
}
