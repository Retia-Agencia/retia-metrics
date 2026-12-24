import { diaHabilAnterior, diasDelRango, sumarDias } from "@/lib/dias-habiles";
import { capacidadesVigentes, cupoRestante, type CapacidadDeEdicion } from "./capacidad-de-edicion";

/** Los días van como 'AAAA-MM-DD'. */
export interface SaludDeEdicion {
  /** El último día en que queda algo por editar; nulo si ya no queda nada. */
  trabajoHasta: string | null;
  /** El primer día en que lo que queda no llena la capacidad. */
  primerDiaSinMaterial: string;
  /** El último día hábil antes de `primerDiaSinMaterial`, o hoy si ya no queda ninguno. */
  grabarAMasTardar: string;
}

/** Un cambio de capacidad admite cualquier fecha futura: sin tope, un año mal escrito recorrería millones de días. */
const DIAS_QUE_MIRA = 365;

/** Salud de edición de un creador (ADR 0164 punto 6). `null`: con la capacidad anotada, en un año no llega a faltar material. */
export function saludDeEdicion({ porEditar, capacidades, entregadasHoy, hoy, llegan }: {
  porEditar: number;
  /** Las de UN creador. */
  capacidades: readonly CapacidadDeEdicion[];
  /** Por editor. */
  entregadasHoy: ReadonlyMap<string, number>;
  hoy: string;
  /** Material que se suma ese día, de hoy en adelante. Un día sin material antes de que llegue no cierra la cuenta. */
  llegan?: { dia: string; videos: number };
}): SaludDeEdicion | null {
  let porRepartir = porEditar;
  let trabajoHasta: string | null = null;
  for (const dia of diasDelRango(hoy, sumarDias(hoy, DIAS_QUE_MIRA))) {
    if (dia === llegan?.dia) porRepartir += llegan.videos;
    const cupo = capacidadesVigentes(capacidades, dia).reduce(
      (suma, fila) => suma + cupoRestante(fila, dia, dia === hoy ? (entregadasHoy.get(fila.editorId) ?? 0) : 0),
      0,
    );
    if (cupo === 0) continue;
    if (porRepartir > 0) trabajoHasta = dia;
    if (porRepartir < cupo && llegan && dia < llegan.dia) {
      porRepartir = 0;
      continue;
    }
    if (porRepartir < cupo) {
      const limite = diaHabilAnterior(dia);
      return { trabajoHasta, primerDiaSinMaterial: dia, grabarAMasTardar: limite > hoy ? limite : hoy };
    }
    porRepartir -= cupo;
  }
  return null;
}
