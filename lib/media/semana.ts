import type { claseDeContenidoEnum } from "@/lib/db/schema";
import { diaDeLaSemana } from "@/lib/dias-habiles";
import type { Espacio, Norma } from "./espacios-del-dia";

/**
 * La semana tipo de un creador mientras se arma: qué tipo va en cada espacio cada día. Pura y sin base, porque la usan la
 * pantalla al editar y el servidor al convertir un cambio de un día en uno de todas las semanas.
 */
export type Semana = Norma["espacios"];
export type ClaseDeContenido = (typeof claseDeContenidoEnum.enumValues)[number];

const LUNES = 1;

/** De lunes a domingo; el número es el de `diaDeLaSemana` (0 es domingo). */
export const DIAS = [
  { valor: LUNES, corto: "lun", largo: "lunes", plural: "lunes" },
  { valor: 2, corto: "mar", largo: "martes", plural: "martes" },
  { valor: 3, corto: "mié", largo: "miércoles", plural: "miércoles" },
  { valor: 4, corto: "jue", largo: "jueves", plural: "jueves" },
  { valor: 5, corto: "vie", largo: "viernes", plural: "viernes" },
  { valor: 6, corto: "sáb", largo: "sábado", plural: "sábados" },
  { valor: 0, corto: "dom", largo: "domingo", plural: "domingos" },
];

export const diaDe = (fecha: string) => DIAS.find((dia) => dia.valor === diaDeLaSemana(fecha))!;

export const porHora = (semana: Semana): Semana => [...semana].sort((a, b) => a.hora.localeCompare(b.hora) || a.id.localeCompare(b.id));

/** Con `tipoId` nulo el espacio queda libre ese día. */
export function ponerTipo(semana: Semana, espacioId: string, dia: number, tipoId: string | null): Semana {
  return semana.map((espacio) => {
    if (espacio.id !== espacioId) return espacio;
    const tipoPorDia = { ...espacio.tipoPorDia };
    if (tipoId) tipoPorDia[dia] = tipoId;
    else delete tipoPorDia[dia];
    return { ...espacio, tipoPorDia };
  });
}

/** Cada publicación de la semana, de lunes a domingo y por hora. */
function publicaciones(semana: Semana): { espacioId: string; dia: number; tipoId: string }[] {
  const ordenada = porHora(semana);
  return DIAS.flatMap(({ valor: dia }) => ordenada.flatMap((espacio) => {
    const tipoId = espacio.tipoPorDia[dia];
    return tipoId ? [{ espacioId: espacio.id, dia, tipoId }] : [];
  }));
}

export function cuantosPorTipo(semana: Semana): Map<string, number> {
  const cuenta = new Map<string, number>();
  for (const { tipoId } of publicaciones(semana)) cuenta.set(tipoId, (cuenta.get(tipoId) ?? 0) + 1);
  return cuenta;
}

/** De martes a viernes queda igual que el lunes; el fin de semana no se toca. */
export function repetirElLunes(semana: Semana): Semana {
  return [2, 3, 4, 5].reduce(
    (previa, dia) => semana.reduce((s, espacio) => ponerTipo(s, espacio.id, dia, espacio.tipoPorDia[LUNES] ?? null), previa),
    semana,
  );
}

/** Intercambia la primera publicación del creador que no es del lunes con lo que haya el lunes más temprano. Nulo si no hay cuál. */
export function pasarAlLunes(semana: Semana, esDelCreador: (tipoId: string) => boolean): Semana | null {
  const suya = publicaciones(semana).find(({ dia, tipoId }) => dia !== LUNES && esDelCreador(tipoId));
  const temprano = porHora(semana).find((espacio) => !esDelCreador(espacio.tipoPorDia[LUNES] ?? ""));
  if (!suya || !temprano) return null;
  const elDelLunes = temprano.tipoPorDia[LUNES] ?? null;
  return ponerTipo(ponerTipo(semana, suya.espacioId, suya.dia, elDelLunes), temprano.id, LUNES, suya.tipoId);
}

/**
 * Uno más o uno menos de ese tipo por semana, cambiándolo por el más numeroso de `losOtros`: el total de publicaciones no se mueve.
 * El cambio cae en el día que menos tiene del tipo que entra. Nulo si no hay con cuál cambiarlo.
 */
export function moverReparto(semana: Semana, tipoId: string, cambio: 1 | -1, losOtros: readonly string[]): Semana | null {
  const cuenta = cuantosPorTipo(semana);
  const otro = losOtros.filter((id) => id !== tipoId).sort((a, b) => (cuenta.get(b) ?? 0) - (cuenta.get(a) ?? 0))[0];
  if (!otro) return null;
  const [sale, entra] = cambio === 1 ? [otro, tipoId] : [tipoId, otro];
  const todas = publicaciones(semana);
  const yaEntra = (dia: number) => todas.filter((p) => p.dia === dia && p.tipoId === entra).length;
  const [donde] = todas.filter((p) => p.tipoId === sale).sort((a, b) => yaEntra(a.dia) - yaEntra(b.dia));
  return donde ? ponerTipo(semana, donde.espacioId, donde.dia, entra) : null;
}

/** Otra fila, dos horas después de la última; la primera es a las 8. */
export function agregarEspacio(semana: Semana, id: string): Semana {
  const ultima = porHora(semana).at(-1);
  const hora = ultima ? Math.min(23, Number(ultima.hora.slice(0, 2)) + 2) : 8;
  return [...semana, { id, nombre: `Espacio ${semana.length + 1}`, hora: `${String(hora).padStart(2, "0")}:00`, tipoPorDia: {} }];
}

/**
 * Un espacio queda así ese día de TODAS las semanas. La hora es del espacio entero: si ese día va a otra hora, pasa al que ya
 * tenga esa hora libre o a uno nuevo (`idNuevo`), para no correr los demás días. Repetirlo no cambia nada más: quien perdió la
 * conexión lo vuelve a mandar igual.
 */
export function ponerCadaSemana(semana: Semana, dia: number, espacio: Espacio, tipoId: string | null, idNuevo: string): Semana {
  const yaSePaso = !semana.find((e) => e.id === espacio.id)?.tipoPorDia[dia] && semana.some((e) => e.hora === espacio.hora && e.tipoPorDia[dia] === tipoId);
  if (tipoId !== null && yaSePaso) return semana;
  const libre = ponerTipo(semana, espacio.id, dia, null).filter((e) => e.id !== idNuevo);
  if (tipoId === null) return libre;
  const aEsaHora = libre.filter((e) => e.hora === espacio.hora && !e.tipoPorDia[dia]);
  const destino = aEsaHora.find((e) => e.id === espacio.id) ?? aEsaHora[0];
  if (destino) return ponerTipo(libre, destino.id, dia, tipoId);
  const id = semana.some((e) => e.id === espacio.id) ? idNuevo : espacio.id;
  return [...libre, { ...espacio, id, tipoPorDia: { [dia]: tipoId } }];
}
