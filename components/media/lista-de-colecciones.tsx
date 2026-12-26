import { Enlace } from "@/components/enlace";
import { Badge } from "@/components/ui/badge";
import { num } from "@/lib/format";
import type { ColeccionEnLista } from "@/lib/media/cargar-colecciones";
import { hrefDeColeccion } from "@/lib/media/pestanas";
import { Vacio } from "./piezas-para-editar";

/** De la que se movió de última a la más quieta. */
export function ListaDeColecciones({ colecciones, hayMas, filtrada }: { colecciones: ColeccionEnLista[]; hayMas: boolean; filtrada: boolean }) {
  if (colecciones.length === 0) return <Vacio>{filtrada ? "Ninguna colección cumple con ese filtro." : "Todavía no hay colecciones. Crea la primera y pégale los links de los videos."}</Vacio>;
  return (
    <>
      <ul className="divide-y rounded-xl bg-card px-2 shadow-tarjeta">
        {colecciones.map((coleccion) => (
          <li key={coleccion.id} className="py-1">
            <Enlace
              precarga="al-pasar"
              href={hrefDeColeccion(coleccion.id)}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg p-2 transition-colors duration-150 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span className="min-w-0">
                <span className="block font-medium break-words">{coleccion.nombre}</span>
                <span className="block text-sm text-muted-foreground">{cuantos(coleccion)}</span>
              </span>
              {coleccion.creador ? <span className="text-sm">{coleccion.creador}</span> : <Badge variant="alerta">Sin creador</Badge>}
            </Enlace>
          </li>
        ))}
      </ul>
      {hayMas ? <p className="text-sm text-muted-foreground">Se muestran las {num(colecciones.length)} más recientes. Busca por nombre para ver las demás.</p> : null}
    </>
  );
}

function cuantos({ videos, conGuion }: ColeccionEnLista): string {
  if (videos === 0) return "Sin videos";
  const total = `${num(videos)} ${videos === 1 ? "video" : "videos"}`;
  return conGuion === videos ? `${total}, ${videos === 1 ? "con guion" : "todos con guion"}` : `${total}, ${num(conGuion)} con guion`;
}
