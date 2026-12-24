import { diaHabilAnterior, sumarDias } from "@/lib/dias-habiles";
import { capacidadesVigentes, cupoRestante, videosDelDia, type CapacidadDeEdicion } from "./capacidad-de-edicion";

/** Los días van como 'AAAA-MM-DD'. */
export interface SaludDeEdicion {
  /** El último día en que queda algo por editar; nulo si ya no queda nada. */
  trabajoHasta: string | null;
  /** El primer día en que lo que queda no llena la capacidad. */
  primerDiaSinMaterial: string;
  /** El último día hábil antes de `primerDiaSinMaterial`, o hoy si ya no queda ninguno. */
  grabarAMasTardar: string;
}

/** Salud de edición de un creador (ADR 0164 punto 6). `null`: con la capacidad anotada, el material no se acaba nunca. */
export function saludDeEdicion({ porEditar, capacidades, entregadasHoy, hoy }: {
  porEditar: number;
  /** Las de UN creador. */
  capacidades: readonly CapacidadDeEdicion[];
  /** Por editor. */
  entregadasHoy: ReadonlyMap<string, number>;
  hoy: string;
}): SaludDeEdicion | null {
  const ultimoCambio = capacidades.reduce((ultimo, fila) => (fila.rigeDesde > ultimo ? fila.rigeDesde : ultimo), hoy);
  let porRepartir = porEditar;
  let trabajoHasta: string | null = null;
  let diasSinNadie = 0;

  // Desde el último cambio la capacidad se repite cada semana: una entera en cero es para siempre.
  for (let dia = hoy; diasSinNadie < 7; dia = sumarDias(dia, 1)) {
    const editan = capacidadesVigentes(capacidades, dia).filter((fila) => videosDelDia(fila, dia) > 0);
    if (editan.length === 0) {
      if (dia >= ultimoCambio) diasSinNadie += 1;
      continue;
    }
    diasSinNadie = 0;
    const cupo = editan.reduce((suma, fila) => suma + cupoRestante(fila, dia, dia === hoy ? (entregadasHoy.get(fila.editorId) ?? 0) : 0), 0);
    if (cupo === 0) continue;
    if (porRepartir > 0) trabajoHasta = dia;
    if (porRepartir < cupo) {
      const limite = diaHabilAnterior(dia);
      return { trabajoHasta, primerDiaSinMaterial: dia, grabarAMasTardar: limite > hoy ? limite : hoy };
    }
    porRepartir -= cupo;
  }
  return null;
}
