import { Enlace } from "@/components/enlace";
import { fecha, num } from "@/lib/format";
import { ESTADOS_DE_GRABACION } from "@/lib/media/estado-de-grabacion";
import type { GrabacionEnLista } from "@/lib/media/tipos-de-grabacion";
import { BadgeDeGrabacion, ESTADOS } from "./estado-de-grabacion";
import { Bloque, Vacio } from "./piezas-para-editar";

/** Un bloque por estado, primero lo que espera a media. */
export function ListaDeGrabaciones({ grabaciones, hayMas }: { grabaciones: GrabacionEnLista[]; hayMas: boolean }) {
  if (grabaciones.length === 0) return <Vacio>Todavía no hay grabaciones. Agenda la primera y elige los guiones que se llevan.</Vacio>;
  return (
    <>
      {ESTADOS_DE_GRABACION.map((estado) => {
        const suyas = grabaciones.filter((grabacion) => grabacion.estado === estado);
        return suyas.length === 0 ? null : (
          <Bloque key={estado} titulo={ESTADOS[estado].titulo}>
            <ul className="divide-y">
              {suyas.map((grabacion) => <Fila key={grabacion.id} grabacion={grabacion} />)}
            </ul>
          </Bloque>
        );
      })}
      {hayMas ? <p className="text-sm text-muted-foreground">Se muestran las {num(grabaciones.length)} más recientes. Filtra por creador para ver las anteriores.</p> : null}
    </>
  );
}

function Fila({ grabacion: g }: { grabacion: GrabacionEnLista }) {
  return (
    <li className="py-1 first:pt-0 last:pb-0">
      <Enlace
        precarga="al-pasar"
        href={`/media/grabaciones/${g.id}`}
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg p-2 transition-colors duration-150 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="min-w-0">
          <span className="block font-medium break-words">{g.creador}, {fecha(g.fecha)}</span>
          <span className="block text-sm text-muted-foreground">
            {g.guiones === 0 ? "Sin guiones" : g.estado === "agendada" ? `${num(g.guiones)} ${g.guiones === 1 ? "guion" : "guiones"}` : `${num(g.grabados)} de ${num(g.guiones)} grabados`}
            {" · "}
            {g.audiovisual ? `Graba ${g.audiovisual}` : "Sin audiovisual asignado"}
          </span>
        </span>
        <BadgeDeGrabacion estado={g.estado} />
      </Enlace>
    </li>
  );
}
