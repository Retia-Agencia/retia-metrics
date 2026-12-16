import { fechaCorta, usd } from "@/lib/format";
import type { EntradaDeCifra } from "@/lib/metricas/cifra";
import { nombreDeEtapa } from "@/lib/queries/vista-metrica";

type ListaDeCifra = NonNullable<EntradaDeCifra["lista"]>;

/** Lo que lee de una página de ventas de `listaDeMetrica`. */
interface PaginaDeVentas {
  subtotal: { cantidad: number };
  filas: ReadonlyArray<{ persona: { nombre: string | null } | null; etapa: string | null; monto: number | null }>;
}

/** Cinco ventas, una por deal: la evidencia de las celdas de ventas de la tabla semanal de Pauta. */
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

/** Lo que lee de una página de cupos: la de `listaDeMetrica` o la vista previa de un SKU (`leerVistaPreviaPorSku`). */
interface PaginaDeCupos {
  subtotal: { cantidad: number };
  filas: ReadonlyArray<{ persona: { nombre: string | null } | null; fecha: string; monto?: number | null }>;
}

/** Cinco cupos, uno por línea: con `conMonto`, el precio de cada uno (la evidencia del Vendido de esos cupos). */
export function listaDeCupos(pagina: PaginaDeCupos, href: string, conMonto = false): ListaDeCifra {
  return {
    href,
    nombre: "cupos",
    articulo: "los",
    total: pagina.subtotal.cantidad,
    filas: pagina.filas.slice(0, 5).map((fila) => [
      fila.persona?.nombre ?? "Sin nombre",
      fechaCorta(fila.fecha),
      ...(conMonto ? [fila.monto == null ? "—" : usd(fila.monto)] : []),
    ]),
  };
}
