import { and, asc, eq, notInArray, sql } from "drizzle-orm";
import { abonos, changeLog, cohorts, dealLineas, deals, programs, skus } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { crearConRastro, editarConRastro, type OrigenOperativo } from "@/lib/crm/rastro";
import { ErrorDeApp } from "@/lib/errors";
import { fechaDeInstanteEnBogota, usd } from "@/lib/format";
import { saldosDeLineas } from "@/lib/queries/saldo";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { ETAPAS_VENDIDAS, type EtapaDeal } from "./etapas";
import { esLineaVendida } from "./linea-vendida";
import { dejarNotaDelSistema } from "./nota-del-sistema";
import { reajustarFechaLimiteAlInicio } from "./pago";

export type FilaDeal = typeof deals.$inferSelect;
export type Actor = {
  actorId: string | null;
  etiqueta: string;
  origen?: OrigenOperativo;
  reversionId?: string;
  operacionId?: string;
};

type Transaccion = { transaction: <T>(fn: (tx: Db) => Promise<T>) => Promise<T> };

async function skuConCupoDeCohorte(tx: Db, programId: string, cohortId: string) {
  const filas = await tx.select({ sku: skus })
    .from(skus)
    .where(and(
      eq(skus.programId, programId), eq(skus.cohortId, cohortId), eq(skus.activo, true),
      eq(skus.cuentaComoCupo, true),
    ));
  if (filas.length !== 1) {
    throw new ErrorDeApp(
      `La cohorte debe tener exactamente un SKU activo que cuente como cupo; tiene ${filas.length}.`,
      409,
    );
  }
  return filas[0].sku;
}

/** Una venta sin cobro es una cortesía (ADR 0071): el valor vendido de una línea es un número mayor que cero. */
function exigirValorDeVenta(valor: number) {
  if (!Number.isFinite(valor) || valor < 0) throw new ErrorDeApp("El valor vendido de la línea no es válido.", 422);
  if (valor === 0) {
    throw new ErrorDeApp("Una venta no puede valer cero. Si no se cobra, márcala como cortesía con «Marcar como cortesía».", 422);
  }
}

/** La línea que se va a tocar. Bloquea primero el deal, como los abonos: sin ese orden, dos escrituras se traban. */
export async function lineaVigente(tx: Db, dealId: string, lineaId: string) {
  await tx.select({ id: deals.id }).from(deals)
    .where(and(eq(deals.id, dealId), incluyendoAnulados(deals))).for("no key update");
  const [linea] = await tx.select().from(dealLineas)
    .where(and(eq(dealLineas.id, lineaId), eq(dealLineas.dealId, dealId), vigente(dealLineas)));
  if (!linea) throw new ErrorDeApp("La línea no existe, está anulada o no pertenece a este deal.", 400);
  return linea;
}

export async function lineaConCupoVigente(tx: Db, dealId: string) {
  const filas = await lineasConCupoVigentes(tx, dealId);
  return filas.length === 1 ? filas[0] : null;
}

export async function lineasConCupoVigentes(tx: Db, dealId: string) {
  const filas = await tx.select({ linea: dealLineas })
    .from(dealLineas)
    .innerJoin(skus, and(eq(skus.id, dealLineas.skuId), eq(skus.programId, dealLineas.programId)))
    .where(and(eq(dealLineas.dealId, dealId), vigente(dealLineas), eq(skus.activo, true), eq(skus.cuentaComoCupo, true)))
    .orderBy(asc(dealLineas.asignadaEn), asc(dealLineas.id));
  return filas.map((fila) => fila.linea);
}

async function escribirDerivados(tx: Db, dealId: string, actor: Actor): Promise<void> {
  // Un deal anulado también conserva sus derivados al día: anularlo anula sus abonos y eso recalcula.
  const [deal] = await tx.select().from(deals).where(and(eq(deals.id, dealId), incluyendoAnulados(deals)));
  if (!deal) throw new ErrorDeApp("No existe el deal.", 404);
  const filas = await tx.select({
    linea: dealLineas,
    cohortId: skus.cohortId,
    codigoSku: skus.codigo,
    codigoCohorte: cohorts.codigo,
    cuentaComoCupo: skus.cuentaComoCupo,
    abonosVigentes: sql<number>`count(${abonos.id})::int`,
  }).from(dealLineas)
    .innerJoin(skus, and(eq(skus.id, dealLineas.skuId), eq(skus.programId, dealLineas.programId)))
    .innerJoin(cohorts, and(eq(cohorts.id, skus.cohortId), eq(cohorts.programId, skus.programId)))
    .leftJoin(abonos, and(eq(abonos.lineaId, dealLineas.id), vigente(abonos)))
    .where(and(eq(dealLineas.dealId, dealId), vigente(dealLineas)))
    .groupBy(dealLineas.id, skus.cohortId, skus.cuentaComoCupo, skus.codigo, cohorts.codigo)
    .orderBy(asc(dealLineas.asignadaEn), asc(dealLineas.id));

  const abonosVigentesDelDeal = filas.reduce((total, fila) => total + Number(fila.abonosVigentes), 0);
  const vendidas = filas.filter((fila) => esLineaVendida({
    etapa: deal.etapa,
    cortesia: deal.cortesia,
    cuentaComoCupo: fila.cuentaComoCupo,
    abonosVigentes: Number(fila.abonosVigentes),
    abonosVigentesDelDeal,
  }));
  const porDesempate = (a: typeof filas[number], b: typeof filas[number]) => {
    const porFecha = a.linea.asignadaEn.getTime() - b.linea.asignadaEn.getTime();
    if (porFecha !== 0) return porFecha;
    const numero = (codigo: string) => Number(/^C(\d+)$/.exec(codigo)?.[1] ?? Number.MAX_SAFE_INTEGER);
    const porCohorte = numero(a.codigoCohorte) - numero(b.codigoCohorte);
    return porCohorte !== 0 ? porCohorte : a.codigoSku.localeCompare(b.codigoSku);
  };
  const cupos = filas.filter((f) => f.cuentaComoCupo).sort(porDesempate);
  vendidas.sort(porDesempate);
  const cohorte = vendidas.find((f) => f.cuentaComoCupo) ?? cupos[0];
  const cambios: Record<string, unknown> = {};
  if (!deal.cortesia) {
    cambios.valorVendidoUsd = vendidas.length === 0
      ? null
      : (vendidas.reduce((centavos, f) => centavos + Math.round(Number(f.linea.valorVendidoUsd) * 100), 0) / 100).toFixed(2);
  }
  // Un deal sin líneas de cupo conserva la cohorte.
  if (cupos.length > 0) cambios.cohortId = cohorte!.cohortId;
  await editarConRastro(
    {
      db: tx, tabla: deals, nombreTabla: "deals", actorId: actor.actorId,
      etiqueta: actor.etiqueta, origen: actor.origen ?? "app", reversionId: actor.reversionId, operacionId: actor.operacionId,
    },
    dealId,
    cambios,
  );
}

type EntradaAsignar = {
  deal: FilaDeal; skuId: string; valorVendidoUsd?: number; asignadaEn?: Date;
  /** El SKU lo puso el sistema, aunque una persona abriera el deal: no queda como decisión suya (ADR 0157). */
  porDefecto?: boolean;
  /** La persona confirmó que compra otro cupo del mismo SKU; sin esto, repetir un SKU vigente se rechaza. */
  confirmarRepetido?: boolean;
} & Actor;

/** Asigna un SKU al deal y reajusta su fecha límite al inicio de clases nuevo. */
export async function asignarLinea(tx: Db, entrada: EntradaAsignar) {
  const linea = await insertarLinea(tx, entrada);
  await reajustarFechaLimiteAlInicio(tx, entrada.deal.id, entrada);
  return linea;
}

/** La alta sin reajuste: solo para quien reajusta al final de su propia mutación (`cambiarSkuDeLinea`). */
export async function insertarLinea(tx: Db, entrada: EntradaAsignar) {
  const [sku] = await tx.select().from(skus).where(and(
    eq(skus.id, entrada.skuId), eq(skus.programId, entrada.deal.programId), eq(skus.activo, true),
  ));
  if (!sku) throw new ErrorDeApp("El SKU no existe, está inactivo o pertenece a otro programa.", 409);
  const valor = entrada.valorVendidoUsd ?? Number(sku.precioListaUsd);
  // «Sin clasificar» es el comodín del cobro de pasarela, que nunca se rechaza: puede repetirse y heredar precio 0.
  const comodin = sku.slug === "sin_clasificar";
  // Una propuesta por defecto (ADR 0137) no es una venta: rechazarla deshace el alta del deal y pierde al lead.
  const esPropuesta = entrada.porDefecto === true || (comodin && entrada.valorVendidoUsd === undefined);
  if (!esPropuesta) exigirValorDeVenta(valor);
  else if (!Number.isFinite(valor) || valor < 0) throw new ErrorDeApp("El valor vendido de la línea no es válido.", 422);
  if (!comodin) {
    // Sin este bloqueo, dos asignaciones a la vez pasan la revisión y duplican la línea.
    await tx.select({ id: deals.id }).from(deals)
      .where(and(eq(deals.id, entrada.deal.id), incluyendoAnulados(deals))).for("no key update");
    const [repetida] = await tx.select({ id: dealLineas.id }).from(dealLineas)
      .where(and(eq(dealLineas.dealId, entrada.deal.id), eq(dealLineas.skuId, sku.id), vigente(dealLineas))).limit(1);
    if (repetida && !entrada.confirmarRepetido) {
      throw new ErrorDeApp(
        "El deal ya tiene ese SKU. Si la persona compra otro cupo, confirma que quieres asignarlo otra vez; si pagó de más, regístralo como sobrepago de esa línea.",
        409,
      );
    }
  }
  const id = await crearConRastro(
    {
      db: tx, tabla: dealLineas, nombreTabla: "deal_lineas", actorId: entrada.actorId,
      etiqueta: entrada.etiqueta, origen: entrada.origen ?? "app", reversionId: entrada.reversionId,
    },
    {
      dealId: entrada.deal.id, programId: entrada.deal.programId, skuId: sku.id,
      precioListaUsd: sku.precioListaUsd, valorVendidoUsd: String(valor),
      asignadaPor: entrada.porDefecto ? null : entrada.actorId, ...(entrada.asignadaEn ? { asignadaEn: entrada.asignadaEn } : {}),
    },
  );
  await escribirDerivados(tx, entrada.deal.id, entrada);
  return (await lineaVigente(tx, entrada.deal.id, id));
}

/** Los SKUs que recibe un deal que nace hoy en el programa, en orden estable: ciclo de menor N y luego código. */
async function skusPredeterminados(tx: Db, programId: string) {
  const filas = await tx.select({ sku: skus, ciclo: cohorts.codigo })
    .from(skus)
    .innerJoin(cohorts, and(eq(cohorts.id, skus.cohortId), eq(cohorts.programId, skus.programId)))
    .where(and(eq(skus.programId, programId), eq(skus.activo, true), eq(skus.predeterminado, true)))
    .orderBy(asc(skus.codigo));
  const numero = (codigo: string) => Number(/^C(\d+)$/.exec(codigo)?.[1] ?? Number.MAX_SAFE_INTEGER);
  return filas.sort((a, b) => numero(a.ciclo) - numero(b.ciclo) || a.sku.codigo.localeCompare(b.sku.codigo));
}

/** Asigna, en orden estable, todas las propuestas predeterminadas activas del programa. */
export async function asignarLineasPredeterminadas(tx: Db, entrada: { deal: FilaDeal } & Actor) {
  const asignadas = [];
  for (const { sku } of await skusPredeterminados(tx, entrada.deal.programId)) {
    asignadas.push(await asignarLinea(tx, { ...entrada, skuId: sku.id, porDefecto: true }));
  }
  return asignadas;
}

/**
 * El lead volvió (otro envío completo u otra cita) y su deal abierto conserva un SKU que ya cerró ventas: la propuesta pasa
 * al SKU predeterminado, el mismo que tendría si el deal naciera hoy (ADR 0157). Con abonos no se toca.
 *
 * Edita la línea en vez de anularla y crear otra: sin abonos es una propuesta (ADR 0137), no hay venta que conservar, y
 * anular exige una persona. El SKU anterior queda en `change_log` y en la nota.
 */
export async function pasarAlSkuQueVende(
  db: Db,
  entrada: { dealId: string; regreso: Date; etiqueta: string; origen?: OrigenOperativo },
): Promise<boolean> {
  return (db as unknown as Transaccion).transaction(async (tx) => {
    // El formulario y Calendly avisan del mismo regreso casi a la vez: el segundo espera aquí y ya no halla qué cambiar.
    // Con `for update` se trabarían: cada uno ya insertó filas que apuntan a este deal, y ese bloqueo choca con ellas.
    const [deal] = await tx.select().from(deals).where(and(
      eq(deals.id, entrada.dealId), notInArray(deals.etapa, [...ETAPAS_VENDIDAS, "cierre_perdido"]), vigente(deals),
    )).for("no key update");
    if (!deal) return false;

    const dia = fechaDeInstanteEnBogota(entrada.regreso);
    const cerroVentas = (sku: typeof skus.$inferSelect) => sku.fechaCierreVentas !== null && dia > sku.fechaCierreVentas;
    const lineas = await tx.select({ linea: dealLineas, sku: skus, ciclo: cohorts.codigo })
      .from(dealLineas)
      .innerJoin(skus, and(eq(skus.id, dealLineas.skuId), eq(skus.programId, dealLineas.programId)))
      .innerJoin(cohorts, and(eq(cohorts.id, skus.cohortId), eq(cohorts.programId, skus.programId)))
      .where(and(eq(dealLineas.dealId, deal.id), vigente(dealLineas)))
      .orderBy(asc(dealLineas.asignadaEn), asc(dealLineas.id));
    // Una persona que asigna un SKU ya cerrado lo eligió a sabiendas: el sistema no le cambia la decisión.
    const vencidas = lineas.filter(({ linea, sku }) => cerroVentas(sku)
      && !(linea.asignadaPor !== null && fechaDeInstanteEnBogota(linea.asignadaEn) > sku.fechaCierreVentas!));
    if (vencidas.length === 0) return false;

    const [abono] = await tx.select({ id: abonos.id }).from(abonos)
      .where(and(eq(abonos.dealId, deal.id), vigente(abonos))).limit(1);
    if (abono) return false;

    const vendiendo = (await skusPredeterminados(tx, deal.programId)).filter(({ sku }) => !cerroVentas(sku));
    const puestos = new Set(lineas.map(({ sku }) => sku.id));
    // Dos cupos del mismo SKU vencido llegan juntos al mismo destino; otro SKU de origen o un destino que el deal ya tenía, no.
    const origenDelDestino = new Map<string, string>();
    const actor: Actor = { actorId: null, etiqueta: entrada.etiqueta, origen: entrada.origen };
    const cambios: string[] = [];
    for (const { linea, sku, ciclo } of vencidas) {
      // El mismo producto en otro ciclo; si el producto cambió de nombre, el que ocupa el cupo. Un adicional sin
      // equivalente (p. ej. un 1 a 1) se queda como está.
      const destino = vendiendo.find((fila) => fila.sku.slug === sku.slug)
        ?? (sku.cuentaComoCupo ? vendiendo.find((fila) => fila.sku.cuentaComoCupo) : undefined);
      if (!destino) continue;
      const mismoOrigen = origenDelDestino.get(destino.sku.id) === sku.id;
      if (!mismoOrigen && puestos.has(destino.sku.id)) continue;
      puestos.add(destino.sku.id);
      origenDelDestino.set(destino.sku.id, sku.id);
      const precioPactado = linea.valorVendidoUsd !== linea.precioListaUsd;
      await editarConRastro(
        {
          db: tx, tabla: dealLineas, nombreTabla: "deal_lineas", actorId: null,
          etiqueta: entrada.etiqueta, origen: entrada.origen ?? "app",
        },
        linea.id,
        {
          skuId: destino.sku.id,
          precioListaUsd: destino.sku.precioListaUsd,
          valorVendidoUsd: precioPactado ? linea.valorVendidoUsd : destino.sku.precioListaUsd,
          // Un abono anulado pudo dejar congelado el % del SKU anterior.
          comisionPorcentaje: null,
        },
      );
      cambios.push(`${sku.codigo} (${ciclo}) → ${destino.sku.codigo} (${destino.ciclo})`);
    }
    if (cambios.length === 0) return false;

    await escribirDerivados(tx, deal.id, actor);
    await reajustarFechaLimiteAlInicio(tx, deal.id, actor);
    await dejarNotaDelSistema(
      tx,
      deal.id,
      `Cambio de SKU: ${cambios.join("; ")}. El lead volvió cuando el SKU anterior ya había cerrado ventas.`,
      entrada.origen,
    );
    return true;
  });
}

export async function asegurarLineaConCupo(tx: Db, entrada: {
  deal: FilaDeal; cohortId: string; valorVendidoUsd?: number; asignadaEn?: Date;
} & Actor) {
  const [existente] = await tx.select({ linea: dealLineas }).from(dealLineas)
    .innerJoin(skus, and(eq(skus.id, dealLineas.skuId), eq(skus.programId, dealLineas.programId)))
    .where(and(
      eq(dealLineas.dealId, entrada.deal.id), vigente(dealLineas), eq(skus.activo, true),
      eq(skus.cuentaComoCupo, true), eq(skus.cohortId, entrada.cohortId),
    ))
    .orderBy(asc(dealLineas.asignadaEn), asc(dealLineas.id));
  if (existente) return existente.linea;
  const sku = await skuConCupoDeCohorte(tx, entrada.deal.programId, entrada.cohortId);
  return asignarLinea(tx, { ...entrada, skuId: sku.id });
}

/** Una línea sin clasificar para plata cuyo SKU aún no se eligió; también la usa la venta de la pasarela sin SKU. */
export async function crearLineaSinClasificar(tx: Db, entrada: {
  deal: FilaDeal; montoUsd: number; cohortId: string;
} & Actor) {
  // actorId nulo = el sistema (cobro de pasarela sin SKU, ver venta-de-la-pasarela.ts); el rastro lo guarda sin persona.
  let [sku] = await tx.select().from(skus).where(and(
    eq(skus.programId, entrada.deal.programId), eq(skus.slug, "sin_clasificar"), eq(skus.cohortId, entrada.cohortId),
  ));
  if (!sku) {
    const [datos] = await tx.select({ slug: programs.slug, codigo: cohorts.codigo })
      .from(programs).innerJoin(cohorts, and(eq(cohorts.id, entrada.cohortId), eq(cohorts.programId, programs.id)))
      .where(eq(programs.id, entrada.deal.programId));
    if (!datos) throw new ErrorDeApp("La cohorte no existe o pertenece a otro programa.", 409);
    const codigo = `${datos.slug.replaceAll("-", "_")}_sin_clasificar_${datos.codigo.toLowerCase()}`;
    const id = crypto.randomUUID();
    [sku] = await tx.insert(skus).values({
      id, programId: entrada.deal.programId, nombre: "Sin clasificar", slug: "sin_clasificar",
      cohortId: entrada.cohortId, codigo, precioListaUsd: "0", cuentaComoCupo: false, comisionPorcentaje: "0",
    }).onConflictDoNothing().returning();
    if (sku) {
      const valores = { programId: entrada.deal.programId, nombre: "Sin clasificar", slug: "sin_clasificar", cohortId: entrada.cohortId, codigo, precioListaUsd: "0", cuentaComoCupo: "false", comisionPorcentaje: "0" };
      await tx.insert(changeLog).values(Object.entries(valores).map(([campo, valor]) => ({
        tabla: "skus", registroId: id, etiqueta: codigo, campo,
        valorAnterior: null, valorNuevo: valor, origen: entrada.origen ?? "app", userId: entrada.actorId,
      })));
    } else {
      [sku] = await tx.select().from(skus).where(and(
        eq(skus.programId, entrada.deal.programId), eq(skus.slug, "sin_clasificar"), eq(skus.cohortId, entrada.cohortId),
      ));
    }
  }
  if (!sku) throw new Error("No se pudo crear el SKU sin clasificar.");
  return asignarLinea(tx, { ...entrada, skuId: sku.id, valorVendidoUsd: entrada.montoUsd });
}

export async function editarValorDeLinea(tx: Db, entrada: {
  deal: FilaDeal; lineaId: string; valorVendidoUsd: number; confirmarSobrepago?: boolean;
} & Actor) {
  const linea = await lineaVigente(tx, entrada.deal.id, entrada.lineaId);
  exigirValorDeVenta(entrada.valorVendidoUsd);
  const abonado = (await saldosDeLineas(tx, [entrada.deal.id])).get(linea.id)?.abonado ?? 0;
  if (entrada.valorVendidoUsd < abonado && entrada.valorVendidoUsd < Number(linea.valorVendidoUsd) && !entrada.confirmarSobrepago) {
    const exceso = Math.round((abonado - entrada.valorVendidoUsd) * 100) / 100;
    throw new ErrorDeApp(
      `El nuevo valor (${usd(entrada.valorVendidoUsd)}) queda por debajo de lo ya abonado (${usd(abonado)}): deja un sobrepago de ${usd(exceso)}. Si el pago entró así, confírmalo como sobrepago.`,
      422,
    );
  }
  await editarConRastro(
    {
      db: tx, tabla: dealLineas, nombreTabla: "deal_lineas", actorId: entrada.actorId,
      etiqueta: entrada.etiqueta, origen: entrada.origen ?? "app", reversionId: entrada.reversionId,
    },
    linea.id, { valorVendidoUsd: String(entrada.valorVendidoUsd) },
  );
  await escribirDerivados(tx, entrada.deal.id, entrada);
}

export async function recalcularDealPorLineas(tx: Db, dealId: string, actor: Actor) {
  await escribirDerivados(tx, dealId, actor);
}

/** Con cualquier abono vigente, el saldo y la etapa consideran todas las líneas vigentes. */
export async function estadoDePagoPorLineas(tx: Db, dealId: string): Promise<{
  saldo: number;
  vendidas: number;
  destino: Extract<EtapaDeal, "ganado_parcial" | "ganado_completo"> | null;
}> {
  const saldos = [...(await saldosDeLineas(tx, [dealId])).values()].filter((linea) => linea.vendida);
  if (saldos.some((linea) => linea.saldo === null)) {
    throw new ErrorDeApp("No se puede calcular el saldo de las líneas: hay monedas distintas.", 409);
  }
  const saldo = Math.round(saldos.reduce((total, linea) => total + linea.saldo!, 0) * 100) / 100;
  return {
    saldo,
    vendidas: saldos.length,
    destino: saldos.length === 0 ? null : saldos.some((linea) => linea.saldo! > 0) ? "ganado_parcial" : "ganado_completo",
  };
}
