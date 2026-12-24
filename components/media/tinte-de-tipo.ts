/** El color con que se reconoce un tipo en la parrilla. Lo da su lugar en la lista, así que siempre va con el nombre escrito. */
const TINTES = [
  "bg-marca-suave text-marca-texto",
  "bg-tono-info-suave text-tono-info",
  "bg-tono-exito-suave text-tono-exito",
  "bg-tono-alerta-suave text-tono-alerta",
  "bg-tono-neutro-suave text-tono-neutro",
];

export function tinteDeTipo(tipos: readonly { id: string }[], tipoId: string): string {
  return TINTES[Math.max(0, tipos.findIndex((tipo) => tipo.id === tipoId)) % TINTES.length];
}
