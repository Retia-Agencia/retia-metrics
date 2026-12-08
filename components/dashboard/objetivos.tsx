import type { ReactNode } from "react";
import { Cifra } from "@/components/cifra-con-lista";
import { Bloque } from "@/components/dashboard/bloque";
import { rangoLegible } from "@/components/dashboard/proyeccion";
import type { CifrasDeObjetivos } from "@/lib/hub/cifras-de-objetivos";
import type { DatosDeObjetivos } from "@/lib/queries/objetivos";
import { num } from "@/lib/format";

const FUENTE = "CRM de Retia. Programa completo y hoy en Bogotá; no depende de los filtros del Hub.";

function Tarjeta({ cifra, definirObjetivo }: { cifra: CifrasDeObjetivos["cuposVendidos"]; definirObjetivo?: ReactNode }) {
  return <div className="space-y-2"><Cifra mostrarCobertura cifra={cifra} className="w-full" />{definirObjetivo}</div>;
}

/** Todo lo que el Hub mide contra una meta: el mes y la cohorte, la semana y hoy. */
export function Objetivos({ cifras, objetivos, norte, configuracion, definirObjetivo, definirObjetivoDeLeads }: {
  cifras: CifrasDeObjetivos;
  objetivos: DatosDeObjetivos;
  norte: ReactNode;
  configuracion?: ReactNode;
  definirObjetivo?: ReactNode;
  /** La meta de leads es del programa (ADR 0151 punto 5): se define en la pestaña Programa, no en Configuración. */
  definirObjetivoDeLeads?: ReactNode;
}) {
  const { dia, semana } = objetivos.cupos;
  const { objetivoDeLeads } = objetivos;
  return <section className="space-y-8">
    {/* La tarjeta ya se titula «¿Vamos a llegar?»: el bloque no lo repite. */}
    <Bloque conInfo={false} id="vamos-a-llegar" titulo="Objetivos del mes y la cohorte" fuente={FUENTE}>
      <div>{norte}</div>
    </Bloque>
    <Bloque conInfo={false} id="semana" titulo="La semana" pregunta="¿Vamos al ritmo del objetivo de la semana?" fuente={FUENTE}>
      <p className="text-xs text-muted-foreground">Día {num(objetivos.semana.dia)} de {num(objetivos.semana.total)} hábiles de la semana.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Tarjeta cifra={cifras.semana.cupos} definirObjetivo={semana.meta === null ? definirObjetivo : undefined} />
        <Tarjeta cifra={cifras.semana.leads} definirObjetivo={objetivoDeLeads === null ? definirObjetivoDeLeads : undefined} />
      </div>
      <CuposPorSemanaParaLlegar proyeccion={objetivos.proyeccion} />
    </Bloque>
    <Bloque conInfo={false} id="hoy" titulo="Hoy" pregunta="¿Cómo va el día contra sus objetivos?" fuente={FUENTE}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Tarjeta cifra={cifras.cuposVendidos} definirObjetivo={dia.meta === null ? definirObjetivo : undefined} />
        <Tarjeta cifra={cifras.leads} definirObjetivo={objetivoDeLeads === null ? definirObjetivoDeLeads : undefined} />
        <Tarjeta cifra={cifras.leadsQueHacenFalta} />
      </div>
    </Bloque>
    {configuracion ? <Bloque conInfo={false} id="configurar" titulo="Configurar" pregunta="¿Qué objetivos y supuestos usa esta vista?" fuente={FUENTE}>{configuracion}</Bloque> : null}
  </section>;
}

function CuposPorSemanaParaLlegar({ proyeccion: p }: { proyeccion: DatosDeObjetivos["proyeccion"] }) {
  return p.cohorte ? (
    <div className="space-y-2 border-t pt-3">
      <h4 className="text-sm font-medium">Cupos por semana para llegar a {num(p.cohorte.metaCupos)} desde mañana</h4>
      <ul className="divide-y text-sm">
        {p.repartoSemanal.map((t) => (
          <li key={t.desde} className="flex items-baseline justify-between gap-2 py-1.5">
            <span>{t.tipo === "resto_semana" ? "Resto de esta semana" : t.tipo === "final" ? "Días sueltos del final" : "Semana"} <span className="text-muted-foreground">({rangoLegible(t.desde, t.hasta)})</span></span>
            <span className="cifra font-medium">{num(t.ventas, 1)} cupos</span>
          </li>
        ))}
      </ul>
    </div>
  ) : <p className="border-t pt-3 text-sm text-muted-foreground">Sin cohorte con ventana de ventas.</p>;
}
