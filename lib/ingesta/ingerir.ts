import { and, eq, inArray, isNotNull, isNull, max, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/tipos";
import { changeLog, leadContactos, leads, sources, submissions } from "@/lib/db/schema";
import { ARBOL_VACIO, emparejar } from "@/lib/atribucion/emparejar";
import { miembrosActivos, traidoPorDeEnvios } from "@/lib/atribucion/captacion-del-closer";
import { utmsDelEnvio } from "@/lib/atribucion/utm-del-envio";
import { ErrorDeApp } from "@/lib/errors";
import type { Calificacion } from "./calificacion";
import { construirEnvio, traeElContacto, type EntradaEnvio, type Envio } from "./envio";
import { envioMasReciente, type EnvioCandidato } from "./envio-de-origen";
import { aplicarReglaDeDeal, hechosDeEntradaDelEnvio, type AccionDeDeal, type ResultadoCita } from "./regla-de-deals";
import type { CitaACancelar } from "@/lib/calendly/una-cita-activa";
import { reconciliarCalendly } from "@/lib/calendly/reconciliar";
import {
  resolverIdentidad,
  type ContactoConocido,
  type DuenoDeFormulario,
  type LeadRef,
  type PosibleDuplicado,
} from "./identidad";
import { ascenderContactosCorregidos } from "./contacto-corregido";

/**
 * La escritura de la ingesta (tickets 048, 049 y 050): lo que entra por la puerta
 * (`construirEnvio`) y se decide en memoria (`resolverIdentidad`) aqui se guarda.
 * Es el UNICO lugar que escribe `submissions` y `lead_contactos`, y el unico que crea
 * leads desde un formulario. El webhook de Typeform y el traslado desde la hoja llaman
 * a esta misma funcion; si cada uno escribiera por su lado, habria dos reglas de
 * identidad y divergirian sin un error (ADR 0024).
 *
 * Todo corre en UNA transaccion: o entra el lote entero con sus leads y contactos, o
 * no entra nada. Un envio escrito sin su lead, o un lead sin su contacto, no se
 * nota en ninguna pantalla y rompe la identidad del siguiente envio.
 *
 * **Es idempotente.** La llave del envio es `(fuente, token, es_parcial)`: un
 * reintento del webhook, o la misma fila leida otra vez de la hoja, actualiza el
 * envio en vez de duplicarlo. Y el resumen del lead (fechas, aplicaciones, UTM,
 * telefono) se RECALCULA desde sus envios guardados, no se incrementa: correr dos
 * veces da lo mismo, y cuando llega la completa de una parcial el lead se corrige
 * solo (ADR 0036 punto 4: "el CRM recalcula cuando llega la hermana").
 *
 * Cada envio guarda lo que le puso el FORMULARIO tal como llego (su variable `estado`, su
 * `lead_quality`, su `lead_value`): el CRM no califica ni deduce. Desde el ADR 0069 la
 * variable `estado` ya no enruta nada; el formulario que deja de mandar su calidad lo
 * marca la salud de la fuente ("sin calidad", `lib/queries/salud-fuentes.ts`).
 *
 * Fuera de alcance, a proposito: el deal (ticket 052, espera al motor de etapas).
 */

/** Filas por viaje a la base (AGENTS.md: fila por fila no cabe en una funcion de Vercel). */
const TAMANO_DE_LOTE = 200;

export interface ResultadoIngesta {
  recibidas: number;
  /** Entradas que no llegaron a ser un envio (hoy: sin token). */
  rechazadas: { posicion: number | null; motivo: "sin_token" }[];
  /** Envios escritos, nuevos o actualizados. */
  envios: number;
  /** Envios guardados sin lead: sin correo y sin un telefono conocido. */
  enviosSinLead: number;
  leadsNuevos: number;
  leadsActualizados: number;
  contactosNuevos: number;
  /** Para el gerente (etapa 6): uniones por telefono y telefonos de otro lead. */
  posiblesDuplicados: PosibleDuplicado[];
  cambiosRegistrados: number;
  /**
   * Lo que la regla de deals (ticket 052) hizo con cada lead tocado. Vacio cuando no se
   * pidio (`aplicarReglaDeDeals` en false: el traslado desde Sheets). Incluye los
   * re-envios de un deal avanzado, que NO mueven nada pero el owner tiene que ver, y la
   * `nota` de una cita de Calendly que no estaba vigente.
   */
  reglaDeDeals: { leadId: string; accion: AccionDeDeal; dealAbiertoId?: string; rechazo?: string; nota?: string }[];
  citasACancelar: CitaACancelar[];
}

export interface OpcionesIngesta {
  /**
   * Si aplicar la regla de creacion y movimiento de deals (ticket 052) a cada lead
   * tocado. **Default `false`.** Lo pide el webhook (ticket 106); el traslado desde
   * Sheets NO, porque los leads viejos entran por el 080 con su estado de gestion, no
   * como ~2.400 deals iguales en Pendiente Setteo (decision de Mani del 24-sep).
   */
  aplicarReglaDeDeals?: boolean;
  /**
   * La cita de Calendly ya resuelta para cada lead con calificación `con_calendly`,
   * indexada por su correo NORMALIZADO (`leads.email_normalizado`). La resuelve el
   * llamador FUERA de esta transacción (una llamada HTTP dentro retiene una conexión
   * del pooler): el webhook la arma con `resolverCitaDeEnvio`. La regla solo la usa
   * cuando `aplicarReglaDeDeals` es true; un lead `con_calendly` sin entrada aquí se
   * trata como cita no encontrada (no va a Agendado sin fecha real).
   */
  citasPorCorreo?: Map<string, ResultadoCita>;
}

/** Un envio se identifica por fuente, token y parcialidad (`submissions_fuente_token_idx`). */
/** Cuantas preguntas trae un envio: un parcial avanza pregunta a pregunta (ticket 117). */
function cuantasRespuestas(e: Envio): number {
  return Object.keys(e.respuestas ?? {}).length;
}

function llaveDeEnvio(e: { sourceId: string; token: string; esParcial: boolean }): string {
  return `${e.sourceId}\u0000${e.token}\u0000${e.esParcial ? "p" : "c"}`;
}

/** El formulario de un envio: la parcial y la completa comparten el token. */
function llaveDeFormulario(e: { sourceId: string; token: string }): string {
  return `${e.sourceId}\u0000${e.token}`;
}

function llaveDeLead(lead: LeadRef): string {
  return lead.tipo === "existente" ? lead.leadId : `nuevo:${lead.correo}`;
}

function enLotes<T>(filas: T[]): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < filas.length; i += TAMANO_DE_LOTE) lotes.push(filas.slice(i, i + TAMANO_DE_LOTE));
  return lotes;
}

export async function ingerirEntradas(
  db: Db,
  programId: string,
  entradas: EntradaEnvio[],
  opciones: OpcionesIngesta = {},
): Promise<ResultadoIngesta> {
  const resultado: ResultadoIngesta = {
    recibidas: entradas.length,
    rechazadas: [],
    envios: 0,
    enviosSinLead: 0,
    leadsNuevos: 0,
    leadsActualizados: 0,
    contactosNuevos: 0,
    posiblesDuplicados: [],
    cambiosRegistrados: 0,
    reglaDeDeals: [],
    citasACancelar: [],
  };
  if (entradas.length === 0) return resultado;

  // El programa es una FRONTERA (ADR 0043): un envio de una fuente de otro programa no
  // se escribe aqui, ni aunque el llamador se equivoque. El programa sale de la fuente
  // registrada, nunca de un campo del formulario (T1).
  const idsDeFuente = [...new Set(entradas.map((e) => e.sourceId))];
  const propias = await db
    .select({ id: sources.id, nombre: sources.nombre })
    .from(sources)
    .where(and(eq(sources.programId, programId), inArray(sources.id, idsDeFuente)));
  if (propias.length !== idsDeFuente.length) {
    throw new ErrorDeApp("Hay envios de una fuente que no pertenece a este programa.", 422);
  }

  // 1. Construir. Dos versiones del mismo envio (una parcial que Typeform reescribio)
  // se funden: gana la de mayor posicion en la hoja, y entre las que no vienen de una
  // hoja, la que llego despues. Son versiones, no dos hechos.
  const porLlave = new Map<string, Envio>();
  const enOrden = entradas
    .map((e, i) => ({ e, i }))
    .sort((a, b) => {
      if (a.e.posicion === b.e.posicion) return a.i - b.i;
      if (a.e.posicion === null) return 1;
      if (b.e.posicion === null) return -1;
      return a.e.posicion - b.e.posicion;
    });
  for (const { e } of enOrden) {
    const r = construirEnvio(e);
    if (!r.ok) {
      resultado.rechazadas.push({ posicion: r.posicion, motivo: r.motivo });
      continue;
    }
    // Dos versiones de un PARCIAL en el mismo lote: la de menos respuestas es la vieja y
    // no pisa a la otra. Misma regla que el `setWhere` del paso 5, que cuida las que
    // llegan en entregas separadas (ticket 117).
    const previa = porLlave.get(llaveDeEnvio(r.envio));
    if (previa && r.envio.esParcial && cuantasRespuestas(r.envio) < cuantasRespuestas(previa)) continue;
    porLlave.set(llaveDeEnvio(r.envio), r.envio);
  }
  const envios = [...porLlave.values()];
  if (envios.length === 0) return resultado;

  // 1b. El Estado de cada envio es el que trae del formulario (ya traducido en
  // `construirEnvio`), y se guarda sin decidir nada con el (ADR 0069). El puntaje
  // (ticket 070, decision del 29-sep) tambien lo TRAE el formulario, no lo calcula el
  // CRM (decision A8): es el `e.puntaje` que el adaptador leyo de la variable de score, o
  // null si la fuente no la nombra o el valor no era numero.
  type Nota = { calificacion: Calificacion | null; puntaje: number | null };
  const notaDe = new Map<string, Nota>();
  for (const e of envios) {
    notaDe.set(llaveDeEnvio(e), { calificacion: e.estado, puntaje: e.puntaje });
  }

  const leadsTocados = new Set<string>();
  const escrito = await (db as { transaction: <T>(fn: (tx: Db) => Promise<T>) => Promise<T> }).transaction(
    async (tx) => {
      // 2. Lo que el programa ya sabe de estas personas.
      await bloquearFormularios(tx, envios);
      const guardados = await enviosDeLosFormularios(tx, envios);
      const conocidos = await contactosConocidos(tx, programId, envios, guardados.map((g) => g.leadId));

      // 3. Decidir de quien es cada envio. La llave del envio va en `token` porque la
      // parcial y la completa comparten el token de Typeform.
      const identidad = resolverIdentidad(
        envios.map((e) => ({
          token: llaveDeEnvio(e),
          posicion: e.posicionEnHoja,
          correo: e.identidad.correo,
          telefono: e.identidad.telefono,
          formulario: llaveDeFormulario(e),
        })),
        conocidos,
        duenosDeFormulario(guardados, conocidos),
      );
      resultado.posiblesDuplicados = identidad.posiblesDuplicados;

      // 4. Los leads nuevos. Lo que el INSERT devuelve es lo que creo; si otro webhook
      // creo el mismo correo un instante antes, el conflicto se salta y ese lead se lee
      // y se reusa, en vez de fallar o de crear un segundo.
      const idDeLead = new Map<string, string>();
      const creados = new Set<string>();
      const correosNuevos = [
        ...new Set(
          identidad.asignaciones.flatMap((a) => (a.lead?.tipo === "nuevo" ? [a.lead.correo] : [])),
        ),
      ];
      // La fecha con la que nace cada lead nuevo (ADR 0121): la misma `primeraAplicacion` del resumen,
      // sobre los envios de este lote que le tocan. Sin ella la base (CHECK de M2) rechazaria el insert.
      const envioPorLlave = new Map(envios.map((e) => [llaveDeEnvio(e), e]));
      const recibidoEn = new Date();
      const enviosDeCorreoNuevo = new Map<string, { fechaEnvio: Date | null; createdAt: Date }[]>();
      for (const a of identidad.asignaciones) {
        const envio = envioPorLlave.get(a.token);
        if (a.lead?.tipo !== "nuevo" || !envio) continue;
        const previos = enviosDeCorreoNuevo.get(a.lead.correo) ?? [];
        previos.push({ fechaEnvio: envio.fechaEnvio, createdAt: recibidoEn });
        enviosDeCorreoNuevo.set(a.lead.correo, previos);
      }
      for (const lote of enLotes(correosNuevos)) {
        const insertados = await tx
          .insert(leads)
          .values(lote.map((correo) => ({
            programId,
            emailNormalizado: correo,
            entrada: "formulario" as const,
            fechaPrimeraAplicacion: primeraAplicacion(enviosDeCorreoNuevo.get(correo) ?? []),
          })))
          .onConflictDoNothing()
          .returning();
        for (const f of insertados) {
          idDeLead.set(`nuevo:${f.emailNormalizado}`, f.id);
          creados.add(f.id);
        }
        const faltan = lote.filter((c) => !idDeLead.has(`nuevo:${c}`));
        if (faltan.length > 0) {
          const ganados = await tx
            .select()
            .from(leads)
            .where(and(eq(leads.programId, programId), inArray(leads.emailNormalizado, faltan)));
          for (const f of ganados) idDeLead.set(`nuevo:${f.emailNormalizado}`, f.id);
        }
      }
      const resolverLead = (lead: LeadRef | null): string | null =>
        lead === null ? null : lead.tipo === "existente" ? lead.leadId : (idDeLead.get(llaveDeLead(lead)) ?? null);

      // 5. Los envios. En un reintento se actualiza el contenido, pero el lead de un
      // envio que ya tenia uno NO se reasigna: separar o unir es una decision del
      // gerente (ADR 0035), y una relectura de la hoja no la deshace.
      const leadDeEnvio = new Map(identidad.asignaciones.map((a) => [a.token, resolverLead(a.lead)]));
      const idDeEnvio = new Map<string, string>();
      const escritos: (typeof submissions.$inferSelect)[] = [];
      // Los envios de ESTE lote por lead: el que dispara la regla de deals es el mas
      // reciente de ellos, y es el origen del deal que abra (ADR 0060).
      const enviosDelLote = new Map<
        string,
        (EnvioCandidato & { calificacion: string | null; esParcial: boolean; leadQuality: string | null })[]
      >();
      for (const lote of enLotes(envios)) {
        const filas = await tx
          .insert(submissions)
          .values(
            lote.map((e) => ({
              leadId: leadDeEnvio.get(llaveDeEnvio(e)) ?? null,
              sourceId: e.sourceId,
              token: e.token,
              esParcial: e.esParcial,
              fechaEnvio: e.fechaEnvio,
              nombre: e.nombre,
              utmSource: e.utmSource,
              utmMedium: e.utmMedium,
              utmCampaign: e.utmCampaign,
              utmId: e.utmId,
              utmContent: e.utmContent,
              utmTerm: e.utmTerm,
              respuestas: e.respuestas,
              puntaje: e.puntaje,
              leadQuality: e.leadQuality,
              leadValue: e.leadValue,
              ...notaDe.get(llaveDeEnvio(e)),
            })),
          )
          .onConflictDoUpdate({
            target: [submissions.sourceId, submissions.token, submissions.esParcial],
            set: {
              leadId: sql`coalesce("submissions"."lead_id", excluded."lead_id")`,
              fechaEnvio: sql`excluded."fecha_envio"`,
              nombre: sql`excluded."nombre"`,
              utmSource: sql`excluded."utm_source"`,
              utmMedium: sql`excluded."utm_medium"`,
              utmCampaign: sql`excluded."utm_campaign"`,
              utmId: sql`excluded."utm_id"`,
              utmContent: sql`excluded."utm_content"`,
              utmTerm: sql`excluded."utm_term"`,
              respuestas: sql`excluded."respuestas"`,
              calificacion: sql`excluded."calificacion"`,
              puntaje: sql`excluded."puntaje"`,
              leadQuality: sql`excluded."lead_quality"`,
              leadValue: sql`excluded."lead_value"`,
            },
            // 🩸 Los dos puntos de envio parcial (el del WhatsApp y el previo al Calendly,
            // ADR 0061 punto 6) comparten token y parcialidad: son VERSIONES de la misma fila.
            // Si el del WhatsApp llega tarde o reintentado, pisaba al previo al Calendly y el
            // envio perdia `con_calendly_sin_agenda` sin un solo error. Un parcial avanza
            // pregunta a pregunta, asi que la version con menos respuestas es la vieja y no
            // pisa a la que tiene mas. Una completa si pisa siempre (reintento o reproceso).
            setWhere: sql`NOT "submissions"."es_parcial" OR (select count(*) from jsonb_object_keys(coalesce(excluded."respuestas", '{}'::jsonb))) >= (select count(*) from jsonb_object_keys(coalesce("submissions"."respuestas", '{}'::jsonb)))`,
          })
          .returning();
        for (const f of filas) {
          escritos.push(f);
          idDeEnvio.set(llaveDeEnvio(f), f.id);
          if (f.leadId === null) resultado.enviosSinLead++;
          else enviosDelLote.set(f.leadId, [...(enviosDelLote.get(f.leadId) ?? []), f]);
        }
      }
      resultado.envios = envios.length;

      // 6. Los contactos, cada uno con el envio del que llego.
      const contactos = identidad.contactosNuevos.flatMap((c) => {
        const leadId = resolverLead(c.lead);
        return leadId === null
          ? []
          : [
              {
                leadId,
                programId,
                tipo: c.tipo,
                valor: c.valor,
                submissionId: idDeEnvio.get(c.token) ?? null,
                esPrincipal: c.esPrincipal,
                confirmado: c.confirmado,
              },
            ];
      });
      for (const lote of enLotes(contactos)) {
        const filas = await tx
          .insert(leadContactos)
          .values(lote)
          .onConflictDoNothing()
          .returning();
        resultado.contactosNuevos += filas.length;
      }

      // 6b. Si la persona corrigio su correo o su telefono en el mismo formulario, el ultimo es el principal.
      const contactosAscendidos = await ascenderContactosCorregidos(
        tx,
        escritos.flatMap((f) => {
          const identidadDelEnvio = envioPorLlave.get(llaveDeEnvio(f))?.identidad;
          return f.leadId && identidadDelEnvio ? [{ ...f, leadId: f.leadId, ...identidadDelEnvio }] : [];
        }),
      );

      // 7. El resumen de cada lead tocado, recalculado desde TODOS sus envios.
      // `enviosDelLote` suma al que conserva su envio aunque el correo nuevo ya sea de otro lead.
      const tocados = [
        ...new Set([
          ...identidad.asignaciones.map((a) => resolverLead(a.lead)).filter((id): id is string => id !== null),
          ...enviosDelLote.keys(),
        ]),
      ];
      for (const leadId of tocados) leadsTocados.add(leadId);
      // El correo con el que llegó cada envío de este lote: decide si reemplaza un nombre corregido a mano y cuál cita es suya.
      const correoDeEnvio = new Map(escritos.map((f) => [f.id, envioPorLlave.get(llaveDeEnvio(f))?.identidad.correo ?? null]));
      const { actualizados, cambios } = await recalcularResumen(tx, tocados, creados, null, correoDeEnvio);
      resultado.leadsNuevos = creados.size;
      resultado.leadsActualizados = actualizados;
      resultado.cambiosRegistrados = cambios + contactosAscendidos + (await escribirTraidoPor(tx, programId, escritos, creados));

      // 8. La regla de deals (ticket 052), SOLO si el llamador la pidio. Corre DENTRO
      // de esta misma transaccion, despues del resumen. Decide con los hechos del ENVIO que
      // la disparo (el mas reciente del lote para ese lead: si agendo, su calidad y si es
      // parcial, ADR 0069), no con el resumen del lead (ticket 117): es ese envio el que
      // dice donde entra el deal. Y al ir en la misma
      // transaccion, un deal que el motor rechace deshace tambien la escritura del envio:
      // no queda un lead ingerido con un deal a medias.
      if (opciones.aplicarReglaDeDeals && tocados.length > 0) {
        const leadsTocados = await tx
          .select({
            id: leads.id,
            programId: leads.programId,
            emailNormalizado: leads.emailNormalizado,
          })
          .from(leads)
          .where(inArray(leads.id, tocados));
        // El sobre anota el primero: va delante el lead que tiene el envio.
        leadsTocados.sort((a, b) => Number(enviosDelLote.has(b.id)) - Number(enviosDelLote.has(a.id)));
        for (const lead of leadsTocados) {
          const delLote = enviosDelLote.get(lead.id) ?? [];
          const origen = envioMasReciente(delLote);
          const envio = delLote.find((e) => e.id === origen);
          // Sin envio escrito en este lote (un parcial viejo que llego tarde y no piso al
          // nuevo) no hay hecho nuevo: inventarle "completo sin calidad" subia el deal de
          // Potencial a Registrado (16-oct).
          if (!envio) {
            resultado.reglaDeDeals.push({ leadId: lead.id, accion: { tipo: "nada", motivo: "ningun envio nuevo en el lote" } });
            continue;
          }
          // La cita se resolvió con el correo del FORMULARIO, que puede ser un contacto no principal de la persona (su
          // correo viejo tras corregirla, ticket 546): se busca primero por ese y después por el principal.
          const correoDelEnvio = correoDeEnvio.get(envio.id);
          const cita = (correoDelEnvio ? opciones.citasPorCorreo?.get(correoDelEnvio) : undefined)
            ?? opciones.citasPorCorreo?.get(lead.emailNormalizado);
          const hechos = hechosDeEntradaDelEnvio({
            esParcial: envio.esParcial,
            calificacion: envio.calificacion,
            leadQuality: envio.leadQuality,
          });
          const r = await aplicarReglaDeDeal(tx, { ...lead, hechos }, cita, origen, envio.esParcial ? null : envio.fechaEnvio);
          resultado.reglaDeDeals.push({
            leadId: r.leadId,
            accion: r.accion,
            dealAbiertoId: r.dealAbiertoId,
            rechazo: r.rechazo,
            nota: r.nota,
          });
          resultado.citasACancelar.push(...r.citasACancelar);
        }
      }

      return resultado;
    },
  );
  if (leadsTocados.size > 0) {
    // La transaccion ya confirmo: un fallo del barrido no puede volver fallida la ingesta (el cron lo reintenta).
    try {
      await reconciliarCalendly(db, programId, { leadIds: [...leadsTocados] });
    } catch (e) {
      console.error(`[ingesta] el barrido de reconciliacion de Calendly fallo (programa ${programId})`, e);
    }
  }
  return escrito;
}

/**
 * Quien trajo a cada lead (ticket 086, ADR 0044 punto 2): el codigo del closer en el
 * enlace de captacion, resuelto contra los miembros activos del programa. **El primero
 * gana**: solo se escribe donde el lead no tenia a nadie (`IS NULL` en el UPDATE, asi que
 * ni un reintento ni otro webhook en paralelo lo reescriben). Un lead que YA existia deja
 * su fila en `change_log`; uno recien creado no, igual que su resumen: su creacion es el
 * envio, que queda guardado con el codigo. Devuelve cuantos cambios registro.
 */
async function escribirTraidoPor(
  tx: Db,
  programId: string,
  escritos: (typeof submissions.$inferSelect)[],
  creados: Set<string>,
): Promise<number> {
  const conLead = escritos.filter((f) => f.leadId !== null);
  if (conLead.length === 0) return 0;
  const candidatos = await miembrosActivos(tx, programId);
  const traidos = traidoPorDeEnvios(
    conLead.map((f) => ({
      leadId: f.leadId,
      fechaEnvio: f.fechaEnvio,
      traza: emparejar(utmsDelEnvio(f), ARBOL_VACIO),
    })),
    candidatos,
  );
  let cambios = 0;
  for (const [leadId, userId] of traidos) {
    const [lead] = await tx
      .update(leads)
      .set({ traidoPorUserId: userId })
      .where(and(eq(leads.id, leadId), eq(leads.programId, programId), isNull(leads.traidoPorUserId)))
      .returning();
    if (!lead || creados.has(lead.id)) continue;
    await tx.insert(changeLog).values({
      tabla: "leads",
      registroId: lead.id,
      etiqueta: lead.nombre ?? lead.emailNormalizado,
      campo: "traidoPorUserId",
      valorAnterior: null,
      valorNuevo: userId,
      origen: "sync",
    });
    cambios++;
  }
  return cambios;
}

/**
 * Dos versiones del mismo formulario que llegan a la vez se procesan una tras otra: sin esto cada una decide sin ver a
 * la otra y quedan dos leads, o dos correos principales. Solo el webhook; una hoja se lee en un solo proceso.
 */
async function bloquearFormularios(tx: Db, envios: Envio[]): Promise<void> {
  const llaves = [...new Set(envios.filter((e) => e.posicionEnHoja === null).map(llaveDeFormulario))].sort();
  for (const llave of llaves) await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${llave.replace("\u0000", ":")}, 0))`);
}

type EnvioDelFormulario = Pick<typeof submissions.$inferSelect, "sourceId" | "token" | "esParcial" | "respuestas"> & { leadId: string };

/** Los envios ya guardados, y con lead, de los formularios de este lote. */
async function enviosDeLosFormularios(tx: Db, envios: Envio[]): Promise<EnvioDelFormulario[]> {
  const guardados: EnvioDelFormulario[] = [];
  for (const lote of enLotes(envios)) {
    const filas = await tx
      .select({
        sourceId: submissions.sourceId,
        token: submissions.token,
        esParcial: submissions.esParcial,
        respuestas: submissions.respuestas,
        leadId: submissions.leadId,
      })
      .from(submissions)
      .where(
        and(
          inArray(submissions.sourceId, [...new Set(lote.map((e) => e.sourceId))]),
          inArray(submissions.token, [...new Set(lote.map((e) => e.token))]),
          isNotNull(submissions.leadId),
        ),
      );
    guardados.push(...filas.flatMap((f) => (f.leadId ? [{ ...f, leadId: f.leadId }] : [])));
  }
  return guardados;
}

/**
 * De quien es cada formulario, por la llave del envio y por la del formulario. Solo cuenta como confirmado si lo que se
 * guardo trae un correo confirmado de ese lead: el que entro por el telefono de otra persona sigue marcado.
 */
function duenosDeFormulario(guardados: EnvioDelFormulario[], conocidos: ContactoConocido[]): Map<string, DuenoDeFormulario> {
  const correos = new Map<string, string[]>();
  for (const c of conocidos) {
    if (c.tipo === "correo" && c.confirmado) correos.set(c.leadId, [...(correos.get(c.leadId) ?? []), c.valor]);
  }
  const duenos = new Map<string, DuenoDeFormulario>();
  for (const g of guardados) {
    const confirmado = (correos.get(g.leadId) ?? []).some((correo) => traeElContacto(g.respuestas, "correo", correo));
    duenos.set(llaveDeEnvio(g), { leadId: g.leadId, confirmado });
    duenos.set(llaveDeFormulario(g), { leadId: g.leadId, confirmado });
  }
  return duenos;
}

/**
 * Los contactos que el programa ya tiene para las personas de este lote, y TODOS los
 * contactos de esos leads (no solo los que casan): sin eso, un telefono nuevo de un
 * lead que ya tiene uno entraria como segundo principal.
 *
 * El correo de `leads.email_normalizado` entra tambien como conocido: es la llave
 * unica del lead, y un lead cuyo contacto faltara pareceria nuevo y chocaria con ella.
 */
async function contactosConocidos(tx: Db, programId: string, envios: Envio[], duenosDeFormulario: string[]): Promise<ContactoConocido[]> {
  const correos = [...new Set(envios.flatMap((e) => (e.identidad.correo ? [e.identidad.correo] : [])))];
  const telefonos = [...new Set(envios.flatMap((e) => (e.identidad.telefono ? [e.identidad.telefono] : [])))];

  const leadIds = new Set<string>(duenosDeFormulario);
  const conocidos: ContactoConocido[] = [];

  for (const lote of enLotes(correos)) {
    const filas = await tx
      .select({ id: leads.id, correo: leads.emailNormalizado })
      .from(leads)
      .where(and(eq(leads.programId, programId), inArray(leads.emailNormalizado, lote)));
    for (const f of filas) {
      leadIds.add(f.id);
      conocidos.push({ leadId: f.id, tipo: "correo", valor: f.correo, confirmado: true });
    }
  }
  for (const [tipo, valores] of [["correo", correos], ["telefono", telefonos]] as const) {
    for (const lote of enLotes(valores)) {
      const filas = await tx
        .select({ leadId: leadContactos.leadId })
        .from(leadContactos)
        .where(
          and(
            eq(leadContactos.programId, programId),
            eq(leadContactos.tipo, tipo),
            inArray(leadContactos.valor, lote),
          ),
        );
      for (const f of filas) leadIds.add(f.leadId);
    }
  }

  for (const lote of enLotes([...leadIds])) {
    const filas = await tx
      .select({
        leadId: leadContactos.leadId,
        tipo: leadContactos.tipo,
        valor: leadContactos.valor,
        confirmado: leadContactos.confirmado,
      })
      .from(leadContactos)
      .where(inArray(leadContactos.leadId, lote));
    conocidos.push(...filas);
  }
  return conocidos;
}

/** Los campos del lead que salen de sus envios. Ninguno se teclea: se recalculan. */
type Resumen = Pick<
  typeof leads.$inferSelect,
  | "nombre"
  | "telefono"
  | "fechaPrimeraAplicacion"
  | "fechaUltimaAplicacion"
  | "numAplicaciones"
  | "calificacion"
  | "puntaje"
  | "leadQuality"
  | "leadValue"
>;

const CAMPOS_DEL_RESUMEN = [
  "nombre",
  "telefono",
  "fechaPrimeraAplicacion",
  "fechaUltimaAplicacion",
  "numAplicaciones",
  "calificacion",
  "puntaje",
  "leadQuality",
  "leadValue",
] as const satisfies readonly (keyof Resumen)[];

type EnvioGuardado = Pick<
  typeof submissions.$inferSelect,
  | "sourceId"
  | "token"
  | "esParcial"
  | "fechaEnvio"
  | "nombre"
  | "calificacion"
  | "puntaje"
> & {
  leadQuality?: string | null;
  leadValue?: string | null;
  /**
   * Cuando el CRM recibio el envio (`submissions.created_at`, estable ante reintentos: el upsert
   * no lo toca). Es el respaldo de `fechaEnvio` para la primera aplicacion del lead (ticket 389, N6).
   */
  createdAt?: Date | null;
};

/**
 * La primera aplicacion del lead: la mas antigua de `fechaEnvio ?? createdAt` de sus envios
 * (ticket 389, ADR 0121, N6). El parcial de Typeform no trae `fecha_envio`, pero el CRM sabe
 * cuando lo recibio: escribir el respaldo aqui, al nacer el lead, evita que cada lectura tenga
 * que parcharlo (`coalesce` suelto) y que dos pantallas cuenten distinto. Una fecha nula nunca
 * le gana a una real; sin envios o sin ninguna fecha queda null.
 */
export function primeraAplicacion(envios: Pick<EnvioGuardado, "fechaEnvio" | "createdAt">[]): Date | null {
  let primera: Date | null = null;
  for (const e of envios) {
    const f = e.fechaEnvio ?? e.createdAt ?? null;
    if (f !== null && (primera === null || f < primera)) primera = f;
  }
  return primera;
}

/**
 * El orden estable de dos envios cuando la fecha no los separa (ticket 389): cuando los recibio
 * el CRM y al final el token. Sin esos dos desempates el orden de la consulta decidia la calificacion
 * del lead, y la misma base daba un resumen distinto segun como la devolviera Postgres.
 */
function porLlegada(a: EnvioGuardado, b: EnvioGuardado): number {
  return (
    (a.createdAt?.getTime() ?? 0) - (b.createdAt?.getTime() ?? 0) ||
    (a.token < b.token ? -1 : a.token > b.token ? 1 : 0)
  );
}

/**
 * El resumen de un lead a partir de sus envios. Las reglas:
 * - las fechas: la mas antigua y la mas reciente, ignorando las nulas (la primera usa
 *   `createdAt` si el envio no trae fecha, ver `primeraAplicacion`). Una parcial trae
 *   el placeholder `1/1/0001`, que el parser ya devuelve nulo, y una fecha nula NUNCA le
 *   gana a una real (🩸 839 de 1.034 personas perdieron su fecha asi);
 * - los UTM NO: el origen es del envio y el deal recuerda el que lo abrio (ADR 0060).
 *   Un resumen "el mas reciente no vacio" por campo mezclaba dos clics en una sola
 *   combinacion que nadie hizo;
 * - las aplicaciones: los TOKENS distintos. La parcial y la completa de un token son una
 *   sola aplicacion, no dos;
 * - el nombre: el del envio COMPLETO mas reciente con nombre no vacio; si ninguno
 *   completo lo trae, el del parcial mas reciente con nombre; si NINGUN envio trae
 *   nombre, se conserva `nombreActual` (un lead creado a mano no pierde su nombre);
 * - la calificacion: la del envio COMPLETO mas reciente que tenga
 *   calificacion. Si solo hay parciales, el de la ultima parcial. Asi, cuando llega la
 *   completa, el lead deja de estar "incompleto" (la herida del script, que decidia una
 *   vez), y quien re-aplico con otra respuesta queda con la nueva;
 * - el puntaje, el leadQuality y el leadValue: los del envio con la MISMA precedencia
 *   (completo fechado mas reciente; si no, completo por posicion; si no, parcial), pero
 *   filtrando por envios que traigan AL MENOS UNO de los tres no nulo. Van por separado
 *   de la calificacion porque un lead con estado vacio (calificacion nula, p. ej. High
 *   que aun no agenda) SI trae valores en el envio, y decidirlos con la calificacion los
 *   perdia (🩸 verificado en produccion: 2 envios con valores y sus leads en NULL). Un
 *   lead sin ningun envio con valores queda con los tres en null, nunca un valor por defecto.
 */
export function resumirEnvios(
  envios: EnvioGuardado[],
  telefonoPrincipal: string | null,
  nombreActual: string | null = null,
): Resumen {
  const conFecha = envios
    .filter((e) => e.fechaEnvio !== null)
    .sort((a, b) => a.fechaEnvio!.getTime() - b.fechaEnvio!.getTime() || porLlegada(a, b));

  const calificados = envios.filter((e) => e.calificacion !== null);
  const completos = conFecha.filter((e) => !e.esParcial && e.calificacion !== null);
  const decide =
    completos.at(-1) ??
    calificados.filter((e) => !e.esParcial).sort(porLlegada).at(-1) ??
    calificados.sort(porLlegada).at(-1) ??
    null;

  // Los valores (puntaje, leadQuality, leadValue) van por separado de la calificacion:
  // un lead con calificacion nula (estado vacio) igual trae valores en su envio, y
  // decidirlos con `decide` los perdia. Misma precedencia que `decide` (completo fechado
  // mas reciente; si no, completo por posicion; si no, parcial mas reciente), pero
  // filtrando por envios con AL MENOS UNO de los tres no nulo.
  const tieneValores = (e: EnvioGuardado) =>
    e.puntaje !== null || (e.leadQuality ?? null) !== null || (e.leadValue ?? null) !== null;
  const conValores = envios.filter(tieneValores);
  const completosConValores = conFecha.filter((e) => !e.esParcial && tieneValores(e));
  const decideValores =
    completosConValores.at(-1) ??
    conValores.filter((e) => !e.esParcial).sort(porLlegada).at(-1) ??
    conValores.sort(porLlegada).at(-1) ??
    null;

  return {
    nombre: nombreDeLosEnvios(envios, nombreActual),
    telefono: telefonoPrincipal,
    calificacion: decide?.calificacion ?? null,
    puntaje: decideValores?.puntaje ?? null,
    leadQuality: decideValores?.leadQuality ?? null,
    leadValue: decideValores?.leadValue ?? null,
    fechaPrimeraAplicacion: primeraAplicacion(envios),
    fechaUltimaAplicacion: conFecha.at(-1)?.fechaEnvio ?? null,
    numAplicaciones: new Set(envios.map((e) => `${e.sourceId}\u0000${e.token}`)).size,
  };
}

/**
 * El nombre sigue el mismo criterio "mas reciente" que las fechas: entre los envios
 * fechados, el ultimo con nombre no vacio (preferiendo un completo sobre un parcial);
 * si ninguno fechado lo trae, un envio sin fecha (parcial) puede aportarlo; y si
 * ningun envio trae nombre, se conserva el actual (un lead creado a mano no
 * pierde su nombre porque llegue un envio anonimo). `nombre` de `EnvioGuardado` ya
 * viene recortado por `construirEnvio` (vacio = null).
 */
function nombreDeLosEnvios(envios: EnvioGuardado[], nombreActual: string | null): string | null {
  const conNombre = envios.filter((e) => e.nombre !== null);
  const fechados = conNombre
    .filter((e) => e.fechaEnvio !== null)
    .sort((a, b) => a.fechaEnvio!.getTime() - b.fechaEnvio!.getTime() || porLlegada(a, b));
  return (
    fechados.filter((e) => !e.esParcial).at(-1)?.nombre ??
    fechados.filter((e) => e.esParcial).at(-1)?.nombre ??
    conNombre.filter((e) => e.fechaEnvio === null).at(-1)?.nombre ??
    nombreActual
  );
}

/**
 * La ultima correccion a mano del nombre de cada lead (`corregirPersona`, ticket 546): una fila de `change_log` del
 * nombre con origen de una persona y con `operacion_id`. El resumen que escribe la ingesta no lleva `operacion_id`,
 * asi que no cuenta. Una consulta por lote de leads.
 */
async function nombresCorregidosAMano(tx: Db, leadIds: string[]): Promise<Map<string, Date>> {
  const filas = await tx
    .select({ leadId: changeLog.registroId, en: max(changeLog.detectadoEn) })
    .from(changeLog)
    .where(and(
      eq(changeLog.tabla, "leads"),
      eq(changeLog.campo, "nombre"),
      inArray(changeLog.registroId, leadIds),
      inArray(changeLog.origen, ["app", "mcp"]),
      isNotNull(changeLog.operacionId),
    ))
    .groupBy(changeLog.registroId);
  return new Map(filas.flatMap((f) => (f.leadId && f.en ? [[f.leadId, f.en] as const] : [])));
}

function comoTexto(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  return v instanceof Date ? v.toISOString() : String(v);
}

/**
 * UN `UPDATE ... FROM (VALUES ...)` por lote en vez de uno por lead: por el pooler cada
 * viaje cuesta y el traslado de ~3.000 leads no cabia (AGENTS.md, "Rendimiento y escala").
 * Los valores van con su cast: un `null` sin tipo en un VALUES no lo infiere Postgres, y un
 * `Date` NUNCA se interpola crudo en una plantilla `sql` (no se depende de la conversión del driver), asi que
 * viajan como ISO. Los nombres de columna van escritos a mano porque aqui no hay ambiguedad
 * que resolver: el UPDATE es de una sola tabla.
 */
async function actualizarResumenes(tx: Db, filas: { id: string; resumen: Resumen }[], ahora: Date): Promise<void> {
  const iso = (d: Date | null) => (d === null ? null : d.toISOString());
  for (const lote of enLotes(filas)) {
    const valores = lote.map(
      ({ id, resumen: r }) =>
        sql`(${id}::uuid, ${r.nombre}::text, ${r.telefono}::text, ${iso(r.fechaPrimeraAplicacion)}::timestamptz, ${iso(r.fechaUltimaAplicacion)}::timestamptz, ${r.numAplicaciones}::integer, ${r.calificacion}::text, ${r.puntaje}::integer, ${r.leadQuality}::text, ${r.leadValue}::text)`,
    );
    await tx.execute(sql`
      update "leads" set
        "nombre" = v.nombre, "telefono" = v.telefono,
        "fecha_primera_aplicacion" = v.fecha_primera, "fecha_ultima_aplicacion" = v.fecha_ultima,
        "num_aplicaciones" = v.num_aplicaciones, "calificacion" = v.calificacion,
        "puntaje" = v.puntaje, "lead_quality" = v.lead_quality, "lead_value" = v.lead_value,
        "updated_at" = ${ahora.toISOString()}::timestamptz
      from (values ${sql.join(valores, sql`, `)})
        as v(id, nombre, telefono, fecha_primera, fecha_ultima, num_aplicaciones, calificacion, puntaje, lead_quality, lead_value)
      where "leads"."id" = v.id
    `);
  }
}

/**
 * Reescribe el resumen de los leads que cambian y deja en `change_log` cada campo
 * tocado de un lead que YA existia. Un lead recien creado no deja bitacora de sus
 * campos: su creacion es el envio mismo, que queda guardado.
 *
 * `actorId`: cuando lo dispara una PERSONA (separar un correo, ticket 072) y no la ingesta,
 * el rastro sale como `app` con su usuario. Sin actor, es la ingesta (`sync`).
 *
 * Un nombre corregido a mano (ticket 546) solo lo reemplaza un envio recibido DESPUES de la correccion con el correo
 * principal de la persona; los envios viejos y los que entran por un contacto no principal (su correo viejo) no lo
 * pisan. `correoDeEnvio` trae el correo de los envios del lote; uno que no esta ahi no lo reemplaza, y como el nombre
 * que ya escribio queda como `nombreActual`, recalcular despues no lo devuelve atras.
 */
export async function recalcularResumen(
  tx: Db,
  leadIds: string[],
  creados: Set<string>,
  actorId: string | null = null,
  correoDeEnvio: ReadonlyMap<string, string | null> = new Map(),
): Promise<{ actualizados: number; cambios: number }> {
  let actualizados = 0;
  let cambios = 0;

  for (const lote of enLotes(leadIds)) {
    const guardados = await tx.select().from(leads).where(inArray(leads.id, lote));
    const envios = await tx
      .select({
        id: submissions.id,
        leadId: submissions.leadId,
        sourceId: submissions.sourceId,
        token: submissions.token,
        fechaEnvio: submissions.fechaEnvio,
        createdAt: submissions.createdAt,
        nombre: submissions.nombre,
        esParcial: submissions.esParcial,
        calificacion: submissions.calificacion,
        puntaje: submissions.puntaje,
        leadQuality: submissions.leadQuality,
        leadValue: submissions.leadValue,
      })
      .from(submissions)
      .where(inArray(submissions.leadId, lote));
    const principales = await tx
      .select({ leadId: leadContactos.leadId, valor: leadContactos.valor })
      .from(leadContactos)
      .where(
        and(
          inArray(leadContactos.leadId, lote),
          eq(leadContactos.tipo, "telefono"),
          eq(leadContactos.esPrincipal, true),
        ),
      );
    const telefonoDe = new Map(principales.map((p) => [p.leadId, p.valor]));
    const corregidos = await nombresCorregidosAMano(tx, lote);

    const ahora = new Date();
    const aEscribir: { id: string; resumen: Resumen }[] = [];
    const bitacora: (typeof changeLog.$inferInsert)[] = [];
    for (const lead of guardados) {
      const delLead = envios.filter((e) => e.leadId === lead.id);
      const resumen = resumirEnvios(delLead, telefonoDe.get(lead.id) ?? lead.telefono, lead.nombre);
      const corregidoEn = corregidos.get(lead.id);
      if (corregidoEn) {
        const posterioresConElPrincipal = delLead.filter((e) => e.createdAt > corregidoEn && correoDeEnvio.get(e.id) === lead.emailNormalizado);
        resumen.nombre = nombreDeLosEnvios(posterioresConElPrincipal, lead.nombre);
      }
      const diffs = CAMPOS_DEL_RESUMEN.filter((c) => comoTexto(lead[c]) !== comoTexto(resumen[c]));
      if (diffs.length === 0) continue;

      aEscribir.push({ id: lead.id, resumen });
      if (creados.has(lead.id)) continue;

      actualizados++;
      for (const campo of diffs) {
        bitacora.push({
          tabla: "leads",
          registroId: lead.id,
          etiqueta: lead.nombre ?? lead.emailNormalizado,
          campo,
          valorAnterior: comoTexto(lead[campo]),
          valorNuevo: comoTexto(resumen[campo]),
          origen: actorId ? ("app" as const) : ("sync" as const),
          userId: actorId,
        });
      }
      cambios += diffs.length;
    }
    await actualizarResumenes(tx, aEscribir, ahora);
    for (const filas of enLotes(bitacora)) await tx.insert(changeLog).values(filas);
  }
  return { actualizados, cambios };
}
