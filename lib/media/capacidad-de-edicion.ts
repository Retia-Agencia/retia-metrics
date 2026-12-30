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

/**
 * Quiénes le editan a UN creador, primero el que tiene cupo antes: el primer día en que le cabe otro video después de lo que ya
 * tiene en su cola. Con el mismo día, en el orden en que llegaron sus capacidades. Quien ya no le edita no sale.
 */
export function quienesEditan({ capacidades, entregadasHoy, enCola, hoy }: RitmoDeEdicion & { enCola: ReadonlyMap<string, number> }): string[] {
  const conCupo = [...Map.groupBy(capacidades, (fila) => fila.editorId)].flatMap(([editorId, suyas]) => {
    let porDelante = enCola.get(editorId) ?? 0;
    for (const { dia, cupo } of cuposPorDia({ capacidades: suyas, entregadasHoy, hoy })) {
      if (cupo > porDelante) return [{ editorId, dia }];
      porDelante -= cupo;
    }
    return [];
  });
  return conCupo.sort((a, b) => a.dia.localeCompare(b.dia)).map(({ editorId }) => editorId);
}

/** Las filas de cada creador, en el orden en que llegaron. */
export function porCreador<F extends { creadorId: string }>(filas: readonly F[]): Map<string, F[]> {
  const grupos = new Map<string, F[]>();
  for (const fila of filas) grupos.set(fila.creadorId, [...(grupos.get(fila.creadorId) ?? []), fila]);
  return grupos;
}

interface ColaDeEditor<P> {
  /** Ya en su orden. */
  cola: readonly P[];
  capacidades: readonly (CapacidadDeEdicion & { creadorId: string })[];
  entregadasHoy: readonly { creadorId: string }[];
  hoy: string;
}

/** Los videos que le tocan ese día y cuántos de esos puestos ya tienen uno, entregado o en la cola. */
export interface CupoDeHoy {
  total: number;
  ocupado: number;
}

/** Parte la cola de UN editor: de cada creador, las primeras que caben en lo que le falta por entregar hoy. */
export function loQueTocaHoy<P extends { creadorId: string }>(entrada: ColaDeEditor<P>): { tocanHoy: P[]; siguen: P[]; cupo: CupoDeHoy } {
  const faltan = new Map<string, number>();
  let total = 0;
  for (const [creadorId, filas] of porCreador(entrada.capacidades)) {
    const entregadas = entrada.entregadasHoy.filter((pieza) => pieza.creadorId === creadorId).length;
    for (const vigente of capacidadesVigentes(filas, entrada.hoy)) {
      total += videosDelDia(vigente, entrada.hoy);
      faltan.set(creadorId, cupoRestante(vigente, entrada.hoy, entregadas));
    }
  }

  const tocanHoy: P[] = [];
  const siguen: P[] = [];
  for (const pieza of entrada.cola) {
    const cupo = faltan.get(pieza.creadorId) ?? 0;
    (cupo > 0 ? tocanHoy : siguen).push(pieza);
    faltan.set(pieza.creadorId, cupo - 1);
  }
  const libres = [...faltan.values()].reduce((suma, cupo) => suma + Math.max(cupo, 0), 0);
  return { tocanHoy, siguen, cupo: { total, ocupado: total - libres } };
}

/**
 * La misma cola como se lee en pantalla. «Ahora» es la primera, quepa o no en el cupo de hoy: es un puesto, no un estado, y no
 * se guarda (ticket 588). `primera` llega aparte porque quien mira puede estar viendo solo una parte de la cola.
 */
export function turnosDeLaCola<P extends { id: string; creadorId: string }>(entrada: ColaDeEditor<P> & { primera: string | undefined }) {
  const { tocanHoy, siguen, cupo } = loQueTocaHoy(entrada);
  const sinLaPrimera = (piezas: P[]) => piezas.filter(({ id }) => id !== entrada.primera);
  return {
    ahora: entrada.cola.find(({ id }) => id === entrada.primera) ?? null,
    hoy: sinLaPrimera(tocanHoy),
    despues: sinLaPrimera(siguen),
    tocanHoy: tocanHoy.length,
    cupo,
  };
}

export type TurnoEnCola = "ahora" | "hoy" | "despues";

/** Una cola en el orden en que se lee, con quién cambia de puesto cada video para subir o bajar un lugar a la vista. */
export function colaConVecinos<P extends { id: string; creadorId: string }>({ ahora, hoy, despues }: { ahora: P | null; hoy: readonly P[]; despues: readonly P[] }) {
  const grupos: [TurnoEnCola, readonly P[]][] = [["ahora", ahora ? [ahora] : []], ["hoy", hoy], ["despues", despues]];
  const lista = grupos.flatMap(([turno, piezas]) => piezas.map((pieza, i) => ({ pieza, turno, abreTurno: i === 0 })));
  const subeCon = lista.map(({ pieza, turno, abreTurno }, i) => {
    // El cupo es de cada creador: a «Hoy» solo se entra por el puesto de otro video suyo. Si no hay, pasa a ser el primero.
    if (turno === "despues" && abreTurno) return (lista.slice(0, i).findLast((otro) => otro.pieza.creadorId === pieza.creadorId) ?? lista.slice(0, i).find((otro) => otro.turno === "ahora"))?.pieza.id ?? null;
    return lista[i - 1]?.pieza.id ?? null;
  });
  return lista.map((renglon, i) => ({ ...renglon, subeCon: subeCon[i], bajaCon: lista.find((_, j) => j > i && subeCon[j] === renglon.pieza.id)?.pieza.id ?? null }));
}
