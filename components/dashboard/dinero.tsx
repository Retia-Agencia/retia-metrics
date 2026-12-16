import type { ReactNode } from "react";
import { Enlace } from "@/components/enlace";
import { Badge } from "@/components/ui/badge";
import { Cifra } from "@/components/cifra-con-lista";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { VistaDelDashboard } from "@/lib/queries/vista-dashboard";
import type { CifrasDeDinero, CifrasDeCohorte } from "@/lib/hub/cifras-de-dinero";
import { Tabla } from "@/components/dashboard/piezas";
import { TarjetaDeCifrasDeDinero } from "@/components/dashboard/dinero-de-ventas";
import { nombreCorto } from "@/lib/vocabulario-metricas";

/** Responde: ¿cuánto vendimos, cuánto ya se recaudó, cuánto falta y de qué cohorte? */
export function Dinero({
  vista,
  cifras,
  cohortes,
  fraccionRecaudada,
  hrefDeGraficas,
  comisionPorCloser,
}: {
  vista: VistaDelDashboard;
  cifras: CifrasDeDinero;
  cohortes: CifrasDeCohorte[];
  fraccionRecaudada: number | null;
  hrefDeGraficas?: string;
  /** Comisión por closer (527): solo llega a quien audita la comisión; el servidor ni la carga para los demás. */
  comisionPorCloser?: ReactNode;
}) {
  return (
    <section id="dinero" className="scroll-mt-4 space-y-4">
      <div className="grid gap-3 lg:grid-cols-4">
        <TarjetaDeCifrasDeDinero cifras={cifras} fraccion={fraccionRecaudada} />
        <div className="grid min-w-0 content-start gap-3 sm:grid-cols-2 lg:grid-cols-1">
          {cifras.entroACaja.map((cifra) => <Cifra key={cifra.unidad} cifra={cifra} className="[&_.cifra]:break-words" />)}
        </div>
      </div>

      {hrefDeGraficas ? (
        <Enlace precarga="al-pasar" className="inline-block text-sm font-medium text-marca hover:underline" href={hrefDeGraficas}>
          Ver cómo se mueve en Gráficas →
        </Enlace>
      ) : null}

      {typeof vista.filtroDeCohorte.cohorteId !== "string" ? <div className="grid gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Ventas por cohorte</CardTitle>
          </CardHeader>
          <CardContent>
            {vista.ventasPorCohorte.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin ventas en el periodo.</p>
            ) : (
              <Tabla cabeceras={["Cohorte", "Ventas", nombreCorto("vendido"), nombreCorto("recaudado"), nombreCorto("por_cobrar")]}>
                {cohortes.map((fila) => <tr key={fila.clave}>
                  <td className="py-2">{fila.cohorte}</td>
                  {[fila.ventas, fila.vendido, fila.recaudado, fila.porCobrar].map((cifra) =>
                    <td key={cifra.concepto} className="py-2 text-right"><Cifra cifra={cifra} tamano="celda" />{cifra.etiquetas.includes("Parcial") ? <Badge variant="alerta" className="ml-1">Parcial</Badge> : null}</td>)}
                </tr>)}
              </Tabla>
            )}
          </CardContent>
        </Card>

      </div> : null}

      {comisionPorCloser}

      {vista.claveCloser !== null ? (
        <p className="text-sm text-muted-foreground">
          Filtrado por{" "}
          {vista.closers.find((closer) => closer.id === vista.claveCloser)?.label
            ?? "este closer"}: la meta es del programa entero.
        </p>
      ) : null}
    </section>
  );
}
