import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { esAdministrador, type Rol } from "@/lib/auth/roles";
import { abonos, cohorts, dealActividades, dealLineas, deals, skus } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { crearConRastro, editarConRastro } from "@/lib/crm/rastro";
import { ErrorDeApp } from "@/lib/errors";
import { saldosDeLineas } from "@/lib/queries/saldo";
import { usd } from "@/lib/format";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { anularAbonoVigente, LINEA_CON_DEVOLUCIONES } from "./abonos";
import { congelarComisionDeLineas } from "./comision-de-linea";
import { recalcularEtapaTrasAnularAbono } from "./etapa-por-abonos";
import { asignarLinea, insertarLinea, lineaVigente, recalcularDealPorLineas, type Actor, type FilaDeal } from "./lineas";
import { reajustarFechaLimiteAlInicio } from "./pago";

// Piso más alto del núcleo de dinero: coordina líneas, abonos, comisión y etapa; nadie de ese núcleo lo importa.

export async function actualizarVentaTrasCambiarLineas(tx: Db, dealId: string, actor: Actor): Promise<boolean> {
  const [conteo] = await tx.select({ total: sql<number>`count(*)::int` }).from(abonos)
    .where(and(eq(abonos.dealId, dealId), vigente(abonos)));
  if (Number(conteo?.total ?? 0) === 0) return false;

  const [deal] = await tx.select().from(deals)
    .where(and(eq(deals.id, dealId), incluyendoAnulados(deals)));
  if (!deal) throw new ErrorDeApp("No existe el deal.", 404);
  await congelarComisionDeLineas(tx, dealId, actor);
  await recalcularEtapaTrasAnularAbono(tx, deal, actor);
  return true;
}

// ADR 0117: la cortesía vale para el SKU que se regaló. Cambiarlo es deshacer la cortesía primero, no quitarle la marca de paso.
function exigirQueNoSeaCortesia(deal: FilaDeal) {
  if (deal.cortesia) throw new ErrorDeApp("Es una cortesía: deshaz la cortesía primero si cambia el SKU.", 409);
}

const esquemaCambiarSkuDeLinea = z.object({
  lineaId: z.string().uuid("La línea no es válida."),
  skuId: z.string().uuid("El SKU no es válido."),
  motivo: z.string().trim().min(1, "El motivo es obligatorio."),
  abonos: z.enum(["pasar", "descartar"]),
  confirmarRepetido: z.boolean().optional(),
});

/** Reemplaza una línea conservando la fuente de verdad en líneas, abonos y derivados. */
export async function cambiarSkuDeLinea(tx: Db, entrada: {
  deal: FilaDeal;
  lineaId: string;
  skuId: string;
  motivo: string;
  abonos: "pasar" | "descartar";
  confirmarRepetido?: boolean;
} & Actor) {
  exigirQueNoSeaCortesia(entrada.deal);
  const validacion = esquemaCambiarSkuDeLinea.safeParse(entrada);
  if (!validacion.success) {
    throw new ErrorDeApp(validacion.error.issues[0]?.message ?? "El cambio de SKU no es válido.", 422);
  }
  const datos = validacion.data;
  const vieja = await lineaVigente(tx, entrada.deal.id, datos.lineaId);
  if (datos.skuId === vieja.skuId) throw new ErrorDeApp("La línea ya tiene ese SKU.", 422);
  const [origen] = await tx.select({ codigo: skus.codigo, ciclo: cohorts.codigo, slug: skus.slug })
    .from(skus)
    .innerJoin(cohorts, and(eq(cohorts.id, skus.cohortId), eq(cohorts.programId, skus.programId)))
    .where(eq(skus.id, vieja.skuId));
  if (!origen) throw new ErrorDeApp("El SKU anterior no existe.", 409);

  // Sin reajuste intermedio: con la vieja y la nueva vigentes a la vez, el tope sería el inicio más temprano de
  // las dos y podría bajar una fecha que el SKU nuevo sí admite. Se reajusta una vez, al final.
  // Reclasificar un cobro «Sin clasificar» a un SKU que el deal ya tiene: los abonos pasan a esa línea, sin crear otra.
  let existente: typeof dealLineas.$inferSelect | undefined;
  if (origen.slug === "sin_clasificar") {
    const candidatas = await tx.select().from(dealLineas).where(and(
      eq(dealLineas.dealId, entrada.deal.id), eq(dealLineas.skuId, datos.skuId), vigente(dealLineas),
    )).orderBy(asc(dealLineas.asignadaEn), asc(dealLineas.id));
    existente = candidatas[0];
    if (candidatas.length > 1 && datos.abonos === "pasar") {
      // Con varios cupos del mismo SKU, el pago va al primero que lo admite; si ninguno, a la más antigua y se rechaza abajo.
      const total = await totalDeAbonosVigentes(tx, vieja.id);
      const saldos = await saldosDeLineas(tx, [entrada.deal.id]);
      existente = candidatas.find((linea) => {
        const saldo = saldos.get(linea.id)?.saldo ?? null;
        return saldo === null || total <= saldo;
      }) ?? candidatas[0];
    }
  }
  if (existente && datos.abonos === "pasar") {
    const total = await totalDeAbonosVigentes(tx, vieja.id);
    const saldo = (await saldosDeLineas(tx, [entrada.deal.id])).get(existente.id)?.saldo ?? null;
    if (saldo !== null && total > saldo) {
      throw new ErrorDeApp(
        `Pasar estos abonos (${usd(total)}) a esa línea dejaría un sobrepago de ${usd(Math.round((total - saldo) * 100) / 100)}: revisa el valor vendido de esa línea o descarta los abonos.`,
        422,
      );
    }
  }
  const nueva = existente ?? await insertarLinea(tx, { ...entrada, skuId: datos.skuId });
  const [destino] = await tx.select({ codigo: skus.codigo, ciclo: cohorts.codigo })
    .from(skus)
    .innerJoin(cohorts, and(eq(cohorts.id, skus.cohortId), eq(cohorts.programId, skus.programId)))
    .where(eq(skus.id, nueva.skuId));
  if (!destino) throw new ErrorDeApp("El SKU nuevo no existe.", 409);

  const operacionId = crypto.randomUUID();
  const pagos = await tx.select({ id: abonos.id }).from(abonos)
    .where(and(eq(abonos.lineaId, vieja.id), vigente(abonos)));
  for (const pago of pagos) {
    if (datos.abonos === "pasar") {
      await editarConRastro(
        {
          db: tx, tabla: abonos, nombreTabla: "abonos", actorId: entrada.actorId,
          etiqueta: entrada.etiqueta, origen: entrada.origen ?? "app", reversionId: entrada.reversionId,
        },
        pago.id,
        { lineaId: nueva.id },
      );
    } else {
      if (!entrada.actorId) throw new Error("Descartar abonos exige un actor.");
      await anularAbonoVigente(tx, {
        abonoId: pago.id,
        motivo: datos.motivo,
        actorId: entrada.actorId,
        etiqueta: entrada.etiqueta,
        origen: entrada.origen,
        operacionId,
        reversionId: entrada.reversionId,
      });
    }
  }
  await anularLineaSinReajuste(tx, { ...entrada, lineaId: vieja.id, operacionId });

  // Ya con la línea nueva y la vieja anulada: el tope es el inicio de clases del deal, el más temprano de sus SKUs.
  const reajuste = await reajustarFechaLimiteAlInicio(tx, entrada.deal.id, entrada);
  const fechaLimiteAjustada = reajuste?.nueva ?? null;

  const notaAbonos = pagos.length > 0
    ? ` Abonos ${datos.abonos === "pasar" ? "pasados" : "descartados"}.`
    : "";
  const notaFecha = fechaLimiteAjustada
    ? ` La fecha límite de pago pasó de ${reajuste!.anterior} a ${fechaLimiteAjustada}, el inicio de clases.`
    : "";
  await crearConRastro(
    {
      db: tx, tabla: dealActividades, nombreTabla: "deal_actividades", actorId: entrada.actorId,
      etiqueta: entrada.etiqueta, origen: entrada.origen ?? "app", reversionId: entrada.reversionId,
    },
    {
      dealId: entrada.deal.id,
      tipo: "nota",
      userId: entrada.actorId,
      nota: `Cambio de SKU: ${origen.codigo} (${origen.ciclo}) → ${destino.codigo} (${destino.ciclo}).${notaAbonos} ${datos.motivo}${notaFecha}`,
    },
  );
  await actualizarVentaTrasCambiarLineas(tx, entrada.deal.id, entrada);
  return { linea: nueva, fechaLimiteAjustada };
}

/**
 * Anula una línea (y sus abonos) y reajusta la fecha límite al inicio de clases que queda. En una cortesía le quita la marca,
 * y eso es de quien administra (`esAdministrador`, igual que `marcarCortesia`): sin `rol`, una cortesía se rechaza.
 */
export async function anularLinea(tx: Db, entrada: { deal: FilaDeal; lineaId: string; rol?: Rol } & Actor) {
  if (entrada.deal.cortesia && !esAdministrador(entrada.rol)) {
    throw new ErrorDeApp("Es una cortesía: anular o quitar su línea le quita la marca, y eso es de quien administra.", 403);
  }
  const operacion = { ...entrada, operacionId: crypto.randomUUID(), quitaCortesia: true };
  await anularLineaSinReajuste(tx, operacion);
  await reajustarFechaLimiteAlInicio(tx, entrada.deal.id, operacion);
}

async function totalDeAbonosVigentes(tx: Db, lineaId: string) {
  const filas = await tx.select({ monto: abonos.monto }).from(abonos)
    .where(and(eq(abonos.lineaId, lineaId), vigente(abonos)));
  return filas.reduce((suma, fila) => suma + Number(fila.monto), 0);
}

async function anularLineaSinReajuste(tx: Db, entrada: {
  deal: FilaDeal; lineaId: string; operacionId: string; quitaCortesia?: boolean;
} & Actor) {
  if (!entrada.actorId) throw new Error("Anular una línea exige un actor.");
  const linea = await lineaVigente(tx, entrada.deal.id, entrada.lineaId);
  // 242: la línea anulada dejaría sus devoluciones vigentes colgando de algo que ya no cuenta. Pasa por aquí anular la
  // línea y el cambio de SKU (también con «pasar», que mueve los abonos pero no las devoluciones).
  if (((await saldosDeLineas(tx, [entrada.deal.id])).get(linea.id)?.devuelto ?? 0) > 0) {
    throw new ErrorDeApp(LINEA_CON_DEVOLUCIONES, 409);
  }
  // ADR 0137 §10 (enmienda 6-dic, ticket 510): anular la línea anula sus abonos, como anular un deal (ADR 0026).
  // Sin esto el abono quedaba colgado de una línea anulada: fuera de Recaudado y dentro de Entró a caja.
  const pagos = await tx.select({ id: abonos.id }).from(abonos)
    .where(and(eq(abonos.lineaId, linea.id), vigente(abonos)));
  for (const pago of pagos) {
    await anularAbonoVigente(tx, {
      abonoId: pago.id, motivo: "Se anuló su línea", actorId: entrada.actorId,
      etiqueta: entrada.etiqueta, origen: entrada.origen, operacionId: entrada.operacionId, reversionId: entrada.reversionId,
    });
  }
  await editarConRastro(
    {
      db: tx, tabla: dealLineas, nombreTabla: "deal_lineas", actorId: entrada.actorId,
      etiqueta: entrada.etiqueta, origen: entrada.origen ?? "app", operacionId: entrada.operacionId, reversionId: entrada.reversionId,
    },
    linea.id, { anuladaEn: new Date(), anuladaPor: entrada.actorId },
  );
  // ADR 0117: anular o quitar la línea de una cortesía la saca de Completo y le quita la marca; con ella puesta no
  // recibiría ningún abono. Recuperar la línea la devuelve. Cambiar el SKU no llega aquí con una cortesía: se rechaza antes.
  if (entrada.quitaCortesia && entrada.deal.cortesia) {
    await editarConRastro(
      {
        db: tx, tabla: deals, nombreTabla: "deals", actorId: entrada.actorId,
        etiqueta: entrada.etiqueta, origen: entrada.origen ?? "app", operacionId: entrada.operacionId, reversionId: entrada.reversionId,
      },
      entrada.deal.id, { cortesia: false },
    );
  }
  await recalcularDealPorLineas(tx, entrada.deal.id, entrada);
  await recalcularEtapaTrasAnularAbono(tx, entrada.deal, entrada);
}

export async function quitarLinea(tx: Db, entrada: { deal: FilaDeal; lineaId: string; rol?: Rol } & Actor) {
  await lineaVigente(tx, entrada.deal.id, entrada.lineaId); // bloquea el deal: un abono en curso se ve antes de decidir
  const saldo = (await saldosDeLineas(tx, [entrada.deal.id])).get(entrada.lineaId);
  if (saldo && saldo.abonosVigentes > 0) {
    throw new ErrorDeApp("Una línea con abonos no se puede quitar; anúlala.", 409);
  }
  return anularLinea(tx, entrada);
}

/**
 * «Asignar una línea y recalcular la venta»: la alta con su fecha límite, el reemplazo opcional de una línea vigente
 * del mismo deal y la venta al día. La ficha del deal y el MCP importan esta misma función. Quien llama abre la
 * transacción: sin ella, un fallo a mitad deja una línea sin recalcular. Devuelve la línea nueva.
 */
export async function asignarLineaYRecalcular(tx: Db, entrada: {
  deal: FilaDeal;
  skuId: string;
  valorVendidoUsd?: number;
  reemplazaLineaId?: string;
  confirmarRepetido?: boolean;
} & Actor) {
  const { reemplazaLineaId, ...alta } = entrada;
  if (reemplazaLineaId) exigirQueNoSeaCortesia(entrada.deal);
  const actor: Actor = { actorId: entrada.actorId, etiqueta: entrada.etiqueta, origen: entrada.origen, reversionId: entrada.reversionId };
  const linea = await asignarLinea(tx, alta);
  if (reemplazaLineaId) {
    const [reemplazada] = await tx.select({ id: dealLineas.id }).from(dealLineas).where(and(
      eq(dealLineas.id, reemplazaLineaId),
      eq(dealLineas.dealId, entrada.deal.id),
      vigente(dealLineas),
    ));
    if (!reemplazada) throw new ErrorDeApp("La línea a reemplazar no es una línea vigente de este deal.", 409);
    await quitarLinea(tx, { deal: entrada.deal, lineaId: reemplazada.id, ...actor });
  }
  await actualizarVentaTrasCambiarLineas(tx, entrada.deal.id, actor);
  return linea;
}
