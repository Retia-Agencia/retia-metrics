/**
 * Las pestañas de /media (ticket 321) y el selector de programa: datos puros, sin pantalla. La pestaña y el programa
 * viven en la URL (`?tab=` y `?programa=`); el cargador de la página y los componentes leen la misma definición.
 * Las de `RUTAS_PROPIAS` son la excepción.
 */
export const PESTANAS_DE_MEDIA = [
  {
    id: "inicio",
    etiqueta: "Inicio",
    vacia: null,
  },
  {
    id: "guiones",
    etiqueta: "Guiones",
    vacia: null,
  },
  {
    id: "creadores",
    etiqueta: "Piezas",
    vacia: null,
  },
  {
    id: "parrilla",
    etiqueta: "Parrilla",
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

/** Las pestañas con pantalla y cargador propios. No se filtran por programa. */
export const RUTAS_PROPIAS: Partial<Record<PestanaDeMedia, string>> = {
  inicio: "/media/inicio",
  guiones: "/media/guiones/por-grabar",
  parrilla: "/media/parrilla",
  grabaciones: "/media/grabaciones",
  edicion: "/media/edicion",
};

export function pestanaValida(valor: string | undefined): PestanaDeMedia {
  return PESTANAS_DE_MEDIA.find((p) => p.id === valor && !RUTAS_PROPIAS[p.id])?.id ?? "creadores";
}

/** El selector de programa: `programa` es un id o "ninguno"; vacio = todos los del alcance. */
export const SIN_PROGRAMA = "ninguno";

export function hrefDeMedia(tab: PestanaDeMedia, programa: string | undefined, pagina?: number) {
  const propia = RUTAS_PROPIAS[tab];
  if (propia) return propia;
  const q = new URLSearchParams();
  if (tab !== "creadores") q.set("tab", tab);
  if (programa) q.set("programa", programa);
  if (pagina && pagina > 1) q.set("pagina", String(pagina));
  const s = q.toString();
  return s ? `/media?${s}` : "/media";
}

/** Abre Piezas con la ficha de esa pieza puesta; al cerrarla quedan las de su creador. */
export const hrefDeFicha = (creadorId: string, piezaId: string) => `/media?${new URLSearchParams({ creador: creadorId, pieza: piezaId })}`;

/** El video en «Por aprobar» de Edición. */
export const anclaPorAprobar = (piezaId: string) => `por-aprobar-${piezaId}`;
export const hrefPorAprobar = (creadorId: string, piezaId: string) => `${RUTAS_PROPIAS.edicion}?${new URLSearchParams({ creador: creadorId })}#${anclaPorAprobar(piezaId)}`;

/** Las vistas de la parrilla (`?vista=`); una desconocida o ninguna abre la primera. */
export const VISTAS_DE_PARRILLA = [
  { id: "semana", etiqueta: "Semana" },
  { id: "mes", etiqueta: "Mes" },
  { id: "normas", etiqueta: "Espacios y normas" },
] as const;
export type VistaDeParrilla = (typeof VISTAS_DE_PARRILLA)[number]["id"];

export const vistaDeParrilla = (valor: string | undefined): VistaDeParrilla => (VISTAS_DE_PARRILLA.find((vista) => vista.id === valor) ?? VISTAS_DE_PARRILLA[0]).id;

const conValor = (pares: Record<string, string | undefined>) => new URLSearchParams(Object.entries(pares).filter((par): par is [string, string] => Boolean(par[1])));

/** Con el mismo filtro de la parrilla: sin él, Inicio abre con los de quien entra. */
export function hrefDeInicio(filtro: Pick<PedidoDeParrilla, "creador" | "encargado">): string {
  const q = conValor(filtro).toString();
  return q ? `${RUTAS_PROPIAS.inicio}?${q}` : RUTAS_PROPIAS.inicio!;
}

/** `semana` es un día cualquiera de ella; `mes`, 'AAAA-MM'. */
export type PedidoDeParrilla = Partial<Record<"creador" | "encargado" | "semana" | "mes", string>>;

export function hrefDeParrilla(vista: VistaDeParrilla, pedido: PedidoDeParrilla = {}): string {
  const q = conValor({ vista, ...pedido });
  return `${RUTAS_PROPIAS.parrilla}?${q}`;
}

/** Las vistas de Guiones, cada una con su ruta y su cargador. */
export const VISTAS_DE_GUIONES = [
  { id: "por-grabar", etiqueta: "Por grabar" },
  { id: "colecciones", etiqueta: "Colecciones" },
  { id: "transcribir", etiqueta: "Transcribir" },
] as const;
export type VistaDeGuiones = (typeof VISTAS_DE_GUIONES)[number]["id"];

function hrefDeGuiones(ruta: string, pedido: Record<string, string | undefined>): string {
  const q = conValor(pedido).toString();
  return `/media/guiones/${ruta}${q ? `?${q}` : ""}`;
}

/** `tanda` y `guion` son lo que está abierto; `ver=fallos`, solo lo que necesita atención. */
export type PedidoDeTranscribir = Partial<Record<"tanda" | "guion" | "ver" | "pagina", string>>;
export const hrefDeTranscribir = (pedido: PedidoDeTranscribir = {}) => hrefDeGuiones("transcribir", pedido);

/** `guion` es el que está abierto. */
export type PedidoDePorGrabar = Partial<Record<"creador" | "guion", string>>;
export const hrefDePorGrabar = (pedido: PedidoDePorGrabar = {}) => hrefDeGuiones("por-grabar", pedido);

/** `video` es el que está abierto, como `red:id`. */
export const hrefDeColeccion = (id: string, video?: string) => hrefDeGuiones(`colecciones/${id}`, { video });
