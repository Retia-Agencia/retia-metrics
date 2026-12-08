import { usd } from "@/lib/format";
import type { EntradaDeCifra } from "@/lib/metricas/cifra";
import { nombreDeEtapa } from "@/lib/queries/vista-metrica";

type ListaDeCifra = NonNullable<EntradaDeCifra["lista"]>;

/** Lo que lee de una página de ventas: la de `listaDeMetrica` o la vista previa de un SKU (`leerVistaPreviaPorSku`). */
interface PaginaDeVentas {
  subtotal: { cantidad: number };
  filas: ReadonlyArray<{ persona: { nombre: string | null } | null; etapa: string | null; monto: number | null }>;
}

/** Cinco ventas del horizonte, compartidas por las cifras de ¿Vamos a llegar? */
export function listaDeVentas(seccion: PaginaDeVentas, href: string): ListaDeCifra {
  return {
    href,
    nombre: "ventas",
    total: seccion.subtotal.cantidad,
    filas: seccion.filas.slice(0, 5).map((fila) => [
      fila.persona?.nombre ?? "Sin nombre",
      fila.etapa ? nombreDeEtapa(fila.etapa) : "—",
      fila.monto === null ? "—" : usd(fila.monto),
    ]),
  };
}
