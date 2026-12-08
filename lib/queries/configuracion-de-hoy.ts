import { and, eq, isNull } from "drizzle-orm";
import { db as dbDeLaApp } from "@/lib/db";
import { cohorts, objetivos, programs } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { estadoDeCohorteSql } from "@/lib/cohortes/estado";
import { hoyEnBogota } from "@/lib/format";
import { precioDeReferenciaDelCiclo } from "@/lib/cohortes/precio-de-referencia";
import { inicioClasesDelCicloSql, metaCuposDelCicloSql } from "@/lib/cohortes/del-sku";

export interface DatosConfiguracionHoy {
  programa: {
    id: string; nombre: string; slug: string; webUrl: string | null; calendlyUrl: string | null;
    diasSinActividad: number; cortePagoRapidoDias: number | null; muestraMinimaConversion: number;
    /** La meta de leads por día es del programa (ADR 0151 punto 5): existe con o sin cohorte activa. */
    metaLeadsDia: number | null;
  };
  cohorte: null | {
    id: string; programId: string; codigo: string; metaCupos: number; precioUsd: number | null;
    fechaInicioClases: string | null; fechaInicioVentas: string | null; fechaCierreVentas: string | null; estado: "futuro" | "activo" | "cerrado";
  };
  objetivo: null | { id: string; meta: number };
}

export async function leerConfiguracionDeHoy(
  programId: string,
  db: Db = dbDeLaApp,
): Promise<DatosConfiguracionHoy | null> {
  return unaVezPorSolicitud(db, claveDe("leerConfiguracionDeHoy", programId), () =>
    leerConfiguracion(programId, db));
}

async function leerConfiguracion(
  programId: string,
  db: Db,
): Promise<DatosConfiguracionHoy | null> {
  const hoy = hoyEnBogota();
  const [[programa], [cohorte]] = await Promise.all([
    db.select({
      id: programs.id, nombre: programs.nombre, slug: programs.slug,
      webUrl: programs.webUrl, calendlyUrl: programs.calendlyUrl,
      diasSinActividad: programs.diasSinActividad, cortePagoRapidoDias: programs.cortePagoRapidoDias,
      muestraMinimaConversion: programs.muestraMinimaConversion, metaLeadsDia: programs.metaLeadsDia,
    }).from(programs).where(eq(programs.id, programId)).limit(1),
    db.select({
      // La meta de cupos y el inicio de clases salen de los SKUs del ciclo; la meta de leads va con el programa (ADR 0151).
      id: cohorts.id, programId: cohorts.programId, codigo: cohorts.codigo, metaCupos: metaCuposDelCicloSql(),
      fechaInicioClases: inicioClasesDelCicloSql(),
      fechaInicioVentas: cohorts.fechaInicioVentas, fechaCierreVentas: cohorts.fechaCierreVentas, estado: estadoDeCohorteSql(hoy),
    }).from(cohorts).where(and(eq(cohorts.programId, programId), eq(estadoDeCohorteSql(hoy), "activo"))).limit(1),
  ]);
  if (!programa) return null;
  const precioUsd = cohorte ? await precioDeReferenciaDelCiclo(db, cohorte.id) : null;
  const [objetivo] = cohorte ? await db.select({ id: objetivos.id, meta: objetivos.meta })
    .from(objetivos).where(and(
      eq(objetivos.cohortId, cohorte.id), eq(objetivos.metrica, "conversion_agenda_venta"),
      isNull(objetivos.area), eq(objetivos.activo, true),
    )).limit(1) : [];
  return {
    programa,
    cohorte: cohorte ? { ...cohorte, precioUsd } : null,
    objetivo: objetivo ? { id: objetivo.id, meta: Number(objetivo.meta) } : null,
  };
}
