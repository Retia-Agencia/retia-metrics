import type { ReactNode } from "react";
import { fecha } from "@/lib/format";
import type { MiGrabacion, MisGrabacionesVista } from "@/lib/media/tipos-de-grabacion";
import { cn } from "@/lib/utils";
import { BotonDeCrudo, ListaDeCrudos } from "./crudos-de-grabacion";
import { Persona } from "./persona";
import { Vacio } from "./piezas-para-editar";

/** La pantalla de audiovisual: qué graba, cuándo, y «+ Crudo» en lo que ya se puede entregar. */
export function MisGrabaciones({ vista: { faltaCarpeta, proximas, entregadas }, hoy }: { vista: MisGrabacionesVista; hoy: string }) {
  if (faltaCarpeta.length + proximas.length + entregadas.length === 0) {
    return <Vacio>No tienes grabaciones. Cuando media te asigne una, aparece aquí.</Vacio>;
  }
  // La de hoy se puede entregar apenas termina.
  const porEntregar = [...faltaCarpeta, ...proximas.filter((grabacion) => grabacion.fecha === hoy)];
  return (
    <div className="max-w-2xl space-y-6">
      <Grupo titulo="Falta el crudo" grabaciones={porEntregar} grande>
        {({ id, creador, fecha: dia }) => <BotonDeCrudo grabacionId={id} de={`${creador}, ${fecha(dia)}`} principal />}
      </Grupo>
      <Grupo titulo="Próximas" grabaciones={proximas.filter((grabacion) => grabacion.fecha > hoy)} />
      <Grupo titulo="Últimas entregadas" grabaciones={entregadas}>
        {({ id, creador, fecha: dia, crudos }) => (
          <div className="flex flex-wrap items-center gap-2">
            <ListaDeCrudos grabacionId={id} crudos={crudos} />
            <BotonDeCrudo grabacionId={id} de={`${creador}, ${fecha(dia)}`} />
          </div>
        )}
      </Grupo>
    </div>
  );
}

function Grupo({ titulo, grabaciones, grande = false, children }: { titulo: string; grabaciones: MiGrabacion[]; grande?: boolean; children?: (grabacion: MiGrabacion) => ReactNode }) {
  if (grabaciones.length === 0) return null;
  return (
    <section aria-label={titulo} className="space-y-2">
      <h2 className="font-semibold">{titulo}</h2>
      <ul className={cn(grande ? "space-y-3" : "divide-y rounded-xl bg-card px-4 shadow-tarjeta")}>
        {grabaciones.map((grabacion) => (
          <li key={grabacion.id} className={cn("flex flex-wrap items-center justify-between gap-3", grande ? "rounded-xl bg-card p-4 shadow-tarjeta" : "py-3")}>
            <div className="min-w-0">
              <h3 className="font-medium"><Persona nombre={grabacion.creador} /></h3>
              <p className="text-sm text-muted-foreground">{fecha(grabacion.fecha)}</p>
            </div>
            {children?.(grabacion)}
          </li>
        ))}
      </ul>
    </section>
  );
}
