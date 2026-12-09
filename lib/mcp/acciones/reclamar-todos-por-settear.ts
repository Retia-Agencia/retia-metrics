import { z } from "zod";
import { leerProgramaParaAccion } from "@/lib/catalogo/skus-para-accion";
import { dealsPorSettearSinDueno, reclamarDealsPorSettear } from "@/lib/deals/reclamar";
import { NOMBRE_DE_ETAPA } from "@/lib/deals/etapas";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";
import { ensayar } from "./ensayo";
import { huellaDeEstado } from "@/lib/db/huella";
import { sinCreados } from "./creados";
import type { AccionMcp } from "./tipos";

/** Cuántos deals se nombran en la vista previa; el total siempre se dice completo. */
const MAXIMO_NOMBRADOS = 50;

const argumentos = z.object({
  programa_id: z.string().uuid("Programa inválido."),
}).strict();

export const reclamarTodosPorSettearMcp: AccionMcp<typeof argumentos> = {
  clave: "reclamar_todos_por_settear",
  titulo: "Reclamar todos los pendientes de contacto",
  cuandoUsarla: "Cuando quien trabaja leads va a tomar de una vez todos los deals sin dueño que están en Por settear del programa. Para tomar uno solo, reclamar_deal.",
  argumentos,
  ejemplo: { programa_id: "00000000-0000-4000-8000-000000000000" },
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivoAusente: "No existe ese programa.",
  objetivos: (entrada) => [{ id: entrada.programa_id }],
  async ubicar(db, objetivo) {
    const programa = await leerProgramaParaAccion(db, objetivo.id);
    return programa ? { programId: programa.id, nombre: programa.nombre, antes: null } : null;
  },
  async revisar(db, actor, objetivo) {
    const candidatos = await dealsPorSettearSinDueno(db, objetivo.id);
    const prueba = await ensayar(db, (tx) => reclamarDealsPorSettear(tx, actor, objetivo.id));
    const sePuedeAplicar = prueba.ok && candidatos.length > 0;
    return {
      antes: { sin_dueno: candidatos.length },
      despues: prueba.ok ? { reclamados: prueba.resultado.reclamados, saltados: prueba.resultado.saltados } : null,
      sePuedeAplicar,
      razon: !prueba.ok ? prueba.razon : candidatos.length === 0 ? "No hay deals sin dueño en Por settear." : null,
      detalle: {
        resumen: `reclamar ${candidatos.length} deals sin dueño de Por settear`,
        total: candidatos.length,
        deals: candidatos.slice(0, MAXIMO_NOMBRADOS).map((deal) => ({
          deal_id: deal.id,
          persona: deal.nombreLead ?? deal.correoLead,
          etapa: NOMBRE_DE_ETAPA[deal.etapa],
        })),
        ...(candidatos.length > MAXIMO_NOMBRADOS ? { omitidos: candidatos.length - MAXIMO_NOMBRADOS } : {}),
        aviso: "Si reclamas alguno por error, pide a gerencia que lo reasigne.",
      },
    };
  },
  async huella(db, objetivo, opciones) {
    const candidatos = await dealsPorSettearSinDueno(db, objetivo.id, opciones);
    return huellaDeEstado(candidatos.map((deal) => deal.id));
  },
  aplicar: (db, actor, objetivo) => reclamarDealsPorSettear(db, actor, objetivo.id, { origen: "mcp" }),
  creados: sinCreados,
  seDeshace: false,
  efectoExterno: false,
};
