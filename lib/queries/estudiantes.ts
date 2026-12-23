import { and, eq, inArray, max, min } from "drizzle-orm";
import { abonos, cohorts, dealLineas, deals, leads, programs, skus, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { EtapaDeal } from "@/lib/deals/etapas";
import { etapaVendida } from "@/lib/queries/metricas-filtros";
import { hoyEnBogota } from "@/lib/format";
import { carteraVencida } from "@/lib/queries/cartera";
import { cohortesDelFiltro, filtroDeCohortes, type FiltroDeCohorte } from "@/lib/queries/deal-en-ciclo";
import { lineaDelFiltro } from "@/lib/queries/filtros-de-sku";
import { saldosDeDeals, type SaldoDeDeal } from "@/lib/queries/saldo";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";

/**
 * Los estudiantes de un programa: **una consulta sobre `etapa`, no una tabla ni una columna**
 * (ticket 063). Un estudiante es un deal vigente en Ganado Pago Parcial o Ganado Pagado Completo: la misma
 * definicion que una venta (352, `etapaVendida`). Las listas por
 * programa y por cohorte son filtros de esta misma consulta.
 *
 * El programa es frontera (ADR 0043): recibe UNO y no admite "todos". La cohorte, si se pide,
 * se filtra dentro de ese programa, así que una cohorte ajena no devuelve nada.
 */

export interface Estudiante {
  dealId: string;
  leadId: string;
  nombre: string | null;
  email: string;
  /** Teléfono tal como lo guarda el lead (lo usa la descarga CSV de Students, ticket 518). */
  telefono: string | null;
  /** Documento de identidad normalizado (ticket 517), o `null`. */
  cedula: string | null;
  /** `programs.exige_cedula` del programa de la lista. */
  exigeCedula: boolean;
  etapa: EtapaDeal;
  cohortId: string | null;
  codigoCohorte: string | null;
  ownerUserId: string | null;
  ownerNombre: string | null;
  onboardedAt: Date | null;
  acuerdoPago: string | null;
  fechaLimitePago: string | null;
  /** Fecha (`YYYY-MM-DD`) del primer y del último abono vigente del deal; `null` sin abonos. */
  primerPago: string | null;
  ultimoPago: string | null;
}

export interface FiltroSkuStudents {
  cicloId?: FiltroDeCohorte;
  nombreSku?: string | null;
  skuId?: string | null;
}

export function lineaVendidaCasaFiltro(
  linea: { estado: "vendida" | "propuesta"; cicloId: string; skuSlug: string; skuId: string },
  filtro: FiltroSkuStudents,
): boolean {
  return linea.estado === "vendida"
    && lineaDelFiltro(linea, { cohorteId: filtro.cicloId, nombreDeSku: filtro.nombreSku, skuId: filtro.skuId });
}

export async function estudiantesDe(db: Db, programId: string, filtro: FiltroSkuStudents = {}): Promise<Estudiante[]> {
  const ciclos = cohortesDelFiltro(filtro.cicloId);
  const filtraLineas = ciclos.length > 0 || filtro.nombreSku || filtro.skuId;
  const dealsConLinea = filtraLineas
    ? db.select({ dealId: dealLineas.dealId })
      .from(dealLineas)
      .innerJoin(skus, and(eq(skus.id, dealLineas.skuId), eq(skus.programId, dealLineas.programId)))
      .where(and(
        eq(dealLineas.programId, programId),
        vigente(dealLineas),
        ciclos.length > 0 ? inArray(skus.cohortId, [...ciclos]) : undefined,
        filtro.nombreSku ? eq(skus.slug, filtro.nombreSku) : undefined,
        filtro.skuId ? eq(skus.id, filtro.skuId) : undefined,
      ))
    : null;
  // Las fechas de pago en la misma lectura, agregadas por deal (una ida a la base, no una por estudiante).
  const pagos = db.select({ dealId: abonos.dealId, primer: min(abonos.fecha).as("primer"), ultimo: max(abonos.fecha).as("ultimo") })
    .from(abonos)
    .where(and(eq(abonos.programId, programId), vigente(abonos)))
    .groupBy(abonos.dealId)
    .as("pagos_del_estudiante");
  return db
    .select({
      dealId: deals.id,
      leadId: deals.leadId,
      nombre: leads.nombre,
      email: leads.emailNormalizado,
      telefono: leads.telefono,
      cedula: leads.cedula,
      exigeCedula: programs.exigeCedula,
      etapa: deals.etapa,
      cohortId: deals.cohortId,
      codigoCohorte: cohorts.codigo,
      ownerUserId: deals.ownerUserId,
      ownerNombre: users.nombre,
      onboardedAt: deals.onboardedAt,
      acuerdoPago: deals.acuerdoPago,
      fechaLimitePago: deals.fechaLimitePago,
      primerPago: pagos.primer,
      ultimoPago: pagos.ultimo,
    })
    .from(deals)
    .innerJoin(leads, eq(leads.id, deals.leadId))
    .innerJoin(programs, eq(programs.id, deals.programId))
    .leftJoin(cohorts, eq(cohorts.id, deals.cohortId))
    .leftJoin(users, eq(users.id, deals.ownerUserId))
    .leftJoin(pagos, eq(pagos.dealId, deals.id))
    .where(
      and(
        eq(deals.programId, programId),
        etapaVendida(),
        vigente(deals),
        incluyendoAnulados(pagos),
        dealsConLinea ? inArray(deals.id, dealsConLinea) : undefined,
      ),
    )
    .orderBy(leads.emailNormalizado);
}

/** Un estudiante como lo muestra la tab Students (ticket 099). */
export interface FilaStudents extends Estudiante {
  saldo: SaldoDeDeal | null;
  /** Solo si está en cartera vencida (`carteraVencida`, ADR 0053): la fecha contra la que venció y cuánto. */
  vencido: { fechaLimite: string; fechaPropia: boolean; diasDeAtraso: number } | null;
}

export interface FiltroStudents {
  /** Nulo = todos los SKU y ciclos del programa; con varios, la línea es de alguno. */
  cicloId?: FiltroDeCohorte;
  nombreSku?: string | null;
  skuId?: string | null;
  onboarded?: OnboardingStudents | null;
  /**
   * Solo los estudiantes de ESTE dueño (ticket 172, "Mis students" de Mi espacio). Nulo
   * = todos los del programa. El programa sigue siendo frontera; esto solo acota al
   * closer dentro de su programa.
   */
  ownerUserId?: string | null;
  /**
   * Los leads que casan con la búsqueda (`leadsQueCasan`): si es un `Set`, solo pasan los
   * estudiantes cuyo lead está ahí; `null` = sin búsqueda, no filtra.
   */
  leadsCasan?: Set<string> | null;
  /** El orden de la lista; por defecto el de siempre (por correo). */
  orden?: OrdenStudents;
}

/** Los órdenes de la tab Students (ticket o8-busqueda). El primero es el de por defecto. */
export const ORDENES_STUDENTS = [
  { value: "correo:asc", label: "Correo: A → Z" },
  { value: "nombre:asc", label: "Nombre: A → Z" },
  { value: "nombre:desc", label: "Nombre: Z → A" },
  { value: "saldo:desc", label: "Saldo: mayor primero" },
  { value: "saldo:asc", label: "Saldo: menor primero" },
  { value: "primer_pago:asc", label: "Primer pago: más antiguo primero" },
  { value: "primer_pago:desc", label: "Primer pago: más reciente primero" },
  { value: "ultimo_pago:desc", label: "Último pago: más reciente primero" },
] as const;

export type OrdenStudents = (typeof ORDENES_STUDENTS)[number]["value"];
export const VALORES_ORDEN_STUDENTS = ORDENES_STUDENTS.map((opcion) => opcion.value) as unknown as readonly [
  OrdenStudents,
  ...OrdenStudents[],
];
export const ONBOARDING_STUDENTS = ["si", "no"] as const;
type OnboardingStudents = (typeof ONBOARDING_STUDENTS)[number];

const ORDEN_STUDENTS_POR_DEFECTO: OrdenStudents = "correo:asc";

export interface CohorteParaFiltroStudents {
  id: string;
}

/** La única interpretación de los filtros de Students, compartida por la página y el MCP. */
export function resolverFiltroStudents<T extends CohorteParaFiltroStudents>(args: {
  cohortes: readonly T[];
  opcionesSku?: readonly { id: string | null; slug: string | null }[];
  cohorte?: string;
  ciclo?: string;
  nombreSku?: string;
  sku?: string;
  onboarding?: string;
  orden?: string;
  leadsCasan?: Set<string> | null;
}) {
  const pedidas = (args.ciclo ?? args.cohorte ?? "").split(",");
  // Un id que no es del programa no filtra: como `todas`, deja pasar todo.
  const cohortes = args.cohortes.filter((c) => pedidas.includes(c.id));
  const onboarding = ONBOARDING_STUDENTS.find((valor) => valor === args.onboarding) ?? null;
  const skuId = args.opcionesSku ? args.opcionesSku.find((sku) => sku.id === args.sku)?.id ?? null : args.sku ?? null;
  const nombreSku = args.opcionesSku ? args.opcionesSku.find((sku) => sku.slug === args.nombreSku)?.slug ?? null : args.nombreSku ?? null;
  const orden = ORDENES_STUDENTS.find((opcion) => opcion.value === args.orden)?.value
    ?? ORDEN_STUDENTS_POR_DEFECTO;
  return {
    cohortes,
    orden,
    filtro: {
      cicloId: filtroDeCohortes(cohortes.map((c) => c.id)),
      nombreSku,
      skuId,
      onboarded: onboarding,
      leadsCasan: args.leadsCasan ?? null,
      orden,
    } satisfies FiltroStudents,
  };
}

/**
 * La tab Students (ticket 099): los estudiantes con su saldo, su acuerdo de pago, si están en
 * cartera vencida y su onboarding. **Nada se recalcula aquí:** el saldo sale de `saldosDeDeals`
 * (ADR 0024) y lo vencido de `carteraVencida` (ADR 0053), las mismas cifras que ven la ficha,
 * el Kanban y el Inbox.
 */
export async function studentsDelPrograma(
  db: Db,
  programId: string,
  filtro: FiltroStudents = {},
  hoy: string = hoyEnBogota(),
): Promise<FilaStudents[]> {
  const todos = await estudiantesDe(db, programId, filtro);
  const porDueno = filtro.ownerUserId ? todos.filter((e) => e.ownerUserId === filtro.ownerUserId) : todos;
  // Búsqueda: solo los estudiantes cuyo lead casa (`leadsQueCasan`). `null` = sin búsqueda.
  const porBusqueda =
    filtro.leadsCasan == null ? porDueno : porDueno.filter((e) => filtro.leadsCasan!.has(e.leadId));
  const filas =
    filtro.onboarded == null ? porBusqueda : porBusqueda.filter((e) => (e.onboardedAt != null) === (filtro.onboarded === "si"));
  if (filas.length === 0) return [];

  const [saldos, cartera] = await Promise.all([
    saldosDeDeals(db, filas.map((f) => f.dealId)),
    carteraVencida(db, programId, hoy),
  ]);
  const vencidos = new Map(cartera.vencidos.map((v) => [v.dealId, { fechaLimite: v.fechaLimite, fechaPropia: v.fechaPropia, diasDeAtraso: v.diasDeAtraso }]));
  const conSaldo: FilaStudents[] = filas.map((f) => ({
    ...f,
    saldo: saldos.get(f.dealId) ?? null,
    vencido: vencidos.get(f.dealId) ?? null,
  }));
  // El orden se aplica en memoria sobre las filas ya cargadas (la escala lo permite). El de
  // por defecto (`correo:asc`) es el de siempre: `estudiantesDe` ya viene ordenado por correo.
  return ordenarStudents(conSaldo, filtro.orden ?? ORDEN_STUDENTS_POR_DEFECTO);
}

/**
 * El orden de la tab Students. `correo:asc` es el de siempre (y el que trae `estudiantesDe`),
 * así que no reordena. El saldo compara la cifra numérica (un saldo nulo va al final).
 */
function ordenarStudents(filas: FilaStudents[], orden: OrdenStudents): FilaStudents[] {
  if (orden === "correo:asc") return filas;
  const nombre = (f: FilaStudents) => (f.nombre ?? f.email).toLocaleLowerCase("es");
  const saldo = (f: FilaStudents) => f.saldo?.saldo ?? null;
  const copia = [...filas];
  switch (orden) {
    case "nombre:asc":
      return copia.sort((a, b) => nombre(a).localeCompare(nombre(b), "es"));
    case "nombre:desc":
      return copia.sort((a, b) => nombre(b).localeCompare(nombre(a), "es"));
    case "saldo:desc":
      return copia.sort((a, b) => (saldo(b) ?? -Infinity) - (saldo(a) ?? -Infinity));
    case "saldo:asc":
      return copia.sort((a, b) => (saldo(a) ?? Infinity) - (saldo(b) ?? Infinity));
    // Sin abonos va al final en los dos sentidos.
    case "primer_pago:asc":
      return copia.sort((a, b) => porFecha(a.primerPago, b.primerPago, 1));
    case "primer_pago:desc":
      return copia.sort((a, b) => porFecha(a.primerPago, b.primerPago, -1));
    case "ultimo_pago:desc":
      return copia.sort((a, b) => porFecha(a.ultimoPago, b.ultimoPago, -1));
  }
}

function porFecha(a: string | null, b: string | null, sentido: 1 | -1): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? -sentido : sentido;
}
