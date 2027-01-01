import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { calls, programs, sobresCrudos, sources } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { normalizarEmail } from "./identidad";
import type { MapeoColumnas } from "./mapeo-de-columnas";
import { aplicarAvisoDeFluxi } from "@/lib/fluxi/citas";
import { anotarResultadoDeAviso } from "@/lib/ingesta/caja-negra";
import type { ResultadoDeAviso } from "@/lib/ingesta/recepcion";
import { ingerirEntradas } from "@/lib/ingesta/ingerir";
import { resolverCitaDeEnvio } from "@/lib/calendly/resolver-cita";
import { uuidInvitadoDelLink } from "@/lib/calendly/cita";
import { huellaDeCita } from "@/lib/calendly/colgar-llamada";
import { registrarEntrega } from "@/lib/queries/entregas-webhook";
import { vigente } from "@/lib/queries/vigente";
import type { ResultadoCita } from "@/lib/ingesta/regla-de-deals";
import type { EntradaEnvio } from "@/lib/ingesta/envio";
import { mapeoWebhookDesdeFuente, type MapeoWebhookResuelto } from "@/lib/ingesta/mapeo-webhook";
import { esProveedorRegistrado, PROVEEDORES } from "@/lib/ingesta/proveedores";
import type { ProveedorFormulario } from "@/lib/catalogo/fuentes-webhook";
import { tokenCalendly } from "@/lib/integraciones";
import { cancelarCitasReemplazadas } from "@/lib/calendly/una-cita-activa";

/**
 * El procesamiento de un envio DESPUES de que la firma cuadro (ticket 110). Es lo que
 * antes vivia dentro de la ruta del webhook: adaptar el payload, resolver la cita de
 * Calendly e ingerir. Se saco a su propio modulo para que lo reusen DOS llamadores:
 *
 *  - la ruta del webhook, cuando llega un envio en vivo, y
 *  - la server action de reprocesar (ticket 110), que vuelve a correr el adaptador y la
 *    ingesta sobre un `sobre_crudo` con error ya guardado.
 *
 * Es la mitad "de negocio" de la caja negra (ADR 0058): la firma y la lectura del cuerpo
 * crudo se quedan en la ruta (un reproceso no re-verifica una firma: el cuerpo ya esta
 * en la base porque su firma cuadro una vez). Aqui NO se lee la firma ni se decide 401:
 * eso ya paso.
 *
 * Devuelve un `ResultadoProcesamiento` con lo que hace falta para (1) responder al
 * proveedor y (2) registrar la entrega en `entregas_webhook`: el motivo, el lead que
 * trajo y si hubo fallo. Nunca lanza: un fallo de la ingesta vuelve como
 * `motivo: "fallo_ingesta"`, no como excepcion, porque el proveedor no debe reintentar
 * por algo que el reintento no arregla.
 */

/** El motivo de un procesamiento (los 200 con firma buena). Los rechazos los pone la ruta. */
export type MotivoProcesado = "procesado" | "sin_correo" | "contenido_invalido" | "fallo_ingesta";

export interface ResultadoProcesamiento {
  motivo: MotivoProcesado;
  /** El lead que trajo el envio, si se creo o encontro uno. */
  leadId: string | null;
  /** Si el sobre se marca con error (todo lo que no es `procesado`). */
  error: string | null;
}

/** Los datos de la fuente que necesita el procesamiento (los lee el llamador). */
export interface FuenteParaProcesar {
  id: string;
  programId: string;
  proveedor: ProveedorFormulario;
  tzFechas: string;
  mapeoColumnas: MapeoColumnas | null;
}

/**
 * Resuelve la cita de Calendly de cada envio "Con Calendly" del lote, ANTES de la
 * transaccion de ingesta (una llamada HTTP dentro retiene una conexion del pooler,
 * AGENTS.md). El token del programa se lee con una consulta PROPIA: `listarProgramas`
 * lo oculta a proposito (ADR 0057). El token no se loguea ni sale en el resultado.
 */
async function resolverCitas(
  db: Db,
  programId: string,
  entradas: EntradaEnvio[],
): Promise<Map<string, ResultadoCita>> {
  const citas = new Map<string, ResultadoCita>();
  const conAgenda = entradas.filter((e) => e.linkAgenda);
  if (conAgenda.length === 0) return citas;

  const token = await tokenCalendly(db, programId);

  for (const entrada of conAgenda) {
    const correo = normalizarEmail(
      entrada.campos.correo ? entrada.columnas[entrada.campos.correo] : null,
    );
    if (!correo) continue;
    if (!token) {
      citas.set(correo, { estado: "error", mensaje: "el programa no tiene token de Calendly configurado." });
      continue;
    }
    // La cita pudo entrar antes por el webhook de Calendly con OTRO correo (el invitado
    // escribe uno en el formulario y otro en la agenda): si ya está guardada con su uuid,
    // esa es la cita, sin preguntarle a Calendly por un correo que no la encuentra (9-oct).
    const guardada = await citaYaGuardada(db, programId, entrada.linkAgenda);
    citas.set(correo, guardada ?? await resolverCitaDeEnvio({ token, correo, linkAgenda: entrada.linkAgenda }));
  }
  return citas;
}

/** La cita vigente que el webhook de Calendly ya guardó con el uuid del link, si existe. */
export async function citaYaGuardada(
  db: Db,
  programId: string,
  linkAgenda: string | null | undefined,
): Promise<ResultadoCita | null> {
  const uuidInvitado = linkAgenda ? uuidInvitadoDelLink(linkAgenda) : null;
  if (!uuidInvitado) return null;
  const [fila] = await db
    .select({ inicio: calls.fechaAgenda, correoHost: calls.calendlyHostEmail })
    .from(calls)
    .where(and(
      eq(calls.programId, programId),
      eq(calls.huellaFila, huellaDeCita(uuidInvitado)),
      eq(calls.resultado, "agendada"),
      vigente(calls),
    ));
  if (!fila?.inicio) return null;
  return { estado: "vigente", inicio: fila.inicio, uuidInvitado, correoHost: fila.correoHost };
}

/**
 * Corre el adaptador y la ingesta sobre el cuerpo crudo de un sobre con firma buena.
 * NO lanza: traduce cada final a un motivo. El llamador decide que hacer con el sobre
 * (marcarlo con error o dejarlo procesado) y como registrar la entrega.
 *
 * El programa sale SIEMPRE de la fuente (`fuente.programId`), nunca del payload (T1,
 * frontera de programa, ADR 0043).
 */
export async function procesarSobre(
  db: Db,
  fuente: FuenteParaProcesar,
  cuerpo: string,
): Promise<ResultadoProcesamiento> {
  // Un mapeo sin el correo es CONFIGURACION rota, no un payload malo (ticket 117): el sobre
  // queda con el error y se reprocesa cuando la fuente o el programa lo configuren.
  let mapeo: MapeoWebhookResuelto;
  try {
    mapeo = mapeoWebhookDesdeFuente(fuente.mapeoColumnas, await plantillaDelPrograma(db, fuente.programId), {
      correoPorDefecto: PROVEEDORES[fuente.proveedor].correoPorDefecto,
    });
  } catch (error) {
    return { motivo: "fallo_ingesta", leadId: null, error: mensajeDe(error) };
  }

  let entrada: EntradaEnvio;
  try {
    entrada = PROVEEDORES[fuente.proveedor].adaptar(cuerpo, {
      sourceId: fuente.id,
      zona: fuente.tzFechas,
      mapeo,
    });
  } catch (error) {
    return { motivo: "contenido_invalido", leadId: null, error: mensajeDe(error) };
  }

  try {
    const citasPorCorreo = await resolverCitas(db, fuente.programId, [entrada]);
    const resultado = await ingerirEntradas(db, fuente.programId, [entrada], {
      aplicarReglaDeDeals: true,
      citasPorCorreo,
    });
    await cancelarCitasReemplazadas(db, resultado.citasACancelar);

    // Un envio COMPLETO con firma buena y sin correo entra como envio "sin lead": no es
    // un error de la ingesta, pero no hay lead que crear. Se marca el sobre y se reporta
    // con su motivo. Un PARCIAL sin correo es normal (empezo y se fue): queda procesado.
    if (!entrada.esParcial && resultado.enviosSinLead > 0) {
      return {
        motivo: "sin_correo",
        leadId: null,
        error: "Envio completo sin correo: no hay lead que crear.",
      };
    }

    // El lead que trajo, si lo hubo: es el que la regla de deals toco (trae `leadId`).
    const leadId = resultado.reglaDeDeals[0]?.leadId ?? null;
    return { motivo: "procesado", leadId, error: null };
  } catch (error) {
    return { motivo: "fallo_ingesta", leadId: null, error: mensajeDe(error) };
  }
}

/**
 * La plantilla de lead del programa, para combinar el mapeo. Si el programa no existe
 * queda nula y el mapeo cae a la fuente y al defecto (misma precedencia que la hoja).
 */
async function plantillaDelPrograma(db: Db, programId: string): Promise<MapeoColumnas | null> {
  const [programa] = await db
    .select({ plantillaLead: programs.plantillaLead })
    .from(programs)
    .where(eq(programs.id, programId))
    .limit(1);
  return (programa?.plantillaLead as MapeoColumnas | null) ?? null;
}

function mensajeDe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Reprocesa un sobre con error (ticket 110): vuelve a correr `procesarSobre` sobre el
 * cuerpo ya guardado, marca `reprocesado_en` y ACTUALIZA `error` (nulo si esta vez
 * salio bien) y registra el resultado como una entrega NUEVA. La verificacion de rol la
 * hace el llamador (la server action o la accion del MCP); aqui solo se toca la base.
 *
 * Cada sobre se reprocesa una sola vez, aunque lo pidan dos a la vez: antes de procesar se
 * RECLAMA marcando `reprocesado_en`, y solo uno lo logra. El error sigue a la vista
 * mientras se procesa. Un sobre que no existe, sin error o ya reclamado devuelve `null`: el
 * llamador lo traduce a "nada que hacer".
 *
 * Un aviso de Fluxi que vuelve a fallar si se puede repetir: su causa normal es un programa sin configurar.
 */
export interface Reproceso {
  resultado: ResultadoProcesamiento | ResultadoDeAviso;
  sobreId: string;
}

export async function reprocesarSobre(db: Db, sobreId: string): Promise<Reproceso | null> {
  const [sobre] = await db
    .select({
      id: sobresCrudos.id,
      error: sobresCrudos.error,
      origen: sobresCrudos.origen,
      sourceId: sobresCrudos.sourceId,
    })
    .from(sobresCrudos)
    .where(eq(sobresCrudos.id, sobreId))
    .limit(1);
  if (!sobre || sobre.error === null) return null;
  if (sobre.origen === "fluxi") return reprocesarAviso(db, sobre.id);
  // Un evento de Calendly (0039) no tiene fuente ni pasa por este adaptador: todavia no se
  // reprocesa desde la pantalla. Queda guardado con su error.
  if (sobre.sourceId === null) return null;

  const [fuente] = await db
    .select({
      id: sources.id,
      programId: sources.programId,
      proveedor: sources.proveedor,
      tzFechas: sources.tzFechas,
      mapeoColumnas: sources.mapeoColumnas,
    })
    .from(sources)
    .where(eq(sources.id, sobre.sourceId))
    .limit(1);
  // retirado: el valor legado solo queda en el enum hasta la migración.
  if (!fuente?.proveedor || !esProveedorRegistrado(fuente.proveedor)) return null;

  const reclamadoEn = new Date();
  const reclamado = await reclamarSobre(db, sobre.id, reclamadoEn);
  if (!reclamado) return null;

  let resultado: ResultadoProcesamiento;
  try {
    resultado = await procesarSobre(
      db,
      {
        id: fuente.id,
        programId: fuente.programId,
        proveedor: fuente.proveedor,
        tzFechas: fuente.tzFechas,
        mapeoColumnas: fuente.mapeoColumnas as MapeoColumnas | null,
      },
      reclamado.cuerpo,
    );
  } catch (error) {
    // Sin resultado no hubo reproceso: se suelta el reclamo propio para poder reintentarlo.
    await db
      .update(sobresCrudos)
      .set({ reprocesadoEn: null })
      .where(and(eq(sobresCrudos.id, sobre.id), eq(sobresCrudos.reprocesadoEn, reclamadoEn)));
    throw error;
  }

  await db.update(sobresCrudos).set({ error: resultado.error }).where(eq(sobresCrudos.id, sobre.id));

  // El reproceso es una entrega mas. Es un 200: no viene de la red del proveedor, pero es el
  // codigo con el que se acepta un sobre con firma buena.
  await registrarEntrega(db, {
    programId: fuente.programId,
    sourceId: fuente.id,
    sobreId: sobre.id,
    leadId: resultado.leadId,
    codigoHttp: 200,
    motivo: resultado.motivo,
  });

  return { resultado, sobreId: sobre.id };
}

/** Solo uno lo logra, aunque lo pidan dos a la vez. */
async function reclamarSobre(db: Db, sobreId: string, reclamadoEn: Date) {
  const [reclamado] = await db
    .update(sobresCrudos)
    .set({ reprocesadoEn: reclamadoEn })
    .where(and(eq(sobresCrudos.id, sobreId), isNotNull(sobresCrudos.error), isNull(sobresCrudos.reprocesadoEn)))
    .returning();
  return reclamado;
}

async function reprocesarAviso(db: Db, sobreId: string): Promise<Reproceso | null> {
  const reclamado = await reclamarSobre(db, sobreId, new Date());
  if (!reclamado) return null;
  const resultado = await aplicarAvisoDeFluxi(db, reclamado.cuerpo);
  if (!(await anotarResultadoDeAviso(db, sobreId, resultado.error))) {
    throw new Error("No se pudo guardar el resultado del reproceso.");
  }
  await registrarEntrega(db, { programId: null, sourceId: null, sobreId, leadId: null, codigoHttp: 200, motivo: resultado.motivo });
  return { resultado, sobreId };
}
