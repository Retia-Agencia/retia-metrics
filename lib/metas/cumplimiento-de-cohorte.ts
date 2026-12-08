import type { CortePauta } from "@/lib/queries/atribucion-de-pauta";
import { and, eq } from "drizzle-orm";
import { objetivosDeCohortes } from "@/lib/catalogo/objetivos";
import { db as dbDeLaApp } from "@/lib/db";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { cohorts } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { diasHabilesEntre, esperadoLineal } from "@/lib/dias-habiles";
import { cohorteActiva, type Cohorte } from "@/lib/queries/cohortes";
import { columnasCohorteConEstado } from "@/lib/cohortes/estado";
import { dineroDeVentas } from "@/lib/queries/dinero-de-ventas";
import { agendasDeLaCohorte, agendasDePauta } from "@/lib/queries/hechos/agenda";
import { gastoConvertido } from "@/lib/queries/hechos/gasto";
import { listar as listarVentas } from "@/lib/queries/hechos/venta";
import { listaDeMetrica, type Metrica } from "@/lib/queries/metricas-con-filas";
import type { NivelPauta, PasoPauta } from "@/lib/queries/roas-de-pauta";
import { leerProyeccion, type ValorDeProyeccion } from "@/lib/queries/proyeccion";
import { ventasDeLaCohorte } from "@/lib/queries/ventas-de-la-cohorte";

import { ROTULO_DE_TONO, UMBRAL_EN_META, UMBRAL_EN_SEGUIMIENTO } from "@/lib/metricas/cifra";
import { precioDeReferenciaDelCiclo } from "@/lib/cohortes/precio-de-referencia";

// La escala de estado vive UNA vez en la Cifra (419, DM-1); aquí solo se reexporta para quien ya la importaba.
export { UMBRAL_EN_META, UMBRAL_EN_SEGUIMIENTO };

export type EstadoDeCumplimiento = "en_meta" | "en_seguimiento" | "rezagado";

export const VARIANTE_POR_ESTADO = {
  en_meta: "exito",
  en_seguimiento: "alerta",
  rezagado: "peligro",
} as const;

export const ETIQUETA_POR_ESTADO: Record<EstadoDeCumplimiento, string> = {
  en_meta: ROTULO_DE_TONO[VARIANTE_POR_ESTADO.en_meta],
  en_seguimiento: ROTULO_DE_TONO[VARIANTE_POR_ESTADO.en_seguimiento],
  rezagado: ROTULO_DE_TONO[VARIANTE_POR_ESTADO.rezagado],
};

export function estadoDeCumplimiento({ llevamos, meta, esperado }: {
  llevamos: number;
  meta: number | null;
  esperado: number | null;
}): { estado: EstadoDeCumplimiento; ratio: number } | null {
  if (meta === null || meta <= 0 || esperado === null || esperado <= 0) return null;
  const ratio = (llevamos / meta) / (esperado / meta);
  if (llevamos >= meta || ratio >= UMBRAL_EN_META) return { estado: "en_meta", ratio };
  if (ratio >= UMBRAL_EN_SEGUIMIENTO) return { estado: "en_seguimiento", ratio };
  return { estado: "rezagado", ratio };
}

export interface MedidaDeCumplimiento {
  llevamos: number;
  meta: number;
  esperado: number | null;
  desfase: number | null;
  cumplimiento: ReturnType<typeof estadoDeCumplimiento>;
}

export interface BarraDeCumplimiento {
  cupos: MedidaDeCumplimiento;
  usd: MedidaDeCumplimiento | null;
}

export interface CumplimientoDeCohorteLeido {
  cohorte: {
    id: string;
    codigo: string;
    cierre: string | null;
    cerrada: boolean;
    /** El primer día que la lista de ventas de la cohorte tiene que cubrir: el inicio de ventas o una venta anterior (DA-2). */
    desdeLista: string;
  } | null;
  agendas: BarraDeCumplimiento | null;
  ventasPauta: BarraDeCumplimiento | null;
  ventasTotales: BarraDeCumplimiento | null;
  inversion: { llevamos: number; meta: number } | null;
  /**
   * Agendas por día (420, diseño §4.1): el promedio real de la cohorte, las agendadas de la barra entre los días hábiles
   * de la venta transcurridos (del inicio de ventas a hoy, o al cierre si ya cerró). Null si la venta no ha abierto.
   */
  agendasPorDia: { agendas: number; diasHabiles: number; valor: number | null } | null;
  requeridos: {
    agendasDia: ValorDeProyeccion;
    inversionDiaMeta: number | null;
    inversionDiaPromedio: number | null;
    /** El costo por agenda objetivo de la cohorte y el promedio real (gasto ÷ agendadas): las partes de la inversión. */
    costoPorAgendaMeta: number | null;
    costoPorAgendaPromedio: number | null;
    metaCumplida: boolean;
    cierre: string;
  } | null;
}

export interface EntradaDeCumplimiento {
  hoy: string;
  cohorte: (Pick<Cohorte, "id" | "codigo" | "metaCupos" | "fechaInicioVentas" | "fechaCierreVentas"> & { precioUsd: number | null }) | null;
  esActiva: boolean;
  ventasTotales: { cantidad: number; vendidoUsd: number };
  ventasPauta: { cantidad: number; vendidoUsd: number };
  agendas: number;
  /** Agendadas de Pauta de la cohorte (D-20, `agendasDePauta`): el denominador del costo promedio, igual que el costo por agenda del CRM. */
  agendasPauta: number;
  metas: { agendas: number | null; ventasPauta: number | null; costoPorAgenda: number | null; inversion: number | null };
  gastoCop: number;
  proyeccion: { agendasRequeridasDia: ValorDeProyeccion; faltan: number } | null;
  /** Los días de las ventas de la cohorte, para que su lista arranque en la más vieja. */
  diasDeVenta?: readonly string[];
}

function medida(llevamos: number, meta: number, esperado: number | null): MedidaDeCumplimiento {
  return {
    llevamos,
    meta,
    esperado,
    desfase: esperado === null ? null : esperado - llevamos,
    cumplimiento: estadoDeCumplimiento({ llevamos, meta, esperado }),
  };
}

function esperado(meta: number, cohorte: NonNullable<EntradaDeCumplimiento["cohorte"]>, hoy: string): number | null {
  if (!cohorte.fechaInicioVentas || !cohorte.fechaCierreVentas) return null;
  return esperadoLineal({ meta, inicio: cohorte.fechaInicioVentas, cierre: cohorte.fechaCierreVentas, hasta: hoy });
}

/** Une cifras ya leidas sin base ni reloj. */
export function armarCumplimiento(entrada: EntradaDeCumplimiento): CumplimientoDeCohorteLeido {
  const c = entrada.cohorte;
  if (!c) return { cohorte: null, agendas: null, ventasPauta: null, ventasTotales: null, inversion: null, agendasPorDia: null, requeridos: null };
  const precioUsd = c.precioUsd;
  const cerrada = c.fechaCierreVentas !== null && entrada.hoy > c.fechaCierreVentas;
  const barraVentas = (datos: { cantidad: number; vendidoUsd: number }, meta: number): BarraDeCumplimiento => {
    const esperadoCupos = esperado(meta, c, entrada.hoy);
    const metaUsd = precioUsd === null ? null : meta * precioUsd;
    const esperadoUsd = esperadoCupos === null || precioUsd === null ? null : esperadoCupos * precioUsd;
    return {
      cupos: medida(datos.cantidad, meta, esperadoCupos),
      usd: metaUsd === null ? null : medida(datos.vendidoUsd, metaUsd, esperadoUsd),
    };
  };
  const metaAgendas = entrada.metas.agendas;
  const agendas = metaAgendas === null ? null : {
    cupos: medida(entrada.agendas, metaAgendas, esperado(metaAgendas, c, entrada.hoy)),
    usd: null,
  };
  const metaCumplida = metaAgendas !== null && entrada.agendas >= metaAgendas || entrada.proyeccion?.faltan === 0;
  const agendasDia = entrada.proyeccion?.agendasRequeridasDia ?? null;
  const valorAgendasDia = agendasDia?.valor ?? null;
  // La inversión es solo de pauta: se divide entre las agendadas de pauta, no entre las de todos los orígenes (503c).
  const costoPromedio = entrada.agendasPauta > 0 ? entrada.gastoCop / entrada.agendasPauta : null;
  const finDelRitmo = c.fechaCierreVentas !== null && c.fechaCierreVentas < entrada.hoy ? c.fechaCierreVentas : entrada.hoy;
  const diasDelRitmo = c.fechaInicioVentas && c.fechaInicioVentas <= entrada.hoy ? diasHabilesEntre(c.fechaInicioVentas, finDelRitmo) : null;
  return {
    cohorte: {
      id: c.id, codigo: c.codigo, cierre: c.fechaCierreVentas, cerrada,
      desdeLista: [...(c.fechaInicioVentas ? [c.fechaInicioVentas] : []), ...(entrada.diasDeVenta ?? [])].sort()[0] ?? entrada.hoy,
    },
    agendas,
    ventasPauta: entrada.metas.ventasPauta === null ? null : barraVentas(entrada.ventasPauta, entrada.metas.ventasPauta),
    ventasTotales: barraVentas(entrada.ventasTotales, c.metaCupos),
    inversion: entrada.metas.inversion === null ? null : { llevamos: entrada.gastoCop, meta: entrada.metas.inversion },
    agendasPorDia: diasDelRitmo === null ? null : {
      agendas: entrada.agendas,
      diasHabiles: diasDelRitmo,
      valor: diasDelRitmo > 0 ? entrada.agendas / diasDelRitmo : null,
    },
    requeridos: entrada.esActiva && !cerrada && c.fechaCierreVentas && agendasDia ? {
      agendasDia,
      inversionDiaMeta: valorAgendasDia === null || entrada.metas.costoPorAgenda === null
        ? null
        : valorAgendasDia * entrada.metas.costoPorAgenda,
      inversionDiaPromedio: valorAgendasDia === null || costoPromedio === null
        ? null
        : valorAgendasDia * costoPromedio,
      costoPorAgendaMeta: entrada.metas.costoPorAgenda,
      costoPorAgendaPromedio: costoPromedio,
      metaCumplida: Boolean(metaCumplida),
      cierre: c.fechaCierreVentas,
    } : null,
  };
}

async function cohorteElegida(programId: string, cohorteId: string | null, hoy: string, db: Db): Promise<Cohorte | null> {
  if (cohorteId === null) return cohorteActiva(programId, db, hoy);
  return unaVezPorSolicitud(db, claveDe("cohorteElegida", programId, cohorteId, hoy), async () => {
    const [fila] = await db.select(columnasCohorteConEstado(hoy)).from(cohorts).where(and(eq(cohorts.id, cohorteId), eq(cohorts.programId, programId))).limit(1);
    return fila ?? null;
  });
}

export async function leerCumplimientoDeCohorte(
  programId: string,
  cohorteId: string | null,
  hoy: string,
  db: Db = dbDeLaApp,
): Promise<CumplimientoDeCohorteLeido> {
  const [cohorte, activa] = await Promise.all([cohorteElegida(programId, cohorteId, hoy, db), cohorteActiva(programId, db, hoy)]);
  if (!cohorte) return armarCumplimiento({
    hoy, cohorte: null, esActiva: false,
    ventasTotales: { cantidad: 0, vendidoUsd: 0 }, ventasPauta: { cantidad: 0, vendidoUsd: 0 },
    agendas: 0, agendasPauta: 0, metas: { agendas: null, ventasPauta: null, costoPorAgenda: null, inversion: null },
    gastoCop: 0, proyeccion: null,
  });
  const rangoAgendas = cohorte.fechaInicioVentas ? { desde: cohorte.fechaInicioVentas, hasta: hoy } : null;
  const esActiva = activa?.id === cohorte.id;
  const cerrada = cohorte.fechaCierreVentas !== null && hoy > cohorte.fechaCierreVentas;
  const [ventasTotales, ventasPauta, agendas, agendasPauta, objetivos, proyeccion, precioUsd] = await Promise.all([
    ventasDeLaCohorte(db, cohorte.id, hoy),
    listarVentas(db, {
      programId,
      rango: { desde: "2000-01-01", hasta: hoy },
      filtros: { cohorte: [cohorte.id], area: ["paid"] },
      // Todas las ventas de la cohorte (DA-2). ponytail: tope de 10.000 ventas por cohorte; la escala de hoy es de cientos.
      pagina: { limite: 10_000, offset: 0 },
    }),
    rangoAgendas ? agendasDeLaCohorte(db, { programId, rango: rangoAgendas, cohorteId: cohorte.id }) : Promise.resolve(0),
    rangoAgendas ? agendasDePauta(db, { programId, rango: rangoAgendas, cohorteId: cohorte.id, agruparPor: [] })
      .then((filas) => filas.reduce((total, fila) => total + fila.agendas, 0)) : Promise.resolve(0),
    objetivosDeCohortes(db, [cohorte.id]),
    esActiva && !cerrada ? leerProyeccion({ programId, hoy }, db) : Promise.resolve(null),
    precioDeReferenciaDelCiclo(db, cohorte.id),
  ]);
  const activos = objetivos.filter((o) => o.activo);
  const meta = (metrica: typeof activos[number]["metrica"], area: typeof activos[number]["area"]) =>
    activos.find((o) => o.metrica === metrica && o.area === area)?.meta ?? null;
  const idsTotales = ventasTotales.map((venta) => venta.dealId);
  const idsPauta = ventasPauta.filas.map((venta) => venta.dealId);
  const necesitaGasto = cohorte.fechaInicioVentas !== null;
  const [dineroTotal, dineroPauta, gasto] = await Promise.all([
    dineroDeVentas(db, idsTotales),
    dineroDeVentas(db, idsPauta),
    necesitaGasto
      ? gastoConvertido(db, programId, { desde: cohorte.fechaInicioVentas!, hasta: hoy }, "COP")
      : Promise.resolve(null),
  ]);
  return armarCumplimiento({
    hoy,
    cohorte: { ...cohorte, precioUsd },
    esActiva,
    ventasTotales: { cantidad: ventasTotales.length, vendidoUsd: dineroTotal.vendido },
    ventasPauta: { cantidad: ventasPauta.filas.length, vendidoUsd: dineroPauta.vendido },
    agendas,
    agendasPauta,
    metas: {
      agendas: meta("agendas", null),
      ventasPauta: meta("cupos", "paid"),
      costoPorAgenda: meta("costo_por_agenda", null),
      inversion: meta("inversion", null),
    },
    // `gastoConvertido` conserva el nombre historico `totalUsd`, aunque el valor esta en `destino` (COP aqui).
    gastoCop: gasto?.totalUsd ?? 0,
    proyeccion: proyeccion ? { agendasRequeridasDia: proyeccion.agendasRequeridasDia, faltan: proyeccion.faltan } : null,
    diasDeVenta: ventasTotales.map((venta) => venta.dia),
  });
}

/**
 * La evidencia de una cifra de ventas (419): la primera página de la lista de ventas, del `desde` al `hasta` (hoy si
 * no se da), con la cohorte y el área si la cifra las tiene. La usan las barras del cumplimiento (desde la venta más
 * vieja de la cohorte) y las celdas de ventas de la tabla semanal de Pauta (cada semana). Cuenta lo mismo que la
 * cifra: lo vigilan `tests/cumplimiento-evidencia.test.ts` y `tests/pauta-semanal.test.ts`. Solo para quien
 * abre la lista de ventas (la llama la pantalla con esa capacidad ya decidida).
 */
export async function leerEvidenciaDeVentas(
  args: ArgsDeEvidencia,
  db: Db = dbDeLaApp,
) {
  return leerEvidencia("cierres", args, db);
}

type ArgsDeEvidencia = { programId: string; cohorteId: string | null; desde: string; hasta?: string; hoy: string; area?: "paid"; corte?: CortePauta | null; pauta?: { nivel: NivelPauta; paso: PasoPauta } };

/**
 * La primera página de cualquier lista del Hub, con los mismos filtros que la cifra que la abre (419): la usan las
 * celdas de la tabla semanal de Pauta (agendas, ventas y el grupo de citas de Paid). Que cuente lo mismo que su celda
 * lo vigila `tests/pauta-semanal.test.ts`.
 */
export async function leerEvidencia(metrica: Metrica, args: ArgsDeEvidencia, db: Db = dbDeLaApp) {
  const [seccion] = await listaDeMetrica(metrica, {
    programId: args.programId,
    rango: { desde: args.desde, hasta: args.hasta ?? args.hoy },
    cohorteId: args.cohorteId,
    hoy: args.hoy,
    ...(args.area ? { area: args.area } : {}),
    ...(args.corte ? { corte: args.corte } : {}),
    ...(args.pauta ?? {}),
  }, 1, db);
  return seccion;
}
