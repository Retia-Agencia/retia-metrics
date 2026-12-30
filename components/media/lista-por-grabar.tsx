import { Enlace } from "@/components/enlace";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fecha, num } from "@/lib/format";
import type { PorGrabarVista } from "@/lib/media/guiones-por-grabar";
import { hrefDePorGrabar, type PedidoDePorGrabar } from "@/lib/media/pestanas";
import { Bloque, Vacio } from "./piezas-para-editar";

const SIN_ABRIR = 8;

/** Un bloque por creador; primero los que se quedaron sin grabar. Con un creador elegido salen todos los suyos. */
export function ListaPorGrabar({ vista, pedido }: { vista: PorGrabarVista; pedido: PedidoDePorGrabar }) {
  if (vista.porCreador.length === 0) return <Vacio>No hay guiones por grabar. Salen de una colección: elige los videos y pásalos a guiones.</Vacio>;
  return (
    <>
      {vista.porCreador.map((creador) => {
        const suyos = pedido.creador === creador.id ? creador.guiones : creador.guiones.slice(0, SIN_ABRIR);
        return (
          <Bloque key={creador.id} titulo={`${creador.nombre}: ${num(creador.guiones.length)} ${creador.guiones.length === 1 ? "guion" : "guiones"}`}>
            <ul className="divide-y">
              {suyos.map((guion) => (
                <li key={guion.id} className="py-1 first:pt-0">
                  <Enlace
                    precarga="nunca"
                    scroll={false}
                    href={hrefDePorGrabar({ ...pedido, guion: guion.id })}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg p-2 transition-colors duration-150 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <span className="min-w-0 flex-1 basis-56 text-sm break-words">{guion.titulo}</span>
                    {guion.motivo ? <Badge variant="alerta" className="max-w-full"><span className="truncate" title={guion.motivo}>No se grabó: {guion.motivo}</span></Badge> : null}
                    {guion.grabacion ? <Badge variant="info">Se graba el {fecha(guion.grabacion.fecha)}</Badge> : null}
                  </Enlace>
                </li>
              ))}
            </ul>
            {suyos.length < creador.guiones.length ? (
              <Button variant="outline" className="min-h-11 sm:min-h-8" nativeButton={false} render={<Enlace precarga="al-pasar" href={hrefDePorGrabar({ creador: creador.id })} />}>
                Ver los {num(creador.guiones.length)}
              </Button>
            ) : null}
          </Bloque>
        );
      })}
      {vista.hayMas ? <p className="text-sm text-muted-foreground">Se muestran los {num(vista.total)} más antiguos. Filtra por creador para ver los demás.</p> : null}
    </>
  );
}
