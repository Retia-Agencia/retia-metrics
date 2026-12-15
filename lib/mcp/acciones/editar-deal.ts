import { z } from "zod";
import { editarDeal, esquemaEditarDeal } from "@/lib/deals/editar-deal";
import { estadoParaAccionDeal, nombresDeCatalogosParaAccion } from "@/lib/deals/estado-para-accion";
import { lineaConCupoVigente } from "@/lib/deals/lineas";
import { huellaDeAccionLineas } from "@/lib/deals/lineas-para-accion";
import { ensayar } from "./ensayo";
import { sinCreados } from "./creados";
import { cambiosDeDinero, dineroEnUsd, entreComillas, fraseDeDinero, unir } from "./resumen";
import { cambioDeDineroDelDeal, dineroDelDeal } from "./dinero-del-deal";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";
import { EN_LOTE, LLAVE_DEL_DEAL } from "./tipos";

/**
 * Los datos comerciales que la ficha deja editar, con los MISMOS validadores de `esquemaEditarDeal`
 * (`lib/deals/editar-deal.ts`): ahí está la única definición. Quedan fuera por diseño:
 * - la etapa y el pendiente: solo `mover_etapa` los cambia (`.strict()` rechaza cualquier otra llave);
 * - el dueño: se cambia con `reasignar_deal`, que además avisa de la llamada pendiente.
 */
const argumentos = z.object({
  deal_id: esquemaEditarDeal.shape.dealId,
  descuento_usd: esquemaEditarDeal.shape.descuentoUsd,
  motivo_cambio_venta: esquemaEditarDeal.shape.motivoCambioVenta,
  motivo_id: esquemaEditarDeal.shape.motivoId.unwrap().unwrap().optional(),
}).strict();

interface Objetivo extends ObjetivoAccionMcp {
  descuentoUsd?: number;
  motivoCambioVenta?: string;
  motivoId?: string;
}

async function ejecutar(
  db: Parameters<typeof editarDeal>[0],
  actor: Parameters<typeof editarDeal>[1],
  objetivo: Objetivo,
) {
  const hubo = await editarDeal(db, actor, {
    dealId: objetivo.id,
    descuentoUsd: objetivo.descuentoUsd,
    motivoCambioVenta: objetivo.motivoCambioVenta,
    motivoId: objetivo.motivoId,
  }, { origen: "mcp" });
  return { hubo, deal: await estadoParaAccionDeal(db, objetivo.id) };
}

async function descuentoDeLaVenta(db: Parameters<typeof editarDeal>[0], dealId: string): Promise<number | null> {
  const linea = await lineaConCupoVigente(db, dealId);
  return linea ? Math.round((Number(linea.precioListaUsd) - Number(linea.valorVendidoUsd)) * 100) / 100 : null;
}

export const editarDealMcp: AccionMcp<typeof argumentos> = {
  clave: "editar_deal",
  titulo: "Editar datos comerciales de un deal",
  cuandoUsarla: "Cuando hay que corregir el descuento en USD de la venta (si el deal ya vendió, con el motivo del cambio) o el motivo de un Cierre Perdido. No cambia la etapa (usa mover_etapa) ni el dueño (usa reasignar_deal).",
  argumentos,
  ejemplo: {
    deal_id: "00000000-0000-4000-8000-000000000000",
    descuento_usd: 100,
    motivo_cambio_venta: "Acuerdo comercial con el estudiante.",
  },
  // La puerta de `editarDealAccion` en la ficha (`requireOperacion`, ADR 0149): también quien opera como closer.
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivos: (entrada) => [{
    id: entrada.deal_id,
    descuentoUsd: entrada.descuento_usd,
    motivoCambioVenta: entrada.motivo_cambio_venta,
    motivoId: entrada.motivo_id,
  }],
  async revisar(db, actor, base) {
    const objetivo = base as Objetivo;
    const [antes, descuentoAntes, dinero, nombres] = await Promise.all([
      estadoParaAccionDeal(db, objetivo.id),
      descuentoDeLaVenta(db, objetivo.id),
      dineroDelDeal(db, objetivo.id),
      nombresDeCatalogosParaAccion(db, objetivo.id, { motivos: [objetivo.motivoId] }),
    ]);
    const prueba = await ensayar(db, async (tx) => ({
      ...(await ejecutar(tx, actor, objetivo)),
      descuento: await descuentoDeLaVenta(tx, objetivo.id),
      dinero: await dineroDelDeal(tx, objetivo.id),
    }));
    const sinCambios = prueba.ok && !prueba.resultado.hubo;
    const resumen = sinCambios ? "editar el deal: sin cambios" : unir([
      "editar el deal",
      objetivo.motivoCambioVenta && `motivo del cambio: ${entreComillas(objetivo.motivoCambioVenta)}`,
      objetivo.motivoId && nombres.motivos.get(objetivo.motivoId) && `motivo: ${nombres.motivos.get(objetivo.motivoId)}`,
      // Lo que un descuento hace al valor vendido, al saldo y a la comisión, cada cifra con su moneda.
      ...(prueba.ok ? cambiosDeDinero({
        descuento: { antes: dineroEnUsd(descuentoAntes), despues: dineroEnUsd(prueba.resultado.descuento) },
        ...cambioDeDineroDelDeal(dinero, prueba.resultado.dinero),
      }).map(fraseDeDinero) : []),
    ], ", ");
    return {
      antes: antes ? { etapa: antes.etapa, descuento_usd: descuentoAntes } : null,
      despues: prueba.ok
        ? { etapa: prueba.resultado.deal?.etapa ?? null, descuento_usd: prueba.resultado.descuento }
        : null,
      // El descuento, el saldo y la comisión que cambian los nombra el centro, cada uno con su moneda.
      dinero: {
        descuento: { antes: dineroEnUsd(descuentoAntes), despues: dineroEnUsd(prueba.ok ? prueba.resultado.descuento : null) },
        ...cambioDeDineroDelDeal(dinero, prueba.ok ? prueba.resultado.dinero : null),
      },
      sePuedeAplicar: prueba.ok && !sinCambios,
      razon: prueba.ok ? (sinCambios ? "No hay nada que cambiar: los datos ya son esos." : null) : prueba.razon,
      detalle: { resumen },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeAccionLineas(db, objetivo.id, opciones),
  aplicar: (db, actor, objetivo) => ejecutar(db, actor, objetivo as Objetivo),
  creados: sinCreados,
  seDeshace: false,
  llaveDeRepetido: LLAVE_DEL_DEAL,
  lote: EN_LOTE,
  efectoExterno: false,
};
