/**
 * Las pestañas de /media (ticket 321) y el selector de programa: datos puros, sin pantalla. La pestaña y el programa
 * viven en la URL (`?tab=` y `?programa=`); el cargador de la página y los componentes leen la misma definición.
 * «Edición» es la excepción: tiene ruta propia (ticket 580).
 */
export const PESTANAS_DE_MEDIA = [
  {
    id: "creadores",
    etiqueta: "Piezas",
    vacia: null,
  },
  {
    id: "edicion",
    etiqueta: "Edición",
    vacia: null,
  },
  {
    id: "links",
    etiqueta: "Creadores",
    vacia: null,
  },
  {
    id: "hoy",
    etiqueta: "Hoy",
    vacia: "Aquí verás qué publicar hoy y qué te falta por subir. Llega pronto: todavía no hay un pipeline de media que mostrar.",
  },
  {
    id: "banco",
    etiqueta: "Banco",
    vacia: "Aquí vivirá el banco de contenido y de ideas. Llega pronto.",
  },
  {
    id: "insights",
    etiqueta: "Insights",
    vacia: "Aquí verás qué contenido trae leads y ventas. Llega pronto, cuando la escalera de conversión se cruce con cada pieza.",
  },
  {
    id: "info",
    etiqueta: "Info UTM",
    vacia: null,
  },
] as const;
export type PestanaDeMedia = (typeof PESTANAS_DE_MEDIA)[number]["id"];

export function pestanaValida(valor: string | undefined): PestanaDeMedia {
  return PESTANAS_DE_MEDIA.find((p) => p.id === valor && p.id !== "edicion")?.id ?? "creadores";
}

/** El selector de programa: `programa` es un id o "ninguno"; vacio = todos los del alcance. */
export const SIN_PROGRAMA = "ninguno";

export function hrefDeMedia(tab: PestanaDeMedia, programa: string | undefined, pagina?: number) {
  if (tab === "edicion") return "/media/edicion";
  const q = new URLSearchParams();
  if (tab !== "creadores") q.set("tab", tab);
  if (programa) q.set("programa", programa);
  if (pagina && pagina > 1) q.set("pagina", String(pagina));
  const s = q.toString();
  return s ? `/media?${s}` : "/media";
}
