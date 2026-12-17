import { filtrosDelHub, periodoEnPalabras, type ContextoDelHub } from "@/lib/hub/contexto-de-cifras";
import { armarCifra, type CifraDeMetrica, type ExplicacionDeConcepto } from "@/lib/metricas/cifra";
import { TIPOS_DE_CITA, type TipoDeCita } from "@/lib/deals/tipo-de-cita";
import type { ConteosPorTipoDeCita } from "@/lib/queries/tipo-de-cita";

export interface CifrasPorTipoDeCita {
  citas: Record<TipoDeCita, CifraDeMetrica>;
}

/** Convierte el reparto canónico de Citas por tipo en Cifras de celda; no consulta ni reclasifica filas. */
export function cifrasPorTipoDeCita({
  conteosDeCitas,
  enlaces,
  contexto,
  explicaciones,
}: {
  conteosDeCitas: ConteosPorTipoDeCita;
  enlaces: Partial<Record<TipoDeCita, string>>;
  contexto: ContextoDelHub;
  explicaciones: { citas: ExplicacionDeConcepto };
}): CifrasPorTipoDeCita {
  const comun = { filtros: filtrosDelHub(contexto), periodo: periodoEnPalabras(contexto) };
  const cifra = (tipo: TipoDeCita, valor: number, href: string | undefined) => armarCifra({
    concepto: "citas",
    explicacion: {
      ...explicaciones.citas,
      rotulo: `${explicaciones.citas.rotulo} · ${TIPOS_DE_CITA[tipo].nombre}`,
    },
    valor,
    lista: href ? { href, total: valor, nombre: "citas", articulo: "las", filas: [] } : undefined,
    ...comun,
  });
  return {
    citas: Object.fromEntries(Object.keys(TIPOS_DE_CITA).map((tipo) => [
      tipo,
      cifra(tipo as TipoDeCita, conteosDeCitas[tipo as TipoDeCita], enlaces[tipo as TipoDeCita]),
    ])) as Record<TipoDeCita, CifraDeMetrica>,
  };
}
