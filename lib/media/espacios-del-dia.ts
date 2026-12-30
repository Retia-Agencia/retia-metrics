import { diaDeLaSemana, sumarDias } from "@/lib/dias-habiles";

/**
 * UNA respuesta a "¿qué espacios de publicación hay este día para este creador?" (ticket 334, ADR 0164 punto 5).
 * La parrilla (326) y las saludes (581) llaman a esta función; ninguna vuelve a decidir qué norma rige.
 * Pura: recibe las normas y los cambios de un solo día de UN creador, ya leídos (`leerParrilla`).
 */
export interface Espacio {
  id: string;
  nombre: string;
  /** 'HH:MM', en 24 horas. */
  hora: string;
}

export interface EspacioDelDia extends Espacio {
  tipoId: string;
}

/** La semana tipo de un creador. Una norma nueva no edita la anterior: la releva desde su fecha. */
export interface Norma {
  /** Primer día en que rige, 'YYYY-MM-DD'. */
  desde: string;
  /** Último día en que rige, inclusive. Nula si rige hasta que otra la releve. */
  hasta: string | null;
  /** `tipoPorDia` va por día de la semana como `diaDeLaSemana` (0=domingo..6=sábado). Un día sin tipo no tiene ese espacio. */
  espacios: (Espacio & { tipoPorDia: Partial<Record<number, string>> })[];
}

/**
 * Cómo queda UN espacio en UNA fecha, diga lo que diga la norma: lo abre si no estaba, lo cambia si estaba y lo cierra
 * si `tipoId` es nulo.
 */
export interface CambioDeUnDia {
  fecha: string;
  espacio: Espacio;
  tipoId: string | null;
}

const fin = (n: Norma) => n.hasta ?? "9999-12-31";

/**
 * Rige la que empezó más tarde entre las que cubren el día; por eso, al terminar una con fecha de fin, vuelve la anterior.
 * Si dos empiezan el mismo día gana la que termina primero: es la temporada puesta encima de la norma abierta.
 */
const porPrioridad = (a: Norma, b: Norma) => b.desde.localeCompare(a.desde) || fin(a).localeCompare(fin(b));

export function normaVigente<N extends Norma>(normas: readonly N[], dia: string): N | undefined {
  return normas.filter((n) => n.desde <= dia && dia <= fin(n)).sort(porPrioridad)[0];
}

/** Cuál rige desde ese día y desde cuándo la releva la siguiente. Un tramo sin norma es un hueco. */
export function tramosDesde<N extends Norma>(normas: readonly N[], dia: string): { desde: string; norma: N | undefined }[] {
  const relevos = [dia, ...normas.flatMap((n) => [n.desde, ...(n.hasta ? [sumarDias(n.hasta, 1)] : [])])].filter((d) => d >= dia);
  return [...new Set(relevos)]
    .sort()
    .map((desde) => ({ desde, norma: normaVigente(normas, desde) }))
    .filter((tramo, i, todos) => i === 0 || tramo.norma !== todos[i - 1].norma);
}

/**
 * Lo que rige entre esos dos días si `norma` no está: la que tapaba, o nada. Los días que ya son de una más nueva no salen, porque
 * esa manda con `norma` o sin ella.
 */
export function loQueVuelveSin(normas: readonly Norma[], norma: Norma, desde: string, hasta: string): Norma[] {
  const tramos = tramosDesde(normas.filter((n) => n !== norma), desde).filter((tramo) => tramo.desde <= hasta);
  return tramos.flatMap(({ desde: empieza, norma: debajo }, i) =>
    debajo && porPrioridad(debajo, norma) < 0
      ? []
      : [{ desde: empieza, hasta: tramos[i + 1] ? sumarDias(tramos[i + 1].desde, -1) : hasta, espacios: debajo?.espacios ?? [] }]);
}

/** Los espacios abiertos de ese día, por hora. Vacío si no rige ninguna norma ni se abrió uno a mano. */
export function espaciosDelDia(dia: string, { normas, cambios }: { normas: Norma[]; cambios: CambioDeUnDia[] }): EspacioDelDia[] {
  const semana = diaDeLaSemana(dia);
  const abiertos = new Map<string, EspacioDelDia>();
  for (const { id, nombre, hora, tipoPorDia } of normaVigente(normas, dia)?.espacios ?? []) {
    const tipoId = tipoPorDia[semana];
    if (tipoId) abiertos.set(id, { id, nombre, hora, tipoId });
  }
  for (const { fecha, espacio, tipoId } of cambios) {
    if (fecha !== dia) continue;
    if (tipoId === null) abiertos.delete(espacio.id);
    else abiertos.set(espacio.id, { ...espacio, tipoId });
  }
  return [...abiertos.values()].sort((a, b) => a.hora.localeCompare(b.hora) || a.id.localeCompare(b.id));
}

/** Cómo se llamaba y a qué hora iba un espacio que ese día ya no está abierto: lo publicado en él se sigue viendo ahí. */
export function espacioQueHubo(espacioId: string, dia: string, { normas, cambios }: { normas: Norma[]; cambios: CambioDeUnDia[] }): Espacio | undefined {
  return [
    ...cambios.filter((cambio) => cambio.fecha === dia).map((cambio) => cambio.espacio),
    ...normas.filter((norma) => norma.desde <= dia).sort(porPrioridad).flatMap((norma) => norma.espacios),
  ].find((espacio) => espacio.id === espacioId);
}
