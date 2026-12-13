import { z } from "zod";
import { etapaDealEnum } from "@/lib/db/schema";
import { NOMBRE_DE_ETAPA, NOMBRE_DE_PENDIENTE, PENDIENTES } from "@/lib/deals/etapas";
import { estadoParaAccionDeal, huellaDeAccionDeal, nombresDeCatalogosParaAccion } from "@/lib/deals/estado-para-accion";
import { esquemaMover, moverDealComo, revisarMovimientoComo, type EntradaMover } from "@/lib/deals/mover-deal";
import { esquemaDescuentoUsdOpcional } from "@/lib/deals/valor-vendido";
import { esquemaProximoContacto } from "@/lib/deals/proximo-contacto";
import { resolverTransicion } from "@/lib/deals/mover-etapa";
import { fecha, monto } from "@/lib/format";
import { sinCreados } from "./creados";
import { ensayar } from "./ensayo";
import { cambioDeEtapa, entreComillas, reclamaElDeal, unir } from "./resumen";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";
import { EN_LOTE } from "./tipos";

const datos = z.object({
  descuento_usd: esquemaDescuentoUsdOpcional,
  fecha_limite_pago: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida.").nullable().optional(),
  acuerdo_pago: z.string().trim().max(500).nullable().optional(),
  fecha_seguimiento: esquemaProximoContacto,
}).strict().optional();

const movimiento = z.object({
  deal_id: z.string().uuid("Deal inválido."),
  a: z.enum(etapaDealEnum.enumValues),
  pendiente: z.enum(PENDIENTES).nullable().optional(),
  motivo_id: z.string().uuid().nullable().optional(),
  comentario_motivo: z.string().trim().max(4000).optional()
    .describe("Queda como nota del deal. Obligatorio al pasar a En gestión (qué se hizo con el lead) y con un motivo que pide explicación."),
  datos,
}).strict();

export const argumentosMoverEtapa = z.object({
  movimientos: z.array(movimiento).min(1).max(50, "Máximo 50 por llamada: divídelo en tandas.")
    // La huella y el resultado van por deal: el segundo movimiento taparía al primero.
    .refine((lista) => new Set(lista.map((mov) => mov.deal_id.toLowerCase())).size === lista.length,
      "Cada deal va una sola vez por llamada: deja solo el movimiento que quieres y, si son dos pasos, prepara el segundo después de confirmar el primero."),
}).strict();

interface ObjetivoMover extends ObjetivoAccionMcp {
  movimiento: z.output<typeof movimiento>;
}

function aMovimientoApp(mov: z.output<typeof movimiento>): EntradaMover {
  return {
    dealId: mov.deal_id,
    a: mov.a,
    pendiente: mov.pendiente,
    motivoId: mov.motivo_id,
    comentarioMotivo: mov.comentario_motivo,
    datos: mov.datos ? {
      descuentoUsd: mov.datos.descuento_usd,
      fechaLimitePago: mov.datos.fecha_limite_pago,
      acuerdoPago: mov.datos.acuerdo_pago,
      fechaSeguimiento: mov.datos.fecha_seguimiento,
    } : undefined,
  };
}

function ejecutar(db: Parameters<typeof moverDealComo>[0], actor: Parameters<typeof moverDealComo>[1], mov: z.output<typeof movimiento>) {
  return moverDealComo(db, actor, esquemaMover.parse(aMovimientoApp(mov)), { origen: "mcp" });
}

export const moverEtapaMcp: AccionMcp<typeof argumentosMoverEtapa> = {
  clave: "mover_etapa",
  titulo: "Mover de etapa",
  cuandoUsarla: "Cuando una persona quiere cambiar uno o varios deals de etapa. En la ruta normal estas etapas salen del hecho que las prueba, no de pedirlas aquí: Contactado, de registrar un contacto (registrar_actividad); Agendado, de agendar la llamada (agendar_llamada); Atendido, de la llamada realizada (marcar_show o pegar_grain); Ganado, del pago (registrar_abono).",
  argumentos: argumentosMoverEtapa,
  ejemplo: { movimientos: [{ deal_id: "00000000-0000-4000-8000-000000000000", a: "calificado" }] },
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivos: ({ movimientos }) => movimientos.map((mov) => ({ id: mov.deal_id, movimiento: mov })),
  async revisar(db, actor, objetivo) {
    const mov = (objetivo as ObjetivoMover).movimiento;
    const [antes, nombres] = await Promise.all([
      estadoParaAccionDeal(db, objetivo.id),
      nombresDeCatalogosParaAccion(db, objetivo.id, { motivos: [mov.motivo_id] }),
    ]);
    const revision = await revisarMovimientoComo(db, actor, { ...aMovimientoApp(mov), a: mov.a });
    // Los requisitos los dice la revisión de la pantalla; si se puede, lo decide el mismo código que aplica el sí.
    const prueba = await ensayar(db, async (tx) => {
      await ejecutar(tx, actor, mov);
      return estadoParaAccionDeal(tx, objetivo.id);
    });
    // El pendiente que deja el motor: cambiar de etapa quita el que había, y eso también se confirma.
    const pendiente = antes ? resolverTransicion(antes.etapa, antes.pendiente, mov.a, mov.pendiente ?? null).pendienteA : null;
    const destino = revision.destinoRetro ?? mov.a;
    const { datos } = mov;
    return {
      antes: antes ? { etapa: antes.etapa, pendiente: antes.pendiente } : null,
      despues: { etapa: destino, pendiente },
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: unir([
          cambioDeEtapa(antes?.etapa, destino) ?? `mover a ${NOMBRE_DE_ETAPA[destino]}`,
          pendiente && `pendiente: ${NOMBRE_DE_PENDIENTE[pendiente]}`,
          !pendiente && antes?.pendiente && `se quita el pendiente ${NOMBRE_DE_PENDIENTE[antes.pendiente]}`,
          mov.motivo_id && nombres.motivos.get(mov.motivo_id) && `motivo: ${nombres.motivos.get(mov.motivo_id)}`,
          mov.comentario_motivo && `comentario: ${entreComillas(mov.comentario_motivo)}`,
          prueba.ok && reclamaElDeal(antes, prueba.resultado),
          prueba.ok && mov.a === "atendido" && antes?.etapa === "agendado" && "la llamada queda como Realizada",
          datos?.descuento_usd != null && `descuento: ${monto(Number(datos.descuento_usd), "USD")}`,
          datos?.fecha_limite_pago !== undefined && (datos.fecha_limite_pago ? `fecha límite de pago: ${fecha(datos.fecha_limite_pago)}` : "sin fecha límite de pago"),
          datos?.acuerdo_pago !== undefined && (datos.acuerdo_pago ? `acuerdo de pago: ${entreComillas(datos.acuerdo_pago)}` : "sin acuerdo de pago"),
          datos?.fecha_seguimiento !== undefined && (datos.fecha_seguimiento ? `seguimiento el ${fecha(datos.fecha_seguimiento)}` : "sin fecha de seguimiento"),
        ]),
        requisitos: revision.requisitos.map((requisito) => ({ ...requisito, cumple: requisito.cumple || prueba.ok })),
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeAccionDeal(db, objetivo.id, opciones),
  aplicar: (db, actor, objetivo) => ejecutar(db, actor, (objetivo as ObjetivoMover).movimiento),
  eventoDeshacer: (nuevos) => nuevos.find((evento) => evento.tabla === "deal_etapa_historial"),
  creados: sinCreados,
  seDeshace: true,
  lote: EN_LOTE,
  efectoExterno: false,
};
