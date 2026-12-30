import { and, asc, eq, gt, gte, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import type { Rol } from "@/lib/auth/roles";
import { casaSinTildes } from "@/lib/busqueda-sin-tildes";
import { creadores, guiones, piezas, tiposPieza } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { sumarDias } from "@/lib/dias-habiles";
import { medianocheDeBogota } from "@/lib/format";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { ESTADOS_DE_PIEZA, condicionDeAtrasada, estadoDePiezaSql } from "./estado-de-pieza";
import { siguePorGrabar } from "./guiones-por-grabar";
import { condicionesDePiezas, filtroDePiezasDesdeUrl } from "./lista-de-piezas";
import { SIN_PROGRAMA } from "./pestanas";
import { creadoresVisibles, tiposDePieza } from "./piezas";

/** Media › Hoy › Tablero (ticket 588): cada video en su columna. */

/** Un guion sin grabar todavía no es una pieza: `guionado` reúne esos guiones y las piezas sin ningún hecho. */
export const COLUMNAS_DEL_TABLERO = ["guionado", ...ESTADOS_DE_PIEZA] as const;
export type ColumnaDelTablero = (typeof COLUMNAS_DEL_TABLERO)[number];

/** Las que llegan de una columna por vez: la primera página y cada una que se pide al bajar. Llenan una pantalla con margen. */
export const TARJETAS_POR_PAGINA = 30;
/** Lo publicado antes vive en Resultados. */
export const DIAS_DE_PUBLICADO = 30;

export interface TarjetaDelTablero {
  id: string;
  /** Un guion abre en Por grabar; una pieza, en su panel. */
  clase: "guion" | "pieza";
  titulo: string;
  creadorId: string;
  creador: string;
  tipo: string | null;
  atrasada: boolean;
  /** Volvió al editor con una corrección pendiente. */
  porCorregir: boolean;
}

type Pedido = Record<string, string | undefined>;
type Entrada = { userId: string; rol: Rol; pedido: Pedido; hoy: string };
type Vista = ReturnType<typeof vistaDelTablero>;

/** Qué se ve con ese pedido, dentro de los creadores que ve quien pregunta. */
function vistaDelTablero(visibles: Awaited<ReturnType<typeof creadoresVisibles>>, pedido: Pedido) {
  const lista = pedido.programa
    ? visibles.filter((creador) => (pedido.programa === SIN_PROGRAMA ? creador.programId === null : creador.programId === pedido.programa))
    : visibles;
  const leido = filtroDePiezasDesdeUrl(pedido);
  // `pieza` abre el panel: no filtra el tablero.
  const filtro = { ...leido, piezaId: null, creadorId: lista.some(({ id }) => id === leido.creadorId) ? leido.creadorId : null };
  return { lista, filtro, ids: filtro.creadorId ? [filtro.creadorId] : lista.map(({ id }) => id), buscaEnElPasado: Boolean(filtro.mes || filtro.grabacion || filtro.q) };
}

/**
 * Las tarjetas de cada columna desde `offset`, con cuántas tiene la columna entera. La columna, el orden, la cuenta y el corte los
 * resuelve la base en una sola consulta: guiones y piezas son una sola lista, así Guionado pagina sin saltos ni repetidos.
 *
 * Límite conocido, el mismo de Deals: el offset cuenta sobre el orden de ahora. Si alguien mueve un video entre una página y la
 * siguiente, una tarjeta puede saltarse hasta recargar.
 */
async function leerColumnas(db: Db, { filtro, ids, buscaEnElPasado }: Vista, hoy: string, { columna, offset = 0 }: { columna?: ColumnaDelTablero; offset?: number } = {}) {
  // Un guion sin grabar no tiene mes, red, tipo ni estado: con uno de esos filtros no sale.
  const conGuiones = !filtro.estado && !filtro.atrasada && !filtro.mes && !filtro.grabacion && !filtro.tipoId && !filtro.red;
  const recientes = or(isNull(piezas.publicadaEn), gte(piezas.publicadaEn, medianocheDeBogota(sumarDias(hoy, -DIAS_DE_PUBLICADO))));
  const dePiezas = db
    .select({
      id: sql<string>`${piezas.id}`.as("id"),
      clase: sql<TarjetaDelTablero["clase"]>`'pieza'`.as("clase"),
      columna: sql<ColumnaDelTablero>`coalesce(${estadoDePiezaSql()}, 'guionado')`.as("columna"),
      titulo: sql<string>`${piezas.nombre}`.as("titulo"),
      creadorId: sql<string>`${piezas.creadorId}`.as("creador_id"),
      creador: sql<string>`${creadores.nombre}`.as("creador"),
      tipo: sql<string | null>`${tiposPieza.nombre}`.as("tipo"),
      atrasada: sql<boolean>`coalesce(${condicionDeAtrasada(hoy)}, false)`.as("atrasada"),
      conNota: sql<boolean>`${isNotNull(piezas.notaDeCorreccion)}`.as("con_nota"),
      publicadaEn: sql`${piezas.publicadaEn}`.as("publicada_en"),
      dia: sql`${piezas.fechaPublicacion}`.as("dia"),
      creadaEn: sql`${piezas.createdAt}`.as("creada_en"),
    })
    .from(piezas)
    .innerJoin(creadores, eq(creadores.id, piezas.creadorId))
    .innerJoin(tiposPieza, eq(tiposPieza.id, piezas.tipoId))
    .leftJoin(guiones, eq(guiones.id, piezas.guionId))
    .where(and(vigente(piezas), ...condicionesDePiezas(db, ids, filtro, hoy), buscaEnElPasado ? undefined : recientes));
  const porGrabar = db
    .select({
      id: sql<string>`${guiones.id}`.as("id"),
      clase: sql<TarjetaDelTablero["clase"]>`'guion'`.as("clase"),
      columna: sql<ColumnaDelTablero>`'guionado'`.as("columna"),
      titulo: sql<string>`${guiones.titulo}`.as("titulo"),
      creadorId: sql<string>`${guiones.creadorId}`.as("creador_id"),
      creador: sql<string>`${creadores.nombre}`.as("creador"),
      tipo: sql<string | null>`null::text`.as("tipo"),
      atrasada: sql<boolean>`false`.as("atrasada"),
      conNota: sql<boolean>`false`.as("con_nota"),
      publicadaEn: sql`null::timestamptz`.as("publicada_en"),
      dia: sql`null::date`.as("dia"),
      creadaEn: sql`${guiones.createdAt}`.as("creada_en"),
    })
    .from(guiones)
    .innerJoin(creadores, eq(creadores.id, guiones.creadorId))
    .where(conGuiones ? and(siguePorGrabar(db, ids), filtro.q ? or(casaSinTildes(guiones.titulo, filtro.q), casaSinTildes(creadores.nombre, filtro.q)) : undefined) : sql`false`);
  const videos = dePiezas.unionAll(porGrabar).as("videos");
  // Primero las piezas y después los guiones. Lo que sale antes, primero; lo publicado, de lo más reciente a lo más viejo.
  const orden = sql`${videos.clase} desc, ${videos.publicadaEn} desc, ${videos.dia} asc nulls last, ${videos.creadaEn}, ${videos.id}`;
  const numerados = db
    .select({
      id: videos.id, clase: videos.clase, columna: videos.columna, titulo: videos.titulo, creadorId: videos.creadorId, creador: videos.creador,
      tipo: videos.tipo, atrasada: videos.atrasada, conNota: videos.conNota,
      lugar: sql<number>`(row_number() over (partition by ${videos.columna} order by ${orden}))::int`.as("lugar"),
      cantidad: sql<number>`(count(*) over (partition by ${videos.columna}))::int`.as("cantidad"),
      huella: sql<string>`(sum(hashtext(concat_ws('|', ${videos.id}, ${videos.titulo}, ${videos.tipo}, ${videos.dia}, ${videos.publicadaEn}, ${videos.conNota}))) over (partition by ${videos.columna}))::text`.as("huella"),
    })
    .from(videos)
    .where(and(incluyendoAnulados(videos), columna ? eq(videos.columna, columna) : undefined))
    .as("numerados");
  const filas = await db.select().from(numerados)
    .where(and(incluyendoAnulados(numerados), gt(numerados.lugar, offset), lte(numerados.lugar, offset + TARJETAS_POR_PAGINA)))
    .orderBy(asc(numerados.lugar));

  return (clave: ColumnaDelTablero) => {
    const suyas = filas.filter((fila) => fila.columna === clave);
    return {
      tarjetas: suyas.map(({ id, clase, titulo, creadorId, creador, tipo, atrasada, conNota }): TarjetaDelTablero => ({
        id, clase, titulo, creadorId, creador, tipo, atrasada, porCorregir: clave === "enviado" && conNota,
      })),
      cantidad: suyas[0]?.cantidad ?? 0,
      /** Cambia si cambia cualquier tarjeta de la columna, también una que no llegó en esta página. */
      huella: suyas[0]?.huella ?? "",
    };
  };
}

export async function cargarTablero(db: Db, { userId, rol, pedido, hoy }: Entrada) {
  const vista = vistaDelTablero(await creadoresVisibles({ id: userId, rol }, db), pedido);
  const { lista, filtro, buscaEnElPasado } = vista;
  const [columnaDe, tipos] = await Promise.all([leerColumnas(db, vista, hoy), tiposDePieza(db)]);

  return {
    columnas: COLUMNAS_DEL_TABLERO.filter((columna) => !filtro.estado || columna === filtro.estado).map((clave) => ({ clave, ...columnaDe(clave) })),
    creadores: lista.filter(({ activo }) => activo).map(({ id, nombre }) => ({ id, nombre })),
    creadorId: filtro.creadorId,
    /** Lo que otra pantalla pidió ver y no tiene control propio aquí. */
    filtro: { mes: filtro.mes, estado: filtro.estado, grabacion: filtro.grabacion !== null, otros: filtro.atrasada || filtro.tipoId !== null || filtro.red !== null },
    /** Hasta cuántos días atrás llega Publicado; nulo, sin límite. */
    diasDePublicado: buscaEnElPasado ? null : DIAS_DE_PUBLICADO,
    tipos: tipos.filter(({ activo }) => activo).map(({ id, nombre }) => ({ id, nombre })),
  };
}
export type TableroVista = Awaited<ReturnType<typeof cargarTablero>>;

/** La página siguiente de UNA columna, con los mismos filtros, alcance y orden de `cargarTablero`. */
export async function masDelTablero(db: Db, { userId, rol, pedido, hoy, columna, offset }: Entrada & { columna: ColumnaDelTablero; offset: number }) {
  const vista = vistaDelTablero(await creadoresVisibles({ id: userId, rol }, db), pedido);
  const { tarjetas, cantidad } = (await leerColumnas(db, vista, hoy, { columna, offset }))(columna);
  const siguienteOffset = offset + tarjetas.length;
  return { tarjetas, siguienteOffset, hayMas: siguienteOffset < cantidad };
}
