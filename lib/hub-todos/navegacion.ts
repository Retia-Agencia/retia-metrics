import { enlaceConVuelta } from "@/lib/navegacion/volver";
import type { PeriodoResuelto } from "@/lib/periodo";
import type { Metrica } from "@/lib/queries/metricas-con-filas";
import { TODAS_LAS_COHORTES } from "@/lib/queries/cohorte-del-hub";

export function queryDePeriodo(periodo: PeriodoResuelto): string {
  const q = new URLSearchParams({ periodo: "custom", a_desde: periodo.a.desde, a_hasta: periodo.a.hasta });
  if (periodo.b) {
    q.set("b_desde", periodo.b.desde);
    q.set("b_hasta", periodo.b.hasta);
  }
  return q.toString();
}

export function urlDeListaTodos({ metrica, periodo, origen, moneda, filtros }: {
  metrica: Metrica;
  periodo: PeriodoResuelto;
  origen: string;
  moneda?: string;
  filtros?: { cohorte: string; nombreDeSku?: string };
}): string {
  const q = new URLSearchParams(queryDePeriodo(periodo));
  q.set("metrica", metrica);
  if (moneda) q.set("moneda", moneda);
  if (filtros?.cohorte !== undefined && filtros.cohorte !== TODAS_LAS_COHORTES) q.set("cohorte", filtros.cohorte);
  if (filtros?.nombreDeSku) q.set("sku_nombre", filtros.nombreDeSku);
  return enlaceConVuelta(`/hub/lista?${q}`, origen);
}
