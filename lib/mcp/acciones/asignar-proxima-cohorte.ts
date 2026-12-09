import { z } from "zod";
import { puedeVerOperacion } from "@/lib/auth/roles";
import { asignarProximaCohorte } from "@/lib/deals/asignar-proxima-cohorte";
import { estadoParaAccionDeal, huellaDeAccionDeal } from "@/lib/deals/estado-para-accion";
import { nombresDeUsuariosYCohortes } from "@/lib/queries/resolver-filtros";
import { ensayar } from "./ensayo";
import { sinCreados } from "./creados";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";

// Cada deal es una fila de la vista previa: el tope es el de `mover_etapa`, no el de la pantalla.
const argumentos = z.object({
  deal_ids: z.array(z.string().uuid("Deal inválido.")).min(1, "Elige al menos un deal.").max(50, "Máximo 50 por llamada: divídelo en tandas."),
  id_de_la_cohorte: z.string().uuid("Cohorte inválida."),
}).strict();

interface Objetivo extends ObjetivoAccionMcp {
  cohorteDestinoId: string;
}

async function ejecutar(
  db: Parameters<typeof asignarProximaCohorte>[0],
  actor: Parameters<typeof asignarProximaCohorte>[1]["actor"],
  objetivo: Objetivo,
) {
  // Un deal por fila: cada uno se confirma o se rechaza por separado. La función es la misma que
  // usa la pantalla Próxima cohorte (`asignarProximaCohorteAccion`), que valida que el deal
  // espere próxima cohorte y que cohorte y deal sean del mismo programa.
  return asignarProximaCohorte(
    db,
    { dealIds: [objetivo.id], destinoId: objetivo.cohorteDestinoId, actor },
    { origen: "mcp" },
  );
}

export const asignarProximaCohorteMcp: AccionMcp<typeof argumentos> = {
  clave: "asignar_proxima_cohorte",
  titulo: "Asignar estudiantes de Próxima cohorte a una cohorte",
  cuandoUsarla: "Cuando varios deals que ya esperan Próxima cohorte reciben su cohorte destino. Si la cohorte ya está activa, los deals pasan a ella; si es futura, solo se les anota el destino. Todos deben ser del mismo programa que la cohorte.",
  argumentos,
  ejemplo: {
    deal_ids: ["00000000-0000-4000-8000-000000000000"],
    id_de_la_cohorte: "00000000-0000-4000-8000-000000000001",
  },
  puede: (contexto) => puedeVerOperacion(contexto.rol),
  objetivos: (entrada) => entrada.deal_ids.map((id) => ({ id, cohorteDestinoId: entrada.id_de_la_cohorte })),
  async revisar(db, actor, base) {
    const objetivo = base as Objetivo;
    const antes = await estadoParaAccionDeal(db, objetivo.id);
    const nombres = await nombresDeUsuariosYCohortes(
      db,
      [],
      [objetivo.cohorteDestinoId, ...(antes?.cohortId ? [antes.cohortId] : [])],
    );
    const prueba = await ensayar(db, async (tx) => ({
      resultado: await ejecutar(tx, actor, objetivo),
      deal: await estadoParaAccionDeal(tx, objetivo.id),
    }));
    const despues = prueba.ok ? prueba.resultado.deal : null;
    return {
      antes: antes
        ? {
            etapa: antes.etapa,
            pendiente: antes.pendiente,
            cohorte: antes.cohortId ? nombres.cohortes.get(antes.cohortId) ?? null : null,
          }
        : null,
      despues: prueba.ok
        ? {
            etapa: despues?.etapa ?? null,
            pendiente: despues?.pendiente ?? null,
            cohorte_destino: nombres.cohortes.get(objetivo.cohorteDestinoId) ?? null,
            pasa_a_la_cohorte: prueba.resultado.resultado.movidos > 0,
          }
        : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
    };
  },
  huella: (db, objetivo, opciones) => huellaDeAccionDeal(db, objetivo.id, opciones),
  aplicar: (db, actor, objetivo) => ejecutar(db, actor, objetivo as Objetivo),
  creados: sinCreados,
  seDeshace: false,
  efectoExterno: false,
};
