import { and, asc, count, desc, eq, exists, inArray, isNotNull, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { casaSinTildes } from "@/lib/busqueda-sin-tildes";
import { creadores, grabaciones, guiones, piezas, tiposPieza } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { vigente } from "@/lib/queries/vigente";
import { condicionDeAtrasada, condicionDeEstado, esEstadoDePieza, type EstadoDePieza } from "./estado-de-pieza";
import { esRedDeContenido } from "./redes";
import { COLUMNAS_DE_PIEZA, saleEnLaRed } from "./redes-de-pieza";
import type { CarpetaVista } from "./tipos-de-vista";

/**
 * La lista de piezas de /media y sus carpetas (tickets 321 y 333): filtros, orden, pagina y cuentas, todo en SQL
 * (contrato C-2, docs/_archivo/hub.md §8). Los links fijos no salen aquí: viven en la pestaña Creadores. El programa es
 * frontera: la lista solo ve piezas de los creadores que le pasa la pagina (`creadorIds`, ya filtrados por alcance y
 * programa), y un `creador` de la URL que no este ahi se ignora. Los parametros de la URL se validan contra listas
 * blancas: un valor raro vuelve al default, nunca llega a la consulta.
 */
export const ORDENES_DE_PIEZAS = [
  { value: "creada:desc", label: "Creación: más reciente" },
  { value: "creada:asc", label: "Creación: más antigua" },
  { value: "fecha:desc", label: "Publicación: más reciente" },
  { value: "fecha:asc", label: "Publicación: más antigua" },
  { value: "nombre:asc", label: "Nombre: A → Z" },
  { value: "nombre:desc", label: "Nombre: Z → A" },
  { value: "creador:asc", label: "Creador: A → Z" },
  { value: "creador:desc", label: "Creador: Z → A" },
] as const;
export type OrdenDePiezas = (typeof ORDENES_DE_PIEZAS)[number]["value"];
export const ORDEN_DE_PIEZAS_POR_DEFECTO: OrdenDePiezas = "creada:desc";
export const PIEZAS_POR_PAGINA = 15;

export interface FiltroDePiezas {
  /** Una sola pieza: es como otra pantalla abre su ficha. */
  piezaId: string | null;
  estado: EstadoDePieza | null;
  atrasada: boolean;
  /** 'AAAA-MM' de la fecha de publicación. */
  mes: string | null;
  creadorId: string | null;
  /** Una grabación, o `sin` para lo que no viene de ninguna. */
  grabacion: string | null;
  tipoId: string | null;
  red: string | null;
  q: string;
  orden: OrdenDePiezas;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** 'AAAA-MM', el valor del filtro por mes. */
export const MES = /^\d{4}-(0[1-9]|1[0-2])$/;

type Parametros = Record<string, string | string[] | undefined>;

/** Una sola interpretacion de los filtros guardados en la URL de /media. */
export function filtroDePiezasDesdeUrl(parametros: Parametros): FiltroDePiezas {
  const uno = (nombre: string) => {
    const v = parametros[nombre];
    return (Array.isArray(v) ? v[0] : v) ?? "";
  };
  const orden = ORDENES_DE_PIEZAS.find((o) => o.value === uno("orden"))?.value ?? ORDEN_DE_PIEZAS_POR_DEFECTO;
  return {
    piezaId: UUID.test(uno("pieza")) ? uno("pieza") : null,
    estado: esEstadoDePieza(uno("estado")) ? (uno("estado") as EstadoDePieza) : null,
    atrasada: uno("alerta") === "atrasada",
    mes: MES.test(uno("mes")) ? uno("mes") : null,
    creadorId: UUID.test(uno("creador")) ? uno("creador") : null,
    grabacion: uno("grabacion") === "sin" || UUID.test(uno("grabacion")) ? uno("grabacion") : null,
    tipoId: UUID.test(uno("tipo")) ? uno("tipo") : null,
    red: esRedDeContenido(uno("red")) ? uno("red") : null,
    q: uno("q").trim().slice(0, 80),
    orden,
  };
}

export function hayFiltroActivo(f: FiltroDePiezas): boolean {
  return f.piezaId !== null || f.estado !== null || f.atrasada || f.mes !== null || f.creadorId !== null || f.grabacion !== null
    || f.tipoId !== null || f.red !== null || f.q !== "";
}

function ordenSql(orden: OrdenDePiezas): SQL[] {
  const desempate = [desc(piezas.createdAt), asc(piezas.id)];
  switch (orden) {
    case "creada:desc": return desempate;
    case "creada:asc": return [asc(piezas.createdAt), asc(piezas.id)];
    // Las que no tienen fecha van al final en los dos sentidos.
    case "fecha:desc": return [sql`${piezas.fechaPublicacion} desc nulls last`, ...desempate];
    case "fecha:asc": return [sql`${piezas.fechaPublicacion} asc nulls last`, ...desempate];
    case "nombre:asc": return [asc(piezas.nombre), ...desempate];
    case "nombre:desc": return [desc(piezas.nombre), ...desempate];
    case "creador:asc": return [asc(creadores.nombre), ...desempate];
    case "creador:desc": return [desc(creadores.nombre), ...desempate];
  }
}

const mesDePublicacion = sql<string>`to_char(${piezas.fechaPublicacion}, 'YYYY-MM')`;
const otraPieza = alias(piezas, "otra_pieza");

export async function piezasDeMedia(
  db: Db,
  creadorIds: string[],
  filtro: FiltroDePiezas,
  hoy: string,
  pagina: number,
  porPagina: number = PIEZAS_POR_PAGINA,
) {
  if (creadorIds.length === 0) return { filas: [], total: 0, paginas: 1, pagina: 1 };
  // El predicado de vigencia va en CADA cadena, no izado: el guardian del ADR 0026 lee cadena por cadena.
  const condiciones = [
    inArray(piezas.creadorId, filtro.creadorId && creadorIds.includes(filtro.creadorId) ? [filtro.creadorId] : creadorIds),
    eq(piezas.permanente, false),
    filtro.piezaId ? eq(piezas.id, filtro.piezaId) : undefined,
    filtro.estado ? condicionDeEstado(filtro.estado) : undefined,
    filtro.atrasada ? condicionDeAtrasada(hoy) : undefined,
    filtro.mes ? eq(mesDePublicacion, filtro.mes) : undefined,
    filtro.grabacion === "sin" ? isNull(guiones.grabacionId) : filtro.grabacion ? eq(guiones.grabacionId, filtro.grabacion) : undefined,
    filtro.tipoId ? eq(piezas.tipoId, filtro.tipoId) : undefined,
    filtro.red ? saleEnLaRed(db, filtro.red) : undefined,
    filtro.q ? or(casaSinTildes(piezas.nombre, filtro.q), casaSinTildes(creadores.nombre, filtro.q), casaSinTildes(tiposPieza.nombre, filtro.q)) : undefined,
  ];
  const [{ n: total }] = await db
    .select({ n: count() })
    .from(piezas)
    .innerJoin(creadores, eq(creadores.id, piezas.creadorId))
    .innerJoin(tiposPieza, eq(tiposPieza.id, piezas.tipoId))
    .leftJoin(guiones, eq(guiones.id, piezas.guionId))
    .where(and(vigente(piezas), ...condiciones));
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const actual = Math.min(Math.max(1, pagina), paginas);
  const otraConElMismoGuion = db
    .select({ id: otraPieza.id })
    .from(otraPieza)
    .where(and(eq(otraPieza.guionId, piezas.guionId), ne(otraPieza.id, piezas.id), vigente(otraPieza), vigente(piezas)));
  const filas = await db
    .select({
      pieza: COLUMNAS_DE_PIEZA,
      texto: guiones.texto,
      origen: guiones.origen,
      compartido: sql<boolean>`${exists(otraConElMismoGuion)}`,
    })
    .from(piezas)
    .innerJoin(creadores, eq(creadores.id, piezas.creadorId))
    .innerJoin(tiposPieza, eq(tiposPieza.id, piezas.tipoId))
    .leftJoin(guiones, eq(guiones.id, piezas.guionId))
    .where(and(vigente(piezas), ...condiciones))
    .orderBy(...ordenSql(filtro.orden))
    .limit(porPagina)
    .offset((actual - 1) * porPagina);
  return {
    filas: filas.map(({ pieza, texto, origen, compartido }) => ({
      ...pieza,
      guion: texto === null || origen === null ? null : { texto, origen, compartido },
    })),
    total,
    paginas,
    pagina: actual,
  };
}

const cuentasDeCarpeta = (hoy: string) => ({
  total: count(),
  publicadas: count(piezas.publicadaEn),
  atrasadas: sql<number>`count(*) filter (where ${condicionDeAtrasada(hoy)})`.mapWith(Number),
});

/**
 * Las carpetas de la pestaña Piezas: sin filtros, una por creador; con solo `creador`, una por grabación suya y `sin` para
 * lo demás. `null` = va la lista: hay otro filtro, no hay piezas, o la única carpeta sería `sin`.
 */
export async function carpetasDeMedia(
  db: Db,
  creadoresDeLaLista: { id: string; nombre: string }[],
  filtro: FiltroDePiezas,
  hoy: string,
): Promise<CarpetaVista[] | null> {
  if (creadoresDeLaLista.length === 0 || hayFiltroActivo({ ...filtro, creadorId: null })) return null;

  if (filtro.creadorId) {
    const filas = await db
      .select({ id: grabaciones.id, fecha: grabaciones.fecha, ...cuentasDeCarpeta(hoy) })
      .from(piezas)
      .leftJoin(guiones, eq(guiones.id, piezas.guionId))
      .leftJoin(grabaciones, and(eq(grabaciones.id, guiones.grabacionId), vigente(grabaciones)))
      .where(and(vigente(piezas), eq(piezas.permanente, false), eq(piezas.creadorId, filtro.creadorId)))
      .groupBy(grabaciones.id, grabaciones.fecha)
      // La más reciente primero y `sin` (fecha nula) al final.
      .orderBy(sql`${grabaciones.fecha} desc nulls last`, asc(grabaciones.id));
    if (!filas.some((fila) => fila.id !== null)) return null;
    return filas.map((fila) => ({ ...fila, id: fila.id ?? "sin", creador: null }));
  }

  const filas = await db
    .select({ id: piezas.creadorId, ...cuentasDeCarpeta(hoy) })
    .from(piezas)
    .where(and(vigente(piezas), eq(piezas.permanente, false), inArray(piezas.creadorId, creadoresDeLaLista.map((c) => c.id))))
    .groupBy(piezas.creadorId);
  const cuentas = new Map(filas.map((fila) => [fila.id, fila]));
  // En el orden de la lista de creadores (por nombre).
  const carpetas = creadoresDeLaLista.flatMap(({ id, nombre }) => {
    const fila = cuentas.get(id);
    return fila ? [{ ...fila, creador: nombre, fecha: null }] : [];
  });
  return carpetas.length > 0 ? carpetas : null;
}

/** Los meses ('AAAA-MM') con piezas de estos creadores, del más reciente al más antiguo: las opciones del filtro. */
export async function mesesConPiezas(db: Db, creadorIds: string[]): Promise<string[]> {
  if (creadorIds.length === 0) return [];
  const filas = await db
    .selectDistinct({ mes: mesDePublicacion })
    .from(piezas)
    .where(and(vigente(piezas), eq(piezas.permanente, false), isNotNull(piezas.fechaPublicacion), inArray(piezas.creadorId, creadorIds)))
    .orderBy(sql`1 desc`);
  return filas.map((fila) => fila.mes);
}

/** El día de la grabación pedida, solo si es de uno de estos creadores. */
export async function grabacionDeMedia(db: Db, creadorIds: string[], id: string): Promise<{ fecha: string } | null> {
  if (creadorIds.length === 0) return null;
  const [fila] = await db
    .select({ fecha: grabaciones.fecha })
    .from(grabaciones)
    .where(and(eq(grabaciones.id, id), inArray(grabaciones.creadorId, creadorIds), vigente(grabaciones)));
  return fila ?? null;
}
