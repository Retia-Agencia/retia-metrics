import { rutaDeCron } from "@/lib/auth/cron";
import { db } from "@/lib/db";
import { purgarLlamadasAntiguas } from "@/lib/mcp/bitacora";

export const runtime = "nodejs";
export const maxDuration = 300;

export const GET = rutaDeCron(async () => ({ borradas: await purgarLlamadasAntiguas(db) }));
