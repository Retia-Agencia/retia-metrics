import type { ProgramaVisible } from "@/lib/auth/alcance";
import type { Db } from "@/lib/db/tipos";
import type { Metrica } from "@/lib/queries/metricas-con-filas";
import { listaDeMetrica } from "@/lib/queries/metricas-con-filas";
import type { PeriodoResuelto } from "@/lib/periodo";
import { cohortesDeLaUrl, TODAS_LAS_COHORTES } from "@/lib/queries/cohorte-del-hub";

export function cargarDatosDeListaDelHub(db: Db, entrada: { programas: ProgramaVisible[]; metrica: Metrica; periodo: PeriodoResuelto; hoy: string; moneda?: string; pagina: number; cohortePorPrograma?: Map<string, string>; nombreDeSku?: string }) {
  const filtros = { rango: entrada.periodo.a, hoy: entrada.hoy, moneda: entrada.moneda, nombreDeSku: entrada.nombreDeSku };
  const conCohorte = entrada.cohortePorPrograma
    && [...entrada.cohortePorPrograma.values()].some((cohorte) => cohorte !== TODAS_LAS_COHORTES);
  if (!conCohorte) {
    return listaDeMetrica(entrada.metrica, { ...filtros, programId: entrada.programas.map((programa) => programa.id) }, entrada.pagina, db);
  }
  return Promise.all(entrada.programas.map((programa) => listaDeMetrica(entrada.metrica, {
    ...filtros,
    programId: programa.id,
    cohorteId: cohortesDeLaUrl(entrada.cohortePorPrograma!.get(programa.id)),
  }, entrada.pagina, db))).then((secciones) => secciones.flat());
}
