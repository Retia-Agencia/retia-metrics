import { rutaDeCron } from "@/lib/auth/cron";
import { db } from "@/lib/db";
import { correrLecturasPendientes } from "@/lib/grain/transcripciones";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Cron diario de Grain (ADR 0112 punto 2, ticket 328): reintenta las llamadas con link y sin transcript. */
export const GET = rutaDeCron(() => correrLecturasPendientes(db));
