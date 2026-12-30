import { Enlace } from "@/components/enlace";
import { Badge } from "@/components/ui/badge";
import { num } from "@/lib/format";
import type { ColeccionEnLista } from "@/lib/media/cargar-colecciones";
import { hrefDeColeccion } from "@/lib/media/pestanas";
import { InicialDe } from "./persona";
import { Vacio } from "./piezas-para-editar";
import { Miniatura } from "./tarjeta-de-video";

/** De la que se movió de última a la más quieta. */
export function ListaDeColecciones({ colecciones, filtrada }: { colecciones: ColeccionEnLista[]; filtrada: boolean }) {
  if (colecciones.length === 0) return <Vacio>{filtrada ? "Ninguna colección cumple con ese filtro." : "Todavía no hay colecciones."}</Vacio>;
  return (
    <ul className="grid gap-3 sm:grid-cols-[repeat(auto-fill,minmax(17rem,1fr))]">
      {colecciones.map(({ id, nombre, creador, videos, portada }) => (
        <li key={id}>
          <Enlace
            precarga="al-pasar"
            href={hrefDeColeccion(id)}
            className="grid h-full content-start gap-3 rounded-xl bg-card p-3 shadow-tarjeta outline-none transition-shadow duration-150 hover:ring-2 hover:ring-marca/40 focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {portada.length > 0 ? (
              <span className="grid grid-cols-3 gap-1.5">
                {/* El orden es fijo y ninguna se mueve: el lugar sirve de clave. */}
                {portada.map(({ miniaturaUrl, comienzo }, lugar) => <Miniatura key={lugar} url={miniaturaUrl} texto={comienzo} className="w-full" />)}
              </span>
            ) : null}
            <span className="font-medium break-words">{nombre}</span>
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              {creador ? <span className="flex min-w-0 items-center gap-1.5"><InicialDe nombre={creador} />{creador}</span> : <Badge variant="alerta">Sin creador</Badge>}
              <span>{videos === 1 ? "1 video" : `${num(videos)} videos`}</span>
            </span>
          </Enlace>
        </li>
      ))}
    </ul>
  );
}
