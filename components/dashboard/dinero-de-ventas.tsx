import { Cifra } from "@/components/cifra-con-lista";
import type { CifrasDeDinero } from "@/lib/hub/cifras-de-dinero";
import { num, usd } from "@/lib/format";
import type { DineroDeVentas } from "@/lib/queries/dinero-de-ventas";
import type { FilaDeMetrica } from "@/lib/queries/metricas-con-filas";
import { columnaDeImporte, nombreCorto } from "@/lib/vocabulario-metricas";
import { monto } from "@/lib/format";

/** Las tres cabeceras de toda lista de ventas, en este orden (369). */
export function CabecerasDeVentas() {
  return <>
    <th className="text-right">{nombreCorto("vendido")}</th>
    <th className="text-right">{nombreCorto("recaudado")}</th>
    <th className="text-right">{nombreCorto("por_cobrar")}</th>
  </>;
}

const cifra = (valor: number | null | undefined) => (valor === null || valor === undefined ? "—" : usd(valor));

/** Las tres celdas de una venta. Sin saldo calculable las tres se dicen con raya, nunca con cero. */
/** La columna propia de una lista que no es de ventas (Abono de caja, SKU de una línea); nada si la lista no la trae. */
export function CabeceraDeImporte({ metrica }: { metrica: string }) {
  const columna = columnaDeImporte(metrica);
  return columna ? <th>{columna}</th> : null;
}

export function CeldaDeImporte({ metrica, fila }: {
  metrica: string;
  fila: Pick<FilaDeMetrica, "monto" | "moneda" | "concepto" | "nota">;
}) {
  if (!columnaDeImporte(metrica)) return null;
  if (metrica === "skus_vendidos") return <td>{fila.concepto ?? "—"}</td>;
  return <td>
    <span className="cifra">{fila.moneda && fila.monto !== null ? monto(fila.monto, fila.moneda) : "—"}</span>
    {fila.concepto ? <span className="ml-2 text-xs font-medium">{fila.concepto}</span> : null}
    {fila.nota ? <span className="block text-xs">{fila.nota}</span> : null}
  </td>;
}

export function CeldasDeVentas({ fila }: { fila: Pick<FilaDeMetrica, "monto" | "recaudado" | "porCobrar"> }) {
  return <>
    <td className="cifra text-right">{cifra(fila.monto)}</td>
    <td className="cifra text-right">{cifra(fila.recaudado)}</td>
    <td className="cifra text-right">{cifra(fila.porCobrar)}</td>
  </>;
}

/**
 * El total de TODA la lista (todas las páginas), al pie. `columnasAntes` y `columnasDespues` son las columnas a cada lado
 * de las tres de dinero. `registros` es el MISMO número que el encabezado de la lista (`subtotal.cantidad`): si difiere
 * de las líneas (una venta con varios SKU), el pie lo explica («9 ventas, 10 líneas»); si es igual no hay nada que explicar.
 */
export function PieDeVentas({ dinero, registros, columnasAntes, columnasDespues = 0 }: { dinero: DineroDeVentas | undefined; registros: number; columnasAntes: number; columnasDespues?: number }) {
  if (!dinero) return null;
  const lineas = `${num(dinero.lineas)} ${dinero.lineas === 1 ? "línea" : "líneas"}`;
  return (
    <tfoot>
      <tr className="border-t font-medium">
        <td colSpan={columnasAntes} className="py-3">
          {registros === dinero.lineas
            ? <>Total de la lista · {lineas}</>
            : <>Total de la lista · {num(registros)} {registros === 1 ? "venta" : "ventas"}, {lineas} (una por SKU)</>}
        </td>
        <td className="cifra text-right">{usd(dinero.vendido)}</td>
        <td className="cifra text-right">{usd(dinero.recaudado)}</td>
        <td className="cifra text-right">{usd(dinero.porCobrar)}</td>
        {columnasDespues > 0 ? <td colSpan={columnasDespues} /> : null}
      </tr>
    </tfoot>
  );
}

/** Dinero del programa: las cifras llegan escritas; la barra conserva su lectura visual. */
export function TarjetaDeCifrasDeDinero({ cifras, fraccion }: {
  cifras: Pick<CifrasDeDinero, "skusVendidos" | "vendido" | "recaudado" | "porCobrar">;
  fraccion: number | null;
}) {
  return <div className="min-w-0 space-y-3 lg:col-span-3">
      <div className="grid min-w-0 gap-3 sm:grid-cols-4">
        {[cifras.skusVendidos, cifras.vendido, cifras.recaudado, cifras.porCobrar].map((cifra) => <Cifra key={cifra.concepto} cifra={cifra} />)}
      </div>
      <div role="img" aria-label={cifras.recaudado.linea
        ? `${cifras.recaudado.linea.cifra}${cifras.recaudado.linea.despues}`
        : "Sin ventas con valor vendido"}
        className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
        {fraccion === null ? null : <>
          <div className="bg-primary" style={{ width: `${fraccion * 100}%` }} />
          <div className="bg-tono-alerta-suave" style={{ width: `${(1 - fraccion) * 100}%` }} />
        </>}
      </div>
  </div>;
}
