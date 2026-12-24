import { diaHabilAnterior, esDiaHabil, sumarDias } from "@/lib/dias-habiles";
import type { SaludDeEdicion } from "./salud-de-edicion";
import type { SaludDePublicacion } from "./salud-de-publicacion";

export type QueHacer =
  /** Sin quién edite no hay cuenta que hacer. */
  | { accion: "anotar_editor"; dia: null }
  /** `dia`: el último día hábil para grabar, u hoy si ya pasó. */
  | { accion: "grabar"; dia: string }
  /** `dia`: el primer espacio que se queda sin video. Grabar más no lo llena. */
  | { accion: "aprobar" | "editar"; dia: string };

/** UNA acción por creador (ticket 581): la que se vence antes entre lo que piden la edición y la publicación. */
export function queHacer({ edicion, publicacion, reglas, hoy }: {
  edicion: SaludDeEdicion | null;
  /** Nula: no tiene espacios. */
  publicacion: SaludDePublicacion | null;
  reglas: { diasParaElCrudo: number; diasParaPublicar: number };
  hoy: string;
}): QueHacer {
  if (!edicion) return { accion: "anotar_editor", dia: null };
  const vacio = publicacion?.vacio;
  const paraEditar = [edicion.primerDiaSinMaterial];
  if (vacio?.falta === "grabacion") paraEditar.push(sumarDias(vacio.dia, -reglas.diasParaPublicar));
  const limite = diasHabilesAntes(paraEditar.sort()[0], reglas.diasParaElCrudo);
  const grabar = limite > hoy ? limite : hoy;
  if (vacio && vacio.falta !== "grabacion" && vacio.dia <= grabar) {
    return { accion: vacio.falta === "aprobacion" ? "aprobar" : "editar", dia: vacio.dia };
  }
  return { accion: "grabar", dia: grabar };
}

/** El último día hábil en que se graba para tener el crudo ese día. */
function diasHabilesAntes(dia: string, cuantos: number): string {
  let limite = cuantos === 0 && !esDiaHabil(dia) ? diaHabilAnterior(dia) : dia;
  for (let i = 0; i < cuantos; i++) limite = diaHabilAnterior(limite);
  return limite;
}
