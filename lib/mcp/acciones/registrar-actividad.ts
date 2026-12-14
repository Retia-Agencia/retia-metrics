import { z } from "zod";
import { esquemaActividad, registrarActividad } from "@/lib/deals/actividades";
import { estadoParaAccionDeal, huellaDeAccionDeal } from "@/lib/deals/estado-para-accion";
import type { CreadoMcp } from "./creados";
import { ensayar } from "./ensayo";
import { entreComillas, reclamaElDeal, unir } from "./resumen";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";
import { EN_LOTE, LLAVE_DEL_DEAL } from "./tipos";

const argumentos = z.object({
  deal_id: z.string().uuid("Deal inválido."),
  tipo: z.enum(["contacto", "nota"]),
  canal: z.string().trim().max(60, "El canal es muy largo.").optional(),
  nota: z.string().trim().min(1, "Escribe qué pasó.").max(4000, "La nota es muy larga."),
}).strict();

interface Objetivo extends ObjetivoAccionMcp {
  tipo: "contacto" | "nota";
  canal?: string;
  nota: string;
}

async function ejecutar(
  db: Parameters<typeof registrarActividad>[0],
  actor: Parameters<typeof registrarActividad>[1],
  objetivo: Objetivo,
) {
  const entrada = esquemaActividad.parse({
    dealId: objetivo.id,
    tipo: objetivo.tipo,
    canal: objetivo.canal,
    nota: objetivo.nota,
  });
  const actividadId = await registrarActividad(db, actor, entrada, { origen: "mcp" });
  return { actividadId, estado: await estadoParaAccionDeal(db, objetivo.id) };
}

export const registrarActividadMcp: AccionMcp<typeof argumentos, Awaited<ReturnType<typeof ejecutar>>> = {
  clave: "registrar_actividad",
  titulo: "Registrar actividad",
  cuandoUsarla: "Cuando la persona acaba de hablar o escribirle al lead (contacto) o quiere dejar una nota suelta.",
  argumentos,
  ejemplo: {
    deal_id: "00000000-0000-4000-8000-000000000000",
    tipo: "contacto",
    canal: "WhatsApp",
    nota: "Habló con el lead.",
  },
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivos: (entrada) => [{ id: entrada.deal_id, tipo: entrada.tipo, canal: entrada.canal, nota: entrada.nota }],
  async revisar(db, actor, base) {
    const objetivo = base as Objetivo;
    const antes = await estadoParaAccionDeal(db, objetivo.id);
    const prueba = await ensayar(db, (tx) => ejecutar(tx, actor, objetivo));
    return {
      antes: antes ? { etapa: antes.etapa, pendiente: antes.pendiente } : null,
      despues: prueba.ok && prueba.resultado.estado
        ? { etapa: prueba.resultado.estado.etapa, pendiente: prueba.resultado.estado.pendiente }
        : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: unir([
          `registrar ${objetivo.tipo === "contacto" ? "contacto" : "nota"}${objetivo.canal ? ` por ${objetivo.canal}` : ""}: ${entreComillas(objetivo.nota)}`,
          prueba.ok && reclamaElDeal(antes, prueba.resultado.estado),
        ]),
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeAccionDeal(db, objetivo.id, opciones),
  aplicar: (db, actor, objetivo) => ejecutar(db, actor, objetivo as Objetivo),
  creados: (hecha): CreadoMcp[] => [{ tipo: "actividad", id: hecha.actividadId }],
  seDeshace: false,
  llaveDeRepetido: LLAVE_DEL_DEAL,
  lote: EN_LOTE,
  efectoExterno: false,
};
