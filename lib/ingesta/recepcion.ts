import { z } from "zod";
import type { Db } from "@/lib/db/tipos";
import { guardarSobre, marcarSobreConError, type DuenoDelSobre } from "@/lib/ingesta/caja-negra";
import type { MotivoProcesado } from "@/lib/ingesta/procesar-sobre";
import { registrarEntrega } from "@/lib/queries/entregas-webhook";

/**
 * El molde de todo webhook que entra al CRM (formularios, Calendly, pagos; ADR 0055 y 0058). Una ruta nueva no
 * reescribe el camino: le pasa de donde sale el dueno, como se verifica la firma y que hace con el cuerpo.
 *
 * El camino, en orden:
 *  1. El id de la URL es opaco (nunca un correo) y debe ser un UUID. Si no es UUID, o no resuelve a un dueno
 *     (fuente o programa activo): 404 SIN leer el cuerpo, y la entrega queda huerfana o con el dueno que se alcance a conocer.
 *  2. Sin secreto guardado: 401. Con secreto, el cuerpo se lee con `req.text()`, no `req.json()`: la firma se calcula
 *     sobre los BYTES exactos que llegaron. Si la firma no es valida: 401 y la base no se mueve.
 *     "Ausente" (no vino el header) e "invalida" (vino y no cuadra) son dos problemas distintos y dos motivos.
 *  3. **Caja negra (Mani, 28-sep; migracion 0034):** apenas la firma cuadra se guarda el cuerpo crudo en
 *     `sobres_crudos` con `error: null`. Si despues algo no se puede procesar (o `procesar` lanza) se ACTUALIZA esa
 *     misma fila con el error y se responde 200: el proveedor no reintenta en bucle, el lead o el pago no se pierden y el
 *     payload queda para reprocesar. Guardar el sobre nunca tumba el procesamiento.
 *     **La unica excepcion es 503:** fallo el proceso Y el error no quedo escrito. Sin rastro en la base, el reintento del
 *     proveedor es lo unico que salva el envio; `procesar` es idempotente, asi que repetirlo no duplica.
 *  4. **La salud del CRM (ticket 110):** CADA entrega, aceptada o rechazada (salvo ese 503, que solo va al log), va a `entregas_webhook` con su codigo HTTP y
 *     su motivo. Un rechazo va sin cuerpo (un cuerpo sin firma valida es de cualquiera). Registrar la entrega nunca
 *     cambia la respuesta ni tumba el procesamiento.
 *
 * Una ruta que usa este molde esta en la lista publica de `proxy.ts`: un webhook no tiene sesion, la firma es la
 * autenticacion, y nunca responde con redireccion. Todo lo aceptado responde 200, salvo el 503 del punto 3.
 */

export type Firma = "valida" | "invalida" | "ausente";

/** Una firma booleana a las tres respuestas: sin header es "ausente"; con header que no cuadra, "invalida". */
export function firmaDe(cuadra: boolean, header: string | null): Firma {
  return cuadra ? "valida" : header ? "invalida" : "ausente";
}

/** Los motivos de un 200 con firma buena. Los rechazos los pone el molde. */
export type MotivoDeRecepcion = MotivoProcesado | "evento_de_otro_programa";

export interface ResultadoDeRecepcion {
  motivo: MotivoDeRecepcion;
  /** Si no es `null`, el sobre queda marcado con este error para reprocesar. */
  error: string | null;
  leadId: string | null;
}

/** A quien pertenece el id de la URL. `contexto` es lo que `verificar` y `procesar` reciben de vuelta. */
export type DuenoResuelto<C> =
  | { encontrado: false; programId?: string | null; sourceId?: string | null }
  | {
      encontrado: true;
      programId: string;
      sourceId: string | null;
      dueno: DuenoDelSobre;
      /** `null` si el dueno no tiene secreto guardado: 401. */
      secreto: string | null;
      contexto: C;
    };

export interface OpcionesDeRecepcion<C> {
  db: Db;
  /** El id de la URL, tal cual llego. */
  id: string;
  /** Aviso de un id que no es UUID (el 404 es el mismo). */
  alIdInvalido?: (id: string) => void;
  resolverDueno: (id: string) => Promise<DuenoResuelto<C>>;
  verificar: (cuerpo: string, headers: Headers, secreto: string, contexto: C) => Firma;
  /** Procesa un cuerpo con firma buena. Si lanza, la entrega es `fallo_ingesta` con el mensaje como error. */
  procesar: (cuerpo: string, contexto: C, sobreId: string | null) => Promise<ResultadoDeRecepcion>;
}

export async function recibirWebhook<C>(req: Request, opciones: OpcionesDeRecepcion<C>): Promise<Response> {
  const { db, id } = opciones;
  if (!z.string().uuid().safeParse(id).success) {
    opciones.alIdInvalido?.(id);
    return rechazar(db, null, null, 404, "fuente_no_encontrada");
  }

  const resuelto = await opciones.resolverDueno(id);
  if (!resuelto.encontrado) {
    return rechazar(db, resuelto.programId ?? null, resuelto.sourceId ?? null, 404, "fuente_no_encontrada");
  }
  const { programId, sourceId, dueno, secreto, contexto } = resuelto;
  if (!secreto) return rechazar(db, programId, sourceId, 401, "sin_secreto");

  const cuerpo = await req.text();
  const firma = opciones.verificar(cuerpo, req.headers, secreto, contexto);
  if (firma !== "valida") {
    return rechazar(db, programId, sourceId, 401, firma === "ausente" ? "firma_ausente" : "firma_invalida");
  }

  const sobreId = await guardarSobre(db, dueno, cuerpo);
  let resultado: ResultadoDeRecepcion;
  try {
    resultado = await opciones.procesar(cuerpo, contexto, sobreId);
  } catch (error) {
    resultado = {
      motivo: "fallo_ingesta",
      error: error instanceof Error ? error.message : "Error desconocido.",
      leadId: null,
    };
  }
  if (resultado.error !== null && !(await marcarSobreConError(db, sobreId, dueno, cuerpo, resultado.error))) {
    console.error(`[webhook] envio sin procesar y sin rastro: 503 para que el proveedor reintente (${dueno.canal}, programa ${programId})`);
    return Response.json({ error: "No disponible. Reintenta." }, { status: 503 });
  }
  await registrarEntrega(db, {
    programId,
    sourceId,
    sobreId,
    leadId: resultado.leadId,
    codigoHttp: 200,
    motivo: resultado.motivo,
  });

  // Un sobre con error sigue siendo 200 (el proveedor no reintenta) y dice que quedo guardado para reprocesar.
  if (resultado.motivo === "procesado") return Response.json({ ok: true }, { status: 200 });
  if (resultado.motivo === "evento_de_otro_programa") return Response.json({ ok: true, otroPrograma: true }, { status: 200 });
  return Response.json({ ok: false, guardado: true }, { status: 200 });
}

async function rechazar(
  db: Db,
  programId: string | null,
  sourceId: string | null,
  codigoHttp: 401 | 404,
  motivo: "fuente_no_encontrada" | "sin_secreto" | "firma_ausente" | "firma_invalida",
): Promise<Response> {
  await registrarEntrega(db, { programId, sourceId, sobreId: null, leadId: null, codigoHttp, motivo });
  return Response.json({ error: codigoHttp === 404 ? "No encontrado." : "No autorizado." }, { status: codigoHttp });
}
