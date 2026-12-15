import { z } from "zod";
import { esAdministrador } from "@/lib/auth/roles";
import { editarDeal } from "@/lib/deals/editar-deal";
import { estaAgendada } from "@/lib/deals/resultados-de-llamada";
import { estadoParaAccionDeal, huellaDeAccionDeal } from "@/lib/deals/estado-para-accion";
import { historiaDeDeals } from "@/lib/queries/ficha-deal";
import { nombresDeUsuariosYCohortes } from "@/lib/queries/resolver-filtros";
import { duenosPosibles } from "@/lib/deals/duenos";
import { ensayar } from "./ensayo";
import { sinCreados } from "./creados";
import { unir } from "./resumen";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { EN_LOTE, LLAVE_DEL_DEAL } from "./tipos";

const argumentos = z.object({
  deal_id: z.string().uuid("Deal inválido."),
  id_del_usuario: z.string().uuid("Dueño inválido."),
}).strict();

interface Objetivo extends ObjetivoAccionMcp {
  ownerUserId: string;
}

async function ejecutar(
  db: Parameters<typeof editarDeal>[0],
  actor: Parameters<typeof editarDeal>[1],
  objetivo: Objetivo,
) {
  await editarDeal(db, actor, { dealId: objetivo.id, ownerUserId: objetivo.ownerUserId }, { origen: "mcp" });
  return estadoParaAccionDeal(db, objetivo.id);
}

export const reasignarDealMcp: AccionMcp<typeof argumentos> = {
  clave: "reasignar_deal",
  titulo: "Reasignar deal",
  cuandoUsarla: "Cuando un administrador pasa un deal a otro closer del programa, por ejemplo si el dueño falta un día; la cita pendiente pasa con el deal. Un closer no puede ceder su propio deal desde el MCP.",
  argumentos,
  ejemplo: {
    deal_id: "00000000-0000-4000-8000-000000000000",
    id_del_usuario: "00000000-0000-4000-8000-000000000001",
  },
  puede: (contexto) => esAdministrador(contexto.rol),
  objetivos: (entrada) => [{ id: entrada.deal_id, ownerUserId: entrada.id_del_usuario }],
  async revisar(db, actor, base) {
    const objetivo = base as Objetivo;
    const antes = await estadoParaAccionDeal(db, objetivo.id);
    const [nombres, historia] = await Promise.all([
      nombresDeUsuariosYCohortes(
        db,
        [antes?.ownerUserId, objetivo.ownerUserId].filter((id): id is string => id != null),
        [],
      ),
      antes
        ? historiaDeDeals(db, antes.programId, [objetivo.id]).then((porDeal) => porDeal.get(objetivo.id) ?? null)
        : Promise.resolve(null),
    ]);
    const prueba = await ensayar(db, (tx) => ejecutar(tx, actor, objetivo));
    const llamadaPendiente = historia?.llamadas
      .filter((llamada) => llamada.anuladoEn == null && estaAgendada(llamada.resultado))
      .sort((a, b) => (b.fechaAgenda?.getTime() ?? 0) - (a.fechaAgenda?.getTime() ?? 0))[0] ?? null;
    const candidatos = !prueba.ok && antes ? (await duenosPosibles(db, antes.programId)).map((d) => `${d.nombre} (${d.id})`) : [];
    const aviso = unir([
      candidatos.length > 0 && `Quién puede ser dueño en este programa: ${candidatos.join(", ")}. Pásale el id de uno de ellos.`,
      antes?.ownerUserId === objetivo.ownerUserId && "Esa persona ya es la dueña del deal: no cambia nada.",
      llamadaPendiente?.closerNombre && "La cita pendiente pasa también al nuevo dueño. Si el lead reagenda en el Calendly de otro closer, el deal vuelve a ese closer.",
    ], " ");
    const dueno = (id: string | null) => id == null
      ? null
      : { id, nombre: nombres.usuarios.get(id) ?? "Sin nombre" };
    return {
      antes: antes ? { dueno: dueno(antes.ownerUserId), etapa: antes.etapa } : null,
      despues: prueba.ok && prueba.resultado
        ? { dueno: dueno(prueba.resultado.ownerUserId), etapa: prueba.resultado.etapa }
        : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: unir([
          "reasignar el deal",
          `dueño: ${dueno(antes?.ownerUserId ?? null)?.nombre ?? "sin dueño"} → ${nombres.usuarios.get(objetivo.ownerUserId) ?? "una persona que no aparece en el CRM"}`,
        ], ", "),
        llamada_pendiente: llamadaPendiente ? {
          id: llamadaPendiente.id,
          cita_en: llamadaPendiente.fechaAgenda?.toISOString() ?? null,
          closer_actual: llamadaPendiente.closerNombre,
        } : null,
        ...(aviso ? { aviso } : {}),
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeAccionDeal(db, objetivo.id, opciones),
  aplicar: (db, actor, objetivo) => ejecutar(db, actor, objetivo as Objetivo),
  eventoDeshacer: (nuevos) => nuevos.find((evento) =>
    evento.tabla === "deals" && evento.resumen.some((campo) => campo.campo === "ownerUserId")
  ),
  creados: sinCreados,
  seDeshace: true,
  llaveDeRepetido: LLAVE_DEL_DEAL,
  lote: EN_LOTE,
  efectoExterno: false,
};
