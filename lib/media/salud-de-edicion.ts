import { diaHabilAnterior } from "@/lib/dias-habiles";
import { cuposPorDia, type RitmoDeEdicion } from "./capacidad-de-edicion";

/** Los días van como 'AAAA-MM-DD'. */
export interface SaludDeEdicion {
  /** El último día en que queda algo por editar; nulo si ya no queda nada. */
  trabajoHasta: string | null;
  /** El primer día en que lo que queda no llena la capacidad. */
  primerDiaSinMaterial: string;
  /** El último día hábil antes de `primerDiaSinMaterial`, o hoy si ya no queda ninguno. */
  grabarAMasTardar: string;
}

/** Salud de edición de un creador (ADR 0164 punto 6). `null`: con la capacidad anotada, en un año no llega a faltar material. */
export function saludDeEdicion({ porEditar, llegan, ...ritmo }: RitmoDeEdicion & {
  porEditar: number;
  /** Material que se suma ese día, de hoy en adelante. Un día sin material antes de que llegue no cierra la cuenta. */
  llegan?: { dia: string; videos: number };
}): SaludDeEdicion | null {
  let porRepartir = porEditar;
  let trabajoHasta: string | null = null;
  for (const { dia, cupo } of cuposPorDia(ritmo)) {
    if (dia === llegan?.dia) porRepartir += llegan.videos;
    if (cupo === 0) continue;
    if (porRepartir > 0) trabajoHasta = dia;
    if (porRepartir < cupo && llegan && dia < llegan.dia) {
      porRepartir = 0;
      continue;
    }
    if (porRepartir < cupo) {
      const limite = diaHabilAnterior(dia);
      return { trabajoHasta, primerDiaSinMaterial: dia, grabarAMasTardar: limite > ritmo.hoy ? limite : ritmo.hoy };
    }
    porRepartir -= cupo;
  }
  return null;
}
