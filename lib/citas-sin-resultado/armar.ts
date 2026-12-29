import { and, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { calls, deals, leads, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { diaDeCalendario, diaHabilAnterior, diasEntre, esDiaHabil } from "@/lib/dias-habiles";
import { medianocheDeBogota } from "@/lib/format";
import { enlaceDeDeal, rutaDePrograma } from "@/lib/nav";
import { closersElegibles } from "@/lib/pendientes-de-closer/armar";
import { citaPorVenir, citaVencidaSinResultado } from "@/lib/queries/metricas-filtros";
import { vigente } from "@/lib/queries/vigente";
import type { RespuestaAvisosDeCitas, RespuestaResumenDeCitas } from "./contrato";
import { textoDeCitaTerminada, textoDelResumen } from "./texto";

/**
 * Avisos de citas sin resultado (ticket 587): al closer cuando su cita acaba de terminar y a gerencia cuando pasa un
 * día sin marcarla. Qué es «sin resultado» no se decide aquí: es `citaVencidaSinResultado(…, "excluir")`, la del Inbox
 * y el Hub (deal en Ganado completo o Cierre perdido no se persigue; la llamada suelta, sin deal, tampoco).
 */

/** La base no guarda la hora de fin que da Calendly: se asume esta duración desde la hora de la cita. */
const DURACION_DE_CITA_MS = 60 * 60 * 1000;
/** Ventana del aviso al closer: un corte de Juanito no dispara mensajes de citas viejas. */
const VENTANA_MS = 30 * 60 * 1000;
const DIA_MS = 24 * 60 * 60 * 1000;
/** El resumen de gerencia no persigue lo anterior a este día (Mani, 28-dic): el atraso viejo sigue en el Inbox. */
const RESUMEN_DESDE = "2026-12-01";

/** Las citas sin resultado cuya hora es `hasta` o anterior y, con `despuesDe`, posterior a ese instante. */
async function citasSinResultado(db: Db, hasta: Date, despuesDe?: Date) {
  const closerDeLaLlamada = alias(users, "closer_llamada");
  const closerDelDeal = alias(users, "closer_deal");
  const filas = await db
    .select({
      llamadaId: calls.id,
      dealId: deals.id,
      programId: programs.id,
      programa: programs.nombre,
      slug: programs.slug,
      fechaAgenda: calls.fechaAgenda,
      fechaLlamada: calls.fechaLlamada,
      nombreLead: leads.nombre,
      closerLlamadaId: closerDeLaLlamada.id,
      closerLlamada: closerDeLaLlamada.nombre,
      closerDealId: closerDelDeal.id,
      closerDeal: closerDelDeal.nombre,
    })
    .from(calls)
    .innerJoin(programs, eq(programs.id, calls.programId))
    .innerJoin(deals, and(eq(deals.id, calls.dealId), vigente(deals)))
    .innerJoin(leads, eq(leads.id, deals.leadId))
    .leftJoin(closerDeLaLlamada, eq(closerDeLaLlamada.id, calls.closerUserId))
    .leftJoin(closerDelDeal, eq(closerDelDeal.id, deals.ownerUserId))
    .where(and(
      vigente(calls),
      eq(programs.activo, true),
      citaVencidaSinResultado(hasta, "excluir"),
      despuesDe ? citaPorVenir(despuesDe) : undefined,
    ));

  // El closer de la cita: el de la llamada y, si no tiene, el dueño del deal. La hora nunca es nula: la exige el filtro.
  return filas
    .map((f) => ({
      ...f,
      hora: (f.fechaAgenda ?? f.fechaLlamada) as Date,
      closerId: f.closerLlamadaId ?? f.closerDealId,
      closer: f.closerLlamadaId ? f.closerLlamada : f.closerDeal,
    }))
    .sort((a, b) => a.hora.getTime() - b.hora.getTime() || a.llamadaId.localeCompare(b.llamadaId));
}

export async function avisosDeCitasTerminadas(
  db: Db,
  e: { origen: string; ahora?: Date },
): Promise<RespuestaAvisosDeCitas> {
  const ahora = e.ahora ?? new Date();
  const hasta = new Date(ahora.getTime() - DURACION_DE_CITA_MS);
  const citas = await citasSinResultado(db, hasta, new Date(hasta.getTime() - VENTANA_MS));
  if (citas.length === 0) return { avisos: [] };

  // La misma lista de a quién se le escribe que usan los pendientes del closer.
  const closers = new Map((await closersElegibles(db)).map((c) => [c.userId, c]));
  return {
    avisos: citas.flatMap((cita) => {
      const closer = cita.closerId ? closers.get(cita.closerId) : undefined;
      if (!closer || !closer.programas.some((p) => p.id === cita.programId)) return [];
      const texto = textoDeCitaTerminada({
        closer: closer.nombre,
        programa: cita.programa,
        nombreLead: cita.nombreLead,
        hora: cita.hora,
        enlace: enlaceDeDeal(e.origen, cita.slug, cita.dealId),
      });
      return closer.telefonos.map((telefono) => ({ llamadaId: cita.llamadaId, telefono, texto }));
    }),
  };
}

export async function resumenDeCitasSinResultado(
  db: Db,
  e: { origen: string; ahora?: Date },
): Promise<RespuestaResumenDeCitas> {
  const ahora = e.ahora ?? new Date();
  const dia = diaDeCalendario(ahora);
  if (!esDiaHabil(dia)) return { dia, texto: null };

  // Cumple el día sin marcar 24 horas después de terminar.
  const limite = new Date(ahora.getTime() - DURACION_DE_CITA_MS - DIA_MS);
  const citas = await citasSinResultado(db, limite, medianocheDeBogota(RESUMEN_DESDE));
  if (citas.length === 0) return { dia, texto: null };

  // El último corte es la misma hora del día hábil anterior.
  const corteAnterior = limite.getTime() - diasEntre(diaHabilAnterior(dia), dia) * DIA_MS;
  return {
    dia,
    texto: textoDelResumen(
      RESUMEN_DESDE,
      citas.map((cita) => ({
        programa: cita.programa,
        closer: cita.closer,
        nombreLead: cita.nombreLead,
        hora: cita.hora,
        enlace: enlaceDeDeal(e.origen, cita.slug, cita.dealId),
        nueva: cita.hora.getTime() > corteAnterior,
      })),
      new Map(citas.map((c) => [c.programa, `${e.origen}${rutaDePrograma(encodeURIComponent(c.slug), "inbox")}`])),
    ),
  };
}
