import { z } from "zod";
import { esquemaDiaDeCalendario } from "@/lib/rangos";
import { anotar, esquemaAnotar, type AnotacionHecha } from "@/lib/deals/anotar";
import { estadoParaAccionDeal, huellaDeAccionDeal } from "@/lib/deals/estado-para-accion";
import { ANOTACION_GUARDADA, resumenDelCambio } from "@/lib/deals/resumen-del-cambio";
import { fecha } from "@/lib/format";
import type { CreadoMcp } from "./creados";
import { ensayar } from "./ensayo";
import { entreComillas, reclamaElDeal, unir } from "./resumen";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";
import { EN_LOTE, LLAVE_DEL_DEAL } from "./tipos";

const argumentos = z.object({
  deal_id: z.string().uuid("Deal inválido."),
  comentario: z.string().trim().min(1, "Escribe un comentario.").max(4000, "El comentario es muy largo."),
  proximo_contacto: esquemaDiaDeCalendario.optional(),
}).strict();

interface Objetivo extends ObjetivoAccionMcp {
  comentario: string;
  proximoContacto?: string;
}

async function ejecutar(
  db: Parameters<typeof anotar>[0],
  actor: Parameters<typeof anotar>[1],
  objetivo: Objetivo,
) {
  const entrada = esquemaAnotar.parse({
    dealId: objetivo.id,
    comentario: objetivo.comentario,
    proximoContacto: objetivo.proximoContacto,
  });
  return anotar(db, actor, entrada, { origen: "mcp" });
}

export const anotarMcp: AccionMcp<typeof argumentos, AnotacionHecha> = {
  clave: "anotar",
  titulo: "Anotar siguiente paso",
  cuandoUsarla: "Cuando la persona deja el siguiente paso de un deal: un comentario y, si quiere, la fecha del próximo contacto.",
  argumentos,
  ejemplo: {
    deal_id: "00000000-0000-4000-8000-000000000000",
    comentario: "Volver a escribirle la próxima semana.",
  },
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivos: (entrada) => [{ id: entrada.deal_id, comentario: entrada.comentario, proximoContacto: entrada.proximo_contacto }],
  async revisar(db, actor, base) {
    const objetivo = base as Objetivo;
    const antes = await estadoParaAccionDeal(db, objetivo.id);
    const prueba = await ensayar(db, async (tx) => ({
      ...await ejecutar(tx, actor, objetivo),
      deal: await estadoParaAccionDeal(tx, objetivo.id),
    }));
    return {
      antes: antes ? { etapa: antes.etapa, pendiente: antes.pendiente } : null,
      despues: prueba.ok
        ? { etapa: prueba.resultado.etapaDespues, pendiente: prueba.resultado.pendientePuesto }
        : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: unir([
          `anotar ${entreComillas(objetivo.comentario)}${objetivo.proximoContacto ? `, próximo contacto ${fecha(objetivo.proximoContacto)}` : ""}`,
          ...(prueba.ok ? resumenDelCambio(prueba.resultado.cambio).filter((linea) => linea !== ANOTACION_GUARDADA).map((linea) => linea.replace(/\.$/, "")) : []),
          prueba.ok && reclamaElDeal(antes, prueba.resultado.deal),
        ]),
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeAccionDeal(db, objetivo.id, opciones),
  aplicar: (db, actor, objetivo) => ejecutar(db, actor, objetivo as Objetivo),
  creados: (hecha): CreadoMcp[] => hecha.actividadId ? [{ tipo: "actividad", id: hecha.actividadId }] : [],
  seDeshace: false,
  llaveDeRepetido: LLAVE_DEL_DEAL,
  lote: EN_LOTE,
  efectoExterno: false,
};
