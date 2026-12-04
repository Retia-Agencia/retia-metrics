import { usd } from "@/lib/format";
import type { EntradaDeCifra } from "@/lib/metricas/cifra";
import type { ListaDeMetrica } from "@/lib/queries/metricas-con-filas";
import { nombreDeEtapa } from "@/lib/queries/vista-metrica";

type ListaDeCifra = NonNullable<EntradaDeCifra["lista"]>;

/** Cinco ventas del horizonte, compartidas por las cifras de ¿Vamos a llegar? */
export function listaDeVentas(seccion: ListaDeMetrica, href: string): ListaDeCifra {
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
