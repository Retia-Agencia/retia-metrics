import { rutaDeCron } from "@/lib/auth/cron";
import { db } from "@/lib/db";
import { avanzarCruces } from "@/lib/media/cola-de-cruces";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Avanza cada cinco minutos los cruces de crudos con sus guiones: una cámara de hora y media toma varias pasadas. */
export const GET = rutaDeCron(() => avanzarCruces(db));
