import { buscarRepetido, claveDelTexto, videoDeReferencia, type GuionExistente, type Repetido } from "./guiones-repetidos";
import { claveDeVideo } from "./links-de-video";
import type { BloqueDeDocumento } from "./separar-documento";

/** Qué se guarda de cada bloque del documento mientras una persona lo revisa (ticket 588). Puro: la ventana solo lo muestra. */

/** Qué hacer con uno que ya está escrito: dejar el que está o agregar este también. */
export type Decision = "el_que_esta" | "este_tambien";
export type Bloque = BloqueDeDocumento & {
  id: string;
  decision?: Decision;
  /** La persona dijo qué es. */
  claseElegida?: boolean;
  /** Las notas que la persona vio y aceptó cambiar por estas. Si el guion o sus notas ya son otros, no vale. */
  cambiarNotas?: Pick<GuionExistente, "id" | "notas">;
};
export type EnRevision = Bloque & {
  repetido: Repetido | null;
  /** Entre los que van. */
  numero: number;
  /** El que ya está y se deja en vez de este. Nulo también si uno de arriba ya lo usa. */
  suyo: GuionExistente | null;
};

const claveDelVideo = (notas: readonly string[]) => {
  const link = videoDeReferencia(notas);
  return link && claveDeVideo(link);
};
const paraComparar = ({ titulo, texto, notas }: BloqueDeDocumento) => ({ titulo, clave: claveDelTexto(texto), video: claveDelVideo(notas) });

/** Con el mismo texto no se pierde nada al dejar el que está. Si solo coincide el título, decide la persona. */
export const decisionDe = ({ repetido, decision }: Pick<EnRevision, "repetido" | "decision">) =>
  repetido ? decision ?? (repetido.por === "texto" ? "el_que_esta" : undefined) : "este_tambien";

/** Lo que se guarda como notas: todas menos la del link que ya queda en el video del guion. Si hay otro link, ese sí queda. */
export function notasDe({ notas, suyo }: Pick<EnRevision, "notas" | "suyo">): string {
  const video = suyo ? suyo.video : claveDelVideo(notas);
  return notas.filter((nota) => claveDelVideo([nota]) === null || claveDelVideo([nota]) !== video).join("\n").trim();
}

const traeOtras = (bloque: EnRevision) => bloque.suyo?.donde === "aqui" && notasDe(bloque) !== "" && bloque.suyo.notas !== notasDe(bloque);
/** Las que tiene el que ya está en esta grabación, si son otras. */
export const otrasNotas = (bloque: EnRevision) => (traeOtras(bloque) ? bloque.suyo!.notas : null);
export const aceptoCambiarlas = ({ suyo, cambiarNotas }: EnRevision) => suyo !== null && cambiarNotas?.id === suyo.id && cambiarNotas.notas === suyo.notas;
/** Al que ya está en esta grabación solo le llegan las notas: si no tenía, o si la persona aceptó cambiarlas. */
export const seAnota = (bloque: EnRevision) => traeOtras(bloque) && (bloque.suyo!.notas === null || aceptoCambiarlas(bloque));
export const seLleva = ({ suyo }: EnRevision) => suyo?.donde === "libre";

/** Cada bloque contra lo que ya está escrito y contra los de arriba. */
export function revisar(bloques: readonly Bloque[], existentes: readonly GuionExistente[]): EnRevision[] {
  const listos = new Map(bloques.map((bloque) => [bloque.id, paraComparar(bloque)]));
  return bloques.reduce<EnRevision[]>((antes, bloque) => {
    const arriba = antes.filter((otro) => !otro.fuera);
    // Contra uno que no se va a agregar no hay repetido: se perderían los dos.
    const van = arriba.filter((otro) => decisionDe(otro) !== "el_que_esta").map((otro) => listos.get(otro.id)!);
    const usados = new Set(arriba.map((otro) => otro.suyo?.id));
    const buscar = (entre: readonly GuionExistente[]) => (bloque.fuera ? null : buscarRepetido(listos.get(bloque.id)!, entre, van));
    const primero = buscar(existentes);
    // Dos iguales en la grabación y dos en el documento: a cada uno el suyo, para que las notas no se crucen.
    const libre = primero?.id && usados.has(primero.id) ? buscar(existentes.filter((otro) => !usados.has(otro.id))) : null;
    const repetido = libre?.id && libre.por === primero?.por ? libre : primero;
    const elQueEsta = decisionDe({ ...bloque, repetido }) === "el_que_esta" ? existentes.find((otro) => otro.id === repetido?.id) : undefined;
    // Si el documento no dice qué es, vale lo que ya se sabía del que está.
    const clase = (!bloque.claseElegida && bloque.clase === "guion" ? elQueEsta?.clase : undefined) ?? bloque.clase;
    return [...antes, { ...bloque, clase, repetido, numero: arriba.length + 1, suyo: elQueEsta && !usados.has(elQueEsta.id) ? elQueEsta : null }];
  }, []);
}
