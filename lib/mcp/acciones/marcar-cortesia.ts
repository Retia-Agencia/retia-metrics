import { z } from "zod";
import { esAdministrador } from "@/lib/auth/roles";
import { exigirDealVisible } from "@/lib/deals/alcance";
import { marcarCortesia } from "@/lib/deals/cortesia";
import { estadoParaAccionDeal, huellaDeAccionAbonos } from "@/lib/deals/estado-para-accion";
import { monto } from "@/lib/format";
import { ensayar } from "./ensayo";
import { cambioDeEtapa, unir } from "./resumen";
import { sinCreados } from "./creados";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { EN_LOTE, LLAVE_DEL_DEAL } from "./tipos";

const argumentos = z.object({
  deal_id: z.string().uuid("Deal inválido."),
}).strict();

async function ejecutar(
  db: Parameters<typeof marcarCortesia>[0],
  actor: Parameters<typeof marcarCortesia>[1] & { operaComoCloser: boolean },
  objetivo: ObjetivoAccionMcp,
) {
  await exigirDealVisible(db, actor, objetivo.id);
  await marcarCortesia(db, actor, { dealId: objetivo.id }, { origen: "mcp" });
  return estadoParaAccionDeal(db, objetivo.id);
}

export const marcarCortesiaMcp: AccionMcp<typeof argumentos> = {
  clave: "marcar_cortesia",
  titulo: "Marcar venta como cortesía",
  cuandoUsarla: "Cuando una venta se entrega sin cobro. Deja el deal en Ganado completo con valor vendido en cero; solo vale para un deal sin abonos en Contactado, Calificado, Atendido o Compromiso Verbal. Es de quien administra.",
  argumentos,
  ejemplo: { deal_id: "00000000-0000-4000-8000-000000000000" },
  puede: (contexto) => esAdministrador(contexto.rol),
  objetivos: (entrada) => [{ id: entrada.deal_id }],
  async revisar(db, actor, objetivo) {
    const antes = await estadoParaAccionDeal(db, objetivo.id);
    const prueba = await ensayar(db, (tx) => ejecutar(tx, actor, objetivo));
    return {
      antes: antes ? { etapa: antes.etapa, pendiente: antes.pendiente } : null,
      despues: prueba.ok && prueba.resultado
        ? { etapa: prueba.resultado.etapa, pendiente: prueba.resultado.pendiente }
        : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: unir([`marcar la venta como cortesía (sin cobro, valor vendido ${monto(0, "USD")})`, prueba.ok && antes && cambioDeEtapa(antes.etapa, prueba.resultado?.etapa)]),
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeAccionAbonos(db, objetivo.id, opciones),
  aplicar: (db, actor, objetivo) => ejecutar(db, actor, objetivo),
  creados: sinCreados,
  eventoDeshacer: (nuevos) => nuevos.find((evento) => evento.tabla === "deals" && evento.resumen.some((cambio) => cambio.campo === "cortesia")),
  seDeshace: true,
  llaveDeRepetido: LLAVE_DEL_DEAL,
  lote: EN_LOTE,
  efectoExterno: false,
};
