import { z } from "zod";
import { ESTADOS_DE_PIEZA } from "@/lib/media/estado-de-pieza";

const link = z.object({
  url: z.string().nullable().describe("Link listo para publicar, o null si no se puede armar."),
  motivo: z.string().nullable().describe("Por qué no hay link, o null si lo hay."),
}).strict().describe("Link de seguimiento.");

export const salidaDeMedia = z.object({
  programa: z.object({
    nombre: z.string().describe("Nombre legible del programa."),
    slug: z.string().describe("Identificador opaco del programa usado en sus enlaces."),
  }).strict().describe("Programa al que pertenecen las piezas y los creadores."),
  total: z.number().int().describe("Piezas vigentes que cumplen los filtros; las anuladas no cuentan."),
  pagina: z.number().int().describe("Página devuelta; si se pidió una que no existe, es la última."),
  hay_otra_pagina: z.boolean().describe("Indica si quedan piezas en otra página."),
  piezas: z.array(z.object({
    nombre: z.string().describe("Nombre de la pieza."),
    creador: z.string().describe("Nombre de quien la crea."),
    tipo: z.string().describe("Tipo de pieza del catálogo."),
    redes: z.array(z.object({
      red: z.string().describe("Red donde sale."),
      link_de_seguimiento: z.string().nullable().describe("Link listo para publicar en esa red, o null si no se puede armar."),
      video_publicado: z.string().nullable().describe("El video publicado en esa red, o null si no se ha guardado."),
    }).strict()).describe("Redes donde sale la pieza, una o varias. Es una sola pieza: no se cuenta una vez por red."),
    motivo_sin_link: z.string().nullable().describe("Por qué la pieza no tiene link de seguimiento, o null si lo tiene."),
    cta: z.string().nullable().describe("Llamado a la acción, o null si no tiene."),
    fecha_de_publicacion: z.string().nullable().describe("Día de Bogotá planeado, AAAA-MM-DD; null si aún no se agenda."),
    estado: z.enum(ESTADOS_DE_PIEZA).nullable().describe("Hasta dónde va: grabado, enviado, editado, aprobado o publicado; null si no ha empezado."),
    atrasada: z.boolean().describe("Su fecha ya pasó y no está publicada."),
    crudo_url: z.string().nullable().describe("Carpeta del material grabado, o null si no la tiene."),
    editado_url: z.string().nullable().describe("Video editado, o null si no lo tiene."),
  }).strict()).describe("Piezas de la página, en el orden pedido."),
  creadores: z.array(z.object({
    nombre: z.string().describe("Nombre del creador."),
    activo: z.boolean().describe("Indica si sigue activo."),
    links_fijos: z.array(z.object({
      red: z.string().nullable().describe("Red del link, o null si sirve para cualquiera."),
      link,
    }).strict()).describe("Links permanentes del creador, por ejemplo el de su perfil."),
  }).strict()).describe("Todos los creadores del programa, sin importar los filtros de piezas."),
  enlace: z.string().describe("Enlace a la pantalla Media con este programa."),
}).strict();
