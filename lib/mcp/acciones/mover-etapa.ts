import { z } from "zod";
import { esquemaDiaDeCalendario } from "@/lib/rangos";
import { etapaDealEnum } from "@/lib/db/schema";
import { NOMBRE_DE_ETAPA, NOMBRE_DE_PENDIENTE, PENDIENTES, puedeVolverALaEtapa } from "@/lib/deals/etapas";
import { estadoParaAccionDeal, huellaDeAccionDeal, nombresDeCatalogosParaAccion } from "@/lib/deals/estado-para-accion";
import { esquemaMover, moverDealComo, revisarMovimientoComo, type EntradaMover } from "@/lib/deals/mover-deal";
import { TOPE_MOTIVO_LIBRE, exigirUnSoloMotivo } from "@/lib/deals/resolver-motivo-libre";
import { esquemaDescuentoUsdOpcional } from "@/lib/deals/valor-vendido";
import { esquemaProximoContacto } from "@/lib/deals/proximo-contacto";
import { llamadaQueSeDaPorAtendida, resolverTransicion } from "@/lib/deals/mover-etapa";
import { ETIQUETA_DE_RESULTADO } from "@/lib/deals/estado-de-llamada";
import { noOcurrio, ocurrio } from "@/lib/deals/resultados-de-llamada";
import { fecha, monto } from "@/lib/format";
import { sinCreados } from "./creados";
import { ensayar } from "./ensayo";
import { saldosDeLineas } from "@/lib/queries/saldo";
import { cambioDeEtapa, entreComillas, fraseDeAbonos, reclamaElDeal, unir } from "./resumen";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";
import { LLAVE_DEL_DEAL } from "./tipos";

const datos = z.object({
  descuento_usd: esquemaDescuentoUsdOpcional,
  fecha_limite_pago: esquemaDiaDeCalendario.nullable().optional(),
  acuerdo_pago: z.string().trim().max(500).nullable().optional(),
  fecha_seguimiento: esquemaProximoContacto,
}).strict().optional();

const motivoLibre = z.object({
  texto: z.string().trim().min(1, "Escribe el motivo.").max(TOPE_MOTIVO_LIBRE, `El motivo no puede superar ${TOPE_MOTIVO_LIBRE} caracteres.`)
    .describe("El motivo con tus palabras."),
  guardar_como_opcion: z.boolean()
    .describe("true: queda como opción nueva del catálogo para los demás deals. false: queda como «Otro» y el texto se guarda como nota del deal."),
}).strict();

const movimiento = z.object({
  deal_id: z.string().uuid("Deal inválido."),
  a: z.enum(etapaDealEnum.enumValues),
  pendiente: z.enum(PENDIENTES).nullable().optional(),
  motivo_id: z.string().uuid().nullable().optional(),
  motivo_libre: motivoLibre.optional()
    .describe("Un motivo que no está en el catálogo, para las etapas que piden motivo. No lo combines con motivo_id."),
  comentario_motivo: z.string().trim().max(4000).optional()
    .describe("Queda como nota del deal. Obligatorio al pasar a En gestión (qué se hizo con el lead) y con un motivo que pide explicación. En una corrección es el motivo de la corrección (opcional)."),
  correccion: z.boolean().optional()
    .describe("Corrige un error de captura: lleva el deal a cualquier etapa de destinos_de_correccion de la ficha del deal, sin seguir las flechas. No lleva motivo, pendiente ni datos. Una corrección no se deshace."),
  datos,
}).strict().superRefine((mov, ctx) => {
  exigirUnSoloMotivo({ motivoId: mov.motivo_id, motivoLibre: mov.motivo_libre }, ctx, "motivo_libre");
  if (!mov.correccion) return;
  // La corrección solo lleva el deal a la etapa y guarda el motivo de la corrección; el resto lo ignoraría sin avisar.
  const ignorados = [
    mov.motivo_id != null && "motivo_id",
    mov.motivo_libre !== undefined && "motivo_libre",
    mov.pendiente != null && "pendiente",
    mov.datos !== undefined && "datos",
  ].filter((campo): campo is string => !!campo);
  if (ignorados.length) {
    ctx.addIssue({ code: "custom", path: ["correccion"], message: `Una corrección solo lleva el deal a la etapa y guarda el motivo en comentario_motivo: quita ${ignorados.join(", ")} o quita correccion.` });
  }
});

/** Cuántos movimientos admite una llamada: el esquema, `cuando_usarla` y `en_lote` salen de aquí. */
const MOVIMIENTOS_POR_LLAMADA = 50;

export const argumentosMoverEtapa = z.object({
  movimientos: z.array(movimiento).min(1).max(MOVIMIENTOS_POR_LLAMADA, `Máximo ${MOVIMIENTOS_POR_LLAMADA} por llamada: divídelo en tandas.`)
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
    motivoLibre: mov.motivo_libre && { texto: mov.motivo_libre.texto, guardarComoOpcion: mov.motivo_libre.guardar_como_opcion },
    comentarioMotivo: mov.comentario_motivo,
    correccion: mov.correccion,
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
  cuandoUsarla: `Cuando una persona quiere cambiar uno o varios deals de etapa: hasta ${MOVIMIENTOS_POR_LLAMADA} movimientos por llamada, cada uno dentro de la lista \`movimientos\` con su deal_id y su destino \`a\`. En la ruta normal estas etapas salen del hecho que las prueba, no de pedirlas aquí: Contactado, de registrar un contacto (registrar_actividad); Agendado, de agendar la llamada (agendar_llamada); Atendido, de la llamada realizada (marcar_show o pegar_grain); Ganado, del pago (registrar_abono).`,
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
    const { datos, motivo_libre: libre } = mov;
    // Perder un deal con dinero cobrado: el dinero sigue en caja y el deal cuenta en «Cierre perdido con pagos».
    const cobrado = destino === "cierre_perdido" && antes?.etapa !== "cierre_perdido" ? fraseDeAbonos([...(await saldosDeLineas(db, [objetivo.id])).values()]) : null;
    // Atendido da por ocurrida la llamada más reciente: si figuraba cancelada, no show o reagendada, el sí reemplaza ese resultado (la pantalla lo hace igual).
    const llamadaDelAtendido = prueba.ok && mov.a === "atendido" && antes?.etapa === "agendado" ? await llamadaQueSeDaPorAtendida(db, objetivo.id) : null;
    const resultadoQueSePisa = llamadaDelAtendido && noOcurrio(llamadaDelAtendido.resultado) ? llamadaDelAtendido.resultado : null;
    const sinVuelta = prueba.ok && !mov.correccion && antes && !puedeVolverALaEtapa(destino, antes.etapa) ? antes.etapa : null;
    return {
      antes: antes ? { etapa: antes.etapa, pendiente: antes.pendiente } : null,
      despues: { etapa: destino, pendiente },
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: unir([
          mov.correccion && "corrección de un error de captura (no se deshace)",
          cambioDeEtapa(antes?.etapa, destino) ?? `mover a ${NOMBRE_DE_ETAPA[destino]}`,
          pendiente && `pendiente: ${NOMBRE_DE_PENDIENTE[pendiente]}`,
          !pendiente && antes?.pendiente && `se quita el pendiente ${NOMBRE_DE_PENDIENTE[antes.pendiente]}`,
          mov.motivo_id && nombres.motivos.get(mov.motivo_id) && `motivo: ${nombres.motivos.get(mov.motivo_id)}`,
          libre && (libre.guardar_como_opcion
            ? `motivo nuevo ${entreComillas(libre.texto)}, queda como opción del catálogo`
            : `motivo «Otro» con la nota ${entreComillas(libre.texto)}`),
          mov.comentario_motivo && `${mov.correccion ? "motivo de la corrección" : "comentario"}: ${entreComillas(mov.comentario_motivo)}`,
          prueba.ok && reclamaElDeal(antes, prueba.resultado),
          llamadaDelAtendido && !ocurrio(llamadaDelAtendido.resultado) && "la llamada queda como Realizada",
          datos?.descuento_usd != null && `descuento: ${monto(Number(datos.descuento_usd), "USD")}`,
          datos?.fecha_limite_pago !== undefined && (datos.fecha_limite_pago ? `fecha límite de pago: ${fecha(datos.fecha_limite_pago)}` : "sin fecha límite de pago"),
          datos?.acuerdo_pago !== undefined && (datos.acuerdo_pago ? `acuerdo de pago: ${entreComillas(datos.acuerdo_pago)}` : "sin acuerdo de pago"),
          datos?.fecha_seguimiento !== undefined && (datos.fecha_seguimiento ? `seguimiento el ${fecha(datos.fecha_seguimiento)}` : "sin fecha de seguimiento"),
        ]),
        ...(cobrado || sinVuelta || resultadoQueSePisa ? { aviso: unir([
          resultadoQueSePisa && `La llamada figura como «${ETIQUETA_DE_RESULTADO[resultadoQueSePisa as keyof typeof ETIQUETA_DE_RESULTADO] ?? resultadoQueSePisa}»: pasar a Atendido la deja como realizada (show) y reemplaza ese resultado. Si la cita no ocurrió, no confirmes.`,
          cobrado && `El deal ya tiene ${cobrado}: pasa a Cierre perdido con pagos y ese dinero sigue contando en caja.`,
          sinVuelta && `Este movimiento no se podrá deshacer: desde ${NOMBRE_DE_ETAPA[destino]} el deal no vuelve a ${NOMBRE_DE_ETAPA[sinVuelta]}.`,
        ], " ") } : {}),
        // El mensaje dice lo que falta: solo va en el requisito que no se cumple.
        requisitos: revision.requisitos.map(({ mensaje, ...requisito }) => requisito.cumple || prueba.ok
          ? { ...requisito, cumple: true }
          : { ...requisito, mensaje, cumple: false }),
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeAccionDeal(db, objetivo.id, opciones),
  aplicar: (db, actor, objetivo) => ejecutar(db, actor, (objetivo as ObjetivoMover).movimiento),
  // Una corrección no se deshace (UN_DESHACER_NO_SE_DESHACE): no se promete un deshacer que fallaría.
  eventoDeshacer: (nuevos, objetivo) => (objetivo as ObjetivoMover).movimiento.correccion
    ? undefined
    : nuevos.find((evento) => evento.tabla === "deal_etapa_historial"),
  creados: sinCreados,
  seDeshace: true,
  llaveDeRepetido: LLAVE_DEL_DEAL,
  lote: {
    tope: MOVIMIENTOS_POR_LLAMADA,
    forma: `Cada fila lleva su lista: lote [{ "movimientos": [{ "deal_id": "…", "a": "…" }] }] (hasta ${MOVIMIENTOS_POR_LLAMADA} movimientos por fila); en seleccion, una columna movimientos con esa lista.`,
  },
  efectoExterno: false,
};
