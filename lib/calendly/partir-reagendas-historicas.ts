import { uuidDeHuella } from "./huella";
import { incluyendoAnulados } from "@/lib/queries/vigente";
import { and, asc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { calls, changeLog } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { crearConRastro, editarConRastro } from "@/lib/crm/rastro";
import { ocurrio } from "@/lib/deals/resultados-de-llamada";
import { diaDeCalendario } from "@/lib/dias-habiles";

type CampoReagenda = "huellaFila" | "fechaAgenda" | "closerUserId" | "calendlyHostEmail" | "resultado";
type Cambio = typeof changeLog.$inferSelect;
type Llamada = typeof calls.$inferSelect;

export interface ReportePartirReagendasHistoricas {
  aplicar: boolean;
  origenesDelRastro: string[];
  eventosDetectados: number;
  eventosOmitidosSinFecha: number;
  eventosOmitidosExistentes: number;
  eventosOmitidosPorHuella: number;
  callsOmitidasAnuladas: number;
  filasACrear: number;
  filasCreadas: number;
  callsQueCambianCreatedAt: number;
  historicasConResultadoOcurrido: number;
  porProgramaMes: { programId: string; mes: string; cantidad: number }[];
  porProgramaDia: { programId: string; dia: string; cantidad: number }[];
  errores: { callId: string; mensaje: string }[];
}

const CAMPO = new Map<string, CampoReagenda>([
  ["huellaFila", "huellaFila"], ["huella_fila", "huellaFila"],
  ["fechaAgenda", "fechaAgenda"], ["fecha_agenda", "fechaAgenda"],
  ["closerUserId", "closerUserId"], ["closer_user_id", "closerUserId"],
  ["calendlyHostEmail", "calendlyHostEmail"], ["calendly_host_email", "calendlyHostEmail"],
  ["resultado", "resultado"],
]);

const iso = (fecha: Date) => fecha.toISOString();

function valorAnterior(cambio: Cambio | undefined): string | null {
  return cambio?.valorAnterior ?? null;
}

function fechaAnterior(cambio: Cambio | undefined): Date | null {
  const valor = valorAnterior(cambio);
  return valor === null ? null : new Date(valor);
}

function esRelleno(raw: unknown, deCall: string, evento: string): boolean {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const relleno = (raw as { relleno_reagenda?: unknown }).relleno_reagenda;
  return Boolean(relleno && typeof relleno === "object" && !Array.isArray(relleno)
    && (relleno as { deCall?: unknown }).deCall === deCall
    && (relleno as { evento?: unknown }).evento === evento);
}

interface Evento {
  callId: string;
  detectadoEn: Date;
  cambios: Map<CampoReagenda, Cambio>;
}

interface Historica {
  evento: Evento;
  llamada: Llamada;
}

const LOTE = 500;

async function leerEventos(db: Db) {
  const filas: Cambio[] = [];
  let cursor: string | undefined;
  do {
    const lote = await db.select().from(changeLog).where(and(
      eq(changeLog.tabla, "calls"),
      isNull(changeLog.userId),
      inArray(changeLog.campo, [...CAMPO.keys()]),
      cursor ? gt(changeLog.id, cursor) : undefined,
    )).orderBy(asc(changeLog.id)).limit(LOTE);
    filas.push(...lote);
    cursor = lote.at(-1)?.id;
    if (lote.length < LOTE) break;
  } while (cursor);
  const grupos = new Map<string, Evento>();
  for (const fila of filas) {
    if (!fila.registroId) continue;
    const clave = `${fila.registroId}:${iso(fila.detectadoEn)}`;
    const evento = grupos.get(clave) ?? { callId: fila.registroId, detectadoEn: fila.detectadoEn, cambios: new Map() };
    evento.cambios.set(CAMPO.get(fila.campo)!, fila);
    grupos.set(clave, evento);
  }
  const conHuellaCalendly = [...grupos.values()].filter((evento) =>
    uuidDeHuella(evento.cambios.get("huellaFila")?.valorNuevo) !== null);
  return {
    eventos: conHuellaCalendly.filter((evento) =>
      evento.cambios.get("fechaAgenda")?.valorAnterior != null),
    omitidosSinFecha: conHuellaCalendly.filter((evento) => !evento.cambios.has("fechaAgenda")).length,
    origenes: [...new Set(conHuellaCalendly.flatMap((evento) => [...evento.cambios.values()].map((c) => c.origen)))].sort(),
  };
}

async function leerCallsPorIds(db: Db, ids: string[]): Promise<Llamada[]> {
  const filas: Llamada[] = [];
  for (let i = 0; i < ids.length; i += LOTE) {
    filas.push(...await db.select().from(calls).where(and(inArray(calls.id, ids.slice(i, i + LOTE)), incluyendoAnulados(calls))));
  }
  return filas;
}

async function leerRellenos(db: Db): Promise<Llamada[]> {
  const filas: Llamada[] = [];
  let cursor: string | undefined;
  do {
    const lote = await db.select().from(calls).where(and(
      sql`${calls.raw} ? 'relleno_reagenda'`,
      incluyendoAnulados(calls),
      cursor ? gt(calls.id, cursor) : undefined,
    )).orderBy(asc(calls.id)).limit(LOTE);
    filas.push(...lote);
    cursor = lote.at(-1)?.id;
    if (lote.length < LOTE) break;
  } while (cursor);
  return filas;
}

async function leerHuellasExistentes(db: Db, llamadas: Llamada[], porCall: Map<string, Evento[]>): Promise<Set<string>> {
  const programaPorCall = new Map(llamadas.map((llamada) => [llamada.id, llamada.programId]));
  const porPrograma = new Map<string, Set<string>>();
  for (const [callId, eventos] of porCall) {
    const programId = programaPorCall.get(callId);
    if (!programId) continue;
    const huellas = porPrograma.get(programId) ?? new Set<string>();
    for (const evento of eventos) {
      const huella = valorAnterior(evento.cambios.get("huellaFila"));
      if (huella !== null) huellas.add(huella);
    }
    porPrograma.set(programId, huellas);
  }
  const existentes = new Set<string>();
  for (const [programId, huellas] of porPrograma) {
    const candidatas = [...huellas];
    for (let i = 0; i < candidatas.length; i += LOTE) {
      const filas = await db.select({ huellaFila: calls.huellaFila }).from(calls).where(and(
        eq(calls.programId, programId),
        inArray(calls.huellaFila, candidatas.slice(i, i + LOTE)),
        incluyendoAnulados(calls),
      ));
      for (const fila of filas) if (fila.huellaFila !== null) existentes.add(`${programId}:${fila.huellaFila}`);
    }
  }
  return existentes;
}

function reconstruir(llamada: Llamada, eventos: Evento[], existentes: Llamada[], huellasExistentes: Set<string>) {
  const ordenados = [...eventos].sort((a, b) => a.detectadoEn.getTime() - b.detectadoEn.getTime());
  let estado = llamada;
  const historicas: Historica[] = [];
  let omitidos = 0;
  let omitidosPorHuella = 0;
  for (let i = ordenados.length - 1; i >= 0; i -= 1) {
    const evento = ordenados[i];
    const resultadoAnterior = valorAnterior(evento.cambios.get("resultado"));
    const huellaAnterior = valorAnterior(evento.cambios.get("huellaFila"));
    const historica: Llamada = {
      id: "",
      dealId: estado.dealId,
      programId: estado.programId,
      emailLead: estado.emailLead,
      // El crédito del setter se queda en la fila que ya existía; la histórica nunca lo hereda.
      setterUserId: null,
      closerUserId: evento.cambios.has("closerUserId") ? valorAnterior(evento.cambios.get("closerUserId")) : estado.closerUserId,
      calendlyHostEmail: evento.cambios.has("calendlyHostEmail") ? valorAnterior(evento.cambios.get("calendlyHostEmail")) : estado.calendlyHostEmail,
      huellaFila: huellaAnterior,
      fechaAgenda: fechaAnterior(evento.cambios.get("fechaAgenda")),
      resultado: resultadoAnterior && resultadoAnterior !== "agendada"
        ? resultadoAnterior as Llamada["resultado"]
        : "reagendada",
      origen: huellaAnterior === null ? "crm" : "calendly",
      raw: { relleno_reagenda: { deCall: llamada.id, evento: iso(evento.detectadoEn) } },
      createdAt: i === 0 ? llamada.createdAt : ordenados[i - 1].detectadoEn,
      linkCalendly: null,
      linkGrain: null,
      fechaLlamada: null,
      confirmacion: null,
      confirmacionEn: null,
      fechaSeguimiento: null,
      motivoId: null,
      notas: null,
      anuladoEn: null,
      anuladoPor: null,
      motivoAnulacion: null,
    };
    // ponytail: una edición ajena a la reagenda ocurrida entre dos eventos queda atribuida
    // a la fila nueva; el rastro no permite ubicarla con más precisión en la historia partida.
    if (existentes.some((fila) => esRelleno(fila.raw, llamada.id, iso(evento.detectadoEn)))) omitidos += 1;
    else if (huellaAnterior !== null && huellasExistentes.has(`${llamada.programId}:${huellaAnterior}`)) omitidosPorHuella += 1;
    else historicas.push({ evento, llamada: historica });
    estado = historica;
  }
  return { historicas, omitidos, omitidosPorHuella, nuevaFechaCreacion: ordenados.at(-1)!.detectadoEn };
}

async function crearHistorica(tx: Db, historica: Llamada, actorId: string): Promise<void> {
  await crearConRastro(
    { db: tx, tabla: calls, nombreTabla: "calls", actorId, etiqueta: historica.emailLead ?? historica.dealId ?? "Reagenda histórica" },
    {
      dealId: historica.dealId,
      programId: historica.programId,
      emailLead: historica.emailLead,
      closerUserId: historica.closerUserId,
      calendlyHostEmail: historica.calendlyHostEmail,
      huellaFila: historica.huellaFila,
      fechaAgenda: historica.fechaAgenda,
      resultado: historica.resultado,
      origen: historica.origen,
      raw: historica.raw,
      createdAt: historica.createdAt,
    },
  );
}

/** Reconstruye las filas que el webhook antiguo consumió al mover una cita. */
export async function partirReagendasHistoricas(
  db: Db,
  opciones: { aplicar: boolean; actorId?: string },
): Promise<ReportePartirReagendasHistoricas> {
  if (opciones.aplicar && !opciones.actorId) throw new Error("Aplicar el relleno exige actorId.");
  const lectura = await leerEventos(db);
  const ids = [...new Set(lectura.eventos.map((evento) => evento.callId))];
  const todas = await leerCallsPorIds(db, ids);
  const rellenos = await leerRellenos(db);
  const anuladas = todas.filter((llamada) => llamada.anuladoEn !== null);
  const vigentes = todas.filter((llamada) => llamada.anuladoEn === null);
  const porCall = new Map(ids.map((id) => [id, lectura.eventos.filter((evento) => evento.callId === id)]));
  const huellas = await leerHuellasExistentes(db, todas, porCall);
  const planes = vigentes.map((llamada) => ({ llamada, ...reconstruir(llamada, porCall.get(llamada.id) ?? [], rellenos, huellas) }));
  const historicas = planes.flatMap((plan) => plan.historicas);
  const errores: { callId: string; mensaje: string }[] = [];
  let filasCreadas = 0;
  let eventosOmitidosPorHuella = planes.reduce((n, plan) => n + plan.omitidosPorHuella, 0);

  if (opciones.aplicar) {
    for (const plan of planes) {
      try {
        const resultado = await (db as unknown as { transaction: <T>(fn: (tx: Db) => Promise<T>) => Promise<T> }).transaction(async (tx) => {
          let cantidad = 0;
          let omitidasPorHuella = 0;
          for (const historica of plan.historicas) {
            if (historica.llamada.huellaFila !== null) {
              const [choque] = await tx.select({ id: calls.id }).from(calls).where(and(
                eq(calls.programId, historica.llamada.programId),
                eq(calls.huellaFila, historica.llamada.huellaFila),
                incluyendoAnulados(calls),
              )).limit(1);
              if (choque) {
                omitidasPorHuella += 1;
                continue;
              }
            }
            await crearHistorica(tx, historica.llamada, opciones.actorId!);
            cantidad += 1;
          }
          if (cantidad > 0) {
            await editarConRastro(
              { db: tx, tabla: calls, nombreTabla: "calls", actorId: opciones.actorId!, etiqueta: plan.llamada.emailLead ?? plan.llamada.id },
              plan.llamada.id,
              { createdAt: plan.nuevaFechaCreacion },
            );
          }
          return { cantidad, omitidasPorHuella };
        });
        filasCreadas += resultado.cantidad;
        eventosOmitidosPorHuella += resultado.omitidasPorHuella;
      } catch (error) {
        errores.push({ callId: plan.llamada.id, mensaje: error instanceof Error ? error.message : String(error) });
      }
    }
  }

  const agrupar = (clave: (fila: Historica) => string) => [...historicas.reduce((m, fila) => {
    const k = `${fila.llamada.programId}:${clave(fila)}`;
    m.set(k, (m.get(k) ?? 0) + 1);
    return m;
  }, new Map<string, number>())].map(([claveCompuesta, cantidad]) => {
    const [programId, periodo] = claveCompuesta.split(":");
    return { programId, periodo, cantidad };
  }).sort((a, b) => a.programId.localeCompare(b.programId) || a.periodo.localeCompare(b.periodo));
  const porMes = agrupar((fila) => diaDeCalendario(fila.llamada.fechaAgenda!).slice(0, 7));
  const porDia = agrupar((fila) => diaDeCalendario(fila.llamada.fechaAgenda!))
    .filter((fila) => fila.periodo >= "2026-11-17" && fila.periodo <= "2026-12-01");

  return {
    aplicar: opciones.aplicar,
    origenesDelRastro: lectura.origenes,
    eventosDetectados: lectura.eventos.length,
    eventosOmitidosSinFecha: lectura.omitidosSinFecha,
    eventosOmitidosExistentes: planes.reduce((n, plan) => n + plan.omitidos, 0),
    eventosOmitidosPorHuella,
    callsOmitidasAnuladas: anuladas.length,
    filasACrear: historicas.length,
    filasCreadas,
    callsQueCambianCreatedAt: planes.filter((plan) =>
      plan.historicas.length > 0 && plan.llamada.createdAt.getTime() !== plan.nuevaFechaCreacion.getTime()).length,
    historicasConResultadoOcurrido: historicas.filter((fila) => ocurrio(fila.llamada.resultado)).length,
    porProgramaMes: porMes.map(({ programId, periodo, cantidad }) => ({ programId, mes: periodo, cantidad })),
    porProgramaDia: porDia.map(({ programId, periodo, cantidad }) => ({ programId, dia: periodo, cantidad })),
    errores,
  };
}
