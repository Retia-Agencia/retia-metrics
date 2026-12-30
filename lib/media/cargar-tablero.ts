import { and, asc, count, desc, eq, gte, isNull, or, sql } from "drizzle-orm";
import type { Rol } from "@/lib/auth/roles";
import { casaSinTildes } from "@/lib/busqueda-sin-tildes";
import { creadores, guiones, piezas, tiposPieza } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { sumarDias } from "@/lib/dias-habiles";
import { medianocheDeBogota } from "@/lib/format";
import { vigente } from "@/lib/queries/vigente";
import { ESTADOS_DE_PIEZA, estaAtrasada, estadoDePieza, type EstadoDePieza } from "./estado-de-pieza";
import { siguePorGrabar } from "./guiones-por-grabar";
import { inicioDeTexto } from "./inicio-del-guion";
import { condicionesDePiezas, filtroDePiezasDesdeUrl } from "./lista-de-piezas";
import { SIN_PROGRAMA } from "./pestanas";
import { creadoresVisibles, tiposDePieza } from "./piezas";

/** Media › Hoy › Tablero (ticket 588): cada video en su columna. */

/** Un guion sin grabar todavía no es una pieza: `guionado` reúne esos guiones y las piezas sin ningún hecho. */
export const COLUMNAS_DEL_TABLERO = ["guionado", ...ESTADOS_DE_PIEZA] as const;
export type ColumnaDelTablero = (typeof COLUMNAS_DEL_TABLERO)[number];

/** Más tarjetas no se leen de un vistazo. La cuenta de la columna sí es completa. */
export const TARJETAS_POR_COLUMNA = 30;
/** Lo publicado antes vive en Resultados. */
export const DIAS_DE_PUBLICADO = 30;

export interface TarjetaDelTablero {
  id: string;
  /** Un guion abre en Por grabar; una pieza, en su panel. */
  clase: "guion" | "pieza";
  titulo: string;
  inicio: string | null;
  creadorId: string;
  creador: string;
  tipo: string | null;
  atrasada: boolean;
  /** Volvió al editor con una corrección pendiente. */
  porCorregir: boolean;
}

export async function cargarTablero(db: Db, { userId, rol, pedido, hoy }: { userId: string; rol: Rol; pedido: Record<string, string | undefined>; hoy: string }) {
  const visibles = await creadoresVisibles({ id: userId, rol }, db);
  const delPrograma = pedido.programa
    ? visibles.filter((creador) => (pedido.programa === SIN_PROGRAMA ? creador.programId === null : creador.programId === pedido.programa))
    : visibles;
  // Un programa que no ve se ignora, como un creador que no ve.
  const lista = delPrograma.length > 0 ? delPrograma : visibles;
  const leido = filtroDePiezasDesdeUrl(pedido);
  // `pieza` abre el panel: no filtra el tablero.
  const filtro = { ...leido, piezaId: null, creadorId: lista.some(({ id }) => id === leido.creadorId) ? leido.creadorId : null };
  const ids = filtro.creadorId ? [filtro.creadorId] : lista.map(({ id }) => id);
  // Un guion sin grabar no tiene mes, red, tipo ni estado: con uno de esos filtros no sale.
  const conGuiones = !filtro.estado && !filtro.atrasada && !filtro.mes && !filtro.grabacion && !filtro.tipoId && !filtro.red;
  const buscaEnElPasado = Boolean(filtro.mes || filtro.grabacion || filtro.q);
  const recientes = or(isNull(piezas.publicadaEn), gte(piezas.publicadaEn, medianocheDeBogota(sumarDias(hoy, -DIAS_DE_PUBLICADO))));
  const queGuiones = and(siguePorGrabar(db, ids), filtro.q ? or(casaSinTildes(guiones.titulo, filtro.q), casaSinTildes(creadores.nombre, filtro.q)) : undefined);

  const [filas, porGrabar, [{ n: cuantosPorGrabar }], tipos] = await Promise.all([
    db
      .select({
        id: piezas.id, titulo: piezas.nombre, creadorId: piezas.creadorId, creador: creadores.nombre, tipo: tiposPieza.nombre, inicio: inicioDeTexto,
        crudoUrl: piezas.crudoUrl, enviadaEn: piezas.enviadaEn, editadaEn: piezas.editadaEn, aprobadaEn: piezas.aprobadaEn, publicadaEn: piezas.publicadaEn,
        permanente: piezas.permanente, fechaPublicacion: piezas.fechaPublicacion, notaDeCorreccion: piezas.notaDeCorreccion,
      })
      .from(piezas)
      .innerJoin(creadores, eq(creadores.id, piezas.creadorId))
      .innerJoin(tiposPieza, eq(tiposPieza.id, piezas.tipoId))
      .leftJoin(guiones, eq(guiones.id, piezas.guionId))
      .where(and(vigente(piezas), ...condicionesDePiezas(db, ids, filtro, hoy), buscaEnElPasado ? undefined : recientes))
      // Lo que sale antes, primero; lo publicado, de lo más reciente a lo más viejo.
      .orderBy(desc(piezas.publicadaEn), sql`${piezas.fechaPublicacion} asc nulls last`, asc(piezas.createdAt), asc(piezas.id)),
    conGuiones
      ? db
        .select({ id: guiones.id, titulo: guiones.titulo, creadorId: guiones.creadorId, creador: creadores.nombre, inicio: inicioDeTexto })
        .from(guiones)
        .innerJoin(creadores, eq(creadores.id, guiones.creadorId))
        .where(queGuiones)
        .orderBy(asc(guiones.createdAt), asc(guiones.id))
        .limit(TARJETAS_POR_COLUMNA)
      : [],
    conGuiones ? db.select({ n: count() }).from(guiones).innerJoin(creadores, eq(creadores.id, guiones.creadorId)).where(queGuiones) : [{ n: 0 }],
    tiposDePieza(db),
  ]);

  const tarjetas = new Map<ColumnaDelTablero, TarjetaDelTablero[]>(COLUMNAS_DEL_TABLERO.map((columna) => [columna, []]));
  for (const fila of filas) {
    const estado: EstadoDePieza | null = estadoDePieza(fila);
    tarjetas.get(estado ?? "guionado")!.push({
      id: fila.id, clase: "pieza", titulo: fila.titulo, inicio: fila.inicio, creadorId: fila.creadorId, creador: fila.creador, tipo: fila.tipo,
      atrasada: estaAtrasada(fila, hoy), porCorregir: estado === "enviado" && fila.notaDeCorreccion !== null,
    });
  }
  const guionadas = tarjetas.get("guionado")!;
  const totalGuionado = guionadas.length + cuantosPorGrabar;
  guionadas.push(...porGrabar.map((guion): TarjetaDelTablero => ({ ...guion, clase: "guion", tipo: null, atrasada: false, porCorregir: false })));

  return {
    columnas: COLUMNAS_DEL_TABLERO.filter((columna) => !filtro.estado || columna === filtro.estado).map((columna) => {
      const suyas = tarjetas.get(columna)!;
      return { id: columna, total: columna === "guionado" ? totalGuionado : suyas.length, tarjetas: suyas.slice(0, TARJETAS_POR_COLUMNA) };
    }),
    creadores: lista.filter(({ activo }) => activo).map(({ id, nombre }) => ({ id, nombre })),
    creadorId: filtro.creadorId,
    /** Lo que otra pantalla pidió ver y no tiene control propio aquí. */
    filtro: { mes: filtro.mes, estado: filtro.estado, grabacion: filtro.grabacion !== null, otros: filtro.atrasada || filtro.tipoId !== null || filtro.red !== null },
    soloRecientes: !buscaEnElPasado,
    tipos: tipos.filter(({ activo }) => activo).map(({ id, nombre }) => ({ id, nombre })),
  };
}
export type TableroVista = Awaited<ReturnType<typeof cargarTablero>>;
