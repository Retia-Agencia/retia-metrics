import { rutaDeCron } from "@/lib/auth/cron";
import { db } from "@/lib/db";
import { enviarEventosPendientes } from "@/lib/meta-capi/enviar";

export const runtime = "nodejs";
export const maxDuration = 300;

export const POST = rutaDeCron(() => enviarEventosPendientes(db, fetch, new Date()));
