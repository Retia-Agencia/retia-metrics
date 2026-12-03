import type { CortePauta } from "@/lib/queries/atribucion-de-pauta";
import { idsDeDealsDelCorte } from "@/lib/queries/deals-del-corte-de-pauta";
import { and, between, eq, inArray } from "drizzle-orm";
import { calls, deals, programs, submissions, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { claveCloserSql, etiquetaDeCloserSql } from "@/lib/closers/identidad";
import { esEtapaVendida, type EtapaDeal } from "@/lib/deals/etapas";
import {
  estaAgendada,
  fueReagendada,
  noReagendadaSql,
  ocurrio,
} from "@/lib/deals/resultados-de-llamada";
import { diaDeCalendario } from "@/lib/dias-habiles";
import { semanasDelRango } from "@/lib/rangos";
import { dealsConSku, fechaAnclaCall } from "@/lib/queries/metricas-filtros";
import { vigente } from "@/lib/queries/vigente";
import type { Rango } from "@/lib/queries/dashboard";
import { razon, razonVacia, type RazonConCobertura } from "@/lib/cobertura";
import { condicionDeAreaDePauta } from "@/lib/queries/hechos/agenda";
import { confirmadaAntesDeLaCitaSql } from "@/lib/deals/confirmacion-de-cita";
import { dealEnCiclo } from "@/lib/queries/deal-en-ciclo";

/**
 * Las tasas del embudo comercial sobre el MISMO grupo de personas (ADR 0079, ticket 187).
 *
 * El grupo es la cohorte de citas del rango: los deals vigentes del programa, sin cortesías, con al
 * menos una cita YA OCURRIDA cuya fecha cae en el rango. "Ocurrida" es que su hora ya pasó; entran
 * el show, el no-show y la cancelada. Una cita pasada que sigue agendada queda pendiente de
 * resultado y fuera del grupo hasta que se registre. La reagendada no entra: la representa su cita
 * nueva (decidido el 5-oct; enmienda del 24-oct).
 *
 * Se cuenta por deal, no por llamada, y la cadena entera sale del grupo:
 *  - % de show     = deals con al menos un show ÷ deals del grupo;
 *  - % de cierre   = deals con show que HOY están vendidos ÷ deals con show;
 *  - agenda → venta = deals con show vendidos hoy ÷ deals del grupo.
 * Por eso % show × % cierre = agenda → venta, siempre. Un deal vendido sin show en el rango no entra
 * a la cadena: sí cuenta en las ventas del periodo, que son cantidades por fecha y no cambian (punto 6).
 *
 * Por closer, cada deal se atribuye UNA vez: a quien tomó su último show del rango (ADR 0079 punto 4)
 * o, si no hubo show, a quien tenía su última cita. Así la cadena del closer también cuadra y la suma
 * de los grupos de los closers es el grupo del programa.
 *
 * La cuenta es pura (`calcularTasasDelGrupo`); la lectura (`leerCitasDelGrupo`) la alimenta. Lo
 * importan el dashboard, el comparativo, Mi espacio y la lista de cada tasa: una sola definición.
 */

/** El valor por defecto de `programs.dias_para_madurar` (352, C-17): cada programa lleva el suyo. */
export const DIAS_PARA_MADURAR = 30;
export const UMBRAL_SIN_MARCAR = 0.1;

/** Los dias de madurez del programa; sin fila (programa inexistente) cae al valor por defecto. */
export async function diasParaMadurarDe(db: Db, programId: string): Promise<number> {
  return unaVezPorSolicitud(db, claveDe("diasParaMadurar", programId), async () => {
    const [fila] = await db.select({ dias: programs.diasParaMadurar }).from(programs).where(eq(programs.id, programId));
    return fila?.dias ?? DIAS_PARA_MADURAR;
  });
}

export interface CitaParaTasas {
  callId: string;
  dealId: string;
  /** La clave de identidad del closer de la llamada (ticket 167): `users.id` o `historico:<texto>`. */
  claveCloser: string;
  closer: string | null;
  resultado: string;
  confirmadaAntes: boolean;
  /** El instante de la cita: `fecha_agenda`, o `fecha_llamada` en las filas viejas. */
  instante: Date;
  etapa: EtapaDeal;
}

/** Un deal del grupo, con lo que hace falta para su lista. */
export interface MiembroDelGrupo {
  dealId: string;
  /** La cita que lo atribuye: su último show o, sin show, su última cita del rango. */
  callId: string;
  fecha: string;
  claveCloser: string;
  closer: string | null;
  etapa: EtapaDeal;
  conShow: boolean;
  confirmadaAntes: boolean;
  vendido: boolean;
}

export interface TasasDelGrupo {
  deals: number;
  conShow: number;
  /** Deals con show que hoy están vendidos. */
  vendidos: number;
  pendientes: number;
  /** Citas pasadas que siguen sin resultado; nunca cuentan como no-show. */
  sinMarcar: number;
  cobertura: number | null;
  parcial: boolean;
  agendaAVenta: number | null;
  /**
   * Las tres razones con su cobertura (351, N3): `faltan` son las citas pasadas sin resultado, que no
   * cuentan como no-show. La pantalla decide "parcial" con `estadoDeCobertura`.
   */
  razonShow: RazonConCobertura;
  razonShowSinConfirmar: RazonConCobertura;
  razonCierre: RazonConCobertura;
  razonAgendaAVenta: RazonConCobertura;
}

export interface GrupoDeCitas {
  miembros: MiembroDelGrupo[];
  pendientes: MiembroDelGrupo[];
  tasas: TasasDelGrupo;
  /** Las mismas tasas por clave de closer; cada deal cuenta en un solo closer. */
  porCloser: Map<string, TasasDelGrupo & { closer: string | null }>;
  /** El rango termina hace menos de 30 días: las ventas de su grupo todavía pueden llegar. */
  madurando: boolean;
}

function dividir(numerador: number, denominador: number): number | null {
  return denominador === 0 ? null : numerador / denominador;
}

function tasasDe(miembros: readonly MiembroDelGrupo[], sinMarcar = 0): TasasDelGrupo {
  const conShow = miembros.filter((m) => m.conShow).length;
  const sinConfirmar = miembros.filter((m) => !m.confirmadaAntes);
  const showsSinConfirmar = sinConfirmar.filter((m) => m.conShow).length;
  const vendidos = miembros.filter((m) => m.conShow && m.vendido).length;
  const universo = miembros.length + sinMarcar;
  const motivo = sinMarcar > 0 ? `${sinMarcar} de ${universo} personas tienen su cita pasada sin resultado` : null;
  const cobertura = (base: number) => ({ base, faltan: sinMarcar, motivo, calculable: true });
  return {
    deals: miembros.length,
    conShow,
    vendidos,
    pendientes: sinMarcar,
    sinMarcar,
    cobertura: dividir(miembros.length, universo),
    parcial: dividir(sinMarcar, universo) !== null && sinMarcar / universo > UMBRAL_SIN_MARCAR,
    agendaAVenta: dividir(vendidos, miembros.length),
    razonShow: miembros.length === 0
      ? razonVacia("Sin citas en el periodo")
      : razon(conShow, miembros.length, cobertura(miembros.length)),
    razonShowSinConfirmar: sinConfirmar.length === 0
      ? razonVacia("Sin citas sin confirmar en el periodo")
      : razon(showsSinConfirmar, sinConfirmar.length, cobertura(miembros.length)),
    razonCierre: conShow === 0
      ? razonVacia("Sin shows en el periodo")
      : razon(vendidos, conShow, cobertura(conShow)),
    razonAgendaAVenta: razon(vendidos, miembros.length, cobertura(miembros.length)),
  };
}

function numeroDeDia(fecha: string): number {
  const [anio, mes, dia] = fecha.split("-").map(Number);
  return Math.floor(Date.UTC(anio, mes - 1, dia) / 86_400_000);
}

/** ¿El rango termina hace menos de los días de madurez del programa (30 por defecto)? Las dos fechas son días de Bogotá. */
export function rangoMadurando(rango: Rango, hoy: string, diasParaMadurar: number = DIAS_PARA_MADURAR): boolean {
  return numeroDeDia(hoy) - numeroDeDia(rango.hasta) < diasParaMadurar;
}

/**
 * La cuenta, sin base ni reloj. `citas` ya viene acotada al programa, al rango y a lo vigente;
 * aquí se decide qué cita ya ocurrió (`ahora`), quién se queda el deal y la cadena.
 */
export function calcularTasasDelGrupo(args: {
  citas: readonly CitaParaTasas[];
  rango: Rango;
  hoy: string;
  ahora: Date;
  /** `programs.dias_para_madurar`; por defecto 30. */
  diasParaMadurar?: number;
}): GrupoDeCitas {
  const ocurridas = args.citas
    .filter((c) => !fueReagendada(c.resultado))
    .filter((c) => c.instante.getTime() <= args.ahora.getTime())
    .sort((a, b) => a.instante.getTime() - b.instante.getTime() || a.callId.localeCompare(b.callId));

  const porDeal = new Map<string, CitaParaTasas[]>();
  for (const cita of ocurridas) {
    const lista = porDeal.get(cita.dealId) ?? [];
    lista.push(cita);
    porDeal.set(cita.dealId, lista);
  }

  const miembro = (atribuye: CitaParaTasas, conShow: boolean): MiembroDelGrupo => ({
    dealId: atribuye.dealId,
    callId: atribuye.callId,
    fecha: diaDeCalendario(atribuye.instante),
    claveCloser: atribuye.claveCloser,
    closer: atribuye.closer,
    etapa: atribuye.etapa,
    conShow,
    confirmadaAntes: atribuye.confirmadaAntes,
    // Gemela en memoria del predicado de venta (392): la cita ya viene con la etapa ACTUAL del deal.
    vendido: conShow && esEtapaVendida(atribuye.etapa),
  });
  const ordenar = (a: MiembroDelGrupo, b: MiembroDelGrupo) =>
    a.fecha.localeCompare(b.fecha) || a.dealId.localeCompare(b.dealId);
  const pendientes: MiembroDelGrupo[] = [...porDeal.values()]
    .filter((citasDelDeal) => citasDelDeal.every((c) => estaAgendada(c.resultado)))
    .map((citasDelDeal) => miembro(citasDelDeal.at(-1)!, false))
    .sort(ordenar);
  const miembros: MiembroDelGrupo[] = [...porDeal.values()].flatMap((citasDelDeal) => {
    const conResultado = citasDelDeal.filter((c) => !estaAgendada(c.resultado));
    if (conResultado.length === 0) return [];
    const shows = conResultado.filter((c) => ocurrio(c.resultado));
    const atribuye = (shows.length > 0 ? shows : conResultado).at(-1)!;
    return {
      ...miembro(atribuye, shows.length > 0),
    };
  }).sort(ordenar);

  const agrupados = new Map<string, MiembroDelGrupo[]>();
  for (const miembro of miembros) {
    const lista = agrupados.get(miembro.claveCloser) ?? [];
    lista.push(miembro);
    agrupados.set(miembro.claveCloser, lista);
  }
  for (const pendiente of pendientes) {
    if (!agrupados.has(pendiente.claveCloser)) agrupados.set(pendiente.claveCloser, []);
  }
  const porCloser = new Map([...agrupados].map(([clave, lista]) => {
    const pendientesDelCloser = pendientes.filter((m) => m.claveCloser === clave);
    return [clave, {
      ...tasasDe(lista, pendientesDelCloser.length),
      closer: lista.length > 0 ? lista[0]!.closer : pendientesDelCloser[0]!.closer,
    }];
  }));

  return {
    miembros,
    pendientes,
    tasas: tasasDe(miembros, pendientes.length),
    porCloser,
    madurando: rangoMadurando(args.rango, args.hoy, args.diasParaMadurar),
  };
}

/** Los miembros de un closer, o todos si no hay clave. Es el filtro que usan la cifra y su lista. */
export function miembrosDe(grupo: GrupoDeCitas, claveCloser: string | null | undefined): MiembroDelGrupo[] {
  return claveCloser ? grupo.miembros.filter((m) => m.claveCloser === claveCloser) : grupo.miembros;
}

/** Los pendientes de un closer, o todos si no hay clave. */
export function pendientesDe(grupo: GrupoDeCitas, claveCloser: string | null | undefined): MiembroDelGrupo[] {
  return claveCloser ? grupo.pendientes.filter((m) => m.claveCloser === claveCloser) : grupo.pendientes;
}

/** Las tasas del programa o, con clave, las del closer (ceros si no tiene grupo). */
export function tasasDelAlcance(grupo: GrupoDeCitas, claveCloser: string | null | undefined): TasasDelGrupo {
  return claveCloser
    ? tasasDe(miembrosDe(grupo, claveCloser), pendientesDe(grupo, claveCloser).length)
    : grupo.tasas;
}

/**
 * Lee las citas del programa en el rango, de deals vigentes y no cortesía, con la clave del closer
 * resuelta como en el comparativo (la FK `closer_user_id`).
 */
export async function leerCitasDelGrupo(
  db: Db,
  { programId, rango, cohorteId, nombreDeSku, skuId, area, corte }: { programId: string; rango: Rango; cohorteId?: string | null; nombreDeSku?: string | null; skuId?: string | null; area?: "paid"; corte?: CortePauta | null },
): Promise<CitaParaTasas[]> {
  return unaVezPorSolicitud(db, claveDe("leerCitasDelGrupo", programId, rango.desde, rango.hasta,
    cohorteId ?? null, nombreDeSku ?? null, skuId ?? null, area ?? null, ...(corte ? [corte.nivel, corte.id] : [])), async () => {
    const idsDelCorte = corte ? await idsDeDealsDelCorte(db, programId, corte) : null;
    const filas = await db
      .select({
        callId: calls.id,
        dealId: deals.id,
        claveCloser: claveCloserSql(users.id),
        closer: etiquetaDeCloserSql(),
        resultado: calls.resultado,
        confirmadaAntes: confirmadaAntesDeLaCitaSql(),
        fechaAgenda: calls.fechaAgenda,
        fechaLlamada: calls.fechaLlamada,
        etapa: deals.etapa,
      })
      .from(calls)
      .innerJoin(deals, and(
        eq(deals.id, calls.dealId),
        eq(deals.programId, calls.programId),
        eq(deals.cortesia, false),
        cohorteId ? dealEnCiclo(db, cohorteId) : undefined,
        nombreDeSku || skuId ? inArray(deals.id, dealsConSku(db, programId, { nombreDeSku, skuId })) : undefined,
        vigente(deals),
      ))
      .leftJoin(submissions, eq(submissions.id, deals.submissionOrigenId))
      .leftJoin(users, eq(users.id, calls.closerUserId))
      .where(and(
        eq(calls.programId, programId),
        between(fechaAnclaCall(), rango.desde, rango.hasta),
        noReagendadaSql(),
        idsDelCorte ? inArray(deals.id, idsDelCorte) : area === "paid" ? condicionDeAreaDePauta() : undefined,
        vigente(calls),
      ));

    return filas.flatMap((fila) => {
      const instante = fila.fechaAgenda ?? fila.fechaLlamada;
      if (!instante) return [];
      return [{
        callId: fila.callId,
        dealId: fila.dealId,
        claveCloser: fila.claveCloser,
        closer: fila.closer,
        resultado: fila.resultado,
        confirmadaAntes: fila.confirmadaAntes,
        instante,
        etapa: fila.etapa,
      }];
    });
  });
}

/** Lectura y cuenta juntas, para quien solo quiere el grupo del rango. */
export async function grupoDeCitas(
  db: Db,
  { programId, rango, ahora, cohorteId, nombreDeSku, skuId, area, corte }: { programId: string; rango: Rango; ahora: Date; cohorteId?: string | null; nombreDeSku?: string | null; skuId?: string | null; area?: "paid"; corte?: CortePauta | null },
): Promise<GrupoDeCitas> {
  const [citas, diasParaMadurar] = await Promise.all([
    leerCitasDelGrupo(db, { programId, rango, cohorteId, nombreDeSku, skuId, area, corte }),
    diasParaMadurarDe(db, programId),
  ]);
  return calcularTasasDelGrupo({ citas, rango, hoy: diaDeCalendario(ahora), ahora, diasParaMadurar });
}

/**
 * El grupo de citas de cada semana del rango (ticket 189), de lunes a domingo en Bogotá. Cada semana
 * es SU grupo (las personas con cita ocurrida esa semana), el mismo que da `grupoDeCitas` con el rango
 * de la semana, así que su lista es la de siempre; por eso las semanas no suman el grupo del rango. Las
 * citas se leen UNA vez y la cuenta pura se repite por semana.
 */
export async function gruposPorSemana(
  db: Db,
  args: { programId: string; rango: Rango; ahora: Date; cohorteId?: string | null; area?: "paid"; corte?: CortePauta | null },
): Promise<{ semana: Rango; grupo: GrupoDeCitas }[]> {
  const grupos = await gruposPorTramo(db, { ...args, tramos: semanasDelRango(args.rango) });
  return grupos.map(({ tramo, grupo }) => ({ semana: tramo, grupo }));
}

/**
 * Lo mismo que `gruposPorSemana` para tramos cualesquiera dentro del rango (los días de la tabla de Pauta, 414): cada
 * tramo es SU grupo, igual al de `grupoDeCitas` con ese rango, y las citas se leen una sola vez.
 */
export async function gruposPorTramo(
  db: Db,
  { programId, rango, ahora, cohorteId, area, corte, tramos }:
    { programId: string; rango: Rango; ahora: Date; cohorteId?: string | null; area?: "paid"; corte?: CortePauta | null; tramos: readonly Rango[] },
): Promise<{ tramo: Rango; grupo: GrupoDeCitas }[]> {
  const [citas, diasParaMadurar] = await Promise.all([
    leerCitasDelGrupo(db, { programId, rango, cohorteId, area, corte }),
    diasParaMadurarDe(db, programId),
  ]);
  const hoy = diaDeCalendario(ahora);
  return tramos.map((tramo) => ({
    tramo,
    grupo: calcularTasasDelGrupo({
      citas: citas.filter((c) => {
        const dia = diaDeCalendario(c.instante);
        return dia >= tramo.desde && dia <= tramo.hasta;
      }),
      rango: tramo,
      hoy,
      ahora,
      diasParaMadurar,
    }),
  }));
}
