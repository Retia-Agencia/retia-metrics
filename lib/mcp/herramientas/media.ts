import { z } from "zod";
import { trabajaContenido } from "@/lib/auth/roles";
import { sinTildes } from "@/lib/busqueda-sin-tildes";
import { ErrorDeApp } from "@/lib/errors";
import { hoyEnBogota, num } from "@/lib/format";
import { enlaceDeMedia } from "@/lib/mcp/enlaces";
import { salidaDeMedia } from "@/lib/mcp/salidas/media";
import { cargarDatosDeMedia } from "@/lib/media/cargar-datos";
import { ESTADOS_DE_PIEZA } from "@/lib/media/estado-de-pieza";
import { MES, ORDENES_DE_PIEZAS, PIEZAS_POR_PAGINA, type OrdenDePiezas } from "@/lib/media/lista-de-piezas";
import { creadoresVisibles, tiposDePieza } from "@/lib/media/piezas";
import { nombresDeRedes, REDES_DE_CONTENIDO } from "@/lib/media/redes";
import type { CreadorConLinksVista } from "@/lib/media/tipos-de-vista";
import { campoPrograma, programaVisible } from "./programa";
import { campoDePagina, campoDeTamanoDePagina } from "./paginacion";
import type { Herramienta } from "./tipos";

const ORDENES = ORDENES_DE_PIEZAS.map((orden) => orden.value) as [OrdenDePiezas, ...OrdenDePiezas[]];

const entradaMedia = z.object({
  programa: campoPrograma,
  estado: z.enum(ESTADOS_DE_PIEZA).optional().describe("Hasta dónde va la pieza: grabado, enviado, editado, aprobado o publicado. Sin valor trae todas, incluidas las que no han empezado."),
  atrasadas: z.boolean().optional().describe("true trae solo las atrasadas: su fecha ya pasó y no están publicadas."),
  mes: z.string().regex(MES, "El mes va como AAAA-MM.").optional().describe("Mes de la fecha de publicación, AAAA-MM."),
  red: z.enum(REDES_DE_CONTENIDO).optional().describe("Red donde sale la pieza, sola o con otras."),
  creador: z.string().min(1).max(200).optional().describe("Creador de la pieza, por nombre o id. Uno que no existe falla con sus opciones."),
  tipo: z.string().min(1).max(200).optional().describe("Tipo de pieza, por nombre o id. Uno que no existe falla con sus opciones."),
  // 80: el tope del buscador de la pantalla; más largo se cortaría en silencio.
  q: z.string().max(80).optional().describe("Texto para buscar por nombre de pieza, creador o tipo, como el buscador de la pantalla."),
  orden: z.enum(ORDENES).optional().describe("Orden de las piezas; por defecto, las creadas más recientemente primero."),
  pagina: campoDePagina,
  tamano_de_pagina: campoDeTamanoDePagina(PIEZAS_POR_PAGINA),
}).strict();

/** El id de una opción pedida por nombre o id. La pantalla ignora un valor que no existe; aquí falla: sería «todo» sin explicación. */
function exigirOpcion(campo: string, pedido: string, opciones: { id: string; nombre: string }[]): string {
  const buscado = sinTildes(pedido.trim());
  const halladas = opciones.filter((opcion) => opcion.id === buscado || sinTildes(opcion.nombre.trim()) === buscado);
  if (halladas.length === 1) return halladas[0].id;
  const lista = (halladas.length ? halladas : opciones).map((opcion) => `${opcion.nombre}: ${opcion.id}`).join("; ") || "ninguna";
  throw new ErrorDeApp(halladas.length ? `Hay más de un ${campo} «${pedido}»; pide el id. Opciones: ${lista}.` : `${campo} «${pedido}» no existe en este programa. Opciones: ${lista}.`, 422, halladas.length ? `${campo}_ambiguo` : campo);
}

function linkDeSalida(link: CreadorConLinksVista["links"][number]["link"]) {
  return link.ok ? { url: link.url, motivo: null } : { url: null, motivo: link.motivo };
}

/** La pantalla Media en modo lectura: mismo cargador, mismos filtros y mismo alcance. Media no escribe por MCP (`cobertura.ts`). */
export const contenidoDeMediaMcp: Herramienta<typeof entradaMedia, typeof salidaDeMedia> = {
  nombre: "contenido_de_media",
  titulo: "Contenido de media",
  descripcion:
    "Úsala cuando necesites las piezas de contenido de un programa (en qué estado van, cuáles están atrasadas, sus links de crudo, editado y publicado), sus redes con el link de seguimiento de cada una, o los creadores y sus links fijos. " +
    `Es la pantalla Media con sus mismos filtros, ${PIEZAS_POR_PAGINA} piezas por página (tamano_de_pagina cambia cuántas). No trae leads, ventas ni resultados de cada pieza, ni los creadores sin programa. No modifica nada.`,
  entrada: entradaMedia,
  salida: salidaDeMedia,
  puede: (contexto) => trabajaContenido(contexto.rol),
  soloLectura: true,
  async ejecutar(contexto, entrada) {
    const { rol } = contexto;
    if (!rol || !trabajaContenido(rol)) throw new ErrorDeApp("No existe ese programa", 404, "programa_por_rol");
    const visible = await programaVisible(contexto, entrada.programa);
    const creador = entrada.creador === undefined ? undefined : exigirOpcion("creador", entrada.creador,
      (await creadoresVisibles({ id: contexto.session.user.id, rol }, contexto.db)).filter((fila) => fila.programId === visible.id));
    const tipo = entrada.tipo === undefined ? undefined : exigirOpcion("tipo", entrada.tipo, await tiposDePieza(contexto.db));
    const datos = await cargarDatosDeMedia(contexto.db, {
      userId: contexto.session.user.id,
      rol,
      pedido: { programa: visible.id, estado: entrada.estado, alerta: entrada.atrasadas ? "atrasada" : undefined, mes: entrada.mes, red: entrada.red, creador, tipo, q: entrada.q, orden: entrada.orden, pagina: String(entrada.pagina) },
      hoy: hoyEnBogota(),
      porPagina: entrada.tamano_de_pagina,
    });
    // La pantalla lleva una página pasada del final a la última; aquí sería devolver otras piezas con el número pedido.
    const pasadaDelFinal = entrada.pagina > datos.paginas;
    const piezas = (pasadaDelFinal ? [] : datos.vistas).map((pieza) => ({
      nombre: pieza.nombre,
      creador: pieza.creador,
      tipo: pieza.tipo,
      redes: pieza.redes.map(({ red, publicadaUrl }) => ({
        red,
        link_de_seguimiento: pieza.link.ok ? pieza.link.links.find((link) => link.red === red)!.url : null,
        video_publicado: publicadaUrl,
      })),
      motivo_sin_link: pieza.link.ok ? null : pieza.link.motivo,
      cta: pieza.cta,
      fecha_de_publicacion: pieza.fecha,
      estado: pieza.estado,
      atrasada: pieza.atrasada,
      crudo_url: pieza.crudo?.url ?? null,
      editado_url: pieza.editadoUrl,
    }));
    const creadores = datos.creadoresConLinks.map((creador) => ({
      nombre: creador.nombre,
      activo: creador.activo,
      links_fijos: creador.links.map((fijo) => ({ red: fijo.red, link: linkDeSalida(fijo.link) })),
    }));
    return {
      texto: [
        pasadaDelFinal
          ? `${num(datos.total)} piezas y ${num(creadores.length)} creadores en ${visible.nombre}. No hay página ${num(entrada.pagina)}: la última es la ${num(datos.paginas)}.`
          : `${num(datos.total)} piezas y ${num(creadores.length)} creadores en ${visible.nombre}. Página ${num(datos.pagina)} de ${num(datos.paginas)}.`,
        ...piezas.map((pieza) => `- ${pieza.nombre} · ${pieza.creador} · ${pieza.tipo} · ${nombresDeRedes(pieza.redes)} · ${pieza.estado ?? "sin empezar"}${pieza.atrasada ? ", atrasada" : ""}${pieza.fecha_de_publicacion ? ` (${pieza.fecha_de_publicacion})` : ""} · ${pieza.motivo_sin_link ?? pieza.redes.map(({ red, link_de_seguimiento }) => `${red}: ${link_de_seguimiento}`).join(" · ")}`),
        ...creadores.map((creador) => `- Creador: ${creador.nombre}${creador.activo ? "" : " (inactivo)"} · ${num(creador.links_fijos.length)} links fijos`),
      ].join("\n"),
      estructurado: {
        programa: { nombre: visible.nombre, slug: visible.slug },
        total: datos.total,
        pagina: entrada.pagina,
        hay_otra_pagina: entrada.pagina < datos.paginas,
        piezas,
        creadores,
        enlace: enlaceDeMedia(visible.id),
      },
    };
  },
};
