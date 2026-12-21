import type { Rol } from "@/lib/auth/roles";
import { programasVisibles } from "@/lib/auth/alcance";
import { desglosarLink } from "@/lib/atribucion/parametros-de-contenido";
import { UTM_MEDIUM_CONTENIDO } from "@/lib/atribucion/canal";
import { linkDePieza } from "@/lib/atribucion/link-de-pieza";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { estadoDePieza } from "@/lib/media/estado-de-pieza";
import { filtroDePiezasDesdeUrl, piezasDeMedia } from "@/lib/media/lista-de-piezas";
import { creadoresVisibles, linksFijosVisibles, tiposDePieza, veCreadoresSinPrograma } from "@/lib/media/piezas";
import { REDES_DE_CONTENIDO } from "@/lib/media/redes";
import type { CreadorConLinksVista, OpcionesDeMedia, PiezaVista } from "@/lib/media/tipos-de-vista";
import { SIN_PROGRAMA, pestanaValida } from "@/lib/media/pestanas";
import { parrillaDelDia } from "./parrilla";

type Busqueda = Record<string, string | undefined>;

async function resolverLink(db: Db, pieza: Parameters<typeof linkDePieza>[1]): Promise<PiezaVista["link"]> {
  try {
    const url = await linkDePieza(db, pieza);
    return { ok: true, url, desglose: desglosarLink(url, REDES_DE_CONTENIDO) };
  } catch (error) {
    if (!(error instanceof ErrorDeApp)) throw error;
    return { ok: false, motivo: error.message };
  }
}

/** `porPagina` lo pide `contenido_de_media` del MCP; la pantalla usa el de la lista (`PIEZAS_POR_PAGINA`). */
export async function cargarDatosDeMedia(db: Db, entrada: { userId: string; rol: Rol; pedido: Busqueda; hoy: string; porPagina?: number }) {
  const actor = { id: entrada.userId, rol: entrada.rol };
  const tab = pestanaValida(entrada.pedido.tab);
  const visibles = await programasVisibles(entrada.userId, entrada.rol, db);
  const conSinPrograma = await veCreadoresSinPrograma(actor, db);
  const programa = entrada.pedido.programa === SIN_PROGRAMA
    ? conSinPrograma ? SIN_PROGRAMA : undefined
    : visibles.find((fila) => fila.id === entrada.pedido.programa)?.id;
  const todos = await creadoresVisibles(actor, db);
  const lista = programa === undefined ? todos : todos.filter((creador) => programa === SIN_PROGRAMA ? creador.programId === null : creador.programId === programa);
  const nombreDePrograma = new Map(visibles.map((fila) => [fila.id, fila.nombre]));
  const tipos = await tiposDePieza(db);
  const nombreDeTipo = new Map(tipos.map((tipo) => [tipo.id, tipo.nombre]));
  const parrilla = tab === "hoy" ? await parrillaDelDia(db, lista, entrada.hoy, (pieza) => resolverLink(db, pieza)) : null;
  const linksFijos = parrilla ? [] : (await linksFijosVisibles(actor, db, todos)).filter((pieza) => lista.some((creador) => creador.id === pieza.creadorId));
  // Un link fijo sale en la lista de piezas y en la pestaña de links: una pieza, un link, una lectura (526).
  const linksResueltos = new Map<string, Promise<PiezaVista["link"]>>();
  function linkPorId(piezaId: string): Promise<PiezaVista["link"]> {
    const resuelto = linksResueltos.get(piezaId);
    if (resuelto) return resuelto;
    const nuevo = resolverLink(db, piezaId);
    linksResueltos.set(piezaId, nuevo);
    return nuevo;
  }
  const filtro = filtroDePiezasDesdeUrl(entrada.pedido);
  const { filas, total, paginas, pagina } = parrilla ? { filas: [], total: 0, paginas: 1, pagina: 1 } : await piezasDeMedia(db, lista.map((creador) => creador.id), filtro, entrada.hoy, Number.parseInt(entrada.pedido.pagina ?? "1", 10) || 1, entrada.porPagina);
  const creadorDe = new Map(lista.map((creador) => [creador.id, creador]));
  const vistas: PiezaVista[] = await Promise.all(filas.map(async (pieza) => {
    const creador = creadorDe.get(pieza.creadorId);
    return {
      id: pieza.id, nombre: pieza.nombre, creador: creador?.nombre ?? "—",
      programa: creador?.programId ? (nombreDePrograma.get(creador.programId) ?? "otro programa") : null,
      tipo: nombreDeTipo.get(pieza.tipoId) ?? "—", red: pieza.red, cta: pieza.cta,
      fecha: pieza.fechaPublicacion, permanente: pieza.permanente, estado: estadoDePieza(pieza, entrada.hoy),
      link: await linkPorId(pieza.id),
    };
  }));
  const creadoresConLinks: CreadorConLinksVista[] = await Promise.all(lista.map(async (creador) => ({
    id: creador.id, nombre: creador.nombre,
    programa: creador.programId ? (nombreDePrograma.get(creador.programId) ?? "otro programa") : null,
    activo: creador.activo,
    links: await Promise.all(linksFijos.filter((pieza) => pieza.creadorId === creador.id).map(async (pieza) => ({ id: pieza.id, red: pieza.red, link: await linkPorId(pieza.id) }))),
  })));
  const opciones: OpcionesDeMedia = {
    redes: REDES_DE_CONTENIDO,
    tipos: tipos.filter((tipo) => tipo.activo).map(({ id, nombre }) => ({ id, nombre })),
    programas: visibles.map((fila) => ({ id: fila.id, nombre: fila.nombre })),
    creadores: lista.filter((creador) => creador.activo).map((creador) => ({ id: creador.id, nombre: creador.nombre, slug: creador.slug, programa: creador.programId ? (nombreDePrograma.get(creador.programId) ?? "otro programa") : null })),
    conSinPrograma, programaInicial: programa && programa !== SIN_PROGRAMA ? programa : "", medioDeContenido: UTM_MEDIUM_CONTENIDO,
  };
  return { parrilla, tab, visibles, conSinPrograma, programa, lista, tipos, filtro, total, paginas, pagina, vistas, creadoresConLinks, opciones };
}
