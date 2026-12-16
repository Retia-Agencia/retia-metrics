import { and, eq } from "drizzle-orm";
import type { Db } from "@/lib/db/tipos";
import { calls, dealActividades, deals } from "@/lib/db/schema";
import { crearConRastro, type OrigenOperativo } from "@/lib/crm/rastro";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { ErrorDeApp } from "@/lib/errors";
import { reclamarAlMoverPorE1 } from "./cambiar-dueno";
import { agregarLlamadaSinCalendly, marcarShow, pegarGrain } from "./llamadas";
import type { CitaReservada } from "@/lib/calendly/escritura";
import type { CitaACancelar } from "@/lib/calendly/una-cita-activa";
import { registrarAbono, type DatosRegistrarAbono } from "./abonos";
import { dealBloqueadoConLead } from "./leer-deal";
import { exigirTextoDelMotivo } from "./motivo-con-texto";
import { resolverMotivoLibre, type MotivoLibre } from "./resolver-motivo-libre";
import {
  escribirDatosDelDeal,
  moverEtapa,
  resolverTransicion,
  type DatosMovimiento,
} from "./mover-etapa";
import type { ActorDeDeal } from "./permiso";
import { NOMBRE_DE_ETAPA, type EtapaDeal, type PendienteDeal } from "./etapas";
import type { CambioHecho } from "./resumen-del-cambio";

type Transaccion = { transaction: <T>(fn: (tx: Db) => Promise<T>) => Promise<T> };

type HechoDelMovimiento =
  | { tipo: "atendido"; callId?: string; fechaAgenda?: Date; linkGrain?: string }
  | { tipo: "agendado"; fechaAgenda: Date; linkCalendly?: string }
  | ({ tipo: "abono" } & Omit<DatosRegistrarAbono, "dealId">);

export interface DatosMoverConHecho {
  dealId: string;
  a: EtapaDeal;
  pendiente?: PendienteDeal | null;
  motivoId?: string | null;
  motivoLibre?: MotivoLibre;
  comentarioMotivo?: string;
  /**
   * Un comentario del closer que se guarda como NOTA antes de mover (ticket 228). Lo usa
   * "Lo estoy trabajando" (E1 → En gestión): la nota cuenta como la actividad que E1 exige.
   * A diferencia de `comentarioMotivo`, no está atado a un motivo de re-agenda.
   */
  comentario?: string;
  correccion?: boolean;
  datos?: DatosMovimiento;
  hecho?: HechoDelMovimiento;
}

/**
 * Registra el hecho que prueba la etapa y toma la flecha como una sola operación.
 * Las funciones de llamada y abono abren savepoints cuando reciben `tx`; el límite
 * exterior garantiza que un rechazo final del motor deshace también esos hechos.
 *
 * Nada se cancela en Calendly aquí adentro: un rechazo del motor revierte la escritura pero no
 * una cancelación ya hecha. Las citas que la cita nueva reemplaza vuelven en `citasACancelar` y
 * quien llama las cancela DESPUÉS del commit (`cancelarCitasReemplazadas`, ticket 530).
 */
export async function moverConHecho(
  db: Db,
  actor: ActorDeDeal,
  entrada: DatosMoverConHecho,
  opciones: { cita?: CitaReservada; origen?: OrigenOperativo } = {},
): Promise<{ etapa: EtapaDeal; cambio: CambioHecho; citasACancelar: CitaACancelar[] }> {
  const origen = opciones.origen ?? "app";
  return (db as unknown as Transaccion).transaction(async (tx) => {
    const { deal: inicial, emailLead } = await dealBloqueadoConLead(tx, entrada.dealId);
    if (inicial.anuladoEn) throw new ErrorDeApp("El deal está anulado: no se mueve.", 409);
    // Lo que había antes de tocar nada: de aquí sale el "antes" del aviso (ticket 220).
    const etapaAntes = inicial.etapa;
    const pendienteAntes = inicial.pendiente;

    const resuelta = resolverTransicion(
      inicial.etapa,
      inicial.pendiente,
      entrada.a,
      entrada.pendiente ?? null,
    );
    if (entrada.correccion && entrada.motivoLibre) {
      throw new ErrorDeApp("Una corrección no acepta motivos libres.", 422);
    }
    const tipoDeMotivo = resuelta.transicion?.tipoDeMotivo;
    const motivoId = entrada.motivoLibre && tipoDeMotivo
      ? await resolverMotivoLibre(tx, {
          motivoLibre: entrada.motivoLibre,
          tipo: tipoDeMotivo,
          actorUserId: actor.userId,
          dealId: inicial.id,
          etiqueta: emailLead,
          origen,
        })
      : entrada.motivoId;
    if (entrada.motivoLibre && !tipoDeMotivo) {
      throw new ErrorDeApp("Este movimiento no acepta motivo.", 422);
    }
    if (tipoDeMotivo && motivoId) {
      await exigirTextoDelMotivo(
        tx,
        motivoId,
        tipoDeMotivo,
        entrada.motivoLibre?.texto ?? entrada.comentarioMotivo,
      );
      if (!entrada.motivoLibre && entrada.comentarioMotivo?.trim()) {
        await crearConRastro(
          { db: tx, tabla: dealActividades, nombreTabla: "deal_actividades", actorId: actor.userId, etiqueta: emailLead, origen },
          {
            dealId: inicial.id,
            tipo: "nota",
            canal: null,
            userId: actor.userId,
            fecha: new Date(),
            nota: entrada.comentarioMotivo.trim(),
          },
        );
      }
    }

    // Sin un motivo que lo reciba, el comentario del motivo es el comentario del movimiento.
    const comentario = entrada.comentario?.trim() || (tipoDeMotivo && motivoId ? undefined : entrada.comentarioMotivo?.trim());

    // "Lo estoy trabajando" (E1, ticket 228) es el gesto con el que un closer toma un lead que
    // casi siempre llega sin dueño: pide comentario y, como Anotar y registrar un contacto,
    // reclama el deal si no tiene dueño. Sin esto, E1 fallaría por "falta dueño" justo en el
    // caso común.
    if (resuelta.transicion?.id === "E1") {
      if (!comentario) {
        throw new ErrorDeApp("Escribe qué hiciste con el lead.", 400);
      }
      await reclamarAlMoverPorE1(tx, {
        idFlecha: resuelta.transicion.id,
        dealId: inicial.id,
        ownerUserId: inicial.ownerUserId,
        actor,
        etiqueta: emailLead,
        origen,
      });
    }

    // Un comentario suelto (ticket 228, "Lo estoy trabajando") se guarda como nota ANTES de
    // mover: así cuenta como la actividad que E1 exige cuando el motor lee los hechos. Va en la
    // misma transacción, por `crearConRastro`, así que si el movimiento se rechaza también se
    // deshace. No se duplica con el de re-agenda: ese cuelga de un motivo, este no.
    if (comentario) {
      await crearConRastro(
        { db: tx, tabla: dealActividades, nombreTabla: "deal_actividades", actorId: actor.userId, etiqueta: emailLead, origen },
        {
          dealId: inicial.id,
          tipo: "nota",
          canal: null,
          userId: actor.userId,
          fecha: new Date(),
          nota: comentario,
        },
      );
    }

    // La fecha de agenda de la llamada que ESTA operación creó (hecho agendado, o atendido
    // sin callId): de ahí sale `llamadaCreada` del aviso. Null si no se creó ninguna.
    let fechaLlamadaCreada: Date | null = null;
    let citasACancelar: CitaACancelar[] = [];
    if (entrada.hecho?.tipo === "agendado") {
      ({ citasACancelar } = await agregarLlamadaSinCalendly(tx, actor, opciones.cita
        ? { dealId: inicial.id, cita: opciones.cita }
        : { dealId: inicial.id, fechaAgenda: entrada.hecho.fechaAgenda, linkCalendly: entrada.hecho.linkCalendly }, { origen }));
      fechaLlamadaCreada = entrada.hecho.fechaAgenda;
    } else if (entrada.hecho?.tipo === "atendido") {
      let callId = entrada.hecho.callId;
      if (!callId) {
        if (!entrada.hecho.fechaAgenda) throw new ErrorDeApp("Falta la fecha de la llamada.", 422);
        callId = await crearConRastro(
          { db: tx, tabla: calls, nombreTabla: "calls", actorId: actor.userId, etiqueta: emailLead ?? inicial.id, origen },
          {
            dealId: inicial.id,
            programId: inicial.programId,
            cohortId: inicial.cohortId,
            emailLead,
            closerUserId: actor.userId,
            fechaAgenda: entrada.hecho.fechaAgenda,
            resultado: "agendada" as const,
            origen: "crm",
          },
        );
        fechaLlamadaCreada = entrada.hecho.fechaAgenda;
      } else {
        const [llamada] = await tx
          .select({ id: calls.id })
          .from(calls)
          .where(and(eq(calls.id, callId), eq(calls.dealId, inicial.id), vigente(calls)));
        if (!llamada) throw new ErrorDeApp("La llamada no pertenece a este deal.", 404);
      }
      await marcarShow(tx, actor, { callId }, { origen });
      if (entrada.hecho.linkGrain?.trim()) {
        await pegarGrain(tx, actor, { callId, linkGrain: entrada.hecho.linkGrain.trim() }, { origen });
      }
    } else if (entrada.hecho?.tipo === "abono") {
      // El descuento y la fecha límite del diálogo van ANTES del pago: el saldo que deja el
      // abono decide la etapa, y `registrarAbono` congela el ticket completo si no hay total.
      // Sin esto el descuento tecleado se perdía sin error y el deal quedaba con saldo de más.
      if (entrada.datos) {
        await escribirDatosDelDeal(tx, inicial, entrada.datos, {
          tipo: "usuario",
          userId: actor.userId,
          rol: actor.rol,
          operaComoCloser: actor.operaComoCloser,
        }, origen);
      }
      await registrarAbono(tx, actor, {
        dealId: inicial.id,
        lineaId: entrada.hecho.lineaId,
        fecha: entrada.hecho.fecha,
        monto: entrada.hecho.monto,
        moneda: entrada.hecho.moneda,
        montoCop: entrada.hecho.montoCop,
        cedula: entrada.hecho.cedula,
        plataformaId: entrada.hecho.plataformaId,
        comprobanteUrl: entrada.hecho.comprobanteUrl,
        archivo: entrada.hecho.archivo,
        confirmarSobrepago: entrada.hecho.confirmarSobrepago,
        confirmarComprobanteRepetido: entrada.hecho.confirmarComprobanteRepetido,
      }, { origen });
    }

    const [actual] = await tx
      .select({ etapa: deals.etapa, pendiente: deals.pendiente, fechaSeguimiento: deals.fechaSeguimiento })
      .from(deals)
      .where(and(eq(deals.id, inicial.id), incluyendoAnulados(deals)));
    if (!actual) throw new ErrorDeApp("No existe el deal.", 404);
    // El hecho puede haber dejado el deal donde se pedía (Show → Atendido, abono → Ganado).
    // Si no, el motor toma la flecha; también cuando solo cambia el PENDIENTE en la misma
    // etapa (PR2 pone Re-agenda): comparar solo la etapa la saltaría.
    // Sin un hecho decide siempre el motor: el mismo pendiente con otra fecha de seguimiento también
    // es un cambio.
    if (entrada.hecho?.tipo === "abono") {
      if (actual.etapa !== "ganado_parcial" && actual.etapa !== "ganado_completo") {
        throw new ErrorDeApp(
          `El pago no pudo mover el deal desde ${NOMBRE_DE_ETAPA[inicial.etapa]}; se deshace el abono.`,
          409,
        );
      }
    } else if (!entrada.hecho || actual.etapa !== entrada.a || actual.pendiente !== (entrada.pendiente ?? null)) {
      await moverEtapa(tx, {
        dealId: inicial.id,
        a: entrada.a,
        pendiente: entrada.pendiente,
        actor: { tipo: "usuario", userId: actor.userId, rol: actor.rol, operaComoCloser: actor.operaComoCloser },
        motivoId: motivoId ?? null,
        correccion: entrada.correccion,
        datos: entrada.datos,
        origen,
      });
    }

    // El aviso se arma desde lo que quedó ESCRITO: se vuelve a leer la fila por si el motor
    // tocó la etapa o el pendiente después del hecho.
    const [final] = await tx
      .select({ etapa: deals.etapa, pendiente: deals.pendiente, fechaSeguimiento: deals.fechaSeguimiento })
      .from(deals)
      .where(and(eq(deals.id, inicial.id), incluyendoAnulados(deals)));
    if (!final) throw new ErrorDeApp("No existe el deal.", 404);

    const cambio: CambioHecho = {
      etapaAntes,
      etapaDespues: final.etapa,
      pendienteAntes,
      pendienteDespues: final.pendiente,
      fechaPendiente: final.pendiente === "seguimiento" ? final.fechaSeguimiento : null,
      llamadaCreada: fechaLlamadaCreada ? { fecha: fechaLlamadaCreada } : null,
      abonoRegistrado:
        entrada.hecho?.tipo === "abono"
          ? { monto: Number(entrada.hecho.monto), moneda: entrada.hecho.moneda ?? "USD" }
          : null,
    };
    return { etapa: final.etapa, cambio, citasACancelar };
  });
}
