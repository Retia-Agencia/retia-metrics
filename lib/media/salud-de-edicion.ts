import { diaDeLaSemana, sumarDias } from "@/lib/dias-habiles";

/** Lo que edita al día una persona para un creador, desde una fecha y hasta que otra fila suya la releve. */
export interface CapacidadDeEdicion {
  editorId: string;
  videosPorDia: number; // 0 = desde esa fecha ya no edita para el creador
  diasQueEdita: readonly number[]; // 0 = domingo … 6 = sábado, como `diaDeLaSemana`
  rigeDesde: string; // YYYY-MM-DD
}

/**
 * Salud de edición de un creador (ADR 0164 punto 6). `primerDiaSinMaterial` es el primer día en que lo que queda no llena la
 * capacidad. `null` = no se puede calcular: con la capacidad registrada ese día no llega nunca.
 */
export function saludDeEdicion(entrada: {
  porEditar: number; // piezas del creador en Grabado o Enviado
  capacidades: readonly CapacidadDeEdicion[]; // de UN creador
  hoy: string; // YYYY-MM-DD de Bogotá
}): { trabajoHasta: string | null; primerDiaSinMaterial: string } | null {
  const filas = [...entrada.capacidades].sort((a, b) => a.rigeDesde.localeCompare(b.rigeDesde));
  const ultimoCambio = filas.at(-1)?.rigeDesde ?? entrada.hoy;
  let porRepartir = entrada.porEditar;
  let trabajoHasta: string | null = null;
  let diasSinNadie = 0;

  // Desde el último cambio la capacidad se repite cada semana: una entera en cero es para siempre.
  for (let dia = entrada.hoy; diasSinNadie < 7; dia = sumarDias(dia, 1)) {
    const capacidad = capacidadDelDia(filas, dia);
    if (capacidad === 0) {
      if (dia >= ultimoCambio) diasSinNadie += 1;
      continue;
    }
    diasSinNadie = 0;
    if (porRepartir > 0) trabajoHasta = dia;
    if (porRepartir < capacidad) return { trabajoHasta, primerDiaSinMaterial: dia };
    porRepartir -= capacidad;
  }
  return null;
}

/** `filas` viene ordenada por `rigeDesde`: de cada editor queda la última que ya rige. */
function capacidadDelDia(filas: readonly CapacidadDeEdicion[], dia: string): number {
  const vigentes = new Map(filas.filter((f) => f.rigeDesde <= dia).map((f) => [f.editorId, f]));
  const diaSemana = diaDeLaSemana(dia);
  let videos = 0;
  for (const f of vigentes.values()) if (f.diasQueEdita.includes(diaSemana)) videos += f.videosPorDia;
  return videos;
}
