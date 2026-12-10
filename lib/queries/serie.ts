import type { Rango } from "@/lib/queries/dashboard";
import type { FiltroDeCohorte } from "@/lib/queries/deal-en-ciclo";

/** Toda consulta de una serie exige el programa; nunca existe un agregado accidental entre programas. */
export interface AlcanceDeSerie {
  programId: string;
  rango: Rango;
  /** El filtro de cohorte del Hub (377); ausente = todas. */
  cohorteId?: FiltroDeCohorte;
}
