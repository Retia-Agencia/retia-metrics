import type { Rol } from "@/lib/auth/roles";
import { programasVisibles } from "@/lib/auth/alcance";
import { desglosarLink } from "@/lib/atribucion/parametros-de-contenido";
import { UTM_MEDIUM_CONTENIDO } from "@/lib/atribucion/canal";
import { linksOMotivo, type PiezaConLink } from "@/lib/atribucion/link-de-pieza";
import type { Db } from "@/lib/db/tipos";
import { estaAtrasada, estadoDePieza, pasosCumplidos } from "@/lib/media/estado-de-pieza";
import { carpetasDeMedia, filtroDePiezasDesdeUrl, grabacionDeMedia, mesesConPiezas, piezasDeMedia } from "@/lib/media/lista-de-piezas";
import { creadoresVisibles, linksFijosVisibles, tiposDePieza, veCreadoresSinPrograma } from "@/lib/media/piezas";
import { REDES_DE_CONTENIDO } from "@/lib/media/redes";
import type { CreadorConLinksVista, OpcionesDeMedia, PiezaVista } from "@/lib/media/tipos-de-vista";
import { SIN_PROGRAMA, pestanaValida } from "@/lib/media/pestanas";

type Busqueda = Record<string, string | undefined>;

/**
 * `porPagina` lo pide `contenido_de_media` del MCP; la pantalla usa el de la lista (`PIEZAS_POR_PAGINA`). `carpetas` lo
 * pide la pagina: cuando toca carpetas, la lista no se consulta. El MCP no lo pide y siempre recibe la lista.
 */
export async function cargarDatosDeMedia(db: Db, entrada: { userId: string; rol: Rol; pedido: Busqueda; hoy: string; porPagina?: number; carpetas?: boolean }) {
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
  const linksFijos = (await linksFijosVisibles(actor, db, todos)).filter((pieza) => lista.some((creador) => creador.id === pieza.creadorId));
  const tipoDe = new Map(tipos.map((tipo) => [tipo.id, tipo]));
  const creadorDe = new Map(lista.map((creador) => [creador.id, creador]));
  async function resolverLinks(pieza: Omit<PiezaConLink, "parteUtm" | "creadorSlug"> & { tipoId: string; creadorId: string }): Promise<PiezaVista["link"]> {
    const link = await linksOMotivo(db, { ...pieza, parteUtm: tipoDe.get(pieza.tipoId)!.parteUtm, creadorSlug: creadorDe.get(pieza.creadorId)!.slug });
    return link.ok ? { ok: true, links: link.links.map((uno) => ({ ...uno, desglose: desglosarLink(uno.url, REDES_DE_CONTENIDO) })) } : link;
  }
  const creadorIds = lista.map((creador) => creador.id);
  const leido = filtroDePiezasDesdeUrl(entrada.pedido);
  // Un creador fuera de la lista (otro programa, fuera de alcance) se ignora: no cuenta como filtro.
  const filtro = leido.creadorId && !creadorIds.includes(leido.creadorId) ? { ...leido, creadorId: null } : leido;
  const carpetas = entrada.carpetas ? await carpetasDeMedia(db, lista, filtro, entrada.hoy) : null;
  const { filas, total, paginas, pagina } = carpetas
    ? { filas: [], total: carpetas.reduce((suma, carpeta) => suma + carpeta.total, 0), paginas: 1, pagina: 1 }
    : await piezasDeMedia(db, creadorIds, filtro, entrada.hoy, Number.parseInt(entrada.pedido.pagina ?? "1", 10) || 1, entrada.porPagina);
  const meses = await mesesConPiezas(db, creadorIds);
  const grabacionElegida = filtro.grabacion && filtro.grabacion !== "sin" ? await grabacionDeMedia(db, creadorIds, filtro.grabacion) : null;
  const vistas: PiezaVista[] = await Promise.all(filas.map(async (pieza) => {
    const creador = creadorDe.get(pieza.creadorId);
    return {
      id: pieza.id, nombre: pieza.nombre, creador: creador?.nombre ?? "—",
      programa: creador?.programId ? (nombreDePrograma.get(creador.programId) ?? "otro programa") : null,
      tipoId: pieza.tipoId, tipo: tipoDe.get(pieza.tipoId)?.nombre ?? "—", redes: pieza.redes, cta: pieza.cta, copy: pieza.copy,
      fecha: pieza.fechaPublicacion, estado: estadoDePieza(pieza), cumplidos: pasosCumplidos(pieza), atrasada: estaAtrasada(pieza, entrada.hoy),
      guion: pieza.guion,
      crudo: pieza.crudoUrl ? { url: pieza.crudoUrl, desdeSeg: pieza.crudoDesdeSeg, hastaSeg: pieza.crudoHastaSeg } : null,
      editadoUrl: pieza.editadoUrl,
      link: await resolverLinks(pieza),
    };
  }));
  const creadoresConLinks: CreadorConLinksVista[] = await Promise.all(lista.map(async (creador) => ({
    id: creador.id, nombre: creador.nombre, programId: creador.programId,
    programa: creador.programId ? (nombreDePrograma.get(creador.programId) ?? "otro programa") : null,
    activo: creador.activo,
    links: await Promise.all(linksFijos.filter((pieza) => pieza.creadorId === creador.id).map(async (pieza) => {
      // Un link fijo es de una red o de ninguna: siempre trae uno solo.
      const link = await resolverLinks(pieza);
      return { id: pieza.id, red: pieza.redes[0]?.red ?? null, link: link.ok ? { ok: true as const, ...link.links[0] } : link };
    })),
  })));
  const opciones: OpcionesDeMedia = {
    redes: REDES_DE_CONTENIDO,
    tipos: tipos.filter((tipo) => tipo.activo).map(({ id, nombre, parteUtm }) => ({ id, nombre, parteUtm })),
    programas: visibles.map((fila) => ({ id: fila.id, nombre: fila.nombre })),
    creadores: lista.filter((creador) => creador.activo).map((creador) => ({ id: creador.id, nombre: creador.nombre, slug: creador.slug, programa: creador.programId ? (nombreDePrograma.get(creador.programId) ?? "otro programa") : null })),
    conSinPrograma, programaInicial: programa && programa !== SIN_PROGRAMA ? programa : "", medioDeContenido: UTM_MEDIUM_CONTENIDO,
  };
  return { tab, visibles, conSinPrograma, programa, lista, tipos, filtro, total, paginas, pagina, vistas, carpetas, meses, grabacionElegida, creadoresConLinks, opciones };
}
