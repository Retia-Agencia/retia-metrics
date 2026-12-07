import { and, eq, lte, sql, type SQL } from "drizzle-orm";
import { calls } from "@/lib/db/schema";

/**
 * La cita que el closer marcó como confirmada (421 fase 2). Es el numerador de «Confirmadas» en el Hub y el filtro de su
 * lista: la cifra (`conteosDeLlamadas`) y la lista (`consultaDe`) la usan las dos, sobre las mismas citas de Citas.
 */
export function citaMarcadaConfirmadaSql(): SQL<boolean> {
  return sql<boolean>`coalesce(${eq(calls.confirmacion, "confirmada")}, false)`;
}

/** Confirmada antes de su hora, sobre los timestamps crudos de la cita. */
export function confirmadaAntesDeLaCitaSql(): SQL<boolean> {
  const confirmadaAntes = and(
    eq(calls.confirmacion, "confirmada"),
    lte(calls.confirmacionEn, sql`coalesce(${calls.fechaAgenda}, ${calls.fechaLlamada})`),
  )!;
  return sql<boolean>`coalesce(${confirmadaAntes}, false)`;
}
