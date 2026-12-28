import { z } from "zod";
import { esquemaAbono } from "@/lib/abonos/esquema";
import { esquemaEnlaceComprobante } from "@/lib/abonos/enlace-comprobante";
import { TOPE_ABONO_USD } from "@/lib/db/limites-de-dinero";
import { esquemaDiaDeAgenda } from "@/lib/deals/agendar-llamada";
import { exigirDealVisible } from "@/lib/deals/alcance";
import { devolucionCierraElDeal, esDevolucionTotal, registrarDevolucion, type DevolucionRegistrada } from "@/lib/deals/devoluciones";
import { estadoParaAccionDeal, huellaDeAccionDevoluciones, nombresDeCatalogosParaAccion } from "@/lib/deals/estado-para-accion";
import { cop, fecha, monto, usd } from "@/lib/format";
import { saldosDeLineas } from "@/lib/queries/saldo";
import { ensayar } from "./ensayo";
import { cambioDeEtapa, unir } from "./resumen";
import { cambioDeDineroDelDeal, dineroDelDeal } from "./dinero-del-deal";
import { registraDevolucionesEnMcp } from "./capacidad";
import type { CreadoMcp } from "./creados";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { EN_LOTE, llaveDeComprobante } from "./tipos";

export const MENSAJE_COMPROBANTE_DE_DEVOLUCION_MCP = "Sin el enlace del comprobante, la devolución se registra a mano en la app, donde se adjunta el archivo. Un enlace temporal, como los copiados de WhatsApp o Kapso, se rechaza porque vence.";

const argumentos = z.object({
  deal_id: z.string().uuid("Deal inválido."),
  fecha: esquemaDiaDeAgenda,
  monto: z.string().trim().regex(/^\d+(\.\d{1,2})?$/, "Monto inválido: escribe un número positivo en USD, con punto y hasta dos decimales (por ejemplo 500.00).").max(30)
    .refine((texto) => Number(texto) <= TOPE_ABONO_USD, `El monto no puede pasar de ${usd(TOPE_ABONO_USD)}.`),
  monto_cop: esquemaAbono.shape.montoCop,
  linea_id: z.string().uuid("Línea inválida.").optional(),
  motivo: z.string().trim().min(1, "Escribe el motivo de la devolución.").max(500, "El motivo no puede superar 500 caracteres."),
  motivo_de_perdida_id: z.string().uuid("Motivo de pérdida inválido.").optional(),
  comprobante_url: esquemaEnlaceComprobante(MENSAJE_COMPROBANTE_DE_DEVOLUCION_MCP),
}).strict();

interface Objetivo extends ObjetivoAccionMcp {
  datos: z.output<typeof argumentos>;
}

async function ejecutar(
  db: Parameters<typeof registrarDevolucion>[0],
  actor: Parameters<typeof registrarDevolucion>[1],
  objetivo: Objetivo,
) {
  await exigirDealVisible(db, actor, objetivo.id);
  return registrarDevolucion(db, actor, {
    dealId: objetivo.id,
    lineaId: objetivo.datos.linea_id,
    fecha: objetivo.datos.fecha,
    monto: objetivo.datos.monto,
    moneda: "USD",
    montoCop: objetivo.datos.monto_cop,
    motivo: objetivo.datos.motivo,
    comprobanteUrl: objetivo.datos.comprobante_url,
    motivoPerdidaId: objetivo.datos.motivo_de_perdida_id,
  }, { origen: "mcp" });
}

/** Lo abonado neto de todo el deal; `null` si alguna línea tiene otra moneda y no se puede sumar (`registrarDevolucion` lo rechaza). */
function abonadoNetoDelDeal(lineas: Awaited<ReturnType<typeof saldosDeLineas>>, dealId: string): number | null {
  const delDeal = [...lineas.values()].filter((linea) => linea.dealId === dealId);
  return delDeal.some((linea) => linea.sinSaldoPorque != null) ? null : delDeal.reduce((suma, linea) => suma + linea.abonado, 0);
}

/**
 * Lo abonado neto que cubre la devolución: el de la línea pedida o, sin línea, el de la única que tiene abonos. Es solo lo que la
 * vista previa muestra; el tope lo hace cumplir `registrarDevolucion`.
 */
function topeDeLaDevolucion(lineas: Awaited<ReturnType<typeof saldosDeLineas>>, dealId: string, lineaId: string | undefined) {
  const delDeal = [...lineas.values()].filter((linea) => linea.dealId === dealId);
  const candidatas = lineaId ? delDeal.filter((linea) => linea.lineaId === lineaId) : delDeal.filter((linea) => linea.abonosVigentes > 0);
  return candidatas.length === 1 && candidatas[0].sinSaldoPorque == null ? Math.max(0, candidatas[0].abonado) : null;
}

export const registrarDevolucionMcp: AccionMcp<typeof argumentos, DevolucionRegistrada> = {
  clave: "registrar_devolucion",
  titulo: "Registrar devolución",
  cuandoUsarla: `Cuando plata que ya entró se devolvió al cliente (reembolso). No es anular un abono: el abono sigue contando y la caja del mes del pago no cambia; la devolución resta de la caja en SU fecha. Usa anular_abono solo si el abono se tecleó mal y nunca entró plata. monto es el USD devuelto y no puede superar lo abonado neto de la línea; monto_cop (opcional, solo dígitos) son los pesos que dice el comprobante y no se suman al USD. linea_id (opcional) es la línea que se devuelve, de ficha_de_deal; es obligatoria si el deal tiene varias líneas con abonos. Una devolución parcial deja el deal donde está y sube su saldo. Una devolución TOTAL (deja en cero lo abonado neto del deal) de un deal en Ganado lo pasa a Cierre perdido, y la venta sale de todos los periodos; la comisión ya pagada no cambia, resta en la fecha de la devolución: pide motivo_de_perdida_id, el id de un motivo de pérdida del catálogo de motivos (consúltalo con consultar_datos); la vista previa dice si la devolución es total y si falta. ${MENSAJE_COMPROBANTE_DE_DEVOLUCION_MCP}`,
  argumentos,
  ejemplo: {
    deal_id: "00000000-0000-4000-8000-000000000000",
    fecha: "2026-11-20",
    monto: "250.00",
    linea_id: "00000000-0000-4000-8000-000000000002",
    motivo: "El cliente pidió el reembolso",
    comprobante_url: "https://example.com/comprobante-de-devolucion",
  },
  puede: registraDevolucionesEnMcp,
  objetivos: (entrada) => [{ id: entrada.deal_id, datos: entrada }],
  async revisar(db, actor, base) {
    const objetivo = base as Objetivo;
    const { datos } = objetivo;
    const [deal, dinero, lineas, nombres] = await Promise.all([
      estadoParaAccionDeal(db, objetivo.id),
      dineroDelDeal(db, objetivo.id),
      saldosDeLineas(db, [objetivo.id]),
      nombresDeCatalogosParaAccion(db, objetivo.id, { lineas: [datos.linea_id], motivos: [datos.motivo_de_perdida_id] }),
    ]);
    // Total y cierre salen de las mismas funciones puras que `registrarDevolucion` y que el selector de la pantalla.
    const abonadoDelDeal = abonadoNetoDelDeal(lineas, objetivo.id);
    const importe = Number(datos.monto);
    const esTotal = abonadoDelDeal == null ? null : esDevolucionTotal(abonadoDelDeal, importe);
    const cierra = abonadoDelDeal != null && deal != null && devolucionCierraElDeal(deal.etapa, abonadoDelDeal, importe);
    const faltaElMotivo = cierra && !datos.motivo_de_perdida_id;
    const prueba = faltaElMotivo ? null : await ensayar(db, async (tx) => ({
      resultado: await ejecutar(tx, actor, objetivo),
      dinero: await dineroDelDeal(tx, objetivo.id),
    }));
    const registrada = prueba?.ok ? prueba.resultado.resultado : null;
    const etapa = registrada && deal ? cambioDeEtapa(deal.etapa, registrada.etapa) : null;
    const tope = topeDeLaDevolucion(lineas, objetivo.id, datos.linea_id);
    const motivoDePerdida = datos.motivo_de_perdida_id ? nombres.motivos.get(datos.motivo_de_perdida_id) : null;
    return {
      antes: deal ? { etapa: deal.etapa, pendiente: deal.pendiente, saldo: dinero.saldo?.saldo ?? null } : null,
      despues: registrada && prueba?.ok ? { etapa: registrada.etapa, saldo: prueba.resultado.dinero.saldo?.saldo ?? null } : null,
      dinero: cambioDeDineroDelDeal(dinero, prueba?.ok ? prueba.resultado.dinero : null),
      sePuedeAplicar: prueba?.ok === true,
      razon: faltaElMotivo
        ? "Es una devolución total: deja el deal en Cierre perdido y pide motivo_de_perdida_id, el id de un motivo de pérdida del catálogo."
        : prueba && !prueba.ok ? prueba.razon : null,
      detalle: {
        resumen: unir([
          unir([
            `registrar una devolución de ${monto(importe, "USD")}${datos.monto_cop ? ` (comprobante en ${cop(Number(datos.monto_cop))})` : ""} del ${fecha(datos.fecha)}`,
            datos.linea_id && nombres.lineas.get(datos.linea_id) && `de la línea ${nombres.lineas.get(datos.linea_id)}`,
            `motivo «${datos.motivo}»`,
            `comprobante ${datos.comprobante_url}`,
          ], ", "),
          esTotal === true
            ? `devolución total: deja en cero lo abonado${cierra ? `, el deal pasa a Cierre perdido${motivoDePerdida ? ` por «${motivoDePerdida}»` : ""} y la venta sale de todos los periodos; su comisión resta en la fecha de la devolución` : ""}`
            : esTotal === false && "devolución parcial: el deal sigue donde está y sigue contando como venta",
          etapa && `etapa ${etapa}`,
        ]),
        ...(esTotal != null ? { es_total: esTotal } : {}),
        ...(tope != null ? { tope: { valor: tope, moneda: "USD", legible: monto(tope, "USD") } } : {}),
        aviso: "La devolución resta de la caja en la fecha que indicas, no en la del pago. Si se tecleó mal, se anula con anular_devolucion; anular una devolución total no reabre el deal.",
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeAccionDevoluciones(db, objetivo.id, opciones),
  aplicar: (db, actor, objetivo) => ejecutar(db, actor, objetivo as Objetivo),
  creados: (registrada): CreadoMcp[] => [{ tipo: "devolucion", id: registrada.devolucionId }],
  seDeshace: false,
  comoRevertir: "Se anula la devolución con anular_devolucion (la plata vuelve a contar como abonada). Si era total y cerró el deal, el deal no se reabre solo: se mueve de etapa con mover_etapa.",
  llaveDeRepetido: (objetivo) => [llaveDeComprobante((objetivo as Objetivo).datos.comprobante_url)],
  lote: EN_LOTE,
  efectoExterno: false,
};
