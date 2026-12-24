import { diaDeLaSemana, diasDelRango, sumarDias } from "@/lib/dias-habiles";

/** Lo que edita al día una persona para un creador, desde una fecha y hasta que otra fila suya la releve. */
export interface CapacidadDeEdicion {
  editorId: string;
  /** 0: desde esa fecha ya no edita para el creador. */
  videosPorDia: number;
  /** 0 = domingo … 6 = sábado, como `diaDeLaSemana`. */
  diasQueEdita: readonly number[];
  /** 'AAAA-MM-DD'. */
  rigeDesde: string;
}

/** De las filas de UN creador, la que rige ese día para cada editor. */
export function capacidadesVigentes<F extends CapacidadDeEdicion>(filas: readonly F[], dia: string): F[] {
  const vigentes = new Map<string, F>();
  for (const fila of filas) {
    const actual = vigentes.get(fila.editorId);
    if (fila.rigeDesde <= dia && (!actual || actual.rigeDesde < fila.rigeDesde)) vigentes.set(fila.editorId, fila);
  }
  return [...vigentes.values()];
}

export function videosDelDia(capacidad: CapacidadDeEdicion, dia: string): number {
  return capacidad.diasQueEdita.includes(diaDeLaSemana(dia)) ? capacidad.videosPorDia : 0;
}

/** Lo que le falta por entregar ese día. Nunca es negativo: lo que alguien entrega de más no le quita cupo a otro. */
export function cupoRestante(capacidad: CapacidadDeEdicion, dia: string, entregadas: number): number {
  return Math.max(videosDelDia(capacidad, dia) - entregadas, 0);
}

/** A qué ritmo se edita lo de UN creador. */
export interface RitmoDeEdicion {
  capacidades: readonly CapacidadDeEdicion[];
  /** Por editor. */
  entregadasHoy: ReadonlyMap<string, number>;
  /** 'AAAA-MM-DD'. */
  hoy: string;
}

/** Un cambio de capacidad admite cualquier fecha futura: sin tope, un año mal escrito recorrería millones de días. */
const DIAS_QUE_MIRA = 365;

/** Cuántos videos caben cada día entre todos los editores del creador, desde hoy; 0 si ese día nadie edita o ya se cumplió. */
export function* cuposPorDia({ capacidades, entregadasHoy, hoy }: RitmoDeEdicion): Generator<{ dia: string; cupo: number }> {
  for (const dia of diasDelRango(hoy, sumarDias(hoy, DIAS_QUE_MIRA))) {
    const cupo = capacidadesVigentes(capacidades, dia).reduce(
      (suma, fila) => suma + cupoRestante(fila, dia, dia === hoy ? (entregadasHoy.get(fila.editorId) ?? 0) : 0),
      0,
    );
    yield { dia, cupo };
  }
}

/** Las filas de cada creador, en el orden en que llegaron. */
export function porCreador<F extends { creadorId: string }>(filas: readonly F[]): Map<string, F[]> {
  const grupos = new Map<string, F[]>();
  for (const fila of filas) grupos.set(fila.creadorId, [...(grupos.get(fila.creadorId) ?? []), fila]);
  return grupos;
}

/** Parte la cola de UN editor: de cada creador, las primeras que caben en lo que le falta por entregar hoy. */
export function loQueTocaHoy<P extends { creadorId: string }>(entrada: {
  /** Ya en su orden. */
  cola: readonly P[];
  capacidades: readonly (CapacidadDeEdicion & { creadorId: string })[];
  entregadasHoy: readonly { creadorId: string }[];
  hoy: string;
}): { tocanHoy: P[]; siguen: P[] } {
  const faltan = new Map<string, number>();
  for (const [creadorId, filas] of porCreador(entrada.capacidades)) {
    const entregadas = entrada.entregadasHoy.filter((pieza) => pieza.creadorId === creadorId).length;
    for (const vigente of capacidadesVigentes(filas, entrada.hoy)) faltan.set(creadorId, cupoRestante(vigente, entrada.hoy, entregadas));
  }

  const tocanHoy: P[] = [];
  const siguen: P[] = [];
  for (const pieza of entrada.cola) {
    const cupo = faltan.get(pieza.creadorId) ?? 0;
    (cupo > 0 ? tocanHoy : siguen).push(pieza);
    faltan.set(pieza.creadorId, cupo - 1);
  }
  return { tocanHoy, siguen };
}
