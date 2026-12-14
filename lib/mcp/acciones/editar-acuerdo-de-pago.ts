import { z } from "zod";
import { esquemaDiaDeCalendario } from "@/lib/rangos";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";
import { exigirDealVisible } from "@/lib/deals/alcance";
import {
  camposDeCobroDeDeal,
  estadoParaAccionDeal,
  huellaDeAccionDealConCamposDeCobro,
} from "@/lib/deals/estado-para-accion";
import { editarAcuerdoDePago } from "@/lib/deals/pago";
import { fecha } from "@/lib/format";
import { ensayar } from "./ensayo";
import { entreComillas, unir } from "./resumen";
import { sinCreados } from "./creados";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { EN_LOTE, LLAVE_DEL_DEAL } from "./tipos";

const argumentos = z.object({
  deal_id: z.string().uuid("Deal inválido."),
  acuerdo_pago: z.string().max(500, "El acuerdo es muy largo.").optional(),
  fecha_limite_pago: esquemaDiaDeCalendario.nullable().optional(),
}).strict();

interface Objetivo extends ObjetivoAccionMcp {
  acuerdoPago?: string;
  fechaLimitePago?: string | null;
}

async function ejecutar(
  db: Parameters<typeof editarAcuerdoDePago>[0],
  actor: Parameters<typeof editarAcuerdoDePago>[1],
  objetivo: Objetivo,
) {
  await exigirDealVisible(db, actor, objetivo.id);
  await editarAcuerdoDePago(db, actor, {
    dealId: objetivo.id,
    acuerdoPago: objetivo.acuerdoPago,
    fechaLimitePago: objetivo.fechaLimitePago,
  }, { origen: "mcp" });
  return camposDeCobroDeDeal(db, objetivo.id);
}

export const editarAcuerdoDePagoMcp: AccionMcp<typeof argumentos> = {
  clave: "editar_acuerdo_de_pago",
  titulo: "Editar acuerdo de pago",
  cuandoUsarla: "Cuando se conversó con la persona cómo y cuándo va a pagar. acuerdo_pago es texto libre (vacío lo borra) y fecha_limite_pago es YYYY-MM-DD (null la borra); lo que no envíes no se toca. La fecha no puede pasar del inicio de clases de la cohorte. Un deal cerrado o anulado no tiene acuerdo que editar.",
  argumentos,
  ejemplo: {
    deal_id: "00000000-0000-4000-8000-000000000000",
    acuerdo_pago: "Paga el saldo en dos partes.",
    fecha_limite_pago: "2026-12-20",
  },
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivos: (entrada) => [{
    id: entrada.deal_id,
    acuerdoPago: entrada.acuerdo_pago,
    fechaLimitePago: entrada.fecha_limite_pago,
  }],
  async revisar(db, actor, base) {
    const objetivo = base as Objetivo;
    const [deal, campos] = await Promise.all([
      estadoParaAccionDeal(db, objetivo.id),
      camposDeCobroDeDeal(db, objetivo.id),
    ]);
    const antes = deal && campos
      ? { etapa: deal.etapa, acuerdo_pago: campos.acuerdoPago, fecha_limite_pago: campos.fechaLimitePago }
      : null;
    const resumen = unir([
      objetivo.acuerdoPago !== undefined && `acuerdo de pago: ${campos?.acuerdoPago ? entreComillas(campos.acuerdoPago) : "sin acuerdo"} → ${objetivo.acuerdoPago ? entreComillas(objetivo.acuerdoPago) : "sin acuerdo"}`,
      objetivo.fechaLimitePago !== undefined && `fecha límite de pago: ${campos?.fechaLimitePago ? fecha(campos.fechaLimitePago) : "sin fecha"} → ${objetivo.fechaLimitePago ? fecha(objetivo.fechaLimitePago) : "sin fecha"}`,
    ]);
    if (objetivo.acuerdoPago === undefined && objetivo.fechaLimitePago === undefined) {
      return { antes, despues: null, sePuedeAplicar: false, razon: "Indica el acuerdo de pago o la fecha límite.", detalle: { resumen: "editar el acuerdo de pago" } };
    }
    const prueba = await ensayar(db, (tx) => ejecutar(tx, actor, objetivo));
    return {
      antes,
      despues: prueba.ok
        ? { acuerdo_pago: prueba.resultado?.acuerdoPago ?? null, fecha_limite_pago: prueba.resultado?.fechaLimitePago ?? null }
        : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: { resumen },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeAccionDealConCamposDeCobro(db, objetivo.id, opciones),
  aplicar: (db, actor, objetivo) => ejecutar(db, actor, objetivo as Objetivo),
  creados: sinCreados,
  seDeshace: false,
  llaveDeRepetido: LLAVE_DEL_DEAL,
  lote: EN_LOTE,
  efectoExterno: false,
};
