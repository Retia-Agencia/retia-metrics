import { eq } from "drizzle-orm";
import { programs } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { DuenoResuelto, ResultadoDeRecepcion } from "@/lib/ingesta/recepcion";
import { claveFirmaCalendly } from "@/lib/integraciones";
import { leerEventoDeCalendly } from "./evento-webhook";
import { aplicarEventoDeCalendly } from "./eventos-de-cita";
import { reconciliarCalendly } from "./reconciliar";
import { cancelarCitasReemplazadas } from "./una-cita-activa";

/**
 * El dueno de un webhook de Calendly (ticket 096, A5): el id de la URL es el del PROGRAMA. El programa sale de ahi y
 * nunca del cuerpo (ADR 0043). El secreto es la clave de firma que guarda "Conectar webhook" en Integraciones.
 */
export async function resolverProgramaDeCalendly(db: Db, id: string): Promise<DuenoResuelto<string>> {
  const [programa] = await db.select({ id: programs.id }).from(programs).where(eq(programs.id, id)).limit(1);
  if (!programa) return { encontrado: false };
  return {
    encontrado: true,
    programId: programa.id,
    sourceId: null,
    dueno: { canal: "calendly", programId: programa.id },
    secreto: await claveFirmaCalendly(db, programa.id),
    contexto: programa.id,
  };
}

/**
 * Lo que se hace con un evento de Calendly de firma buena: leerlo y aplicarlo con `aplicarEventoDeCalendly`, idempotente
 * (Calendly reintenta). Un fallo no lanza: vuelve como `fallo_ingesta` para que el sobre guarde el error y se responda 200.
 */
export async function procesarEventoDeCalendly(db: Db, programId: string, cuerpo: string): Promise<ResultadoDeRecepcion> {
  const lectura = leerEventoDeCalendly(cuerpo);
  if (!lectura.ok) return { motivo: "contenido_invalido", error: lectura.error, leadId: null };

  try {
    const efecto = await aplicarEventoDeCalendly(db, programId, lectura.evento);
    if (efecto.tipo === "registrada" || efecto.tipo === "reagendada") {
      await cancelarCitasReemplazadas(db, efecto.citasACancelar);
    }
    if (efecto.tipo !== "otro_programa") {
      // Aparte del evento: si el barrido falla, el evento ya se aplico y no debe marcarse como fallido.
      try {
        await reconciliarCalendly(db, programId, { reparar: false });
      } catch (e) {
        console.error(`[calendly] el barrido de reconciliacion fallo (programa ${programId})`, e);
      }
    }
    if (efecto.tipo === "desconocida") {
      console.warn(`[calendly] evento sobre una cita que el CRM no conoce (programa ${programId})`);
    }
    // Org compartida (ADR 0098): la cita es de otro evento. El sobre queda guardado sin error (no es un fallo: es una
    // cita que no es del programa) y la entrega lo dice.
    if (efecto.tipo === "otro_programa") return { motivo: "evento_de_otro_programa", error: null, leadId: null };
  } catch (e) {
    console.error(`[calendly] no se pudo aplicar el evento (programa ${programId})`, e);
    const mensaje = e instanceof Error ? e.message : "Error desconocido.";
    return { motivo: "fallo_ingesta", error: `No se pudo aplicar el evento: ${mensaje}`, leadId: null };
  }
  return { motivo: "procesado", error: null, leadId: null };
}
