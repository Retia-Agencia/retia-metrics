import { useId } from "react";
import { BarraApilada100, LeyendaDeBarras, type TonoDeBarra } from "@/components/graficas/barras";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { cifrasDeEscalera } from "@/lib/hub/cifras-de-recorridos";
import type { PeriodoResuelto } from "@/lib/periodo";
import { NOMBRE_DE_GRUPO_DE_CIERRE, type GrupoDeCierre } from "@/lib/escalones";
import type { FilaDeEscalera, VistaDeEscalera } from "@/lib/queries/vista-escalera";

const GRUPOS_PRINCIPALES = [
  ["cerro_en_la_llamada", "Cerró en la llamada", "exito"],
  ["cerro_con_seguimiento", NOMBRE_DE_GRUPO_DE_CIERRE.cerro_con_seguimiento, "info"],
  ["perdido", NOMBRE_DE_GRUPO_DE_CIERRE.perdido, "peligro"],
  ["sigue_abierto", NOMBRE_DE_GRUPO_DE_CIERRE.sigue_abierto, "alerta"],
] as const satisfies readonly (readonly [GrupoDeCierre, string, TonoDeBarra])[];

const LEYENDA = GRUPOS_PRINCIPALES.map(([, etiqueta, tono]) => ({ etiqueta, tono }));

type CifrasDeEscalera = ReturnType<typeof cifrasDeEscalera>;
type FilaDeCifras = CifrasDeEscalera["principal"];

function BarraDeCierre({ fila, leyenda = false, cifras }: { fila: FilaDeEscalera; leyenda?: boolean; cifras?: FilaDeCifras }) {
  const segmentos = GRUPOS_PRINCIPALES.map(([clave, etiqueta, tono]) => ({ clave, etiqueta, tono, cantidad: fila.grupos[clave].deals, cifra: cifras?.grupos[clave], detalle: fila.grupos[clave].detalle ?? undefined }));
  return <div className={leyenda ? "space-y-2" : ""}>{leyenda ? <LeyendaDeBarras items={LEYENDA} /> : null}<BarraApilada100 segmentos={segmentos} compacta={!leyenda} /></div>;
}

export function Escalera({ vista, programa, cifras }: { cifras?: CifrasDeEscalera; vista: VistaDeEscalera; periodo?: PeriodoResuelto; programa?: string; contexto?: string }) {
  const idDelTitulo = useId();
  const titulo = "¿Cómo cierra cada llamada?";
  return <Card id={cifras ? "como-cierra" : undefined} className={cifras ? "scroll-mt-4" : undefined} aria-labelledby={idDelTitulo}>
    <CardHeader><div className="flex flex-wrap items-center gap-2">
      <CardTitle id={idDelTitulo} className="flex items-center gap-1.5 text-base">{titulo}{programa ? ` · ${programa}` : ""}</CardTitle>
      {vista.sinCorte ? <Badge variant="alerta">Sin corte de pago rápido</Badge> : null}
    </div>{cifras ? <p className="text-xs text-muted-foreground">Cerró en la llamada: el primer pago cae el mismo día (Bogotá) que la primera llamada con show. Cerró días después: el primer pago llega días hábiles después de esa primera llamada. Perdido: tuvo show, no hay venta y el deal está en Cierre perdido. Sigue abierto: tuvo show, no hay venta y el deal sigue en otra etapa. Nadie lo etiqueta: se calcula con la llamada marcada y el primer abono. Una cita sin marcar no entra. Las ventas sin llamada registrada van aparte. Cada deal lo dice en su ficha.</p> : null}</CardHeader>
    <CardContent><BarraDeCierre fila={vista.principal} cifras={cifras?.principal} leyenda /></CardContent>
  </Card>;
}
