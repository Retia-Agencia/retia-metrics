import { z } from "zod";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { fechaHoraEnBogota } from "@/lib/format";
import { idOpacoSchema } from "@/lib/identificadores";
import { reprocesarSobre } from "@/lib/ingesta/procesar-sobre";
import { huellaDeSobre, leerSobreParaAccion } from "@/lib/ingesta/sobre-para-accion";
import { sobreReprocesable } from "@/lib/queries/entregas-webhook";
import { administraCatalogosEnMcp } from "./capacidad";
import { sinCreados } from "./creados";
import type { AccionMcp } from "./tipos";
import { SIN_LOTE_POR_VALOR, llaveDelObjetivo } from "./tipos";

/**
 * Volver a procesar un envío de formulario que falló, como el botón de Salud: la misma función, la misma capacidad
 * (administración global) y los mismos envíos (con error y sin reprocesar).
 *
 * Reprocesar habla con Calendly, y dentro de la transacción de `confirmar_cambio` no hay red: corre en el paso diferido y su
 * resultado reemplaza el aviso. La vista previa tampoco lo ensaya; dice qué puede pasar.
 */

const argumentos = z.object({
  sobre_id: idOpacoSchema.describe("Id del envío guardado que falló: la columna sobre_id de entregas_webhook, o el id de sobres_crudos, por consultar_datos."),
}).strict();

const QUE_PUEDE_PASAR = "Puede crear o actualizar a la persona y su deal y, si el envío trae una cita nueva, cancelar en Calendly la que reemplaza.";
const TOPE_DEL_ERROR = 300;

async function ejecutar(db: Db, id: string): Promise<{ pendiente: boolean; aviso: string }> {
  try {
    const reproceso = await reprocesarSobre(db, id);
    if (!reproceso) return { pendiente: true, aviso: "El envío ya se había reprocesado o ya no tenía error: no se volvió a procesar." };
    const { error } = reproceso.resultado;
    return error === null
      ? { pendiente: false, aviso: "El envío se procesó bien." }
      : { pendiente: true, aviso: `El envío se volvió a intentar y falló otra vez: ${error.slice(0, TOPE_DEL_ERROR)}` };
  } catch (error) {
    console.error("[mcp] no se pudo reprocesar un envío", error);
    return { pendiente: true, aviso: "No se pudo terminar de reprocesar el envío. Revisa en Salud si sigue con error antes de intentarlo de nuevo." };
  }
}

export const reprocesarEnvioMcp: AccionMcp<typeof argumentos, { avisos: string[]; diferido: (db: Db) => ReturnType<typeof ejecutar> }> = {
  clave: "reprocesar_envio",
  titulo: "Reprocesar un envío que falló",
  cuandoUsarla: "Cuando un envío de un formulario llegó pero no se pudo procesar y su causa ya se corrigió (por ejemplo, el mapeo de la fuente). Vuelve a procesar el envío guardado, sin pedírselo otra vez a la persona. Cada envío se reprocesa una sola vez. Un aviso de Fluxi no tiene programa y no se reprocesa aquí: se hace en la app, en Ajustes, Conexión de formularios.",
  argumentos,
  ejemplo: { sobre_id: "00000000-0000-4000-8000-000000000001" },
  puede: administraCatalogosEnMcp,
  objetivoAusente: "No existe ese envío en este programa.",
  objetivos: (entrada) => [{ id: entrada.sobre_id }],
  async ubicar(db, objetivo) {
    const sobre = await leerSobreParaAccion(db, objetivo.id);
    // Un aviso de Fluxi no tiene programa: se reprocesa en Ajustes › Conexión de formularios.
    return sobre?.programId ? { programId: sobre.programId, nombre: sobre.fuente ?? "Envío sin formulario", antes: null } : null;
  },
  async revisar(db, _actor, objetivo) {
    const sobre = await leerSobreParaAccion(db, objetivo.id);
    if (!sobre) throw new ErrorDeApp("No existe ese envío en este programa.", 404);
    const sePuedeAplicar = sobreReprocesable(sobre);
    const razon = sePuedeAplicar ? null
      : sobre.sourceId === null ? "Solo se reprocesan los envíos de un formulario."
        : sobre.error === null ? "Ese envío no tiene error: no hay nada que reprocesar."
          : "Ese envío ya se reprocesó una vez: no se puede otra.";
    const error = sobre.error?.slice(0, TOPE_DEL_ERROR) ?? null;
    return {
      antes: { recibido: fechaHoraEnBogota(sobre.recibidoEn), error },
      despues: null,
      sePuedeAplicar,
      razon,
      ...(sePuedeAplicar ? { aviso: `${QUE_PUEDE_PASAR} No se puede deshacer de una vez.` } : {}),
      detalle: {
        resumen: `reprocesar el envío del ${fechaHoraEnBogota(sobre.recibidoEn)}${sobre.fuente ? ` de la fuente «${sobre.fuente}»` : ""}${error ? `, que falló por: ${error}` : ""}`,
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeSobre(db, objetivo.id, opciones?.bloquear),
  aplicar: async (_db, _actor, { id }) => ({
    avisos: ["El envío quedó reprocesándose. Revisa en Salud cómo terminó."],
    diferido: (db) => ejecutar(db, id),
  }),
  creados: sinCreados,
  seDeshace: false,
  llaveDeRepetido: llaveDelObjetivo("el envío"),
  lote: SIN_LOTE_POR_VALOR,
  efectoExterno: true,
  queHaceAfuera: "Si el envío trae una cita nueva, cancela en Calendly la que reemplaza.",
};
