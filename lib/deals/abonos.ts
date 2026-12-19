import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { abonos, archivos, changeLog, deals, enlacesPago, leads, plataformasPago, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { dejarNotaDelActor } from "@/lib/deals/nota-del-sistema";
import { fecha, monto, usd } from "@/lib/format";
import { normalizando } from "@/lib/errors-zod";
import { trabajaLeads, type Rol } from "@/lib/auth/roles";
import { esquemaAbono } from "@/lib/abonos/esquema";
import { avisoDeTasaImplicita } from "@/lib/abonos/cobro-en-cop";
import { fijarCedula } from "@/lib/leads/fijar-cedula";
import { dejarRastroDeRepetido, exigirComprobanteSinRepetir } from "@/lib/abonos/comprobante-repetido";
import { esquemaEnlaceComprobante } from "@/lib/abonos/enlace-comprobante";
import { exigirPlataformaActiva } from "@/lib/abonos/plataforma";
import { crearConRastro, editarConRastro, type OrigenOperativo } from "@/lib/crm/rastro";
import { saldosDeLineas } from "@/lib/queries/saldo";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { moverEtapa } from "./mover-etapa";
import { puedeDeshacer, puedeRegistrarAbono, puedeTrabajarDeal } from "./permiso";
import { aceptaAbono, NOMBRE_DE_ETAPA, transicion, type EtapaDeal } from "./etapas";
import { marcarListo, type ArchivoVerificado } from "@/lib/archivos";
import { exigirSinOtroDealAbierto } from "./deal-abierto";
import { recalcularEtapaTrasAnularAbono } from "./etapa-por-abonos";
import { asegurarLineaConCupo, estadoDePagoPorLineas, lineasConCupoVigentes, lineaVigente, recalcularDealPorLineas } from "./lineas";
import { congelarComisionDeLineas, soltarComisionDeLineas } from "./comision-de-linea";

/**
 * Registrar y anular un abono, y los movimientos que el SISTEMA hace por el dinero
 * (ticket 060, ADR 0013, ADR 0024, ADR 0026, ADR 0037).
 *
 * - **Primer abono con saldo > 0** → Ganado Pago Parcial. **Saldo en cero** → Ganado Pagado
 *   Completo. El closer nunca mueve el deal a mano por dinero.
 * - **Anular** el abono que cerro el deal lo saca de Ganado Pagado Completo (A2); si era el unico abono,
 *   el deal vuelve a donde estaba antes de pagar (A1). Un Student que no pago es la cifra
 *   inflada de esta familia.
 *
 * Decisiones de Mani, 28-sep: todo en USD, el monto es lo que pago el cliente (bruto, las
 * comisiones de la plataforma no se modelan). Si se cobro en pesos, `montoCop` guarda los del
 * comprobante y el closer teclea el USD que cuenta (ADR 0161): ninguna cifra suma los pesos. El primer abono congela el ticket de la
 * cohorte sin descuento cuando el closer todavía no lo hizo.
 *
 * ## El saldo por línea es de `lib/queries/saldo.ts`
 *
 * La reja del sobrepago y el movimiento de etapa leen la MISMA cifra que ve el closer
 * (ADR 0024). Este modulo no suma abonos: le pregunta a `saldosDeLineas`.
 *
 * ## Toda escritura es una transaccion con el deal bloqueado
 *
 * Dos abonos simultaneos sobre el mismo deal pasarian los dos la reja del saldo si cada
 * uno lo leyera antes de escribir; `for update` sobre el deal los pone en fila (ADR 0005:
 * la garantia vive en la base, no en un `select` previo). El abono, su rastro y el
 * movimiento de etapa van juntos o no va ninguno.
 */

/** Quien registra o anula: siempre una persona, con su rol de vista (sale de la sesion). */
export interface ActorDeAbono {
  userId: string;
  rol: Rol;
  operaComoCloser: boolean;
}

type Transaccion = { transaction: <T>(fn: (tx: Db) => Promise<T>) => Promise<T> };

const esquemaRegistrarAbono = esquemaAbono.omit({ programId: true }).extend({
  confirmarSobrepago: z.boolean().optional().default(false),
  confirmarComprobanteRepetido: z.boolean().optional().default(false),
  /** La cédula que el closer tecleó en el mismo formulario porque el lead no tenía; vacía no escribe nada. */
  cedula: z.string().max(60, "La cédula es demasiado larga.").optional(),
});
export type DatosRegistrarAbono = z.input<typeof esquemaRegistrarAbono> & {
  archivo?: ArchivoVerificado;
};

export interface AbonoRegistrado {
  abonoId: string;
  /** La etapa del deal DESPUES del abono. */
  etapa: EtapaDeal;
  /** `true` si el abono movio el deal a una etapa ganada. */
  movioElDeal: boolean;
  /** Lo que queda por pagar; puede ser `null` si el deal no tiene precio. */
  saldo: number | null;
  /**
   * La cohorte que quedo asignada al deal en ESTE abono (la activa del programa, spec §4), o
   * `null` si no se asignó nada porque ya tenía una.
   */
  cohorteAsignada: string | null;
  /** De quién es el otro deal con este mismo comprobante, si se confirmó repetido. */
  repetidoDe: string | null;
}

const esquemaPegarComprobante = z.object({
  abonoId: z.string().uuid("El abono no es válido."),
  comprobanteUrl: esquemaEnlaceComprobante(),
  motivo: z.string().trim().max(500).optional().transform((v) => v || null),
  confirmarComprobanteRepetido: z.boolean().optional().default(false),
});
export type DatosPegarComprobante = z.input<typeof esquemaPegarComprobante>;

const esquemaAdjuntarComprobante = z.object({
  abonoId: z.string().uuid("El abono no es válido."),
  archivoId: z.string().uuid("El archivo no es válido."),
  motivo: z.string().trim().max(500).optional().transform((v) => v || null),
  confirmarComprobanteRepetido: z.boolean().optional().default(false),
});
export type DatosAdjuntarComprobante = z.input<typeof esquemaAdjuntarComprobante>;

const esquemaCambiarPlataformaDeAbono = z.object({
  abonoId: z.string().uuid("El abono no es válido."),
  plataformaId: z
    .string({ error: "Elige la plataforma por la que entró el pago." })
    .uuid("Plataforma inválida."),
  motivo: z.string().trim().max(500).optional().transform((v) => v || null),
});
export type DatosCambiarPlataformaDeAbono = z.input<typeof esquemaCambiarPlataformaDeAbono>;

type FilaDeal = typeof deals.$inferSelect;

/**
 * Lee el deal BLOQUEADO (`for update`) con el correo de su lead para la etiqueta del
 * rastro. Es "dame la fila que voy a tocar" por clave primaria, no una metrica:
 * `incluyendoAnulados` porque si un deal anulado se toca o no es una regla de quien
 * llama (no se toca), y dicha con su nombre queda en el grep.
 */
export async function dealBloqueado(tx: Db, dealId: string): Promise<{ deal: FilaDeal; emailLead: string }> {
  const [fila] = await tx
    .select({ deal: deals, emailLead: leads.emailNormalizado })
    .from(deals)
    .innerJoin(leads, eq(leads.id, deals.leadId))
    .where(and(eq(deals.id, dealId), incluyendoAnulados(deals)))
    .for("update", { of: deals });
  if (!fila) throw new ErrorDeApp("No existe el deal.", 404);
  return fila;
}

export async function exigirSaldoParaAbono(
  tx: Db,
  entrada: { dealId: string; lineaId: string; moneda: string; monto: string | number; confirmarSobrepago?: boolean },
): Promise<{ sobrepago: number; saldo: number }> {
  const antes = (await saldosDeLineas(tx, [entrada.dealId])).get(entrada.lineaId);
  if (antes?.moneda != null && antes.moneda !== entrada.moneda) {
    throw new ErrorDeApp(
      `El valor vendido de la línea está en ${antes.moneda} y los abonos se registran en ${entrada.moneda}: no se convierte moneda.`,
      422,
    );
  }
  if (!antes || antes.saldo === null) {
    throw new ErrorDeApp(
      antes?.sinSaldoPorque === "moneda_distinta"
        ? "El deal tiene abonos en otra moneda: no se puede calcular el saldo."
        : "La línea no tiene un valor vendido calculable.",
      409,
    );
  }
  const monto = Number(entrada.monto);
  if (monto > antes.saldo && !entrada.confirmarSobrepago) {
    throw new ErrorDeApp(
      `El abono (${usd(monto)}) supera el saldo de la línea (${usd(Math.max(0, antes.saldo))}). Si el pago entró así, confírmalo como sobrepago.`,
      422,
    );
  }
  return {
    sobrepago: monto > antes.saldo ? Math.round((monto - antes.saldo) * 100) / 100 : 0,
    saldo: antes.saldo,
  };
}

export async function destinoDespuesDelAbono(
  tx: Db,
  dealId: string,
): Promise<{ saldo: number; destino: Extract<EtapaDeal, "ganado_parcial" | "ganado_completo"> }> {
  const despues = await estadoDePagoPorLineas(tx, dealId);
  if (!despues.destino) throw new ErrorDeApp("El abono no dejó ninguna línea vendida.", 409);
  return { saldo: despues.saldo, destino: despues.destino };
}

/** El closer (texto copiado de su cuenta, ADR 0011) de quien actua, para el rastro y la reja de anular. */
async function closerDeLaCuenta(tx: Db, userId: string): Promise<string | null> {
  const [u] = await tx.select({ closerId: users.closerId }).from(users).where(eq(users.id, userId));
  return u?.closerId ?? null;
}

/** El archivo de un comprobante (abono o devolución): listo si se pide, del programa del deal y subido por quien lo adjunta. */
export async function exigirArchivoDelComprobante(
  tx: Db,
  actorId: string,
  archivoId: string,
  programId: string,
  exigirListo: boolean,
): Promise<typeof archivos.$inferSelect> {
  const [archivo] = await tx.select().from(archivos).where(eq(archivos.id, archivoId));
  if (!archivo || (exigirListo && archivo.estado !== "listo")) {
    throw new ErrorDeApp("El archivo no está listo para adjuntarse.", 422);
  }
  if (archivo.programId !== programId) {
    throw new ErrorDeApp("El archivo no pertenece al programa del deal.", 422);
  }
  if (archivo.subidoPorUserId !== actorId) {
    throw new ErrorDeApp("No puedes adjuntar un archivo subido por otra persona.", 403);
  }
  return archivo;
}

export async function registrarAbono(
  db: Db,
  actor: ActorDeAbono,
  datos: DatosRegistrarAbono,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<AbonoRegistrado> {
  return normalizando(async () => {
    const entrada = esquemaRegistrarAbono.parse(datos);
    const archivo = datos.archivo;
    if (entrada.montoCop) {
      const aviso = avisoDeTasaImplicita(Number(entrada.montoCop), Number(entrada.monto));
      if (aviso) throw new ErrorDeApp(aviso, 422);
    }

    return (db as unknown as Transaccion).transaction(async (tx) => {
      const { deal, emailLead } = await dealBloqueado(tx, entrada.dealId);

      if (deal.anuladoEn) {
        throw new ErrorDeApp("El deal está anulado: no cuenta en ninguna métrica y no recibe abonos.", 409);
      }
      if (deal.etapa === "ganado_completo" || deal.etapa === "cierre_perdido") {
        throw new ErrorDeApp("El deal está cerrado: no recibe abonos nuevos.", 409);
      }
      // Registrar plata es trabajar el lead, igual que una llamada (ADR 0003, ADR 0025). UNA sola
      // respuesta, la misma con la que la pantalla decide si ofrece la entrada (`puedeRegistrarAbono`).
      if (!puedeRegistrarAbono(actor, deal)) {
        if (!trabajaLeads(actor)) {
          throw new ErrorDeApp("Solo un closer registra abonos de un deal.", 403);
        }
        if (deal.ownerUserId == null) {
          throw new ErrorDeApp("Este deal no tiene dueño: reclámalo antes de registrar un abono.", 409);
        }
        throw new ErrorDeApp("Solo el dueño del deal puede registrar sus abonos.", 403);
      }
      const lineas = await lineasConCupoVigentes(tx, deal.id);
      if (!entrada.lineaId && lineas.length > 1) {
        throw new ErrorDeApp("Elige qué SKU está pagando", 422);
      }
      // Sin línea pedida ni de cupo: un deal con cohorte propia (traslado) conserva su
      // SKU con cupo de siempre; uno sin cohorte está "Sin SKU" y nunca se inventa un ciclo por fecha.
      let linea = entrada.lineaId
        ? await lineaVigente(tx, deal.id, entrada.lineaId)
        : lineas[0] ?? null;
      if (!linea) {
        if (deal.cohortId == null) {
          throw new ErrorDeApp("El deal no tiene SKU: asígnale uno antes de registrar el abono", 409);
        }
        linea = await asegurarLineaConCupo(tx, {
          deal, cohortId: deal.cohortId, actorId: actor.userId, etiqueta: emailLead, origen: opciones.origen ?? "app",
        });
      }
      const cohorteAsignada: string | null = null;
      await exigirPlataformaActiva(entrada.plataformaId, tx);
      if (entrada.cedula?.trim()) await fijarCedula(tx, actor, { leadId: deal.leadId, cedula: entrada.cedula }, { soloSiFalta: true });

      // La reja del sobrepago usa la MISMA cifra que ve el closer (`saldosDeDeals`) y exige
      // confirmación explícita para excederla. El deal bloqueado impide que otro abono cambie
      // el saldo entre esta lectura y la escritura.
      const { sobrepago, saldo: saldoAntes } = await exigirSaldoParaAbono(tx, {
        dealId: deal.id,
        lineaId: linea.id,
        moneda: entrada.moneda,
        monto: entrada.monto,
        confirmarSobrepago: entrada.confirmarSobrepago,
      });

      if (archivo) {
        await exigirArchivoDelComprobante(tx, actor.userId, archivo.archivoId, deal.programId, false);
        await marcarListo(tx, archivo);
      }
      const repetidoDe = await exigirComprobanteSinRepetir(tx, {
        programId: deal.programId,
        dealId: deal.id,
        url: entrada.comprobanteUrl,
        sha256: archivo?.sha256,
        confirmado: entrada.confirmarComprobanteRepetido,
        actor,
      });

      const abonoId = await crearConRastro(
        { db: tx, tabla: abonos, nombreTabla: "abonos", actorId: actor.userId, etiqueta: emailLead, origen: opciones.origen ?? "app" },
        {
          dealId: deal.id,
          lineaId: linea.id,
          // El programa sale del deal, nunca del input (frontera, ADR 0043).
          programId: deal.programId,
          fecha: entrada.fecha,
          monto: entrada.monto,
          moneda: entrada.moneda,
          montoCop: entrada.montoCop ?? null,
          plataformaId: entrada.plataformaId,
          enlacePagoId: null,
          comprobanteUrl: entrada.comprobanteUrl ?? null,
          comprobanteArchivoId: archivo?.archivoId ?? null,
          registradoPorUserId: actor.userId,
          // Compatibilidad temporal para consumidores historicos; la identidad nueva es la FK.
          closerId: await closerDeLaCuenta(tx, actor.userId),
          origen: "app",
        },
      );
      if (sobrepago > 0) {
        await tx.insert(changeLog).values({
          tabla: "abonos",
          registroId: abonoId,
          etiqueta: emailLead,
          campo: "sobrepago",
          valorAnterior: saldoAntes.toFixed(2),
          valorNuevo: `Sobrepago confirmado de ${usd(sobrepago)} sobre un saldo de ${usd(Math.max(0, saldoAntes))}.`,
          origen: opciones.origen ?? "app",
          userId: actor.userId,
        });
      }
      if (repetidoDe) {
        await dejarRastroDeRepetido(tx, {
          abonoId, etiqueta: emailLead, deQuien: repetidoDe, actorId: actor.userId, origen: opciones.origen,
        });
      }
      await congelarComisionDeLineas(tx, deal.id, {
        actorId: actor.userId, etiqueta: emailLead, origen: opciones.origen,
      });
      await recalcularDealPorLineas(tx, deal.id, {
        actorId: actor.userId, etiqueta: emailLead, origen: opciones.origen,
      });
      const { saldo, destino } = await destinoDespuesDelAbono(tx, deal.id);

      if (deal.etapa === destino) return { abonoId, etapa: deal.etapa, movioElDeal: false, saldo, cohorteAsignada, repetidoDe };
      if (!aceptaAbono(deal.etapa) || !transicion(deal.etapa, destino)) {
        // Desde una etapa sin flecha de pago se rechaza el abono y se deshace la transaccion.
        throw new ErrorDeApp(
          `Desde ${NOMBRE_DE_ETAPA[deal.etapa]} no se registra un abono: mueve primero el deal a una etapa donde el lead ya hable de pagar.`,
          409,
        );
      }
      // El sistema toma la flecha; el motor exige el comprobante del abono y la etapa que
      // corresponde, y si algo falta la transaccion entera se deshace con su mensaje.
      await moverEtapa(tx, {
        dealId: deal.id,
        a: destino,
        actor: { tipo: "sistema" },
        origen: opciones.origen ?? "app",
      });
      return { abonoId, etapa: destino, movioElDeal: true, saldo, cohorteAsignada, repetidoDe };
    });
  });
}

/** Agrega el soporte que faltaba sin alterar la caja ni la etapa del deal. */
export async function pegarComprobante(
  db: Db,
  actor: ActorDeAbono,
  datos: DatosPegarComprobante,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<{ repetidoDe: string | null }> {
  return normalizando(async () => {
    const entrada = esquemaPegarComprobante.parse(datos);
    return (db as unknown as Transaccion).transaction(async (tx) => {
      const [referencia] = await tx
        .select({
          dealId: abonos.dealId,
          comprobanteUrl: abonos.comprobanteUrl,
          comprobanteArchivoId: abonos.comprobanteArchivoId,
          monto: abonos.monto,
          moneda: abonos.moneda,
          fecha: abonos.fecha,
        })
        .from(abonos)
        .where(and(eq(abonos.id, entrada.abonoId), vigente(abonos)));
      if (!referencia) throw new ErrorDeApp("No existe el abono vigente.", 404);

      const { deal, emailLead } = await dealBloqueado(tx, referencia.dealId);
      if (deal.anuladoEn) throw new ErrorDeApp("El deal está anulado.", 409);
      if (!puedeTrabajarDeal(actor, deal)) {
        throw new ErrorDeApp("Solo el dueño del deal puede pegar el comprobante.", 403);
      }
      const reemplazo = referencia.comprobanteUrl != null || referencia.comprobanteArchivoId != null;
      if (reemplazo && !entrada.motivo) {
        throw new ErrorDeApp("El motivo es obligatorio para reemplazar el comprobante.", 422);
      }
      const repetidoDe = await exigirComprobanteSinRepetir(tx, {
        programId: deal.programId,
        dealId: deal.id,
        url: entrada.comprobanteUrl,
        confirmado: entrada.confirmarComprobanteRepetido,
        actor,
      });
      const editado = await editarConRastro(
        { db: tx, tabla: abonos, nombreTabla: "abonos", actorId: actor.userId, etiqueta: emailLead, origen: opciones.origen ?? "app" },
        entrada.abonoId,
        { comprobanteUrl: entrada.comprobanteUrl, comprobanteArchivoId: null },
      );
      if (editado && repetidoDe) {
        await dejarRastroDeRepetido(tx, {
          abonoId: entrada.abonoId, etiqueta: emailLead, deQuien: repetidoDe, actorId: actor.userId, origen: opciones.origen,
        });
      }
      if (editado && reemplazo) {
        await dejarNotaDelActor(
          tx,
          deal.id,
          actor.userId,
          `Se reemplazó el comprobante del abono de ${monto(Number(referencia.monto), referencia.moneda)} del ${fecha(referencia.fecha)}. Motivo: ${entrada.motivo}`,
          undefined,
          opciones.origen ?? "app",
        );
      } else if (!reemplazo && deal.etapa === "ganado_completo") {
        await dejarNotaDelActor(
          tx,
          deal.id,
          actor.userId,
          "Se pegó el comprobante del abono con el deal ya en Ganado completo.",
          undefined,
          opciones.origen ?? "app",
        );
      }
      return { repetidoDe };
    });
  });
}

/** Adjunta un archivo ya verificado sin alterar la caja ni la etapa del deal. */
export async function adjuntarComprobante(
  db: Db,
  actor: ActorDeAbono,
  datos: DatosAdjuntarComprobante,
): Promise<void> {
  return normalizando(async () => {
    const entrada = esquemaAdjuntarComprobante.parse(datos);
    await (db as unknown as Transaccion).transaction(async (tx) => {
      const [referencia] = await tx
        .select({
          dealId: abonos.dealId,
          programId: abonos.programId,
          comprobanteUrl: abonos.comprobanteUrl,
          comprobanteArchivoId: abonos.comprobanteArchivoId,
          monto: abonos.monto,
          moneda: abonos.moneda,
          fecha: abonos.fecha,
        })
        .from(abonos)
        .where(and(eq(abonos.id, entrada.abonoId), vigente(abonos)));
      if (!referencia) throw new ErrorDeApp("No existe el abono vigente.", 404);

      const { deal, emailLead } = await dealBloqueado(tx, referencia.dealId);
      if (deal.anuladoEn) throw new ErrorDeApp("El deal está anulado.", 409);
      if (!puedeTrabajarDeal(actor, deal)) {
        throw new ErrorDeApp("Solo el dueño del deal puede adjuntar el comprobante.", 403);
      }

      const reemplazo = referencia.comprobanteUrl != null || referencia.comprobanteArchivoId != null;
      if (reemplazo && !entrada.motivo) {
        throw new ErrorDeApp("El motivo es obligatorio para reemplazar el comprobante.", 422);
      }

      const archivo = await exigirArchivoDelComprobante(tx, actor.userId, entrada.archivoId, referencia.programId, true);
      const repetidoDe = await exigirComprobanteSinRepetir(tx, {
        programId: referencia.programId,
        dealId: deal.id,
        sha256: archivo.sha256,
        confirmado: entrada.confirmarComprobanteRepetido,
      });

      const editado = await editarConRastro(
        { db: tx, tabla: abonos, nombreTabla: "abonos", actorId: actor.userId, etiqueta: emailLead },
        entrada.abonoId,
        { comprobanteArchivoId: entrada.archivoId, comprobanteUrl: null },
      );
      if (editado && repetidoDe) {
        await dejarRastroDeRepetido(tx, { abonoId: entrada.abonoId, etiqueta: emailLead, deQuien: repetidoDe, actorId: actor.userId });
      }
      if (editado && reemplazo) {
        await dejarNotaDelActor(
          tx,
          deal.id,
          actor.userId,
          `Se reemplazó el comprobante del abono de ${monto(Number(referencia.monto), referencia.moneda)} del ${fecha(referencia.fecha)}. Motivo: ${entrada.motivo}`,
        );
      } else if (!reemplazo && deal.etapa === "ganado_completo") {
        await dejarNotaDelActor(
          tx,
          deal.id,
          actor.userId,
          "Se adjuntó el comprobante del abono con el deal ya en Ganado completo.",
        );
      }
    });
  });
}

/** Corrige solo la plataforma; monto y fecha se corrigen anulando el abono (ADR 0026). */
export async function cambiarPlataformaDeAbono(
  db: Db,
  actor: ActorDeAbono,
  datos: DatosCambiarPlataformaDeAbono,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<void> {
  return normalizando(async () => {
    const entrada = esquemaCambiarPlataformaDeAbono.parse(datos);
    if (!trabajaLeads(actor)) {
      throw new ErrorDeApp("Solo un closer cambia la plataforma de un abono.", 403);
    }

    await (db as unknown as Transaccion).transaction(async (tx) => {
      const [abono] = await tx
        .select({
          dealId: abonos.dealId,
          enlacePagoId: abonos.enlacePagoId,
          anuladoEn: abonos.anuladoEn,
          plataformaId: abonos.plataformaId,
          monto: abonos.monto,
          moneda: abonos.moneda,
          fecha: abonos.fecha,
        })
        .from(abonos)
        .where(and(eq(abonos.id, entrada.abonoId), incluyendoAnulados(abonos)));
      if (!abono) throw new ErrorDeApp("No existe el abono.", 404);
      if (abono.anuladoEn) throw new ErrorDeApp("El abono está anulado.", 409);

      const { deal, emailLead } = await dealBloqueado(tx, abono.dealId);
      if (deal.anuladoEn) throw new ErrorDeApp("El deal está anulado.", 409);
      if (!puedeTrabajarDeal(actor, deal)) {
        throw new ErrorDeApp("Solo el dueño del deal puede cambiar la plataforma del abono.", 403);
      }
      if (abono.plataformaId != null && abono.plataformaId !== entrada.plataformaId && !entrada.motivo) {
        throw new ErrorDeApp("El motivo es obligatorio para cambiar la plataforma del abono.", 422);
      }

      await exigirPlataformaActiva(entrada.plataformaId, tx);
      const [enlace] = abono.enlacePagoId
        ? await tx.select({ plataformaId: enlacesPago.plataformaId }).from(enlacesPago).where(eq(enlacesPago.id, abono.enlacePagoId)).limit(1)
        : [];
      const editado = await editarConRastro(
        { db: tx, tabla: abonos, nombreTabla: "abonos", actorId: actor.userId, etiqueta: emailLead, origen: opciones.origen ?? "app" },
        entrada.abonoId,
        {
          plataformaId: entrada.plataformaId,
          ...(enlace && enlace.plataformaId !== entrada.plataformaId ? { enlacePagoId: null } : {}),
        },
      );
      if (editado && abono.plataformaId != null) {
        const filasPlataforma = await tx
          .select({ id: plataformasPago.id, nombre: plataformasPago.nombre })
          .from(plataformasPago)
          .where(inArray(plataformasPago.id, [abono.plataformaId, entrada.plataformaId]));
        const nombres = new Map(filasPlataforma.map((fila) => [fila.id, fila.nombre]));
        await dejarNotaDelActor(
          tx,
          deal.id,
          actor.userId,
          `Cambio de plataforma del abono de ${monto(Number(abono.monto), abono.moneda)} del ${fecha(abono.fecha)}: ${nombres.get(abono.plataformaId)} → ${nombres.get(entrada.plataformaId)}. Motivo: ${entrada.motivo}`,
          undefined,
          opciones.origen ?? "app",
        );
      }
    });
  });
}

const esquemaAnularAbono = z.object({
  abonoId: z.string().uuid("El abono no es válido."),
  motivo: z.string().trim().optional().transform((valor) => valor || null),
});
export type DatosAnularAbono = z.input<typeof esquemaAnularAbono>;

export interface AbonoAnulado {
  /** La etapa del deal DESPUES de anular. */
  etapa: EtapaDeal;
  movioElDeal: boolean;
}

/** 242: una línea con devoluciones vigentes no pierde la plata que las respalda (anular o mover sus abonos, anular la línea). */
export const LINEA_CON_DEVOLUCIONES = "Esta línea tiene devoluciones registradas: anula primero la devolución.";

/** Escritura compartida de una anulación ya autorizada; el llamador recalcula el deal. */
export async function anularAbonoVigente(tx: Db, entrada: {
  abonoId: string;
  motivo: string | null;
  actorId: string;
  etiqueta: string;
  operacionId: string;
  reversionId?: string;
  origen?: OrigenOperativo;
}): Promise<void> {
  const [abono] = await tx.select().from(abonos)
    .where(and(eq(abonos.id, entrada.abonoId), incluyendoAnulados(abonos)));
  if (!abono) throw new ErrorDeApp("No existe el abono.", 404);
  if (abono.anuladoEn) throw new ErrorDeApp("El abono ya está anulado.", 409);
  // 242: lo neto de la línea (abonos − devoluciones, `saldosDeLineas`) nunca queda negativo. Sin esta reja, anular el abono
  // dejaría una devolución de plata que, para el CRM, nunca entró. Aquí pasan anularAbono, deshacer su alta y anular la línea.
  const linea = (await saldosDeLineas(tx, [abono.dealId])).get(abono.lineaId);
  if (linea && linea.devuelto > 0 && Math.round(linea.abonado * 100) < Math.round(Number(abono.monto) * 100)) {
    throw new ErrorDeApp(LINEA_CON_DEVOLUCIONES, 409);
  }
  await editarConRastro(
    {
      db: tx, tabla: abonos, nombreTabla: "abonos", actorId: entrada.actorId,
      etiqueta: entrada.etiqueta, operacionId: entrada.operacionId, reversionId: entrada.reversionId, origen: entrada.origen ?? "app",
    },
    abono.id,
    { anuladoEn: new Date(), anuladoPor: entrada.actorId, motivoAnulacion: entrada.motivo },
  );
}

/**
 * Anula un abono (ADR 0026: se anula, no se borra; el motivo es obligatorio) y recalcula
 * la etapa del deal. Quien anula (ADR 0026 punto 5): quien administra, cualquier abono;
 * el closer, solo los que registro el mismo y mientras la cohorte del deal siga activa.
 *
 * Anular un abono NO anula el deal: un pago mal tecleado no vuelve falsa la oportunidad.
 * Lo que cambia es la etapa, por el motor:
 *  - Ganado Pagado Completo con saldo otra vez > 0 → Ganado Pago Parcial (A2);
 *  - sin abonos vigentes → a donde estaba antes de pagar (A1, `etapaALaQueVuelve`).
 * Si estaba completamente pagado por UN solo abono, hace las dos: A2 y luego A1.
 */
export async function anularAbono(
  db: Db,
  actor: ActorDeAbono,
  datos: DatosAnularAbono,
  contexto: { reversionId?: string; origen?: OrigenOperativo } = {},
): Promise<AbonoAnulado> {
  return normalizando(async () => {
    const { abonoId, motivo } = esquemaAnularAbono.parse(datos);

    return (db as unknown as Transaccion).transaction(async (tx) => {
      // "Dame la fila que voy a anular" por clave primaria: `incluyendoAnulados` para poder
      // decir "ya esta anulado" en vez de un 404 que confunde.
      const [referencia] = await tx
        .select()
        .from(abonos)
        .where(and(eq(abonos.id, abonoId), incluyendoAnulados(abonos)));
      if (!referencia) throw new ErrorDeApp("No existe el abono.", 404);

      // El deal se bloquea ANTES de decidir nada: una anulacion y un abono simultaneos
      // sobre el mismo deal no pueden dejarlo en una etapa que el saldo no respalda.
      const { deal, emailLead } = await dealBloqueado(tx, referencia.dealId);
      // La primera lectura pudo esperar detras de otra anulacion: la decision usa la
      // fila fresca, con el deal ya bloqueado, para no pisar quien anulo ni su motivo.
      const [abono] = await tx
        .select()
        .from(abonos)
        .where(and(eq(abonos.id, abonoId), incluyendoAnulados(abonos)));
      if (!abono) throw new ErrorDeApp("No existe el abono.", 404);
      if (abono.anuladoEn) throw new ErrorDeApp("El abono ya está anulado.", 409);

      if (!puedeDeshacer(actor, { autorId: abono.registradoPorUserId ?? "", ownerUserId: deal.ownerUserId })) {
        throw new ErrorDeApp("No puedes anular este abono.", 403);
      }

      // Ganado Pago Parcial ocupa el cupo. Si el deal está completamente pagado y el lead
      // ya abrió OTRO deal, anular este abono lo devolvería a Ganado Pago Parcial (A2) y los
      // dos quedarian abiertos: la base lo rechaza con un error crudo. Se ataja antes, con el
      // mensaje que dice que hacer, y no se escribe nada (`deals_uno_abierto_por_lead_y_programa_idx`).
      if (deal.etapa === "ganado_completo" && !deal.anuladoEn) {
        await exigirSinOtroDealAbierto(tx, deal, "anular este abono devolvería el deal a Ganado Pago Parcial y quedarían dos abiertos.");
      }

      const operacionId = crypto.randomUUID();
      await anularAbonoVigente(tx, {
        abonoId: abono.id, motivo, actorId: actor.userId, etiqueta: emailLead,
        operacionId, reversionId: contexto.reversionId, origen: contexto.origen,
      });
      await recalcularDealPorLineas(tx, deal.id, {
        actorId: actor.userId, etiqueta: emailLead, origen: contexto.origen, operacionId,
      });

      // Un deal anulado, perdido o en A futuro no se mueve por dinero (ADR 0143): la anulación queda escrita y su % sigue
      // congelado, porque recuperarla tampoco lo mueve ni devuelve el % (`recalcularVenta`).
      if (deal.anuladoEn || deal.etapa === "cierre_perdido" || deal.etapa === "a_futuro") {
        return { etapa: deal.etapa, movioElDeal: false };
      }
      const etapa = await recalcularEtapaTrasAnularAbono(tx, deal, contexto);
      await soltarComisionDeLineas(tx, deal.id, { abonoId: abono.id, operacionId }, {
        actorId: actor.userId, etiqueta: emailLead, origen: contexto.origen, reversionId: contexto.reversionId,
      });
      return { etapa, movioElDeal: etapa !== deal.etapa };
    });
  });
}

/** El abono VIGENTE con su deal (anulado o no: el deal se lee por su id), para quien autoriza una acción sobre el comprobante; `null` si el abono no existe o está anulado. */
export async function abonoVigenteConDeal(db: Db, abonoId: string): Promise<{ programId: string; deal: FilaDeal } | null> {
  const [fila] = await db
    .select({ abono: { programId: abonos.programId }, deal: deals })
    .from(abonos)
    .innerJoin(deals, eq(deals.id, abonos.dealId))
    .where(and(eq(abonos.id, abonoId), vigente(abonos), incluyendoAnulados(deals)));
  return fila ? { programId: fila.abono.programId, deal: fila.deal } : null;
}
