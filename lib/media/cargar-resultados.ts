import { and, between, desc, eq, inArray, isNotNull, max } from "drizzle-orm";
import type { Rol } from "@/lib/auth/roles";
import { piezas } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ultimoDiaDelMes } from "@/lib/dias-habiles";
import { resultadosDePiezas, type ResultadoDePieza } from "@/lib/queries/resultados-de-pieza";
import { vigente } from "@/lib/queries/vigente";
import { elegirCreadores, opcionesDelFiltro } from "./cargar-agenda";
import { condicionDeEstado } from "./estado-de-pieza";
import { inicioDelGuion } from "./inicio-del-guion";
import { MES } from "./lista-de-piezas";
import { CARTAS_POR_PAGINA, paginaDeCartas } from "./pagina-de-cartas";
import { creadoresVisibles, programasQueLimitan } from "./piezas";
import type { FiltroDeCreadores } from "./tipos-de-parrilla";

/** Media › Resultados (ticket 333): lo publicado en un mes y lo que trajo cada pieza. */

export const ORDENES_DE_RESULTADOS = [
  { value: "leads", label: "Más leads" },
  { value: "citas", label: "Más citas" },
  { value: "ventas", label: "Más ventas" },
  { value: "fecha", label: "Más reciente" },
] as const;
export type OrdenDeResultados = (typeof ORDENES_DE_RESULTADOS)[number]["value"];

export interface PiezaConResultado {
  id: string;
  nombre: string;
  /** Cómo empieza su guion: hace de miniatura. */
  inicio: string | null;
  /** La suma de todas las redes en que salió. Nulo: su creador no tiene programa, así que no hay link que medir. */
  trajo: ResultadoDePieza | null;
}

export interface ResultadosVista {
  /** 'AAAA-MM', por fecha de publicación. */
  mes: string;
  orden: OrdenDeResultados;
  /** Las de la página pedida; el orden es el del mes entero. */
  piezas: PiezaConResultado[];
  pagina: number;
  paginas: number;
  /** Solo si el mes está vacío: el último con algo publicado por los mismos creadores. */
  ultimoMes: string | null;
  filtro: FiltroDeCreadores;
}

export async function cargarResultados(db: Db, { userId, rol, pedido, hoy }: { userId: string; rol: Rol; pedido: Record<string, string | undefined>; hoy: string }): Promise<ResultadosVista> {
  const mes = pedido.mes && MES.test(pedido.mes) ? pedido.mes : hoy.slice(0, 7);
  const orden = ORDENES_DE_RESULTADOS.find(({ value }) => value === pedido.orden)?.value ?? "leads";
  // También los inactivos: lo que ya publicaron sigue trayendo gente.
  const actor = { id: userId, rol };
  const creadores = await creadoresVisibles(actor, db);
  // La pieza conserva el programa en que nació aunque su creador se mude: sus cifras son de ese programa.
  const alcance = await programasQueLimitan(actor, db);
  const { elegidos, propio } = elegirCreadores(creadores, pedido, userId);
  const ids = elegidos.map(({ id }) => id);
  const publicadas = and(inArray(piezas.creadorId, ids), alcance ? inArray(piezas.programId, [...alcance]) : undefined, eq(piezas.permanente, false), isNotNull(piezas.fechaPublicacion), condicionDeEstado("publicado"));
  const [filas, filtro] = await Promise.all([
    db.select({
      id: piezas.id, nombre: piezas.nombre, codigo: piezas.codigo, creadorId: piezas.creadorId, programId: piezas.programId,
      inicio: inicioDelGuion,
    }).from(piezas)
      .where(and(publicadas, vigente(piezas), between(piezas.fechaPublicacion, `${mes}-01`, ultimoDiaDelMes(mes))))
      .orderBy(desc(piezas.fechaPublicacion), piezas.nombre, piezas.id),
    opcionesDelFiltro(db, creadores, propio),
  ]);
  const [trajo, ultimo] = await Promise.all([
    resultadosDePiezas(db, filas),
    filas.length > 0 ? [] : db.select({ dia: max(piezas.fechaPublicacion) }).from(piezas).where(and(publicadas, vigente(piezas))),
  ]);
  const vistas = filas.map(({ id, nombre, inicio }): PiezaConResultado => ({ id, nombre, inicio, trajo: trajo.get(id) ?? null }));
  // Ya vienen de la más reciente a la más vieja, y eso desempata. Las que no se pueden medir van al final.
  const enOrden = orden === "fecha" ? vistas : vistas.toSorted((a, b) => (b.trajo?.[orden] ?? -1) - (a.trajo?.[orden] ?? -1));
  const { pagina, paginas, desde } = paginaDeCartas(enOrden.length, pedido.pagina);
  return {
    mes,
    orden,
    piezas: enOrden.slice(desde, desde + CARTAS_POR_PAGINA),
    pagina,
    paginas,
    ultimoMes: ultimo[0]?.dia?.slice(0, 7) ?? null,
    filtro,
  };
}
