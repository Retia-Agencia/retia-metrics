/**
 * Las pestañas de /media (ticket 321) y el selector de programa: datos puros, sin pantalla. La pestaña y el programa
 * viven en la URL (`?tab=` y `?programa=`); el cargador de la página y los componentes leen la misma definición.
 * «Grabaciones» y «Edición» son la excepción: tienen ruta propia (tickets 579 y 580).
 */
export const PESTANAS_DE_MEDIA = [
  {
    id: "creadores",
    etiqueta: "Piezas",
    vacia: null,
  },
  {
    id: "grabaciones",
    etiqueta: "Grabaciones",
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

/** Se filtran por creador, no por programa. */
const CON_RUTA_PROPIA: Partial<Record<PestanaDeMedia, string>> = { grabaciones: "/media/grabaciones", edicion: "/media/edicion" };

export const tieneRutaPropia = (tab: PestanaDeMedia) => tab in CON_RUTA_PROPIA;

export function pestanaValida(valor: string | undefined): PestanaDeMedia {
  return PESTANAS_DE_MEDIA.find((p) => p.id === valor && !tieneRutaPropia(p.id))?.id ?? "creadores";
}

/** El selector de programa: `programa` es un id o "ninguno"; vacio = todos los del alcance. */
export const SIN_PROGRAMA = "ninguno";

export function hrefDeMedia(tab: PestanaDeMedia, programa: string | undefined, pagina?: number) {
  const propia = CON_RUTA_PROPIA[tab];
  if (propia) return propia;
  const q = new URLSearchParams();
  if (tab !== "creadores") q.set("tab", tab);
  if (programa) q.set("programa", programa);
  if (pagina && pagina > 1) q.set("pagina", String(pagina));
  const s = q.toString();
  return s ? `/media?${s}` : "/media";
}
