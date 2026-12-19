import { z } from "zod";
import { exigirDealVisible } from "@/lib/deals/alcance";
import { anularDevolucion } from "@/lib/deals/devoluciones";
import { estadoParaAccionDeal, estadoParaAccionDevolucion, huellaDeAccionDevolucion } from "@/lib/deals/estado-para-accion";
import { ErrorDeApp } from "@/lib/errors";
import { fecha, monto } from "@/lib/format";
import { ensayar } from "./ensayo";
import { cambioDeDineroDelDeal, dineroDelDeal } from "./dinero-del-deal";
import { registraDevolucionesEnMcp } from "./capacidad";
import { entreComillas, unir } from "./resumen";
import { sinCreados } from "./creados";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { EN_LOTE_NOMBRANDO_CADA_FILA, llaveDelCampo } from "./tipos";

const argumentos = z.object({
  deal_id: z.string().uuid("Deal inválido."),
  devolucion_id: z.string().uuid("Devolución inválida."),
  motivo: z.string().trim().min(1).max(500),
}).strict();

interface Objetivo extends ObjetivoAccionMcp {
  devolucionId: string;
  motivo: string;
}

async function ejecutar(
  db: Parameters<typeof anularDevolucion>[0],
  actor: Parameters<typeof anularDevolucion>[1],
  objetivo: Objetivo,
) {
  await exigirDealVisible(db, actor, objetivo.id);
  // Una devolución de otro deal responde como inexistente: el id solo vale con su deal.
  if (!(await estadoParaAccionDevolucion(db, objetivo.id, objetivo.devolucionId))) {
    throw new ErrorDeApp("No existe esa devolución en el deal.", 404);
  }
  const resultado = await anularDevolucion(db, actor, { devolucionId: objetivo.devolucionId, motivo: objetivo.motivo }, { origen: "mcp" });
  return { resultado, dinero: await dineroDelDeal(db, objetivo.id) };
}

export const anularDevolucionMcp: AccionMcp<typeof argumentos> = {
  clave: "anular_devolucion",
  titulo: "Anular devolución",
  cuandoUsarla: "Cuando una devolución se registró por error (monto, fecha o deal equivocados) y debe dejar de contar: la plata vuelve a contar como abonada. No sirve para deshacer un reembolso real ni es anular_abono, que corrige un pago tecleado mal. Anular una devolución total no reabre el deal: sigue en Cierre perdido hasta que alguien lo mueva.",
  argumentos,
  ejemplo: {
    deal_id: "00000000-0000-4000-8000-000000000000",
    devolucion_id: "00000000-0000-4000-8000-000000000003",
    motivo: "Se registró por error",
  },
  puede: registraDevolucionesEnMcp,
  objetivos: (entrada) => [{ id: entrada.deal_id, devolucionId: entrada.devolucion_id, motivo: entrada.motivo }],
  async revisar(db, actor, base) {
    const objetivo = base as Objetivo;
    const [deal, devolucion, dinero] = await Promise.all([
      estadoParaAccionDeal(db, objetivo.id),
      estadoParaAccionDevolucion(db, objetivo.id, objetivo.devolucionId),
      dineroDelDeal(db, objetivo.id),
    ]);
    const prueba = await ensayar(db, (tx) => ejecutar(tx, actor, objetivo));
    const sigueCerrado = prueba.ok && prueba.resultado.resultado.dealSigueEnCierrePerdido;
    return {
      antes: deal && devolucion ? { etapa: deal.etapa, pendiente: deal.pendiente, saldo: dinero.saldo?.saldo ?? null, anulado: devolucion.anuladoEn != null } : null,
      despues: prueba.ok && deal ? { etapa: deal.etapa, saldo: prueba.resultado.dinero.saldo?.saldo ?? null, anulado: true } : null,
      dinero: cambioDeDineroDelDeal(dinero, prueba.ok ? prueba.resultado.dinero : null),
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: unir([
          devolucion ? `anular la devolución de ${monto(Number(devolucion.monto), devolucion.moneda)} del ${fecha(devolucion.fecha)}` : "anular la devolución",
          `motivo: ${entreComillas(objetivo.motivo)}`,
        ]),
        ...(prueba.ok ? {
          aviso: sigueCerrado
            ? "El deal está en Cierre perdido y sigue ahí aunque la plata vuelva a contar como abonada: anular una devolución no lo reabre. Si no debía cerrarse, muévelo de etapa aparte."
            : "Si fue un error, se vuelve a registrar la devolución con registrar_devolucion.",
        } : {}),
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeAccionDevolucion(db, objetivo.id, (objetivo as Objetivo).devolucionId, opciones),
  aplicar: (db, actor, objetivo) => ejecutar(db, actor, objetivo as Objetivo),
  creados: sinCreados,
  seDeshace: false,
  comoRevertir: "Se registra de nuevo la devolución con registrar_devolucion, con la misma fecha, monto y comprobante.",
  llaveDeRepetido: llaveDelCampo("la devolución", "devolucionId"),
  lote: EN_LOTE_NOMBRANDO_CADA_FILA,
  efectoExterno: false,
};
