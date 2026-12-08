import { z } from "zod";
import { anotar } from "@/lib/deals/anotar";
import { estadoParaAccionDeal, huellaDeAccionDeal } from "@/lib/deals/estado-para-accion";
import { resumenDelCambio } from "@/lib/deals/resumen-del-cambio";
import { nombresDeUsuariosYCohortes } from "@/lib/queries/resolver-filtros";
import { ensayar } from "./ensayo";
import { sinCreados } from "./creados";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";

const argumentos = z.object({
  deal_id: z.string().uuid("Deal inválido."),
  id_de_la_cohorte: z.string().uuid("Cohorte inválida."),
}).strict();

interface Objetivo extends ObjetivoAccionMcp {
  cohorteDestinoId: string;
}

async function ejecutar(
  db: Parameters<typeof anotar>[0],
  actor: Parameters<typeof anotar>[1],
  objetivo: Objetivo,
) {
  // La misma función que la respuesta "Próxima cohorte" de la ficha (`proximaCohorteAccion`).
  return anotar(db, actor, {
    dealId: objetivo.id,
    proximaCohorte: { cohorteDestinoId: objetivo.cohorteDestinoId },
  }, { origen: "mcp" });
}

export const proximaCohorteMcp: AccionMcp<typeof argumentos> = {
  clave: "proxima_cohorte",
  titulo: "Dejar a un estudiante esperando una cohorte futura",
  cuandoUsarla: "Cuando una persona no entra a la cohorte actual y quiere esperar una cohorte futura del mismo programa. Deja el deal en Próxima cohorte, sin cambiar su etapa. Para asignar varios a la vez usa asignar_proxima_cohorte.",
  argumentos,
  ejemplo: {
    deal_id: "00000000-0000-4000-8000-000000000000",
    id_de_la_cohorte: "00000000-0000-4000-8000-000000000001",
  },
  // La puerta de `proximaCohorteAccion` en la ficha (`requireOperacion`, ADR 0149): también quien opera como closer.
  // La pantalla Próxima cohorte (`asignar_proxima_cohorte`) sigue por rol (ADR 0149 punto 2).
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivos: (entrada) => [{ id: entrada.deal_id, cohorteDestinoId: entrada.id_de_la_cohorte }],
  async revisar(db, actor, base) {
    const objetivo = base as Objetivo;
    const antes = await estadoParaAccionDeal(db, objetivo.id);
    const nombres = await nombresDeUsuariosYCohortes(db, [], [objetivo.cohorteDestinoId]);
    const prueba = await ensayar(db, (tx) => ejecutar(tx, actor, objetivo));
    return {
      antes: antes ? { etapa: antes.etapa, pendiente: antes.pendiente } : null,
      despues: prueba.ok
        ? {
            etapa: prueba.resultado.etapaDespues,
            pendiente: prueba.resultado.pendientePuesto,
            cohorte_destino: nombres.cohortes.get(objetivo.cohorteDestinoId) ?? null,
          }
        : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: prueba.ok ? { resumen: resumenDelCambio(prueba.resultado.cambio).join(" ") } : undefined,
    };
  },
  huella: (db, objetivo, opciones) => huellaDeAccionDeal(db, objetivo.id, opciones),
  aplicar: (db, actor, objetivo) => ejecutar(db, actor, objetivo as Objetivo),
  creados: sinCreados,
  seDeshace: false,
  efectoExterno: false,
};
