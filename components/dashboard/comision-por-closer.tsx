import { Cifra } from "@/components/cifra-con-lista";
import { Seccion } from "@/components/como-se-calcula";
import { Tabla } from "@/components/dashboard/piezas";
import { Enlace } from "@/components/enlace";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { MotivoSinComision } from "@/lib/comision/regla";
import { monto, pctDePuntos } from "@/lib/format";
import type { FilaDeComisionPorCloser } from "@/lib/hub/cifras-de-comision";
import { rutaDePrograma } from "@/lib/nav";
import type { DealDeComision } from "@/lib/queries/comision";

/**
 * Comisión por closer (527): responde ¿cuánto se le paga a cada closer por lo que entró a caja y qué líneas lo sostienen?
 * Solo la recibe quien audita la comisión (`auditaComision`, decidido en el servidor). El total abre sus líneas (ADR 0067).
 */
export function ComisionPorCloser({ filas, slug, conFijo }: { filas: readonly FilaDeComisionPorCloser[]; slug: string; conFijo: boolean }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Comisión por closer</CardTitle>
        <p className="text-xs text-muted-foreground">
          Lo que entró a caja en el periodo, menos lo devuelto, por el % del dueño del deal ese mes, más su fijo por cada mes que empieza en el periodo.
          {conFijo ? null : " Con una cohorte o un SKU elegido el fijo no se cuenta: es del closer, no de una venta."}
        </p>
      </CardHeader>
      <CardContent>
        {filas.length === 0 ? (
          <p className="text-sm text-muted-foreground">No entró plata en el periodo ni hay un fijo por pagar.</p>
        ) : (
          <Tabla cabeceras={["Closer", "Variable (USD)", "Fijo", "Total a pagar (USD)", "Recaudado sin comisión"]}>
            {filas.map((fila) => (
              <tr key={fila.clave}>
                <td className="py-2">{fila.closer}</td>
                <td className="py-2 text-right">{fila.variableUsd === null ? "—" : monto(fila.variableUsd, "USD")}</td>
                <td className="py-2 text-right">
                  {fila.fijoUsd !== 0 || fila.fijoCop === 0 ? monto(fila.fijoUsd, "USD") : null}
                  {fila.fijoCop !== 0 ? <span className="block">{monto(fila.fijoCop, "COP")}</span> : null}
                </td>
                <td className="py-2 text-right">
                  <Cifra cifra={fila.total} tamano="celda" evidencia={<LineasDeComision deals={fila.deals} slug={slug} />} />
                </td>
                <td className="py-2 text-right">
                  {monto(fila.sinReglaUsd + fila.sinDuenoUsd, "USD")}
                  {fila.sinReglaUsd !== 0 ? <Badge variant="alerta" className="ml-1">Falta su regla</Badge> : null}
                </td>
              </tr>
            ))}
          </Tabla>
        )}
      </CardContent>
    </Card>
  );
}

const PORCENTAJE_AUSENTE: Record<MotivoSinComision, string> = {
  sku_no_paga: "el SKU no paga comisión",
  otra_moneda: "otra moneda, no se convierte",
  sin_dueno: "deal sin dueño",
  sin_regla: "sin regla de comisión",
};

/** La lista detrás de lo variable, aquí y en Mi espacio: lo que recaudó cada línea en el periodo, su % y su comisión, enlazada a su deal. */
export function LineasDeComision({ deals, slug }: { deals: readonly DealDeComision[]; slug: string }) {
  return (
    <Seccion titulo="La evidencia">
      {deals.length === 0 ? (
        <p className="text-xs text-muted-foreground">No entró plata de sus deals en el periodo.</p>
      ) : (
        <ul>
          {deals.flatMap((deal) => deal.lineas.map((linea) => (
            <li key={`${linea.lineaId}:${linea.moneda}:${linea.porcentaje}:${linea.motivo}`} className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] gap-2.5 border-b py-1.5 text-[13px]">
              <span className="min-w-0">
                <Enlace precarga="nunca" className="block truncate underline underline-offset-2" href={`${rutaDePrograma(slug, "deals")}/${deal.dealId}`}>
                  {deal.persona ?? "Sin nombre"}
                </Enlace>
                <span className="block truncate text-xs text-muted-foreground">{linea.skuNombre} · {linea.cicloCodigo}</span>
              </span>
              <span className="text-xs text-muted-foreground">
                {monto(linea.recaudado, linea.moneda)} recaudados
                <span className="block">{linea.motivo === null ? `× ${pctDePuntos(linea.porcentaje ?? 0)}` : PORCENTAJE_AUSENTE[linea.motivo]}</span>
              </span>
              <span className="cifra text-right">{linea.comisionUsd === null ? "—" : monto(linea.comisionUsd, "USD")}</span>
            </li>
          )))}
        </ul>
      )}
    </Seccion>
  );
}
