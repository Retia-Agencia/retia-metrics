import { Cifra, CifraConLista } from "@/components/cifra-con-lista";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Tabla } from "@/components/dashboard/piezas";
import { Lado } from "@/components/dashboard/hoy/comunes";
import type { ProgramaDelReporte } from "@/components/dashboard/hoy/tipos";
import { num, usd } from "@/lib/format";
import { nombreCorto } from "@/lib/vocabulario-metricas";

function Importe({ rotulo, valor, abre }: { rotulo: string; valor: number; abre: React.ReactNode }) {
  return (
    <div className="rounded-lg bg-muted px-3 py-2">
      <div className="text-xs text-muted-foreground">{rotulo}</div>
      <div className="cifra text-xl font-semibold">{abre ?? usd(valor)}</div>
    </div>
  );
}

/**
 * Dinero del día (378): lo vendido hoy en sus tres cifras de siempre (vendido, recaudado y por cobrar).
 */
export function DineroDelDia({ programas, veEquipo }: { programas: ProgramaDelReporte[]; veEquipo: boolean }) {
  return (
    <Lado programas={programas}>{({ reporte, detalles, cifras }) => {
      const ventas = reporte.ventas;
      const dinero = reporte.dinero;
      const abrir = (valor: number) => (
        <CifraConLista titulo="Cupos vendidos hoy" detalle={detalles?.cierres}>{usd(valor)}</CifraConLista>
      );
      const Contenedor = cifras ? "div" : Card;
      const Contenido = cifras ? "div" : CardContent;
      return (
        <Contenedor className="partible">
          <Contenido className="space-y-4">
            {ventas.length === 0 ? <p className="text-sm text-muted-foreground">Hoy no hay cupos vendidos.</p> : <>
              <div className="grid gap-3 sm:grid-cols-3">
                {cifras ? [cifras.vendido, cifras.recaudado, cifras.porCobrar].map((c) => <Cifra mostrarCobertura key={c.concepto} cifra={c} />) : <>
                <Importe rotulo={`${nombreCorto("vendido")} hoy`} valor={dinero.vendido} abre={abrir(dinero.vendido)} />
                <Importe rotulo={nombreCorto("recaudado")} valor={dinero.recaudado} abre={abrir(dinero.recaudado)} />
                <Importe rotulo={nombreCorto("por_cobrar")} valor={dinero.porCobrar} abre={abrir(dinero.porCobrar)} />
                </>}
              </div>
              <p className="text-xs text-muted-foreground">{num(ventas.length)} {ventas.length === 1 ? "cupo vendido" : "cupos vendidos"}</p>
              {dinero.sinValorVendido > 0 ? <Badge variant="alerta">{num(dinero.sinValorVendido)} sin valor vendido: el total está incompleto</Badge> : null}
              {veEquipo ? (
                <Tabla cabeceras={["Persona · closer", nombreCorto("vendido"), nombreCorto("recaudado"), nombreCorto("por_cobrar")]}>
                  {ventas.map((v) => (
                    <tr key={v.id}>
                      <td className="py-2">{v.persona ?? "Sin nombre"} <span className="text-muted-foreground">· {v.closer ?? "Sin closer"}</span></td>
                      <td className="py-2 text-right">{v.vendido === null ? "—" : usd(v.vendido)}</td>
                      <td className="py-2 text-right">{v.recaudado === null ? "—" : usd(v.recaudado)}</td>
                      <td className="py-2 text-right">{v.porCobrar === null ? "—" : usd(v.porCobrar)}</td>
                    </tr>
                  ))}
                </Tabla>
              ) : null}
            </>}
          </Contenido>
        </Contenedor>
      );
    }}</Lado>
  );
}
