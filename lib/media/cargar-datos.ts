import type { Rol } from "@/lib/auth/roles";
import { programasVisibles } from "@/lib/auth/alcance";
import { linksOMotivo, type PiezaConLink } from "@/lib/atribucion/link-de-pieza";
import type { Db } from "@/lib/db/tipos";
import { estaAtrasada, estadoDePieza, pasosCumplidos } from "@/lib/media/estado-de-pieza";
import { filtroDePiezasDesdeUrl, piezasDeMedia } from "@/lib/media/lista-de-piezas";
import { creadoresVisibles, linksFijosVisibles, tiposDePieza, veCreadoresSinPrograma, type ActorDeMedia } from "@/lib/media/piezas";
import { REDES_DE_CONTENIDO } from "@/lib/media/redes";
import type { CreadorConLinksVista, OpcionesDeMedia, PiezaVista } from "@/lib/media/tipos-de-vista";
import { SIN_PROGRAMA } from "@/lib/media/pestanas";

type Busqueda = Record<string, string | undefined>;

/** Lo que ve quien entra y cómo se arma el link de una pieza: lo comparten la lista del MCP, el panel de una pieza y Ajustes. */
export async function leerBaseDeMedia(db: Db, actor: ActorDeMedia) {
  const visibles = await programasVisibles(actor.id, actor.rol, db);
  const conSinPrograma = await veCreadoresSinPrograma(actor, db);
  const creadores = await creadoresVisibles(actor, db);
  const tipos = await tiposDePieza(db);
  const nombreDePrograma = new Map(visibles.map((fila) => [fila.id, fila.nombre]));
  const tipoDe = new Map(tipos.map((tipo) => [tipo.id, tipo]));
  const creadorDe = new Map(creadores.map((creador) => [creador.id, creador]));
  const programaDe = (creador: { programId: string | null } | undefined) => (creador?.programId ? (nombreDePrograma.get(creador.programId) ?? "otro programa") : null);
  const resolverLinks = (pieza: Omit<PiezaConLink, "parteUtm" | "creadorSlug"> & { tipoId: string; creadorId: string }) =>
    linksOMotivo(db, { ...pieza, parteUtm: tipoDe.get(pieza.tipoId)!.parteUtm, creadorSlug: creadorDe.get(pieza.creadorId)!.slug });
  return { actor, visibles, conSinPrograma, creadores, tipos, tipoDe, creadorDe, programaDe, resolverLinks };
}
type Base = Awaited<ReturnType<typeof leerBaseDeMedia>>;

/** `fechaDelLink`: el día con que se arma el link de una que todavía no tiene fecha. Sin decirlo, el suyo. */
export async function aPiezaVista(base: Base, pieza: Awaited<ReturnType<typeof piezasDeMedia>>["filas"][number], hoy: string, fechaDelLink = pieza.fechaPublicacion): Promise<PiezaVista> {
  const creador = base.creadorDe.get(pieza.creadorId);
  return {
    id: pieza.id, nombre: pieza.nombre, creador: creador?.nombre ?? "—", programa: base.programaDe(creador),
    tipoId: pieza.tipoId, tipo: base.tipoDe.get(pieza.tipoId)?.nombre ?? "—", redes: pieza.redes, cta: pieza.cta, copy: pieza.copy,
    fecha: pieza.fechaPublicacion, estado: estadoDePieza(pieza), cumplidos: pasosCumplidos(pieza), atrasada: estaAtrasada(pieza, hoy),
    guion: pieza.guion,
    crudo: pieza.crudoUrl ? { url: pieza.crudoUrl, desdeSeg: pieza.crudoDesdeSeg, hastaSeg: pieza.crudoHastaSeg } : null,
    editadoUrl: pieza.editadoUrl,
    link: await base.resolverLinks({ ...pieza, fechaPublicacion: fechaDelLink }),
  };
}

export async function creadoresConSusLinks(db: Db, base: Base, lista: Base["creadores"]): Promise<CreadorConLinksVista[]> {
  const linksFijos = await linksFijosVisibles(base.actor, db, base.creadores);
  return Promise.all(lista.map(async (creador) => ({
    id: creador.id, nombre: creador.nombre, programId: creador.programId, programa: base.programaDe(creador), activo: creador.activo,
    links: await Promise.all(linksFijos.filter((pieza) => pieza.creadorId === creador.id).map(async (pieza) => {
      // Un link fijo es de una red o de ninguna: siempre trae uno solo.
      const link = await base.resolverLinks(pieza);
      return { id: pieza.id, red: pieza.redes[0]?.red ?? null, link: link.ok ? { ok: true as const, ...link.links[0] } : link };
    })),
  })));
}

/** Las listas de los formularios de Media. */
export const opcionesDeMedia = (base: Base): OpcionesDeMedia => ({
  redes: REDES_DE_CONTENIDO,
  tipos: base.tipos.filter((tipo) => tipo.activo).map(({ id, nombre }) => ({ id, nombre })),
  programas: base.visibles.map((fila) => ({ id: fila.id, nombre: fila.nombre })),
  conSinPrograma: base.conSinPrograma,
});

/** Las piezas con los filtros de la URL, por páginas, y los creadores con sus links fijos: es lo que lee `contenido_de_media` del MCP. */
export async function cargarDatosDeMedia(db: Db, entrada: { userId: string; rol: Rol; pedido: Busqueda; hoy: string; porPagina?: number }) {
  const base = await leerBaseDeMedia(db, { id: entrada.userId, rol: entrada.rol });
  const programa = entrada.pedido.programa === SIN_PROGRAMA
    ? base.conSinPrograma ? SIN_PROGRAMA : undefined
    : base.visibles.find((fila) => fila.id === entrada.pedido.programa)?.id;
  const lista = programa === undefined ? base.creadores : base.creadores.filter((creador) => programa === SIN_PROGRAMA ? creador.programId === null : creador.programId === programa);
  const creadorIds = lista.map((creador) => creador.id);
  const leido = filtroDePiezasDesdeUrl(entrada.pedido);
  // Un creador fuera de la lista (otro programa, fuera de alcance) se ignora: no cuenta como filtro.
  const filtro = leido.creadorId && !creadorIds.includes(leido.creadorId) ? { ...leido, creadorId: null } : leido;
  const { filas, total, paginas, pagina } = await piezasDeMedia(db, creadorIds, filtro, entrada.hoy, Number.parseInt(entrada.pedido.pagina ?? "1", 10) || 1, entrada.porPagina);
  const vistas = await Promise.all(filas.map((pieza) => aPiezaVista(base, pieza, entrada.hoy)));
  return { filtro, total, paginas, pagina, vistas, creadoresConLinks: await creadoresConSusLinks(db, base, lista) };
}
