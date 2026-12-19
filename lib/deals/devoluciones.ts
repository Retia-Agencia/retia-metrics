import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { devoluciones, motivos } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import { trabajaLeads } from "@/lib/auth/roles";
import { esquemaAbono } from "@/lib/abonos/esquema";
import { avisoDeTasaImplicita } from "@/lib/abonos/cobro-en-cop";
import { marcarListo, type ArchivoVerificado } from "@/lib/archivos";
import { crearConRastro, editarConRastro, type OrigenOperativo } from "@/lib/crm/rastro";
import { usd } from "@/lib/format";
import { saldosDeLineas, type SaldoDeLinea } from "@/lib/queries/saldo";
import { incluyendoAnulados } from "@/lib/queries/vigente";
import { dealBloqueado, exigirArchivoDelComprobante, type ActorDeAbono } from "./abonos";
import type { EtapaDeal } from "./etapas";
import { lineaVigente } from "./lineas";
import { moverEtapa } from "./mover-etapa";
import { puedeRegistrarDevolucion } from "./permiso";

/**
 * Registrar y anular una devolución (ticket 242, D-1 a D-8): plata que entró y después salió.
 *
 * - **No es anular un abono.** El abono sigue vigente y la caja del mes del pago no cambia; la devolución resta en su
 *   propia fecha (D-2). Lo neto (abonos − devoluciones) lo calcula `saldosDeLineas`, nunca una suma de aquí (ADR 0024).
 * - **Tope (D-8):** no se devuelve más de lo abonado neto de la línea; un centavo más se rechaza.
 * - **Total o parcial (D-3):** total es la que deja en cero lo abonado neto de TODO el deal. Una total desde Ganado
 *   lleva el deal a Cierre perdido por la flecha DV del sistema, con el motivo de pérdida «Reembolso» del catálogo;
 *   una parcial no lo mueve (D-5: sigue siendo venta).
 * - **Comprobante obligatorio (D-7):** archivo o enlace. Moneda: la de la línea (USD), nunca se convierte.
 *
 * Toda escritura va en una transacción con el deal bloqueado, igual que el abono: dos devoluciones simultáneas no
 * pasan las dos el tope.
 */

/** Nombre del motivo de pérdida con el que una devolución total cierra el deal. Fila del catálogo, nunca creada aquí. */
const MOTIVO_DE_REEMBOLSO = "Reembolso";

type Transaccion = { transaction: <T>(fn: (tx: Db) => Promise<T>) => Promise<T> };

const esquemaDevolucion = esquemaAbono
  .pick({ dealId: true, lineaId: true, fecha: true, monto: true, moneda: true, montoCop: true, comprobanteUrl: true })
  .extend({
    motivo: z.string({ error: "Escribe el motivo de la devolución." }).trim()
      .min(1, "Escribe el motivo de la devolución.").max(500, "El motivo no puede superar 500 caracteres."),
  });
export type DatosRegistrarDevolucion = z.input<typeof esquemaDevolucion> & { archivo?: ArchivoVerificado };

export interface DevolucionRegistrada {
  devolucionId: string;
  /** `true` si dejó en cero lo abonado neto del deal (D-3). */
  total: boolean;
  /** La etapa del deal DESPUÉS de la devolución. */
  etapa: EtapaDeal;
  movioElDeal: boolean;
}

const esquemaAnularDevolucion = z.object({
  devolucionId: z.string().uuid("La devolución no es válida."),
  motivo: z.string().trim().optional().transform((valor) => valor || null),
});
export type DatosAnularDevolucion = z.input<typeof esquemaAnularDevolucion>;

export interface DevolucionAnulada {
  /**
   * El deal sigue en Cierre perdido por un reembolso aunque la plata ya no cuente como devuelta. Anular NO lo reabre:
   * reabrir es una decisión humana con su flecha R (y su motivo de recuperación); la pantalla lo dice y ofrece moverlo.
   */
  dealSigueEnCierrePerdido: boolean;
}

/** El motivo «Reembolso» activo de la lista de pérdida, o `null` si el catálogo no lo tiene. */
async function motivoDeReembolso(tx: Db): Promise<string | null> {
  const [fila] = await tx.select({ id: motivos.id }).from(motivos).where(and(
    eq(motivos.tipo, "perdida"),
    eq(motivos.activo, true),
    sql`lower(${motivos.nombre}) = lower(${MOTIVO_DE_REEMBOLSO})`,
  ));
  return fila?.id ?? null;
}

/** La línea de la que sale la devolución: la pedida o, si el deal tiene una sola línea con abonos vigentes, esa. */
async function lineaDeLaDevolucion(
  tx: Db,
  dealId: string,
  lineaPedida: string | undefined,
  saldos: ReadonlyMap<string, SaldoDeLinea>,
): Promise<SaldoDeLinea> {
  if (lineaPedida) {
    await lineaVigente(tx, dealId, lineaPedida);
    const saldo = saldos.get(lineaPedida);
    if (!saldo) throw new ErrorDeApp("La línea no existe, está anulada o no pertenece a este deal.", 400);
    return saldo;
  }
  const conAbonos = [...saldos.values()].filter((linea) => linea.dealId === dealId && linea.abonosVigentes > 0);
  if (conAbonos.length > 1) throw new ErrorDeApp("Elige qué SKU se devuelve", 422);
  if (conAbonos.length === 0) throw new ErrorDeApp("El deal no tiene abonos vigentes: no hay nada que devolver.", 409);
  return conAbonos[0];
}

export async function registrarDevolucion(
  db: Db,
  actor: ActorDeAbono,
  datos: DatosRegistrarDevolucion,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<DevolucionRegistrada> {
  return normalizando(async () => {
    const entrada = esquemaDevolucion.parse(datos);
    const archivo = datos.archivo;
    if (!archivo && !entrada.comprobanteUrl) {
      throw new ErrorDeApp("Adjunta el comprobante de la devolución o pega su enlace.", 422);
    }
    if (entrada.montoCop) {
      const aviso = avisoDeTasaImplicita(Number(entrada.montoCop), Number(entrada.monto));
      if (aviso) throw new ErrorDeApp(aviso, 422);
    }
    const origen = opciones.origen ?? "app";

    return (db as unknown as Transaccion).transaction(async (tx) => {
      const { deal, emailLead } = await dealBloqueado(tx, entrada.dealId);
      if (deal.anuladoEn) {
        throw new ErrorDeApp("El deal está anulado: no cuenta en ninguna métrica y no registra devoluciones.", 409);
      }
      if (!puedeRegistrarDevolucion(actor, deal)) {
        if (!trabajaLeads(actor)) throw new ErrorDeApp("Solo un closer registra devoluciones de un deal.", 403);
        if (deal.ownerUserId == null) {
          throw new ErrorDeApp("Este deal no tiene dueño: reclámalo antes de registrar una devolución.", 409);
        }
        throw new ErrorDeApp("Solo el dueño del deal puede registrar sus devoluciones.", 403);
      }

      const antes = await saldosDeLineas(tx, [deal.id]);
      const linea = await lineaDeLaDevolucion(tx, deal.id, entrada.lineaId, antes);
      if (linea.sinSaldoPorque === "moneda_distinta") {
        throw new ErrorDeApp("La línea tiene movimientos en otra moneda: no se puede calcular cuánto se puede devolver.", 409);
      }
      if (linea.moneda != null && linea.moneda !== entrada.moneda) {
        throw new ErrorDeApp(
          `La línea está en ${linea.moneda} y la devolución se registra en ${entrada.moneda}: no se convierte moneda.`,
          422,
        );
      }
      // D-8: el tope es lo abonado NETO de la línea, la misma cifra que ve la ficha. El deal bloqueado impide que otra
      // devolución lo cambie entre esta lectura y la escritura.
      const monto = Number(entrada.monto);
      if (monto > linea.abonado) {
        throw new ErrorDeApp(
          `La devolución (${usd(monto)}) supera lo abonado neto de la línea (${usd(Math.max(0, linea.abonado))}).`,
          422,
        );
      }

      if (archivo) {
        await exigirArchivoDelComprobante(tx, actor.userId, archivo.archivoId, deal.programId, false);
        await marcarListo(tx, archivo);
      }

      const devolucionId = await crearConRastro(
        { db: tx, tabla: devoluciones, nombreTabla: "devoluciones", actorId: actor.userId, etiqueta: emailLead, origen },
        {
          dealId: deal.id,
          lineaId: linea.lineaId,
          // El programa sale del deal, nunca del input (frontera, ADR 0043).
          programId: deal.programId,
          fecha: entrada.fecha,
          monto: entrada.monto,
          moneda: entrada.moneda,
          montoCop: entrada.montoCop ?? null,
          motivo: entrada.motivo,
          comprobanteUrl: entrada.comprobanteUrl ?? null,
          comprobanteArchivoId: archivo?.archivoId ?? null,
          registradoPorUserId: actor.userId,
        },
      );

      // D-3: total = lo abonado neto de TODO el deal queda en cero. Se mide con la misma lectura que el tope, ya con
      // la devolución escrita (la transacción lee sus propias escrituras).
      const despues = [...(await saldosDeLineas(tx, [deal.id])).values()].filter((fila) => fila.dealId === deal.id);
      if (despues.some((fila) => fila.sinSaldoPorque === "moneda_distinta")) {
        throw new ErrorDeApp("El deal tiene movimientos en otra moneda: no se puede saber si la devolución es total.", 409);
      }
      const total = despues.reduce((suma, fila) => suma + fila.abonado, 0) <= 0;
      // Solo Ganado tiene la flecha DV. Un deal que ya estaba en Cierre perdido (o en A futuro) registra la devolución
      // y no se mueve: el sistema no decide por una persona fuera de la venta (ADR 0143).
      if (!total || (deal.etapa !== "ganado_parcial" && deal.etapa !== "ganado_completo")) {
        return { devolucionId, total, etapa: deal.etapa, movioElDeal: false };
      }
      const motivoId = await motivoDeReembolso(tx);
      if (!motivoId) {
        throw new ErrorDeApp(
          `Falta el motivo de pérdida «${MOTIVO_DE_REEMBOLSO}» en el catálogo: sin él, una devolución total no puede cerrar el deal.`,
          409,
        );
      }
      await moverEtapa(tx, {
        dealId: deal.id,
        a: "cierre_perdido",
        actor: { tipo: "sistema", porUsuario: actor.userId },
        motivoId,
        devolucionTotal: true,
        origen,
      });
      return { devolucionId, total, etapa: "cierre_perdido", movioElDeal: true };
    });
  });
}

/**
 * Anula una devolución mal tecleada (ADR 0026: se anula, no se borra). El mismo permiso que registrarla (D-6).
 *
 * Si era la total que cerró el deal, el deal se queda en Cierre perdido: la plata vuelve a contar como abonada, pero
 * sacar un deal de una pérdida es una decisión humana (flecha R, con motivo de recuperación), no un efecto de corregir
 * un tecleo. Se devuelve `dealSigueEnCierrePerdido` para que la pantalla lo diga.
 */
export async function anularDevolucion(
  db: Db,
  actor: ActorDeAbono,
  datos: DatosAnularDevolucion,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<DevolucionAnulada> {
  return normalizando(async () => {
    const { devolucionId, motivo } = esquemaAnularDevolucion.parse(datos);

    return (db as unknown as Transaccion).transaction(async (tx) => {
      // "Dame la fila que voy a anular" por clave primaria: `incluyendoAnulados` para decir "ya está anulada".
      const leer = () => tx.select().from(devoluciones)
        .where(and(eq(devoluciones.id, devolucionId), incluyendoAnulados(devoluciones)));
      const [referencia] = await leer();
      if (!referencia) throw new ErrorDeApp("No existe la devolución.", 404);

      const { deal, emailLead } = await dealBloqueado(tx, referencia.dealId);
      // La primera lectura pudo esperar detrás de otra anulación: se decide con la fila fresca y el deal bloqueado.
      const [devolucion] = await leer();
      if (!devolucion) throw new ErrorDeApp("No existe la devolución.", 404);
      if (devolucion.anuladoEn) throw new ErrorDeApp("La devolución ya está anulada.", 409);
      if (!puedeRegistrarDevolucion(actor, deal)) throw new ErrorDeApp("No puedes anular esta devolución.", 403);

      await editarConRastro(
        { db: tx, tabla: devoluciones, nombreTabla: "devoluciones", actorId: actor.userId, etiqueta: emailLead, origen: opciones.origen ?? "app" },
        devolucion.id,
        { anuladoEn: new Date(), anuladoPor: actor.userId, motivoAnulacion: motivo },
      );

      const reembolso = deal.etapa === "cierre_perdido" ? await motivoDeReembolso(tx) : null;
      return { dealSigueEnCierrePerdido: reembolso != null && deal.motivoId === reembolso };
    });
  });
}
