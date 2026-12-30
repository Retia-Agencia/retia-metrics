import { rutaDeCron } from "@/lib/auth/cron";
import { db } from "@/lib/db";
import { avanzarCola } from "@/lib/media/cola-de-transcripcion";
import { completarFichas } from "@/lib/media/fichas-de-video";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Recoge cada cinco minutos los videos que quedaron en cola: los que esperan su guion y los de Colecciones que no tienen miniatura. */
export const GET = rutaDeCron(async () => {
  // Las dos terminan aunque una falle: lo que una ya pagó no se corta por la otra.
  const [cola, fichas] = await Promise.allSettled([avanzarCola(db), completarFichas(db)]);
  if (cola.status === "rejected") {
    if (fichas.status === "rejected") console.error("[ficha] la pasada falló", fichas.reason);
    throw cola.reason;
  }
  if (fichas.status === "rejected") throw fichas.reason;
  return { ...cola.value, fichas: fichas.value };
});
