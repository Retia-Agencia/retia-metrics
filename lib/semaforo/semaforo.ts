import type { CortePauta } from "@/lib/queries/atribucion-de-pauta";
import { and, eq, lt, lte, or, sql } from "drizzle-orm";
import { cuentasPublicitarias, fotosPauta } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { diaCalendarioAnterior } from "@/lib/dias-habiles";
import { fechaDeInstanteEnBogota, instanteDeBogota } from "@/lib/format";
import { objetivosDeCohortes } from "@/lib/catalogo/objetivos";
import { cohorteActiva } from "@/lib/queries/cohortes";
import {
  costoPorAgenda,
  costoPorAgendaDeVentana,
  type CampanaSemaforo,
  type CostoPorAgenda,
  type NotaSemaforo,
} from "./costo-por-agenda";
import {
  colorDelCosto,
  porcentajeDelUmbral,
  type ColorSemaforo,
  type MotivoSemaforo,
  type UmbralCostoPorAgenda,
} from "./color";

export const NOTA_SIN_ERRORES = "Sin errores en esta corrida.";
export const MINUTOS_DE_GRACIA = 15;
/**
 * La pauta se sincroniza cada hora; una cuenta sin un ok en este tiempo se reporta aunque no haya
 * error registrado (la corrida pudo morir por tiempo sin llegar a marcar sus cuentas).
 */
export const HORAS_SIN_SINCRONIZAR_PARA_AVISAR = 2;

export interface PuntoSemaforo {
  hora: string;
  gasto: number;
  agendasMeta: number | null;
  agendasCrm: number;
  costo: number | null;
}

export interface ComparacionSemaforo extends Omit<PuntoSemaforo, "hora"> {
  dia: string;
  etiqueta: "ayer a esta hora" | "día anterior";
}

export interface RachaSemaforo {
  color: Exclude<ColorSemaforo, "sin_dato">;
  dias: number;
}

export interface MetricaSemaforo {
  metrica: "costo_por_agenda";
  color: ColorSemaforo;
  motivo: MotivoSemaforo;
  moneda: "COP";
  dia: string;
  gasto: number;
  agendasMeta: number | null;
  agendasCrm: number;
  costo: number | null;
  umbral: UmbralCostoPorAgenda | null;
  porcentajeDelUmbral: number | null;
  comparacion: ComparacionSemaforo | null;
  trayectoria: PuntoSemaforo[];
  /** El color del último día cerrado y cuántos días cerrados seguidos lo repiten; null sin dato. */
  racha: RachaSemaforo | null;
  campanas: CampanaSemaforo[];
  lanzamiento: {
    gasto: number;
    registrosMeta: number | null;
    costoPorRegistro: number | null;
    campanas: CampanaSemaforo[];
  };
  gastoTotal: number;
  notas: NotaSemaforo[];
}

function corteDeHora(dia: string, hora: number): Date {
  const instante = instanteDeBogota(dia, `${String(hora).padStart(2, "0")}:00`);
  if (!instante) throw new Error("No se pudo construir el corte horario en Bogotá.");
  return new Date(instante.getTime() + MINUTOS_DE_GRACIA * 60_000);
}

function partesDeHoraEnBogota(instante: Date): { hora: number; minuto: number; texto: string } {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instante);
  const mapa = Object.fromEntries(partes.map((parte) => [parte.type, parte.value]));
  const hora = Number(mapa.hour);
  const minuto = Number(mapa.minute);
  return { hora, minuto, texto: `${mapa.hour}:${mapa.minute}` };
}

async function leerUmbral(db: Db, programId: string, hoy: string): Promise<{
  tieneCohorte: boolean;
  umbral: UmbralCostoPorAgenda | null;
}> {
  const cohorte = await cohorteActiva(programId, db, hoy);
  if (!cohorte) return { tieneCohorte: false, umbral: null };
  const objetivo = (await objetivosDeCohortes(db, [cohorte.id])).find((fila) =>
    fila.activo && fila.area === null && fila.metrica === "costo_por_agenda"
  );
  return {
    tieneCohorte: true,
    umbral: objetivo ? { meta: objetivo.meta, aceptable: objetivo.aceptable } : null,
  };
}

async function trayectoriaDelDia(
  db: Db,
  args: { programId: string; dia: string; ahora: Date; horas?: number[]; corte?: CortePauta | null },
): Promise<PuntoSemaforo[]> {
  const { hora } = partesDeHoraEnBogota(args.ahora);
  const horas = args.horas === undefined
    ? Array.from({ length: hora + 1 }, (_, horaPunto) => horaPunto)
    : [...new Set(args.horas)].filter((horaPunto) => horaPunto <= hora).sort((a, b) => a - b);
  const [primera] = await db.select({ tomadaEn: fotosPauta.tomadaEn }).from(fotosPauta).where(and(
    eq(fotosPauta.programId, args.programId),
    eq(fotosPauta.fecha, args.dia),
    lte(fotosPauta.tomadaEn, args.ahora),
  )).orderBy(fotosPauta.tomadaEn).limit(1);
  if (!primera) return [];

  const puntos = await Promise.all(horas.map(async (horaPunto) => {
    const horaTexto = `${String(horaPunto).padStart(2, "0")}:00`;
    const hasta = corteDeHora(args.dia, horaPunto);
    if (primera.tomadaEn > hasta) return null;
    const datos = await costoPorAgenda(db, { programId: args.programId, dia: args.dia, hasta, corte: args.corte });
    return {
      hora: horaTexto,
      gasto: datos.gasto,
      agendasMeta: datos.agendasMeta,
      agendasCrm: datos.agendasCrm,
      costo: datos.costo,
    };
  }));
  return puntos.filter((punto): punto is PuntoSemaforo => punto !== null).slice(-14);
}

async function rachaDeDiasCerrados(
  db: Db,
  args: { programId: string; hoy: string; tieneCohorte: boolean; umbral: UmbralCostoPorAgenda | null; corte?: CortePauta | null },
): Promise<RachaSemaforo | null> {
  let dia = diaCalendarioAnterior(args.hoy);
  let colorDeRacha: RachaSemaforo["color"] | null = null;
  let dias = 0;
  // La v1 compara el historial con el umbral de la cohorte activa de hoy, no con umbrales históricos.
  for (let revisados = 0; revisados < 20; revisados++) {
    const datos = await costoPorAgendaDeVentana(db, {
      programId: args.programId,
      desde: dia,
      hasta: dia,
      corte: args.corte,
    });
    const { color } = colorDelCosto({ datos, tieneCohorte: args.tieneCohorte, umbral: args.umbral });
    if (color === "sin_dato" || (colorDeRacha !== null && color !== colorDeRacha)) break;
    colorDeRacha = color;
    dias += 1;
    dia = diaCalendarioAnterior(dia);
  }
  return colorDeRacha === null ? null : { color: colorDeRacha, dias };
}

function agregarSinDuplicar(destino: NotaSemaforo[], notas: NotaSemaforo[]): void {
  for (const nota of notas) {
    if (!destino.some((existente) => existente.tipo === nota.tipo && existente.texto === nota.texto)) {
      destino.push(nota);
    }
  }
}

/** «las 14:00» si fue hoy; «el 2026-12-06 a las 14:00» si no, para que una cuenta caida hace dias no parezca de hoy. */
function desdeCuando(instante: Date, hoy: string): string {
  const hora = partesDeHoraEnBogota(instante).texto;
  const dia = fechaDeInstanteEnBogota(instante);
  return dia === hoy ? `las ${hora}` : `el ${dia} a las ${hora}`;
}

async function notasDeCalidad(
  db: Db,
  args: {
    programId: string;
    hoy: string;
    ahora: Date;
    gastoComparacion: number | null;
    tieneCohorte: boolean;
    umbral: UmbralCostoPorAgenda | null;
  },
): Promise<NotaSemaforo[]> {
  const limiteSinSincronizar = new Date(args.ahora.getTime() - HORAS_SIN_SINCRONIZAR_PARA_AVISAR * 60 * 60_000);
  const [cuentasConProblema, fotoHoy] = await Promise.all([
    db.select({
      nombre: cuentasPublicitarias.nombre,
      okEn: cuentasPublicitarias.sincronizadaOkEn,
      errorEn: cuentasPublicitarias.errorDeSincronizacionEn,
    }).from(cuentasPublicitarias).where(and(
      eq(cuentasPublicitarias.programId, args.programId),
      eq(cuentasPublicitarias.activo, true),
      // Un ok nulo es una cuenta que aun no pasa por la primera corrida: solo cuenta su error.
      or(
        sql`${cuentasPublicitarias.errorDeSincronizacionEn} > coalesce(${cuentasPublicitarias.sincronizadaOkEn}, '-infinity'::timestamptz)`,
        lt(cuentasPublicitarias.sincronizadaOkEn, limiteSinSincronizar),
      ),
    )).orderBy(cuentasPublicitarias.nombre),
    db.select({ id: fotosPauta.id }).from(fotosPauta).where(and(
      eq(fotosPauta.programId, args.programId),
      eq(fotosPauta.fecha, args.hoy),
    )).limit(1).then((filas) => filas[0] ?? null),
  ]);
  const notas: NotaSemaforo[] = [];
  for (const cuenta of cuentasConProblema) {
    const fallo = cuenta.errorEn && (!cuenta.okEn || cuenta.errorEn > cuenta.okEn);
    notas.push({
      tipo: "problema",
      texto: fallo && cuenta.errorEn
        ? `La sincronización con Meta falló a las ${partesDeHoraEnBogota(cuenta.errorEn).texto} en la cuenta ${cuenta.nombre}.`
        : `Meta no se sincroniza en la cuenta ${cuenta.nombre} desde ${desdeCuando(cuenta.okEn!, args.hoy)}.`,
    });
  }
  if (!fotoHoy && args.gastoComparacion !== null && args.gastoComparacion > 0) {
    notas.push({ tipo: "problema", texto: "Meta no trajo datos hoy de este programa." });
  }
  if (!args.tieneCohorte) {
    notas.push({ tipo: "problema", texto: "El programa no tiene una cohorte activa." });
  } else if (!args.umbral) {
    notas.push({ tipo: "problema", texto: "La cohorte activa no tiene umbral de costo por agenda." });
  }
  return notas;
}

function resumen(datos: CostoPorAgenda): Omit<PuntoSemaforo, "hora"> {
  return {
    gasto: datos.gasto,
    agendasMeta: datos.agendasMeta,
    agendasCrm: datos.agendasCrm,
    costo: datos.costo,
  };
}

export async function semaforoDelPrograma(
  db: Db,
  args: { programId: string; ahora: Date; tipo: "dia" | "cierre"; horas?: number[]; corte?: CortePauta | null },
): Promise<MetricaSemaforo> {
  const hoy = fechaDeInstanteEnBogota(args.ahora);
  const dia = args.tipo === "cierre" ? diaCalendarioAnterior(hoy) : hoy;
  const diaComparacion = diaCalendarioAnterior(dia);
  const hora = partesDeHoraEnBogota(args.ahora);
  const instanteComparacion = corteDeHora(diaComparacion, hora.hora);
  const [fotoComparacion] = args.tipo === "dia"
    ? await db.select({ id: fotosPauta.id }).from(fotosPauta).where(and(
      eq(fotosPauta.programId, args.programId),
      eq(fotosPauta.fecha, diaComparacion),
      lte(fotosPauta.tomadaEn, instanteComparacion),
    )).limit(1)
    : [null];

  const [{ tieneCohorte, umbral }, datos, datosComparacion] = await Promise.all([
    leerUmbral(db, args.programId, hoy),
    args.tipo === "cierre"
      ? costoPorAgendaDeVentana(db, { programId: args.programId, desde: dia, hasta: dia, corte: args.corte })
      : costoPorAgenda(db, { programId: args.programId, dia, hasta: corteDeHora(dia, hora.hora), corte: args.corte }),
    args.tipo === "cierre"
      ? costoPorAgendaDeVentana(db, {
        programId: args.programId,
        desde: diaComparacion,
        hasta: diaComparacion,
        corte: args.corte,
      })
      : fotoComparacion
        ? costoPorAgenda(db, {
          programId: args.programId,
          dia: diaComparacion,
          hasta: instanteComparacion,
          corte: args.corte,
        })
        : Promise.resolve(null),
  ]);
  const resultado = colorDelCosto({ datos, tieneCohorte, umbral, enCurso: args.tipo === "dia" });
  const ahoraTrayectoria = args.tipo === "cierre"
    ? instanteDeBogota(dia, "23:59")
    : args.ahora;
  if (!ahoraTrayectoria) throw new Error("No se pudo construir el fin del día en Bogotá.");
  const [trayectoria, racha, calidad] = await Promise.all([
    trayectoriaDelDia(db, {
      programId: args.programId,
      dia,
      ahora: ahoraTrayectoria,
      horas: args.horas,
      corte: args.corte,
    }),
    rachaDeDiasCerrados(db, { programId: args.programId, hoy, tieneCohorte, umbral, corte: args.corte }),
    notasDeCalidad(db, {
      programId: args.programId,
      hoy: dia,
      ahora: args.ahora,
      gastoComparacion: args.tipo === "dia" ? (datosComparacion?.gasto ?? null) : null,
      tieneCohorte,
      umbral,
    }),
  ]);
  const notas: NotaSemaforo[] = [];
  agregarSinDuplicar(notas, datos.notas);
  if (datosComparacion) agregarSinDuplicar(notas, datosComparacion.notas);
  agregarSinDuplicar(notas, calidad);
  if (!notas.some((nota) => nota.tipo === "problema")) {
    notas.push({ tipo: "info", texto: NOTA_SIN_ERRORES });
  }

  return {
    metrica: "costo_por_agenda",
    color: resultado.color,
    motivo: resultado.motivo,
    moneda: "COP",
    dia,
    ...resumen(datos),
    umbral,
    porcentajeDelUmbral: porcentajeDelUmbral(datos.costo, umbral),
    comparacion: datosComparacion ? {
      dia: diaComparacion,
      ...resumen(datosComparacion),
      etiqueta: args.tipo === "cierre" ? "día anterior" : "ayer a esta hora",
    } : null,
    trayectoria,
    racha,
    campanas: datos.campanas,
    lanzamiento: datos.lanzamiento,
    gastoTotal: datos.gastoTotal,
    notas,
  };
}
