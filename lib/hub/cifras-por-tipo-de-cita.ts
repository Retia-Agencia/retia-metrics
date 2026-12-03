import { filtrosDelHub, periodoEnPalabras, type ContextoDelHub } from "@/lib/hub/contexto-de-cifras";
import { armarCifra, type CifraDeMetrica, type ExplicacionDeConcepto } from "@/lib/metricas/cifra";
import {
  NOMBRE_DE_TIPO_DE_CIERRE,
  TIPOS_DE_CITA,
  type TipoDeCierre,
  type TipoDeCita,
} from "@/lib/deals/tipo-de-cita";
import type { ConteosPorTipoDeCierre, ConteosPorTipoDeCita } from "@/lib/queries/tipo-de-cita";

type EnlacesPorTipo = {
  citas: Partial<Record<TipoDeCita, string>>;
  ventas: Partial<Record<TipoDeCierre, string>>;
};

export interface CifrasPorTipoDeCita {
  citas: Record<TipoDeCita, CifraDeMetrica>;
  ventas: Record<TipoDeCierre, CifraDeMetrica>;
}

/** Convierte los dos repartos canónicos en Cifras de celda; no consulta ni reclasifica filas. */
export function cifrasPorTipoDeCita({
  conteosDeCitas,
  conteosDeVentas,
  enlaces,
  contexto,
  explicaciones,
}: {
  conteosDeCitas: ConteosPorTipoDeCita;
  conteosDeVentas: ConteosPorTipoDeCierre;
  enlaces: EnlacesPorTipo;
  contexto: ContextoDelHub;
  explicaciones: { citas: ExplicacionDeConcepto; ventas: ExplicacionDeConcepto };
}): CifrasPorTipoDeCita {
  const comun = { filtros: filtrosDelHub(contexto), periodo: periodoEnPalabras(contexto) };
  const cifra = (
    concepto: "citas" | "ventas",
    tipo: TipoDeCierre,
    valor: number,
    href: string | undefined,
  ) => armarCifra({
    concepto,
    explicacion: {
      ...explicaciones[concepto],
      rotulo: `${explicaciones[concepto].rotulo} · ${NOMBRE_DE_TIPO_DE_CIERRE[tipo]}`,
    },
    valor,
    lista: href ? {
      href,
      total: valor,
      nombre: concepto === "citas" ? "citas" : "ventas",
      articulo: "las",
      filas: [],
    } : undefined,
    ...comun,
  });
  return {
    citas: Object.fromEntries(Object.keys(TIPOS_DE_CITA).map((tipo) => [
      tipo,
      cifra("citas", tipo as TipoDeCita, conteosDeCitas[tipo as TipoDeCita], enlaces.citas[tipo as TipoDeCita]),
    ])) as Record<TipoDeCita, CifraDeMetrica>,
    ventas: Object.fromEntries(Object.keys(NOMBRE_DE_TIPO_DE_CIERRE).map((tipo) => [
      tipo,
      cifra("ventas", tipo as TipoDeCierre, conteosDeVentas[tipo as TipoDeCierre], enlaces.ventas[tipo as TipoDeCierre]),
    ])) as Record<TipoDeCierre, CifraDeMetrica>,
  };
}
