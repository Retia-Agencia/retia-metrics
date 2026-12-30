"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Enlace } from "@/components/enlace";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fechaCorta } from "@/lib/format";
import type { GuionPorGrabar, PorGrabarVista } from "@/lib/media/guiones-por-grabar";
import { hrefDeColecciones, hrefDePorGrabar, type PedidoDePorGrabar } from "@/lib/media/pestanas";
import { BarraDeEscogidas, RejillaDeCartas, useEscogidas } from "./cartas-para-escoger";
import { DistintivoDeClase } from "./clase-de-guion";
import { GuionAbierto } from "./guion-abierto";
import { LlevarAGrabacion } from "./llevar-a-grabacion";
import { Paginas } from "./paginas";
import { InicialDe } from "./persona";
import { TarjetaDeVideo } from "./tarjeta-de-video";

const claveDe = (guion: GuionPorGrabar) => guion.id;
const seEscoge = (guion: GuionPorGrabar) => guion.grabacion === null;

/** Los guiones por grabar: se escogen y se llevan a una grabación. El que ya va en una no se escoge, se abre. */
export function ListaPorGrabar({ vista, pedido }: { vista: PorGrabarVista; pedido: PedidoDePorGrabar }) {
  const { guiones, total, pagina, paginas, abierto } = vista;
  const paraLlevar = { creadores: vista.creadores, audiovisuales: vista.audiovisuales, proximas: vista.proximas };
  const router = useRouter();
  const [llevando, setLlevando] = useState(false);
  const { escogidas, quitar, soltar, opcion } = useEscogidas({ aLaVista: guiones, claveDe, seEscoge });
  const deUnoSolo = escogidas.every((guion) => guion.creadorId === escogidas[0]!.creadorId);
  if (total === 0) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
        <p>No hay guiones por grabar.</p>
        <Button className="min-h-11 sm:min-h-8" nativeButton={false} render={<Enlace precarga="al-pasar" href={hrefDeColecciones({ creador: pedido.creador })} />}>Ir a Colecciones</Button>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <RejillaDeCartas>
        {guiones.map((guion) => (
          <li key={guion.id}>
            <TarjetaDeVideo
              className="h-full"
              titulo={guion.titulo}
              miniaturaUrl={guion.miniaturaUrl}
              texto={guion.comienzo}
              distintivo={guion.grabacion ? <Badge variant="info">{fechaCorta(guion.grabacion.fecha)}<span className="sr-only">: ya va en esa grabación</span></Badge> : guion.motivo ? <Badge variant="alerta">No se grabó</Badge> : undefined}
              pie={
                <span className="grid min-w-0 justify-items-start gap-1">
                  <DistintivoDeClase clase={guion.clase} />
                  {guion.motivo ? <span className="line-clamp-2 break-words">{guion.motivo}</span> : null}
                  <span className="flex max-w-full min-w-0 items-center gap-1.5"><InicialDe nombre={guion.creador} /><span className="min-w-0 truncate">{guion.creador}</span></span>
                </span>
              }
              {...(seEscoge(guion) ? opcion(guion) : { href: hrefDePorGrabar({ ...pedido, guion: guion.id }) })}
            />
          </li>
        ))}
      </RejillaDeCartas>
      <Paginas pagina={pagina} paginas={paginas} hrefDe={(n) => hrefDePorGrabar({ creador: pedido.creador, pagina: String(n) })} />
      <BarraDeEscogidas cuantas={escogidas.length} onSoltar={soltar} aviso={deUnoSolo ? null : "Son de varios creadores: una grabación es de uno solo."}>
        <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" onClick={() => router.push(hrefDePorGrabar({ ...pedido, guion: escogidas.at(-1)!.id }), { scroll: false })}>Leer</Button>
        <Button type="button" className="min-h-11 sm:min-h-9" disabled={!deUnoSolo} onClick={() => setLlevando(true)}>Llevar a grabar</Button>
      </BarraDeEscogidas>
      {llevando && escogidas.length > 0 ? (
        <LlevarAGrabacion
          guiones={escogidas}
          {...paraLlevar}
          onCerrar={() => setLlevando(false)}
          alLlevar={() => {
            setLlevando(false);
            soltar();
          }}
        />
      ) : null}
      {abierto ? <GuionAbierto key={abierto.id} guion={abierto} pedido={pedido} paraLlevar={paraLlevar} alSalir={() => quitar(abierto.id)} /> : null}
    </div>
  );
}
