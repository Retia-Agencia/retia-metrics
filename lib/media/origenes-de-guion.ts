import type { origenDeGuionEnum } from "@/lib/db/schema";

/** De dónde salió un guion. Sin la base (solo el tipo): lo importa la pantalla. */
export const ORIGENES_DE_GUION = ["cockpit", "instagram", "idea_del_creador"] as const satisfies readonly (typeof origenDeGuionEnum.enumValues)[number][];
export type OrigenDeGuion = (typeof ORIGENES_DE_GUION)[number];
/** Con el que empieza un guion que escribe el equipo: ninguno de los otros dos sería cierto sin que la persona lo diga. */
export const ORIGEN_INICIAL: OrigenDeGuion = "idea_del_creador";
