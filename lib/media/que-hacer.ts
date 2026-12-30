import { sumarDias } from "@/lib/dias-habiles";
import { ultimoDiaParaGrabar } from "./llegada-del-crudo";
import type { SaludDeEdicion } from "./salud-de-edicion";
import type { SaludDePublicacion } from "./salud-de-publicacion";

export type QueHacer =
  /** Ya tiene el crudo y nadie ha dicho qué se grabó: sin eso no hay nada que editar. `dia`: el de la grabación. */
  | { accion: "revisar"; dia: string; grabacionId: string }
  /** Sin quién edite no hay cuenta que hacer. */
  | { accion: "anotar_editor"; dia: null }
  /** `dia`: el último día hábil para grabar, u hoy si ya pasó. */
  | { accion: "grabar"; dia: string }
  /** `dia`: el primer espacio que se queda sin video. Grabar más no lo llena. */
  | { accion: "aprobar" | "editar"; dia: string };

/** UNA acción por creador (ticket 581): revisar lo ya grabado y, si no hay, la que se vence antes entre lo que piden la edición y la publicación. */
export function queHacer({ porRevisar, edicion, publicacion, reglas, hoy }: {
  /** La grabación más antigua con crudo y sin confirmar. */
  porRevisar?: { id: string; fecha: string };
  edicion: SaludDeEdicion | null;
  /** Nula: no tiene espacios. */
  publicacion: SaludDePublicacion | null;
  reglas: { diasParaElCrudo: number; diasParaPublicar: number };
  hoy: string;
}): QueHacer {
  if (porRevisar) return { accion: "revisar", dia: porRevisar.fecha, grabacionId: porRevisar.id };
  if (!edicion) return { accion: "anotar_editor", dia: null };
  const vacio = publicacion?.vacio;
  const paraEditar = [edicion.primerDiaSinMaterial];
  if (vacio?.falta === "grabacion") paraEditar.push(sumarDias(vacio.dia, -reglas.diasParaPublicar));
  const limite = ultimoDiaParaGrabar(paraEditar.sort()[0], reglas.diasParaElCrudo);
  const grabar = limite > hoy ? limite : hoy;
  if (vacio && vacio.falta !== "grabacion" && vacio.dia <= grabar) {
    return { accion: vacio.falta === "aprobacion" ? "aprobar" : "editar", dia: vacio.dia };
  }
  return { accion: "grabar", dia: grabar };
}

/** Para ordenar: revisar va antes que todo; después, lo que se vence primero, y al final lo que no tiene día. */
export const porUrgencia = (a: QueHacer, b: QueHacer) =>
  Number(b.accion === "revisar") - Number(a.accion === "revisar") || (a.dia ?? "9999").localeCompare(b.dia ?? "9999");
