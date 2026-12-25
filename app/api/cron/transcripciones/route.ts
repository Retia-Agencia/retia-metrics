import { rutaDeCron } from "@/lib/auth/cron";
import { db } from "@/lib/db";
import { avanzarCola } from "@/lib/media/cola-de-transcripcion";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Recoge cada cinco minutos los videos que quedaron en cola: los que no cupieron al pegarlos y los que esperan otro intento. */
export const GET = rutaDeCron(() => avanzarCola(db));
