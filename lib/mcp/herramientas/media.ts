import { z } from "zod";
import { trabajaContenido } from "@/lib/auth/roles";
import { ErrorDeApp } from "@/lib/errors";
import { hoyEnBogota, num } from "@/lib/format";
import { enlaceDeMedia } from "@/lib/mcp/enlaces";
import { salidaDeMedia } from "@/lib/mcp/salidas/media";
import { cargarDatosDeMedia } from "@/lib/media/cargar-datos";
import { ESTADOS_DE_PIEZA } from "@/lib/media/estado-de-pieza";
import { ORDENES_DE_PIEZAS, PIEZAS_POR_PAGINA, type OrdenDePiezas } from "@/lib/media/lista-de-piezas";
import { REDES_DE_CONTENIDO } from "@/lib/media/redes";
import type { PiezaVista } from "@/lib/media/tipos-de-vista";
import { programaVisible } from "./programa";
import type { Herramienta } from "./tipos";

const ORDENES = ORDENES_DE_PIEZAS.map((orden) => orden.value) as [OrdenDePiezas, ...OrdenDePiezas[]];

const entradaMedia = z.object({
  programa: z.string().min(1).max(100).describe("Slug del programa, como lo devuelve programas_visibles."),
  estado: z.enum(ESTADOS_DE_PIEZA).optional().describe("programada, atrasada, publicada o fija (siempre visible). Sin valor trae todas."),
  red: z.enum(REDES_DE_CONTENIDO).optional().describe("Red donde se publica la pieza."),
  // 80: el tope del buscador de la pantalla; más largo se cortaría en silencio.
  q: z.string().max(80).optional().describe("Texto para buscar por nombre de pieza, creador o tipo, como el buscador de la pantalla."),
  orden: z.enum(ORDENES).optional().describe("Orden de las piezas; por defecto, las creadas más recientemente primero."),
  pagina: z.number().int().min(1).max(1_000_000).default(1).describe("Página pedida, desde 1."),
}).strict();

function linkDeSalida(link: PiezaVista["link"]) {
  return link.ok ? { url: link.url, motivo: null } : { url: null, motivo: link.motivo };
}

/** La pantalla Media en modo lectura: mismo cargador, mismos filtros y mismo alcance. Media no escribe por MCP (`cobertura.ts`). */
export const contenidoDeMediaMcp: Herramienta<typeof entradaMedia> = {
  nombre: "contenido_de_media",
  titulo: "Contenido de media",
  descripcion:
    "Úsala cuando necesites las piezas de contenido de un programa (programadas, atrasadas, publicadas o siempre visibles), su link de seguimiento, o los creadores y sus links fijos. " +
    `Es la pantalla Media con sus filtros de estado, red y búsqueda, ${PIEZAS_POR_PAGINA} piezas por página. No trae leads, ventas ni resultados de cada pieza, ni los creadores sin programa. No modifica nada.`,
  entrada: entradaMedia,
  salida: salidaDeMedia,
  puede: (contexto) => trabajaContenido(contexto.rol),
  soloLectura: true,
  async ejecutar(contexto, entrada) {
    const { rol } = contexto;
    if (!rol || !trabajaContenido(rol)) throw new ErrorDeApp("No existe ese programa", 404);
    const visible = await programaVisible(contexto, entrada.programa);
    const datos = await cargarDatosDeMedia(contexto.db, {
      userId: contexto.session.user.id,
      rol,
      pedido: { programa: visible.id, estado: entrada.estado, red: entrada.red, q: entrada.q, orden: entrada.orden, pagina: String(entrada.pagina) },
      hoy: hoyEnBogota(),
    });
    const piezas = datos.vistas.map((pieza) => ({
      nombre: pieza.nombre,
      creador: pieza.creador,
      tipo: pieza.tipo,
      red: pieza.red,
      cta: pieza.cta,
      fecha_de_publicacion: pieza.fecha,
      estado: pieza.estado,
      link: linkDeSalida(pieza.link),
    }));
    const creadores = datos.creadoresConLinks.map((creador) => ({
      nombre: creador.nombre,
      activo: creador.activo,
      links_fijos: creador.links.map((fijo) => ({ red: fijo.red, link: linkDeSalida(fijo.link) })),
    }));
    return {
      texto: [
        `${num(datos.total)} piezas y ${num(creadores.length)} creadores en ${visible.nombre}. Página ${num(datos.pagina)} de ${num(datos.paginas)}.`,
        ...piezas.map((pieza) => `- ${pieza.nombre} · ${pieza.creador} · ${pieza.tipo} · ${pieza.red ?? "sin red"} · ${pieza.estado}${pieza.fecha_de_publicacion ? ` (${pieza.fecha_de_publicacion})` : ""} · ${pieza.link.url ?? pieza.link.motivo}`),
        ...creadores.map((creador) => `- Creador: ${creador.nombre}${creador.activo ? "" : " (inactivo)"} · ${num(creador.links_fijos.length)} links fijos`),
      ].join("\n"),
      estructurado: {
        programa: { nombre: visible.nombre, slug: visible.slug },
        total: datos.total,
        pagina: datos.pagina,
        hay_otra_pagina: datos.pagina < datos.paginas,
        piezas,
        creadores,
        enlace: enlaceDeMedia(visible.id),
      },
    };
  },
};
