/**
 * Las pestañas de Media y las direcciones de sus pantallas: datos puros, sin pantalla. La página, los componentes y el MCP
 * arman sus enlaces aquí. Las direcciones no cambian aunque cambie el nombre de la pestaña: hay enlaces guardados (ticket 588).
 */
export const PESTANAS_DE_MEDIA = [
  { id: "hoy", etiqueta: "Hoy", href: "/media/inicio" },
  { id: "colecciones", etiqueta: "Colecciones", href: "/media/guiones/colecciones" },
  { id: "grabaciones", etiqueta: "Grabaciones", href: "/media/grabaciones" },
  { id: "edicion", etiqueta: "Edición", href: "/media/edicion" },
  { id: "parrilla", etiqueta: "Parrilla", href: "/media/parrilla" },
  { id: "resultados", etiqueta: "Resultados", href: "/media/resultados" },
] as const;
export type PestanaDeMedia = (typeof PESTANAS_DE_MEDIA)[number]["id"];

export const RUTA_DE_AJUSTES = "/media/ajustes";
/** Las secciones de Ajustes a las que otras pantallas llevan. */
export type SeccionDeAjustes = "creadores" | "editores" | "tipos" | "reglas";
export const hrefDeAjustes = (seccion?: SeccionDeAjustes) => (seccion ? `${RUTA_DE_AJUSTES}#${seccion}` : RUTA_DE_AJUSTES);

/** Ajustes con la ventana de ese creador abierta. */
export const hrefDeCreadorEnAjustes = (creador: string) => conPedido(RUTA_DE_AJUSTES, { creador });

/** El filtro por programa del Tablero: `programa` es un id o "ninguno"; vacio = todos los del alcance. */
export const SIN_PROGRAMA = "ninguno";

const conValor = (pares: Record<string, string | undefined>) => new URLSearchParams(Object.entries(pares).filter((par): par is [string, string] => Boolean(par[1])));

function conPedido(ruta: string, pedido: Record<string, string | undefined>): string {
  const q = conValor(pedido).toString();
  return q ? `${ruta}?${q}` : ruta;
}

/** Media › Hoy › Tablero. `pieza` es la que está abierta en el panel. */
export type PedidoDeTablero = Partial<Record<"creador" | "programa" | "mes" | "estado" | "grabacion" | "tipo" | "red" | "alerta" | "q" | "pieza", string>>;
export const hrefDeTablero = (pedido: PedidoDeTablero = {}) => conPedido("/media", pedido);

/** El Tablero de su creador con la pieza abierta. */
export const hrefDeFicha = (creadorId: string, piezaId: string) => hrefDeTablero({ creador: creadorId, pieza: piezaId });

/** `pieza` es la que está abierta en el panel. */
export const hrefDeEdicion = (creador?: string, pieza?: string) => conPedido("/media/edicion", { creador, pieza });
/** La pantalla del editor. `pieza` es la que está abierta en el panel. */
export const hrefDeMiCola = (pieza?: string) => conPedido("/edicion", { pieza });
export const hrefDeGrabaciones = (creador?: string) => conPedido("/media/grabaciones", { creador });
/** `pieza` es la que está abierta en el panel. */
export const hrefDeGrabacion = (id: string, pieza?: string) => conPedido(`/media/grabaciones/${id}`, { pieza });

/** Las vistas de la parrilla (`?vista=`); una desconocida o ninguna abre la primera. */
export const VISTAS_DE_PARRILLA = [
  { id: "semana", etiqueta: "Semana" },
  { id: "mes", etiqueta: "Mes" },
] as const;
export type VistaDeParrilla = (typeof VISTAS_DE_PARRILLA)[number]["id"];

export const vistaDeParrilla = (valor: string | undefined): VistaDeParrilla => (VISTAS_DE_PARRILLA.find((vista) => vista.id === valor) ?? VISTAS_DE_PARRILLA[0]).id;

/** Con el mismo filtro de la parrilla: sin él, Hoy abre con los de quien entra. `pieza` es la que está abierta en el panel. */
export const hrefDeHoy = (pedido: Partial<Record<"creador" | "encargado" | "pieza", string>> = {}) => conPedido("/media/inicio", pedido);

/**
 * `semana` es un día cualquiera de ella; `mes`, 'AAAA-MM'. Sobre la semana, `pieza` abre el panel de un video, `mover` deja
 * escogerle otro espacio y `horario` abre el de ese creador.
 */
export type PedidoDeParrilla = Partial<Record<"creador" | "encargado" | "semana" | "mes" | "pieza" | "mover" | "horario", string>>;

/** De quién es el horario abierto; vacío abre el primero. `vista=normas` era su pestaña: hay enlaces guardados. */
export const horarioAbierto = ({ vista, horario, creador }: Record<string, string | undefined>) => (vista === "normas" ? creador ?? "" : horario);

export const hrefDeParrilla = (vista: VistaDeParrilla, pedido: PedidoDeParrilla = {}) => conPedido("/media/parrilla", { vista, ...pedido });

/** `pieza` es la que está abierta en el panel. */
export type PedidoDeResultados = Partial<Record<"creador" | "encargado" | "mes" | "orden" | "pagina" | "pieza", string>>;

export const hrefDeResultados = (pedido: PedidoDeResultados) => conPedido("/media/resultados", pedido);

/** Las vistas de Colecciones, cada una con su ruta y su cargador. */
export const VISTAS_DE_GUIONES = [
  { id: "colecciones", etiqueta: "Colecciones" },
  { id: "por-grabar", etiqueta: "Por grabar" },
  { id: "transcribir", etiqueta: "Transcribir" },
] as const;
export type VistaDeGuiones = (typeof VISTAS_DE_GUIONES)[number]["id"];

const hrefDeGuiones = (ruta: string, pedido: Record<string, string | undefined>) => conPedido(`/media/guiones/${ruta}`, pedido);

/** `tanda` y `guion` son lo que está abierto; `ver=fallos`, solo lo que necesita atención. */
export type PedidoDeTranscribir = Partial<Record<"tanda" | "guion" | "ver" | "pagina", string>>;
export const hrefDeTranscribir = (pedido: PedidoDeTranscribir = {}) => hrefDeGuiones("transcribir", pedido);

/** `guion` es el que está abierto. */
export type PedidoDePorGrabar = Partial<Record<"creador" | "guion" | "pagina", string>>;
export const hrefDePorGrabar = (pedido: PedidoDePorGrabar = {}) => hrefDeGuiones("por-grabar", pedido);

export type PedidoDeColecciones = Partial<Record<"q" | "creador" | "ver" | "pagina", string>>;
export const hrefDeColecciones = (pedido: PedidoDeColecciones = {}) => hrefDeGuiones("colecciones", pedido);

/** `video` es el que está abierto, como `red:id`. */
export type PedidoDeColeccion = Partial<Record<"video" | "pagina", string>>;
export const hrefDeColeccion = (id: string, pedido: PedidoDeColeccion = {}) => hrefDeGuiones(`colecciones/${id}`, pedido);
