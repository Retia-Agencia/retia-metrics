import { Cifra } from "@/components/cifra-con-lista";
import { Seccion } from "@/components/como-se-calcula";
import { Tabla } from "@/components/dashboard/piezas";
import { Enlace } from "@/components/enlace";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { decimalesDe, monto, num, pct } from "@/lib/format";
import type { FilaDeComisionPorCloser } from "@/lib/hub/cifras-de-comision";
import { rutaDePrograma } from "@/lib/nav";
import type { DealDeComision } from "@/lib/queries/comision";

/**
 * Comisión por closer (527): responde ¿cuánto se le paga a cada closer y qué líneas lo sostienen? Solo la recibe quien
 * audita la comisión (`auditaComision`, decidido en el servidor). Cada cifra abre sus líneas (ADR 0067): las que no
 * tienen abono propio pero cuelgan del abono de otra línea del deal van marcadas, porque así se cuela un SKU que nunca
 * se vendió o quedó olvidado. Un deal vendido sin ningún abono no marca nada (su línea de cupo vende por etapa).
 */
export function ComisionPorCloser({ filas, slug }: { filas: readonly FilaDeComisionPorCloser[]; slug: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Comisión por closer</CardTitle>
        <p className="text-xs text-muted-foreground">Ventas sin comisión calculada: alguna de sus líneas vendidas no tenía % de comisión en su SKU; no suman al total.</p>
      </CardHeader>
      <CardContent>
        {filas.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin ventas en el periodo.</p>
        ) : (
          <Tabla cabeceras={["Closer", "Comisión (USD)", "Ventas sin comisión calculada", "Líneas sin abono propio"]}>
            {filas.map((fila) => (
              <tr key={fila.clave}>
                <td className="py-2">{fila.closer}</td>
                <td className="py-2 text-right">
                  <Cifra cifra={fila.comision} tamano="celda" evidencia={<LineasDeComision deals={fila.deals} slug={slug} />} />
                </td>
                <td className="py-2 text-right">{num(fila.ventasSinComision)}</td>
                <td className="py-2 text-right">
                  {num(fila.lineasSinAbonoPropio)}
                  {fila.lineasSinAbonoPropio > 0 ? <Badge variant="alerta" className="ml-1">A revisar</Badge> : null}
                </td>
              </tr>
            ))}
          </Tabla>
        )}
      </CardContent>
    </Card>
  );
}

/** La lista detrás de la cifra, aquí y en Mi espacio: cada línea vendida con lo que paga y sus abonos propios, enlazada a su deal. */
export function LineasDeComision({ deals, slug }: { deals: readonly DealDeComision[]; slug: string }) {
  const lineas = deals.flatMap((deal) => deal.lineas.map((linea) => ({ deal, linea })));
  return (
    <Seccion titulo="La evidencia">
      {lineas.length === 0 ? (
        <p className="text-xs text-muted-foreground">{deals.length === 0 ? "Sin ventas en el periodo." : "Las ventas del periodo no tienen líneas vendidas."}</p>
      ) : (
        <ul>
          {lineas.map(({ deal, linea }) => (
            <li key={linea.lineaId} className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] gap-2.5 border-b py-1.5 text-[13px]">
              <span className="min-w-0">
                <Enlace precarga="nunca" className="block truncate underline underline-offset-2" href={`${rutaDePrograma(slug, "deals")}/${deal.dealId}`}>
                  {deal.persona ?? "Sin nombre"}
                </Enlace>
                <span className="block truncate text-xs text-muted-foreground">{linea.skuNombre} · {linea.cicloCodigo}</span>
              </span>
              <span className="text-xs text-muted-foreground">
                {monto(linea.valorVendidoUsd, "USD")} × {linea.comisionPorcentaje === null ? "sin %" : pct(linea.comisionPorcentaje / 100, decimalesDe(linea.comisionPorcentaje))}
                <span className="block">
                  {linea.sinAbonoPropio
                    ? <Badge variant="alerta">Sin abono propio</Badge>
                    : `${num(linea.abonosPropios)} ${linea.abonosPropios === 1 ? "abono propio" : "abonos propios"}`}
                </span>
              </span>
              <span className="cifra text-right">{linea.comisionUsd === null ? "—" : monto(linea.comisionUsd, "USD")}</span>
            </li>
          ))}
        </ul>
      )}
    </Seccion>
  );
}
