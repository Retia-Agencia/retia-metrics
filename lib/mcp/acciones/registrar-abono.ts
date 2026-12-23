import { z } from "zod";
import { abonoIgualEnElDeal } from "@/lib/abonos/comprobante-repetido";
import { esquemaAbono } from "@/lib/abonos/esquema";
import { esquemaEnlaceComprobante } from "@/lib/abonos/enlace-comprobante";
import { registrarAbono, type AbonoRegistrado } from "@/lib/deals/abonos";
import { esquemaDiaDeAgenda } from "@/lib/deals/agendar-llamada";
import { exigirDealVisible } from "@/lib/deals/alcance";
import { dealVigenteConSlugDelPrograma } from "@/lib/deals/lineas-para-accion";
import {
  estadoParaAccionDeal,
  huellaDeAccionAbonos,
  nombresDeCatalogosParaAccion,
} from "@/lib/deals/estado-para-accion";
import { cop, fecha, monto, usd } from "@/lib/format";
import { huellaDeEstado } from "@/lib/db/huella";
import { TOPE_ABONO_USD } from "@/lib/db/limites-de-dinero";
import { normalizarCedula } from "@/lib/leads/cedula";
import { ensayar } from "./ensayo";
import { cambioDeEtapa, elAbono, unir } from "./resumen";
import { cambioDeDineroDelDeal, dineroDelDeal } from "./dinero-del-deal";
import type { CreadoMcp } from "./creados";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { EN_LOTE, LLAVE_DEL_DEAL, llaveDeComprobante } from "./tipos";
import { trabajaLeadsEnMcp } from "./capacidad";

export const MENSAJE_COMPROBANTE_MCP = "Sin el enlace del comprobante, el abono se registra a mano en la app, donde se adjunta el archivo y se revisa antes de mover el deal. Un enlace temporal, como los copiados de WhatsApp o Kapso, se rechaza porque vence.";

const argumentos = z.object({
  deal_id: z.string().uuid("Deal inválido."),
  fecha: esquemaDiaDeAgenda,
  monto: z.string().trim().regex(/^\d+(\.\d{1,2})?$/, "Monto inválido: escribe un número positivo en USD, con punto y hasta dos decimales (por ejemplo 500.00).").max(30)
    .refine((texto) => Number(texto) <= TOPE_ABONO_USD, `El monto no puede pasar de ${usd(TOPE_ABONO_USD)}.`),
  monto_cop: esquemaAbono.shape.montoCop,
  linea_id: z.string().uuid("Línea inválida.").optional(),
  plataforma_id: z.string().uuid("Plataforma inválida."),
  confirmar_sobrepago: z.boolean().optional(),
  confirmar_comprobante_repetido: z.boolean().optional(),
  comprobante_url: esquemaEnlaceComprobante(MENSAJE_COMPROBANTE_MCP),
  cedula: z.string().trim().max(60, "La cédula es demasiado larga.").optional().describe("Cédula o documento del cliente. Solo se guarda si la persona no tiene."),
}).strict();

interface Objetivo extends ObjetivoAccionMcp {
  datos: z.output<typeof argumentos>;
}

async function ejecutar(
  db: Parameters<typeof registrarAbono>[0],
  actor: Parameters<typeof registrarAbono>[1],
  objetivo: Objetivo,
) {
  await exigirDealVisible(db, actor, objetivo.id);
  return registrarAbono(db, actor, {
    dealId: objetivo.id,
    fecha: objetivo.datos.fecha,
    monto: objetivo.datos.monto,
    moneda: "USD",
    montoCop: objetivo.datos.monto_cop,
    lineaId: objetivo.datos.linea_id,
    plataformaId: objetivo.datos.plataforma_id,
    confirmarSobrepago: objetivo.datos.confirmar_sobrepago,
    confirmarComprobanteRepetido: objetivo.datos.confirmar_comprobante_repetido,
    comprobanteUrl: objetivo.datos.comprobante_url,
    cedula: objetivo.datos.cedula,
  }, { origen: "mcp" });
}

export const registrarAbonoMcp: AccionMcp<typeof argumentos, AbonoRegistrado> = {
  clave: "registrar_abono",
  titulo: "Registrar abono",
  cuandoUsarla: `Cuando se recibió un pago y existe un enlace al comprobante. monto es siempre el USD con el que el abono cuenta en ventas, saldos y caja. Si el cliente pagó en pesos, monto_cop (opcional, solo dígitos, por ejemplo 1700000) son los pesos que dice el comprobante y monto el USD que cuentan para el closer: no se convierten solos, y los pesos entre los USD deben dar entre 1.000 y 10.000 pesos por dólar o se rechaza. linea_id (opcional) es la línea del deal que paga el abono, de ficha_de_deal; es obligatoria si el deal tiene varias líneas con cupo (por ejemplo programa y 1:1), y falla si no es una línea vigente de ese deal. confirmar_sobrepago: true registra un pago mayor al saldo de la línea; queda en la bitácora. cedula (opcional) es el documento del cliente: pídelo si la ficha dice que no tiene; se guarda solo si falta y el abono se puede registrar sin él. confirmar_comprobante_repetido: true lo registra aunque el mismo comprobante ya esté en otro deal del programa; la vista previa dice de quién es, y solo se usa cuando la persona lo confirma. ${MENSAJE_COMPROBANTE_MCP}`,
  argumentos,
  ejemplo: {
    deal_id: "00000000-0000-4000-8000-000000000000",
    fecha: "2026-11-13",
    monto: "500.00",
    linea_id: "00000000-0000-4000-8000-000000000002",
    plataforma_id: "00000000-0000-4000-8000-000000000001",
    comprobante_url: "https://example.com/comprobante",
  },
  puede: trabajaLeadsEnMcp,
  objetivos: (entrada) => [{ id: entrada.deal_id, datos: entrada }],
  async revisar(db, actor, base) {
    const objetivo = base as Objetivo;
    const { datos } = objetivo;
    const cedula = normalizarCedula(datos.cedula ?? "");
    const [deal, dinero, nombres, igual, persona] = await Promise.all([
      estadoParaAccionDeal(db, objetivo.id),
      dineroDelDeal(db, objetivo.id),
      nombresDeCatalogosParaAccion(db, objetivo.id, { plataformas: [datos.plataforma_id], lineas: [datos.linea_id] }),
      abonoIgualEnElDeal(db, { dealId: objetivo.id, fecha: datos.fecha, monto: datos.monto, moneda: "USD", url: datos.comprobante_url }),
      cedula ? dealVigenteConSlugDelPrograma(db, objetivo.id) : null,
    ]);
    const prueba = await ensayar(db, async (tx) => ({
      resultado: await ejecutar(tx, actor, objetivo),
      dinero: await dineroDelDeal(tx, objetivo.id),
    }));
    const etapa = prueba.ok && deal ? cambioDeEtapa(deal.etapa, prueba.resultado.resultado.etapa) : null;
    return {
      antes: deal
        ? { etapa: deal.etapa, pendiente: deal.pendiente, saldo: dinero.saldo?.saldo ?? null }
        : null,
      despues: prueba.ok
        ? { etapa: prueba.resultado.resultado.etapa, saldo: prueba.resultado.dinero.saldo?.saldo ?? null }
        : null,
      dinero: cambioDeDineroDelDeal(dinero, prueba.ok ? prueba.resultado.dinero : null),
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: unir([
          unir([
            `registrar un abono de ${monto(Number(datos.monto), "USD")}${datos.monto_cop ? ` (comprobante en ${cop(Number(datos.monto_cop))})` : ""} del ${fecha(datos.fecha)}`,
            nombres.plataformas.get(datos.plataforma_id) && `por ${nombres.plataformas.get(datos.plataforma_id)}`,
            datos.linea_id && nombres.lineas.get(datos.linea_id) && `en la línea ${nombres.lineas.get(datos.linea_id)}`,
            `comprobante ${datos.comprobante_url}`,
            persona && (persona.leadSinCedula ? `guardar la cédula ${cedula}` : "la cédula que mandaste no se guarda: la persona ya tiene una"),
            datos.confirmar_sobrepago && "con el sobrepago confirmado",
            prueba.ok && prueba.resultado.resultado.repetidoDe && `con el comprobante repetido confirmado: ya está en el deal de ${prueba.resultado.resultado.repetidoDe}`,
          ], ", "),
          etapa && `etapa ${etapa}`,
        ]),
        ...(igual ? {
          aviso: `El deal ya tiene ${elAbono(igual)}${igual.mismoComprobante ? " con este mismo comprobante" : ""}. ${igual.mismoPago
            ? "Si es el mismo pago, no confirmes: contaría dos veces."
            : "Si es una sola transferencia repartida en varios abonos, está bien confirmar; si ese abono ya la cubre completa, no confirmes: contaría dos veces."}`,
        } : {}),
      },
    };
  },
  // Con cédula en la acción, la huella cambia si alguien guardó una tras la vista previa: si no, se confirmaría «guardar» y no se guardaría.
  async huella(db, objetivo, opciones) {
    const base = await huellaDeAccionAbonos(db, objetivo.id, opciones);
    if (!base || !normalizarCedula((objetivo as Objetivo).datos.cedula ?? "")) return base;
    const persona = await dealVigenteConSlugDelPrograma(db, objetivo.id, opciones);
    return huellaDeEstado({ base, leadSinCedula: persona?.leadSinCedula });
  },
  aplicar: (db, actor, objetivo) => ejecutar(db, actor, objetivo as Objetivo),
  creados: (registrado): CreadoMcp[] => [{ tipo: "abono", id: registrado.abonoId }],
  eventoDeshacer: (nuevos) => nuevos.find((evento) => evento.tabla === "abonos" && evento.esCreacion),
  seDeshace: true,
  // Con el comprobante repetido confirmado solo queda el deal, que el lote ya no repite.
  llaveDeRepetido: (objetivo) => (objetivo as Objetivo).datos.confirmar_comprobante_repetido
    ? LLAVE_DEL_DEAL(objetivo)
    : [llaveDeComprobante((objetivo as Objetivo).datos.comprobante_url)],
  lote: EN_LOTE,
  efectoExterno: false,
};
