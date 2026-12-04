import type { ReactNode } from "react";
import { Cifra } from "@/components/cifra-con-lista";
import { Bloque } from "@/components/dashboard/hoy/comunes";
import { CuposPorSemanaParaLlegar } from "@/components/dashboard/hoy/semana";
import type { CifrasDeHoy } from "@/lib/hub/cifras-de-hoy";
import type { ReporteDiario } from "@/lib/queries/reporte-diario";
import { metaDeLeads } from "@/lib/queries/proyeccion";

const FUENTE = "CRM de Retia. Programa completo y hoy en Bogotá; no depende de los filtros del Hub.";

function Tarjeta({ cifra, definirObjetivo }: { cifra: CifrasDeHoy["cuposVendidos"]; definirObjetivo?: ReactNode }) {
  return <div className="space-y-2"><Cifra mostrarCobertura cifra={cifra} className="w-full" />{definirObjetivo}</div>;
}

/** Todo lo que el Hub mide contra una meta, con las mismas Cifras y paneles de Hoy. */
export function Objetivos({ cifras, reporte, norte, configuracion, definirObjetivo }: {
  cifras: Pick<CifrasDeHoy, "cuposVendidos" | "leads" | "leadsQueHacenFalta" | "semana">;
  reporte: ReporteDiario;
  norte: ReactNode;
  configuracion?: ReactNode;
  definirObjetivo?: ReactNode;
}) {
  const dia = reporte.horizontes.find((h) => h.clave === "dia")!;
  const semana = reporte.horizontes.find((h) => h.clave === "semana")!;
  const objetivoDeLeads = metaDeLeads(reporte.proyeccion.cohorte);
  return <section className="space-y-8">
    <Bloque conInfo={false} id="vamos-a-llegar" titulo="¿Vamos a llegar?" pregunta="¿Cómo van el mes y la cohorte contra su objetivo?" fuente={FUENTE}>
      <div className="no-partir">{norte}</div>
    </Bloque>
    <Bloque conInfo={false} id="semana" titulo="La semana" pregunta="¿Vamos al ritmo del objetivo de la semana?" fuente={FUENTE}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Tarjeta cifra={cifras.semana.cupos} definirObjetivo={semana.meta === null ? definirObjetivo : undefined} />
        <Tarjeta cifra={cifras.semana.leads} definirObjetivo={objetivoDeLeads === null ? definirObjetivo : undefined} />
      </div>
      <CuposPorSemanaParaLlegar proyeccion={reporte.proyeccion} />
    </Bloque>
    <Bloque conInfo={false} id="hoy" titulo="Hoy" pregunta="¿Cómo va el día contra sus objetivos?" fuente={FUENTE}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Tarjeta cifra={cifras.cuposVendidos} definirObjetivo={dia.meta === null ? definirObjetivo : undefined} />
        <Tarjeta cifra={cifras.leads} definirObjetivo={objetivoDeLeads === null ? definirObjetivo : undefined} />
        <Tarjeta cifra={cifras.leadsQueHacenFalta} />
      </div>
    </Bloque>
    {configuracion ? <Bloque conInfo={false} id="configurar" titulo="Configurar" pregunta="¿Qué objetivos y supuestos usa esta vista?" fuente={FUENTE}>{configuracion}</Bloque> : null}
  </section>;
}
