import { and, desc, eq, lt } from "drizzle-orm";
import { z } from "zod";
import { calls, changeLog, dealEtapaHistorial, deals, motivos, reversiones } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { puedeVolverALaEtapa, transicion, type PendienteDeal } from "@/lib/deals/etapas";
import { ErrorDeApp } from "@/lib/errors";
import { fechaHoraEnBogota } from "@/lib/format";
import { normalizando } from "@/lib/errors-zod";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { textoDeBitacora } from "@/lib/db/texto-de-bitacora";
import { puedeDeshacer, puedeTrabajarDeal, type ActorDeDeal } from "@/lib/deals/permiso";
import { auditaComision, esAdministrador } from "@/lib/auth/roles";
import { moverEtapa } from "@/lib/deals/mover-etapa";
import { anularAbono } from "@/lib/deals/abonos";
import { anularDeal } from "@/lib/deals/anular-deal";
import { anularActividad } from "@/lib/deals/actividades";
import { anularLlamada, RESULTADOS_CORREGIBLES } from "@/lib/deals/llamadas";
import { REGISTRO, type ContextoDeRestauracion, type FilaDeGrupo, type ReglaDeCampo, type TablaDeshacible } from "./registro";
import type { OrigenOperativo } from "@/lib/crm/rastro";
import { restaurarPendienteAlDeshacerLlamadaFallida } from "./reagenda";
import { agrupar, esAlta, esAnulacion, idDelGrupo, leerEventosDelDeal, quitoLaCortesia, type EventosDelDeal, type FilaCambio, type Grupo } from "./grupos";
import { alcanceDeAnulacion, razonParaNoRecuperar, recuperarAnulacion, type LoQueDiceUnaAnulacion, type ReservasDeCitas } from "./anulacion";
import { nombrarAbono } from "./lugar-ocupado";
import { anularLinea } from "@/lib/deals/cambios-de-linea";
import { recalcularDealPorLineas } from "@/lib/deals/lineas";

export const esquemaDeshacerEvento = z.object({
  dealId: z.string().uuid("El deal no es válido."),
  evento: z.discriminatedUnion("tipo", [
    z.object({ tipo: z.literal("etapa"), id: z.string().uuid().nullable(), a: z.enum(deals.etapa.enumValues) }),
    z.object({ tipo: z.literal("cambio"), changeLogId: z.string().uuid() }),
  ]),
  motivo: z.string().trim().optional(),
});
export type EntradaDeshacerEvento = z.input<typeof esquemaDeshacerEvento>;

type Transaccion = { transaction: <T>(fn: (tx: Db) => Promise<T>) => Promise<T> };

type ClasificacionDeGrupo = { tipo: "creacion" } | { tipo: "restaurar" } | { tipo: "no"; razon: string };

function clasificarGrupo(filas: readonly FilaCambio[], razonDinamica: string | null): ClasificacionDeGrupo {
  if (esAlta(filas)) return { tipo: "creacion" };
  if (filas.some((fila) => fila.operacionId != null)) return { tipo: "no", razon: "Este cambio es parte de una anulación: deshaz la anulación." };
  if (razonDinamica) return { tipo: "no", razon: razonDinamica };
  const tabla = filas[0]?.tabla;
  if (!tabla || !(tabla in REGISTRO)) return { tipo: "no", razon: "Este cambio no se puede deshacer." };
  const reglas = REGISTRO[tabla as TablaDeshacible] as Record<string, ReglaDeCampo>;
  const bloqueante = filas.map((fila) => reglas[fila.campo]).find((regla) => regla && "no" in regla && !regla.omitirEnGrupo);
  if (bloqueante && "no" in bloqueante) return { tipo: "no", razon: bloqueante.no };
  // Una columna retirada sin regla: al deshacer se rechazaría el grupo entero, así que no se ofrece.
  if (filas.some((fila) => !reglas[fila.campo])) return { tipo: "no", razon: "El cambio incluye un campo que no se puede deshacer." };
  if (filas.some((fila) => reglas[fila.campo] && "restaurar" in reglas[fila.campo])) return { tipo: "restaurar" };
  const razon = filas.map((fila) => reglas[fila.campo]).find((regla) => regla && "no" in regla);
  return { tipo: "no", razon: razon && "no" in razon ? razon.no : "Este cambio no se puede deshacer." };
}

/**
 * Lo que decide si un grupo se puede deshacer se lee del registro, no del grupo: un registro con varios grupos de cambios
 * (un deal editado seis veces) preguntaba lo mismo seis veces (526). `lecturas` recuerda cada registro durante UNA
 * proyección; quien llama dentro de una transacción no la pasa y lee fresco.
 */
type LecturasDeRegistros = Map<string, Promise<unknown>>;

function unaVez<T>(lecturas: LecturasDeRegistros, clave: string, leer: () => PromiseLike<T>): Promise<T> {
  const previa = lecturas.get(clave) as Promise<T> | undefined;
  if (previa) return previa;
  // Una consulta de Drizzle es "thenable": cada `await` suyo la vuelve a ejecutar. `Promise.resolve` la ejecuta una sola vez.
  const nueva = Promise.resolve(leer());
  lecturas.set(clave, nueva);
  return nueva;
}

async function razonDinamica(tx: Db, filas: readonly FilaCambio[], lecturas: LecturasDeRegistros = new Map()): Promise<string | null> {
  const primera = filas[0];
  if (!primera?.registroId) return "Este cambio no se puede deshacer.";
  if (primera.tabla === "calls") {
    const registroId = primera.registroId;
    const [llamada] = await unaVez(lecturas, `calls\u0000${registroId}`, () => tx.select().from(calls)
      .where(and(eq(calls.id, registroId), incluyendoAnulados(calls))));
    if (!llamada) return "No existe la llamada.";
    if (llamada.origen === "calendly" && filas.some((fila) => fila.campo === "fechaAgenda" || fila.campo === "linkCalendly")) {
      return "La hora de la cita la manda Calendly; se reagenda.";
    }
    const resultado = filas.find((fila) => fila.campo === "resultado");
    if (resultado) {
      const anteriorValido = resultado.valorAnterior === "agendada"
        || (resultado.valorAnterior != null && (RESULTADOS_CORREGIBLES as readonly string[]).includes(resultado.valorAnterior));
      const actualValido = resultado.valorAnterior === "agendada"
        || (RESULTADOS_CORREGIBLES as readonly string[]).includes(llamada.resultado);
      if (!anteriorValido || !actualValido) return "Ese resultado no se puede restaurar.";
    }
    const cambioDeal = filas.find((fila) => fila.campo === "dealId");
    if (cambioDeal && (llamada.origen !== "calendly" || cambioDeal.valorAnterior !== null)) {
      return "Esta asignación de llamada no se puede deshacer.";
    }
  }
  if (primera.tabla === "deal_lineas" && filas.some((fila) => fila.campo === "comisionPorcentaje" && fila.valorAnterior === null)) {
    return "La comisión de una línea la congela el sistema: solo se deshace una corrección de gerencia.";
  }
  if (primera.tabla === "deals") {
    const registroId = primera.registroId;
    const [deal] = await unaVez(lecturas, `deals\u0000${registroId}`, () => tx.select({ etapa: deals.etapa }).from(deals)
      .where(and(eq(deals.id, registroId), incluyendoAnulados(deals))));
    const esCortesia = filas.some((fila) => fila.campo === "cortesia" && fila.valorAnterior === "false");
    if (!esCortesia && filas.some((fila) => fila.campo === "valorVendidoUsd")
      && (deal?.etapa === "ganado_parcial" || deal?.etapa === "ganado_completo")) {
      return "El valor vendido de una venta no se restaura en crudo.";
    }
    if (filas.some((fila) => fila.campo === "cohortId" && fila.valorAnterior === null)) {
      return "No se puede deshacer un cambio que dejaría el deal sin cohorte.";
    }
  }
  return null;
}

const MENSAJE_SIN_PERMISO = "No puedes deshacer este evento.";
const YA_SE_DESHIZO = "Esto ya se deshizo.";
const DEAL_ANULADO = "El deal está anulado: recupera primero el deal.";
const UN_DESHACER_NO_SE_DESHACE = "Esto ya es un deshacer: si hace falta, haz el cambio otra vez.";

/** Por qué esta persona no puede deshacer este cambio, o `null`. La misma respuesta para lo que se ofrece y para lo que se escribe. */
function rechazoDelCambio(actor: ActorDeDeal, eventos: EventosDelDeal, grupo: Grupo, clasificacion: ClasificacionDeGrupo | null): ErrorDeApp | null {
  const { deal } = eventos;
  const [primera] = grupo;
  if (primera.userId == null) return new ErrorDeApp("Este cambio lo hizo el sistema: no se deshace.", 409);
  if (clasificacion) {
    const anulado = eventos.registros.get(primera.registroId!)?.anuladoEn != null;
    const esElAlta = clasificacion.tipo === "creacion";
    if (grupo.some((fila) => fila.reversionId != null)) return new ErrorDeApp(UN_DESHACER_NO_SE_DESHACE, 409);
    // Un alta deshecha cuyo registro se recuperó se puede volver a anular.
    if (eventos.reversiones.has(idDelGrupo(grupo)) && (!esElAlta || anulado)) return new ErrorDeApp(YA_SE_DESHIZO, 409);
    if (deal.anuladoEn) return new ErrorDeApp(DEAL_ANULADO, 409);
    if (esElAlta && anulado) return new ErrorDeApp("Ya está anulado.", 409);
    if (clasificacion.tipo === "no") return new ErrorDeApp(clasificacion.razon, 409);
  } else {
    const razon = razonParaNoRecuperar(eventos, grupo);
    if (razon) return new ErrorDeApp(razon, 409);
  }
  // Recuperar la línea cuya anulación le quitó la marca de cortesía se la devuelve (ADR 0117): también es de quien administra.
  if ((grupo.some((fila) => fila.campo === "cortesia") || (!clasificacion && quitoLaCortesia(eventos, grupo))) && !esAdministrador(actor.rol)) {
    return new ErrorDeApp("Solo quien administra puede deshacer una cortesía.", 403);
  }
  // La corrección de la comisión es de quien la audita: el closer dueño no la revierte aunque el deal sea suyo.
  if (grupo.some((fila) => fila.tabla === "deal_lineas" && fila.campo === "comisionPorcentaje") && !auditaComision(actor.rol)) {
    return new ErrorDeApp("Solo gerencia deshace una corrección de comisión.", 403);
  }
  return puedeDeshacer(actor, { autorId: primera.userId, ownerUserId: deal.ownerUserId, campo: primera.campo })
    ? null
    : new ErrorDeApp(MENSAJE_SIN_PERMISO, 403);
}

type MovimientoDeEtapa = { historia: typeof dealEtapaHistorial.$inferSelect; tipoMotivo: typeof motivos.$inferSelect.tipo | null; yaDeshecho: boolean };

/** Lo mismo para un movimiento de etapa: deshacerlo es volver a la etapa de antes, y no desde cualquiera se puede. */
function rechazoDelMovimiento(actor: ActorDeDeal, deal: EventosDelDeal["deal"], { historia, tipoMotivo, yaDeshecho }: MovimientoDeEtapa): ErrorDeApp | null {
  if (historia.userId == null) return new ErrorDeApp("Este movimiento lo hizo el sistema: no se deshace.", 409);
  if (historia.reversionId != null || tipoMotivo === "correccion") return new ErrorDeApp(UN_DESHACER_NO_SE_DESHACE, 409);
  if (yaDeshecho) return new ErrorDeApp(YA_SE_DESHIZO, 409);
  if (deal.anuladoEn) return new ErrorDeApp(DEAL_ANULADO, 409);
  if (!puedeVolverALaEtapa(deal.etapa, historia.de)) {
    return new ErrorDeApp("Desde su etapa de hoy, el deal no puede volver a la que tenía antes de este movimiento.", 409);
  }
  return puedeDeshacer(actor, { autorId: historia.userId, ownerUserId: deal.ownerUserId }) ? null : new ErrorDeApp(MENSAJE_SIN_PERMISO, 403);
}

/** El grupo humano que creó un registro, para que los botones viejos también dejen reversión. */
export async function eventoDeCreacion(
  db: Db,
  tabla: TablaDeshacible,
  registroId: string,
): Promise<string | null> {
  const filas = await db.select().from(changeLog).where(and(
    eq(changeLog.tabla, tabla),
    eq(changeLog.registroId, registroId),
  )).orderBy(changeLog.detectadoEn);
  const grupo = agrupar(filas).find((candidato) =>
    candidato[0]?.userId != null
    && esAlta(candidato) && candidato.every((fila) => fila.reversionId == null),
  );
  return grupo ? idDelGrupo(grupo) : null;
}

async function insertarReversion(
  tx: Db,
  valores: typeof reversiones.$inferInsert,
): Promise<void> {
  const insertadas = await tx.insert(reversiones).values(valores).onConflictDoNothing().returning();
  if (insertadas.length === 0) throw new ErrorDeApp(YA_SE_DESHIZO, 409);
}

async function deshacerCambio(
  tx: Db,
  actor: ActorDeDeal,
  entrada: z.output<typeof esquemaDeshacerEvento> & { evento: { tipo: "cambio"; changeLogId: string } },
  eventos: EventosDelDeal,
  opciones: { origen: OrigenOperativo; reservas: ReservasDeCitas },
): Promise<string[]> {
  const { deal } = eventos;
  const filas = eventos.grupos.find((grupo) => grupo.some((fila) => fila.id === entrada.evento.changeLogId));
  if (!filas) throw new ErrorDeApp("No existe ese evento en el deal.", 404);
  const [evento] = filas;
  const tabla = evento.tabla as TablaDeshacible;
  const registroId = evento.registroId!;
  const clasificacion = esAnulacion(filas) ? null : clasificarGrupo(filas, await razonDinamica(tx, filas));
  const rechazo = rechazoDelCambio(actor, eventos, filas, clasificacion);
  if (rechazo) throw rechazo;

  const eventoId = idDelGrupo(filas);
  const reversionId = crypto.randomUUID();
  const dejarReversion = () => insertarReversion(tx, {
    id: reversionId, dealId: entrada.dealId, eventoTipo: "cambio", eventoId,
    motivo: entrada.motivo?.trim() || null, userId: actor.userId,
  });

  if (!clasificacion) {
    await dejarReversion();
    return recuperarAnulacion(tx, actor.userId, { eventos, grupo: filas, reversionId, ...opciones });
  }

  if (clasificacion.tipo === "creacion") {
    // Un registro que se anuló deshaciendo su alta y luego se recuperó se vuelve a anular como cualquier otro: esa alta ya tiene su reversión.
    const seAnulaOtraVez = eventos.reversiones.has(eventoId);
    if (!seAnulaOtraVez) await dejarReversion();
    const contexto = { reversionId: seAnulaOtraVez ? undefined : reversionId, origen: opciones.origen };
    if (tabla === "abonos") await anularAbono(tx, actor, { abonoId: registroId, motivo: entrada.motivo }, contexto);
    else if (tabla === "deals") await anularDeal(tx, actor, { dealId: registroId, motivo: entrada.motivo }, { ...contexto, permisoValidado: true });
    else if (tabla === "calls") await anularLlamada(tx, actor, { callId: registroId, motivo: entrada.motivo }, { ...contexto, permisoValidado: true });
    else if (tabla === "deal_lineas") await anularLinea(tx, {
      ...contexto, deal, lineaId: registroId, rol: actor.rol, actorId: actor.userId, etiqueta: evento.etiqueta ?? registroId,
    });
    else await anularActividad(tx, actor, { actividadId: registroId, motivo: entrada.motivo }, { ...contexto, permisoValidado: true });
    return [];
  }

  await dejarReversion();
  const contexto: ContextoDeRestauracion = {
    motivo: entrada.motivo?.trim() || null,
    filas: filas as FilaDeGrupo[],
    esCortesia: tabla === "deals" && filas.some((fila) => fila.campo === "cortesia" && fila.valorAnterior === "false"),
    origen: opciones.origen,
  };
  for (const fila of filas) {
    const r = (REGISTRO[tabla] as Record<string, ReglaDeCampo>)[fila.campo];
    if (r && "no" in r && r.omitirEnGrupo) continue;
    if (!r || !("restaurar" in r)) throw new ErrorDeApp(r?.no ?? "El cambio incluye un campo que no se puede deshacer.", 409);
    await r.restaurar(tx, actor, registroId, fila.valorAnterior, reversionId, contexto);
  }

  const cambioDeResultado = tabla === "calls" ? filas.find((fila) => fila.campo === "resultado") : undefined;
  if (cambioDeResultado) {
    await restaurarPendienteAlDeshacerLlamadaFallida(
      tx,
      actor.userId,
      deal,
      cambioDeResultado,
      reversionId,
      opciones.origen,
    );
  }

  if (tabla === "deals" && filas.some((fila) => fila.campo === "cortesia" && fila.valorAnterior === "false")) {
    const [origen] = await tx.select({ de: dealEtapaHistorial.de }).from(dealEtapaHistorial)
      .where(and(eq(dealEtapaHistorial.dealId, deal.id), eq(dealEtapaHistorial.a, "ganado_completo")))
      .orderBy(desc(dealEtapaHistorial.fecha), desc(dealEtapaHistorial.id)).limit(1);
    if (!origen?.de) throw new ErrorDeApp("No se encontró la etapa anterior de la cortesía.", 409);
    await moverEtapa(tx, { dealId: deal.id, a: origen.de, actor: { tipo: "usuario", ...actor }, correccion: true, reversionId, permitirSalirDeGanado: true, origen: opciones.origen });
    await recalcularDealPorLineas(tx, deal.id, {
      actorId: actor.userId, etiqueta: deal.id, reversionId, origen: opciones.origen,
    });
  }
  return [];
}

/**
 * Una persona que mueve Agendado → Atendido (E8) marca en la misma transacción la llamada como realizada (`darPorAtendida`
 * de `mover-etapa.ts`); deshacer el movimiento la deja como estaba. Esa marca es el grupo que la misma persona escribió en
 * una llamada del deal después del movimiento anterior: el historial guarda la hora del reloj y la bitácora la de la
 * transacción, así que no comparten fecha. Se deshace con su propia reversión, para que la bitácora la dé por deshecha, y
 * solo si la llamada conserva lo que el movimiento le puso.
 */
async function devolverLlamadaDadaPorAtendida(
  tx: Db,
  actor: ActorDeDeal,
  eventos: EventosDelDeal,
  historia: typeof dealEtapaHistorial.$inferSelect,
  opciones: { motivo: string | null; origen: OrigenOperativo },
): Promise<string[]> {
  if (historia.de == null || transicion(historia.de, historia.a)?.id !== "E8") return [];
  const [anterior] = await tx.select({ fecha: dealEtapaHistorial.fecha }).from(dealEtapaHistorial)
    .where(and(eq(dealEtapaHistorial.dealId, historia.dealId), lt(dealEtapaHistorial.fecha, historia.fecha)))
    .orderBy(desc(dealEtapaHistorial.fecha)).limit(1);
  const marca = eventos.grupos.find(([primera, ...resto]) => primera.tabla === "calls" && primera.userId === historia.userId
    && primera.detectadoEn <= historia.fecha && (!anterior || primera.detectadoEn >= anterior.fecha)
    && [primera, ...resto].some((fila) => fila.campo === "resultado" && fila.valorNuevo === "show")
    && [primera, ...resto].every((fila) => fila.reversionId == null && (fila.campo === "resultado" || fila.campo === "fechaLlamada")));
  if (!marca || eventos.reversiones.has(idDelGrupo(marca))) return [];
  // Lo que otra operación escribió después en la llamada (un no show corregido, una anulación) no se pisa.
  const [llamada] = await tx.select().from(calls).where(and(eq(calls.id, marca[0].registroId!), vigente(calls)));
  if (!llamada || marca.some((fila) => textoDeBitacora(llamada[fila.campo as "resultado" | "fechaLlamada"]) !== fila.valorNuevo)) {
    return ["La llamada cambió después de ese movimiento: queda como está."];
  }
  const reversionId = crypto.randomUUID();
  await insertarReversion(tx, { id: reversionId, dealId: historia.dealId, eventoTipo: "cambio", eventoId: idDelGrupo(marca), motivo: opciones.motivo, userId: actor.userId });
  const contexto: ContextoDeRestauracion = { motivo: opciones.motivo, filas: marca as FilaDeGrupo[], esCortesia: false, origen: opciones.origen };
  for (const fila of marca) {
    const regla = (REGISTRO.calls as Record<string, ReglaDeCampo>)[fila.campo];
    if ("restaurar" in regla) await regla.restaurar(tx, actor, fila.registroId!, fila.valorAnterior, reversionId, contexto);
  }
  return ["La llamada que ese movimiento marcó como realizada vuelve a como estaba."];
}

async function deshacerEtapa(
  tx: Db,
  actor: ActorDeDeal,
  entrada: z.output<typeof esquemaDeshacerEvento> & { evento: { tipo: "etapa"; id: string | null; a: typeof deals.$inferSelect.etapa } },
  eventos: EventosDelDeal,
  opciones: { origen: OrigenOperativo },
): Promise<string[]> {
  const { deal } = eventos;
  let historia: typeof dealEtapaHistorial.$inferSelect | undefined;
  if (entrada.evento.id) {
    const [fila] = await tx.select({ historia: dealEtapaHistorial, tipoMotivo: motivos.tipo })
      .from(dealEtapaHistorial).leftJoin(motivos, eq(motivos.id, dealEtapaHistorial.motivoId))
      .where(eq(dealEtapaHistorial.id, entrada.evento.id));
    if (!fila || fila.historia.dealId !== deal.id) throw new ErrorDeApp("No existe ese evento en el deal.", 404);
    // Si ya se deshizo lo dice `insertarReversion`, que además frena a dos personas a la vez.
    const rechazo = rechazoDelMovimiento(actor, deal, { ...fila, yaDeshecho: false });
    if (rechazo) throw rechazo;
    // ADR 0153: deshacer devolvería el deal a un pendiente que ya no existe; el CHECK de la base tampoco lo admite.
    if (fila.historia.pendienteDe === "proxima_cohorte" && fila.historia.de === entrada.evento.a) {
      throw new ErrorDeApp("Próxima cohorte se retiró: este movimiento ya no se puede deshacer. Cambia el SKU del deal.", 409);
    }
    historia = fila.historia;
  } else if (!esAdministrador(actor.rol) && !puedeTrabajarDeal(actor, deal)) {
    throw new ErrorDeApp("No puedes corregir este deal.", 403);
  }
  const reversionId = crypto.randomUUID();
  await insertarReversion(tx, { id: reversionId, dealId: deal.id, eventoTipo: "etapa", eventoId: entrada.evento.id, motivo: entrada.motivo?.trim() || null, userId: actor.userId });
  await moverEtapa(tx, {
    dealId: deal.id, a: entrada.evento.a, actor: { tipo: "usuario", ...actor }, correccion: true, reversionId,
    pendiente: historia?.de === entrada.evento.a ? (historia.pendienteDe as PendienteDeal | null) : null,
    origen: opciones.origen,
  });
  return historia ? devolverLlamadaDadaPorAtendida(tx, actor, eventos, historia, { motivo: entrada.motivo?.trim() || null, origen: opciones.origen }) : [];
}

/** Deshace un evento del deal. Devuelve los avisos que la persona debe leer después (una reserva de Calendly que ya no está). */
export async function deshacerEvento(
  db: Db,
  actor: ActorDeDeal,
  datos: EntradaDeshacerEvento,
  opciones: { origen?: OrigenOperativo; reservas?: ReservasDeCitas } = {},
): Promise<string[]> {
  return normalizando(async () => {
    const entrada = esquemaDeshacerEvento.parse(datos);
    return (db as unknown as Transaccion).transaction(async (tx) => {
      const eventos = await leerEventosDelDeal(tx, entrada.dealId, { bloquear: true });
      if (!eventos) throw new ErrorDeApp("No existe el deal.", 404);
      const origen = opciones.origen ?? "app";
      if (entrada.evento.tipo === "cambio") {
        return deshacerCambio(tx, actor, { ...entrada, evento: entrada.evento }, eventos, { origen, reservas: opciones.reservas ?? new Map() });
      }
      if (eventos.deal.anuladoEn) throw new ErrorDeApp(DEAL_ANULADO, 409);
      return deshacerEtapa(tx, actor, { ...entrada, evento: entrada.evento }, eventos, { origen });
    });
  });
}

export interface EventoDeshacible {
  id: string;
  fecha: Date;
  puedeDeshacer: boolean;
  /** Por qué no se puede, dicho para la persona; `null` si se puede. */
  razon: string | null;
  resumen: { campo: string; ahora: string | null; quedaria: string | null }[];
  /** Es el alta del registro: deshacerla lo anula. La pantalla lo dice en una línea, sin campos. */
  esCreacion: boolean;
  /** Es una anulación: deshacerla recupera el registro. Dice qué vuelve con él. */
  anulacion: LoQueDiceUnaAnulacion | null;
  tabla: string;
  /** Cuál de los abonos, las llamadas o las líneas del deal es; `null` si no hay cómo distinguirlo. */
  sena: string | null;
  /** `null` en un movimiento de etapa: el registro es el deal. */
  registroId: string | null;
  deshecho: { userId: string; fecha: Date; motivo: string | null } | null;
}

/** Convierte la ficha pública del evento en la entrada única que valida `deshacerEvento`. */
export function entradaDeEventoDeshacible(evento: EventoDeshacible): z.output<typeof esquemaDeshacerEvento>["evento"] {
  if (evento.tabla !== "deal_etapa_historial") return { tipo: "cambio", changeLogId: evento.id };
  const anterior = evento.resumen.find((fila) => fila.campo === "etapa")?.quedaria;
  const analisis = z.enum(deals.etapa.enumValues).safeParse(anterior);
  if (!analisis.success) throw new ErrorDeApp("Ese movimiento no se puede deshacer.", 409);
  return { tipo: "etapa", id: evento.id, a: analisis.data };
}

function senaDelRegistro(eventos: EventosDelDeal, registroId: string | null): string | null {
  const abono = eventos.abonos.find((fila) => fila.id === registroId);
  if (abono) return nombrarAbono(abono);
  const llamada = eventos.llamadas.find((fila) => fila.id === registroId);
  if (llamada) return llamada.fechaAgenda && fechaHoraEnBogota(llamada.fechaAgenda);
  return eventos.lineas.find((fila) => fila.id === registroId)?.codigoSku ?? null;
}

/** Proyección única para la ficha y para validar qué se ofrece. */
export async function eventosDeshacibles(db: Db, actor: ActorDeDeal, dealId: string): Promise<EventoDeshacible[]> {
  const eventos = await leerEventosDelDeal(db, dealId);
  if (!eventos) throw new ErrorDeApp("No existe el deal.", 404);
  const { deal, registros, grupos } = eventos;
  // Lo que cayó en cascada se recupera con su operación: su fila del historial dice quién la deshizo.
  const reversionPorOperacion = new Map(grupos.flatMap((grupo) => {
    const reversion = eventos.reversiones.get(idDelGrupo(grupo));
    return reversion && grupo[0].operacionId && esAnulacion(grupo) ? [[grupo[0].operacionId, reversion] as const] : [];
  }));
  const cambios: EventoDeshacible[] = [];
  const lecturasDeRegistros: LecturasDeRegistros = new Map();
  for (const grupo of grupos) {
    const primera = grupo[0];
    const id = idDelGrupo(grupo);
    const anulado = registros.get(primera.registroId!)?.anuladoEn != null;
    const esDeAnulacion = esAnulacion(grupo);
    const anulacion = esDeAnulacion ? await alcanceDeAnulacion(db, eventos, grupo) : null;
    const clasificacion = anulacion ? null : clasificarGrupo(grupo, await razonDinamica(db, grupo, lecturasDeRegistros));
    const propia = eventos.reversiones.get(id) ?? (esDeAnulacion && primera.operacionId ? reversionPorOperacion.get(primera.operacionId) : null);
    // Un alta deshecha cuyo registro se recuperó ya no está deshecha: se puede volver a anular.
    const reversion = clasificacion?.tipo === "creacion" && !anulado ? null : propia ?? null;
    const rechazo = rechazoDelCambio(actor, eventos, grupo, clasificacion);
    cambios.push({
      id,
      fecha: primera.detectadoEn,
      puedeDeshacer: rechazo == null,
      razon: rechazo?.message ?? null,
      resumen: grupo.map((fila) => ({ campo: fila.campo, ahora: fila.valorNuevo, quedaria: fila.valorAnterior })),
      esCreacion: clasificacion?.tipo === "creacion",
      anulacion,
      tabla: primera.tabla,
      sena: senaDelRegistro(eventos, primera.registroId),
      registroId: primera.registroId,
      deshecho: reversion ? { userId: reversion.userId, fecha: reversion.fecha, motivo: reversion.motivo } : null,
    });
  }
  const etapas = await db.select({ historia: dealEtapaHistorial, reversion: reversiones, tipoMotivo: motivos.tipo })
    .from(dealEtapaHistorial)
    .leftJoin(motivos, eq(motivos.id, dealEtapaHistorial.motivoId))
    .leftJoin(reversiones, and(eq(reversiones.eventoTipo, "etapa"), eq(reversiones.eventoId, dealEtapaHistorial.id)))
    .where(eq(dealEtapaHistorial.dealId, dealId)).orderBy(desc(dealEtapaHistorial.fecha));
  return [
    ...cambios,
    ...etapas.map(({ historia, reversion, tipoMotivo }) => {
      const rechazo = rechazoDelMovimiento(actor, deal, { historia, tipoMotivo, yaDeshecho: reversion != null });
      return {
        id: historia.id,
        fecha: historia.fecha,
        puedeDeshacer: rechazo == null,
        razon: rechazo?.message ?? null,
        resumen: [{ campo: "etapa", ahora: historia.a, quedaria: historia.de }],
        esCreacion: false,
        anulacion: null,
        tabla: "deal_etapa_historial",
        sena: null,
        registroId: null,
        deshecho: reversion ? { userId: reversion.userId, fecha: reversion.fecha, motivo: reversion.motivo } : null,
      };
    }),
  ].sort((a, b) => b.fecha.getTime() - a.fecha.getTime());
}
