import { rutaDeCron } from "@/lib/auth/cron";
import { reconciliarCalendly } from "@/lib/calendly/reconciliar";
import { db } from "@/lib/db";
import { programasActivos } from "@/lib/queries/programas";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Red diaria para cerrar carreras entre el formulario y Calendly (ticket 363). */
export const GET = rutaDeCron(async () => {
  const programas = [];
  for (const programa of await programasActivos(db)) {
    programas.push({ programId: programa.id, ...(await reconciliarCalendly(db, programa.id)) });
  }
  return { programas };
});
