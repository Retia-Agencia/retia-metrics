import { z } from "zod";
import { ErrorDeApp } from "@/lib/errors";
import { leerNovedadParaAccion, marcarNovedadCalendlyVista } from "@/lib/notificaciones-calendly/notificaciones";
import { trabajaLeadsEnMcp } from "./capacidad";
import { ensayar } from "./ensayo";
import { huellaDeEstado } from "@/lib/db/huella";
import { sinCreados } from "./creados";
import type { AccionMcp } from "./tipos";
import { EN_LOTE, llaveDelObjetivo } from "./tipos";

/**
 * Marcar una novedad de Calendly como vista (ticket 386, tanda O2). En la app son dos server actions sobre la MISMA
 * función de lib: `marcarNovedadCalendlyVistaAccion` solo marca, y `abrirNovedadCalendlyAccion` marca y además
 * navega al deal (`abrirNovedadCalendly`, que marca con `marcarNovedadCalendlyVista` y devuelve la ruta). Navegar es
 * cosa de la pantalla: en el MCP "abrir" es esta acción más `ficha_de_deal` con el `deal_id` que la vista previa
 * devuelve. La fila es siempre de quien actúa (el usuario sale del token, nunca del argumento).
 */

const argumentos = z.object({
  notificacion_id: z.string().uuid("Novedad inválida."),
}).strict();

const MENSAJE_AUSENTE = "No existe esa novedad.";
const MENSAJE_YA_VISTA = "Esa novedad ya estaba vista.";

export const marcarNovedadVistaMcp: AccionMcp<typeof argumentos> = {
  clave: "marcar_novedad_vista",
  titulo: "Marcar novedad de Calendly como vista",
  cuandoUsarla: "Cuando quien trabaja leads ya atendió una novedad de Calendly (cita nueva, reagendada o cancelada de un deal suyo) y debe dejar de aparecer como pendiente. Solo marca las propias; para abrir el deal usa ficha_de_deal con el deal_id de la vista previa.",
  argumentos,
  ejemplo: { notificacion_id: "00000000-0000-4000-8000-000000000000" },
  puede: trabajaLeadsEnMcp,
  objetivoAusente: "No existe esa novedad.",
  objetivos: (entrada) => [{ id: entrada.notificacion_id }],
  async ubicar(db, objetivo, actor) {
    const novedad = await leerNovedadParaAccion(db, objetivo.id);
    // La novedad es de una persona: la de otra responde como inexistente desde el primer paso, sin dar su programa.
    return novedad && novedad.userId === actor.userId ? { programId: novedad.programId, nombre: null, antes: null } : null;
  },
  async revisar(db, actor, objetivo) {
    const novedad = await leerNovedadParaAccion(db, objetivo.id);
    const prueba = await ensayar(db, async (tx) => {
      // `ubicar` ya garantizó que es de quien actúa: solo una propia llega aquí, y de ella sí se puede decir que ya se vio.
      if (novedad?.leidaEn) throw new ErrorDeApp(MENSAJE_YA_VISTA, 409);
      if (!await marcarNovedadCalendlyVista(tx, { notificationId: objetivo.id, userId: actor.userId })) {
        throw new ErrorDeApp(MENSAJE_AUSENTE, 404);
      }
    });
    return {
      // Una novedad ajena responde como inexistente: nada de su contenido sale en la vista previa.
      antes: prueba.ok && novedad ? { tipo: novedad.tipo, vista: novedad.leidaEn !== null } : null,
      despues: prueba.ok ? { vista: true } : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: "marcar la novedad como vista",
        ...(prueba.ok && novedad ? { deal_id: novedad.dealId } : {}),
      },
    };
  },
  async huella(db, objetivo, opciones) {
    const novedad = await leerNovedadParaAccion(db, objetivo.id, opciones);
    return novedad ? huellaDeEstado({ userId: novedad.userId, leidaEn: novedad.leidaEn }) : null;
  },
  async aplicar(db, actor, objetivo) {
    if (!await marcarNovedadCalendlyVista(db, { notificationId: objetivo.id, userId: actor.userId })) {
      throw new ErrorDeApp(MENSAJE_AUSENTE, 404);
    }
  },
  creados: sinCreados,
  seDeshace: false,
  llaveDeRepetido: llaveDelObjetivo("la novedad"),
  lote: EN_LOTE,
  efectoExterno: false,
};
