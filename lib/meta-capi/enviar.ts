import { and, asc, desc, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { calls, deals, eventosMeta, leads, sources, submissions } from "@/lib/db/schema";
import { ocurrioSql } from "@/lib/deals/resultados-de-llamada";
import type { Db } from "@/lib/db/tipos";
import { credencialesMetaCapi } from "@/lib/integraciones";
import { columnasUtmDelEnvio, utmsDeLaProyeccion } from "@/lib/atribucion/utm-del-envio";
import { etapaVendida } from "@/lib/queries/metricas-filtros";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { payloadDelEvento } from "./payload";

const HORA = 60 * 60 * 1000;
const LIMITE_META = 7 * 24 * HORA - HORA;
const AISLAR_DESDE = 6 * 24 * HORA;

type Pendiente = Awaited<ReturnType<typeof pendientes>>[number];

async function pendientes(db: Db, ahora: Date) {
  return db.select({
    id: eventosMeta.id,
    programId: eventosMeta.programId,
    dealId: eventosMeta.dealId,
    evento: eventosMeta.evento,
    creadoEn: eventosMeta.createdAt,
    eventTime: eventosMeta.eventTime,
    intentos: eventosMeta.intentos,
    valor: eventosMeta.valor,
    anuladoEn: deals.anuladoEn,
    esVenta: sql<boolean>`${etapaVendida()}`,
    // La asistencia sigue en pie si el deal conserva una llamada que ocurrió: deshacer Agendado → Atendido o corregir el
    // resultado la quita (la misma regla que fecha el evento en `disparo.ts`).
    asistio: sql<boolean>`exists (select 1 from ${calls} where ${calls.dealId} = ${deals.id} and ${ocurrioSql()} and ${vigente(calls)})`,
    submissionOrigenId: deals.submissionOrigenId,
    lead: {
      id: leads.id,
      emailNormalizado: leads.emailNormalizado,
      telefono: leads.telefono,
      nombre: leads.nombre,
    },
  }).from(eventosMeta)
    .innerJoin(deals, eq(deals.id, eventosMeta.dealId))
    .innerJoin(leads, eq(leads.id, deals.leadId))
    .where(and(
      incluyendoAnulados(deals),
      or(
        inArray(eventosMeta.estado, ["pendiente", "fallido"]),
        // ADR 0097 punto 3 decide al enviar: un deal anulado que se recuperó mientras Meta aún acepta el evento sí sale. Una venta
        // o una asistencia deshecha no vuelve por aquí: la reencola `moverEtapa` con la fecha de la entrada nueva.
        and(eq(eventosMeta.estado, "omitido"), eq(eventosMeta.razon, "anulado"), vigente(deals),
          gte(eventosMeta.eventTime, new Date(ahora.getTime() - LIMITE_META))),
      ),
      or(isNull(eventosMeta.proximoIntentoEn), lte(eventosMeta.proximoIntentoEn, ahora)),
    ))
    .orderBy(asc(eventosMeta.eventTime));
}

/**
 * Meta pide el clic MAS RECIENTE. Se mira hasta el momento en que se encolo el evento (no su
 * `event_time`, que ahora puede ser de dias atras) y se toma el primero que si trae identificador.
 * El envio de origen del deal cuenta aunque sea de otra fila de lead, para no perder lo que ya llevaba fbc.
 */
async function fbclidDelEvento(
  db: Db,
  evento: Pendiente,
): Promise<{ fbclid: string; capturadoEn: Date } | null> {
  const delLead = and(eq(submissions.leadId, evento.lead.id), eq(sources.programId, evento.programId));
  const filas = await db.select({ ...columnasUtmDelEnvio, createdAt: submissions.createdAt }).from(submissions)
    .innerJoin(sources, eq(sources.id, submissions.sourceId))
    .where(and(
      evento.submissionOrigenId ? or(delLead, eq(submissions.id, evento.submissionOrigenId)) : delLead,
      lte(submissions.createdAt, evento.creadoEn),
    ))
    .orderBy(desc(submissions.createdAt));
  for (const fila of filas) {
    const fbclid = utmsDeLaProyeccion(fila).fbclid;
    if (fbclid) return { fbclid, capturadoEn: fila.createdAt };
  }
  return null;
}

function lotes<T>(filas: T[], tamano: number): T[][] {
  const resultado: T[][] = [];
  for (let i = 0; i < filas.length; i += tamano) resultado.push(filas.slice(i, i + tamano));
  return resultado;
}

async function mensajeDeMeta(respuesta: Response): Promise<string> {
  const cuerpo: unknown = await respuesta.json().catch(() => null);
  if (cuerpo && typeof cuerpo === "object" && "error" in cuerpo) {
    const error = (cuerpo as { error?: unknown }).error;
    if (error && typeof error === "object" && "message" in error && typeof error.message === "string") {
      return error.message.slice(0, 500);
    }
  }
  return `Meta respondió ${respuesta.status}.`.slice(0, 500);
}

export async function enviarEventosPendientes(db: Db, f: typeof fetch, ahora: Date) {
  const filas = await pendientes(db, ahora);
  const porPrograma = new Map<string, Pendiente[]>();
  let omitidos = 0;
  let vencidos = 0;

  for (const evento of filas) {
    if (evento.anuladoEn) {
      await db.update(eventosMeta).set({ estado: "omitido", razon: "anulado", updatedAt: ahora })
        .where(eq(eventosMeta.id, evento.id));
      omitidos += 1;
    } else if (evento.evento === "purchase" ? !evento.esVenta : !evento.asistio) {
      // Anular el pago devolvió el deal a Atendido o Compromiso verbal, o se deshizo la asistencia: hoy no ocurrió.
      const razon = evento.evento === "purchase" ? "venta_deshecha" : "atendido_deshecho";
      await db.update(eventosMeta).set({ estado: "omitido", razon, updatedAt: ahora })
        .where(eq(eventosMeta.id, evento.id));
      omitidos += 1;
    } else if (ahora.getTime() - evento.eventTime.getTime() > LIMITE_META) {
      await db.update(eventosMeta).set({ estado: "vencido", razon: null, updatedAt: ahora })
        .where(eq(eventosMeta.id, evento.id));
      vencidos += 1;
    } else {
      const grupo = porPrograma.get(evento.programId) ?? [];
      grupo.push(evento);
      porPrograma.set(evento.programId, grupo);
    }
  }

  let enviados = 0;
  let fallidos = 0;
  for (const [programId, eventos] of porPrograma) {
    const credenciales = await credencialesMetaCapi(db, programId);
    if (!credenciales?.encendido) {
      await db.update(eventosMeta).set({ estado: "omitido", razon: "programa_apagado", updatedAt: ahora })
        .where(inArray(eventosMeta.id, eventos.map((evento) => evento.id)));
      omitidos += eventos.length;
      continue;
    }

    const preparados = await Promise.all(eventos.map(async (evento) => {
      const fbc = await fbclidDelEvento(db, evento);
      return {
        evento,
        fbc,
        payload: payloadDelEvento({
          evento: evento.evento,
          deal: { id: evento.dealId, valorVendidoUsd: evento.valor },
          lead: evento.lead,
          fbc,
          eventTime: evento.eventTime,
        }),
      };
    }));
    // Meta rechaza el lote entero por un solo evento malo: el que ya fallo o esta por vencer va solo.
    const aislar = ({ evento }: (typeof preparados)[number]) =>
      evento.intentos > 0 || ahora.getTime() - evento.eventTime.getTime() > AISLAR_DESDE;
    const solos = preparados.filter(aislar).map((fila) => [fila]);
    const recientes = preparados.filter((fila) => !aislar(fila));

    for (const lote of [...solos, ...lotes(recientes, 500)]) {
      let respuesta: Response | null = null;
      let errorDeRed: string | null = null;
      try {
        respuesta = await f(`https://graph.facebook.com/v26.0/${credenciales.datasetId}/events`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ data: lote.map((fila) => fila.payload), access_token: credenciales.token }),
          signal: AbortSignal.timeout(30_000),
        });
      } catch {
        errorDeRed = "No se pudo contactar a Meta.";
      }
      if (respuesta?.ok) {
        await db.update(eventosMeta).set({
          estado: "enviado", razon: null, enviadoEn: ahora, proximoIntentoEn: null, ultimoError: null, updatedAt: ahora,
        }).where(inArray(eventosMeta.id, lote.map((fila) => fila.evento.id)));
        for (const fila of lote) {
          await db.update(eventosMeta).set({ llevoFbc: Boolean(fila.fbc) }).where(eq(eventosMeta.id, fila.evento.id));
        }
        enviados += lote.length;
      } else {
        const error = (errorDeRed ?? (respuesta ? await mensajeDeMeta(respuesta) : "No se pudo contactar a Meta."))
          .replaceAll(credenciales.token, "(oculto)").slice(0, 500);
        for (const { evento, fbc } of lote) {
          const intentos = evento.intentos + 1;
          const demora = Math.min(6 * HORA, 5 * 60 * 1000 * 2 ** (intentos - 1));
          await db.update(eventosMeta).set({
            estado: "fallido",
            razon: null,
            intentos,
            ultimoError: error,
            proximoIntentoEn: new Date(ahora.getTime() + demora),
            llevoFbc: Boolean(fbc),
            updatedAt: ahora,
          }).where(eq(eventosMeta.id, evento.id));
        }
        fallidos += lote.length;
      }
    }
  }
  return { enviados, fallidos, vencidos, omitidos };
}
