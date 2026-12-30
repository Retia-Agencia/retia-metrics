"use client";

import { useState } from "react";
import { FileText, FolderOpen } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { hrefSeguro } from "@/lib/enlaces/guardados";
import type { MiColaVista, PasoDelEditor, PiezaParaEditar } from "@/lib/media/tipos-de-edicion";
import { useCerrarFicha } from "@/lib/navegacion/historial";
import { cn } from "@/lib/utils";
import { DialogoDeMedia, EnlaceExterno } from "./dialogo-de-media";
import { textoDelTramo } from "./minutos";
import { PanelLateral, RenglonDePanel } from "./panel-lateral";
import { Persona } from "./persona";
import { Miniatura } from "./tarjeta-de-video";
import { EntregarVideo } from "./ventanas-de-edicion";

/** Un video en manos de su editor (ticket 588): el de «Ahora», grande, y cualquier otro de los suyos en el panel. */

const BOTON = "min-h-11 px-4 sm:min-h-9";

/** Lo que pidieron cambiar y el video que se devolvió, que es donde están los comentarios. */
function Correccion({ video }: { video: PiezaParaEditar }) {
  if (!video.porCorregir) return null;
  return (
    <div className="space-y-1 rounded-lg bg-tono-alerta-suave p-3 text-sm text-tono-alerta">
      <p className="font-semibold">Por corregir</p>
      {video.notaDeCorreccion ? <p className="text-base break-words whitespace-pre-wrap">{video.notaDeCorreccion}</p> : null}
      {video.editadoUrl ? <EnlaceExterno href={video.editadoUrl}>Ver lo que entregaste</EnlaceExterno> : null}
    </div>
  );
}

const Guion = ({ texto }: { texto: string }) => <p className="max-w-prose text-base leading-relaxed break-words whitespace-pre-wrap">{texto}</p>;

const tramoDe = ({ crudo }: PiezaParaEditar) => (crudo ? textoDelTramo(crudo.desdeSeg, crudo.hastaSeg) : null);

export function VideoDeAhora({ video }: { video: PiezaParaEditar }) {
  const [ventana, setVentana] = useState<"guion" | "entregar" | null>(null);
  const cerrar = () => setVentana(null);
  const tramo = tramoDe(video);
  return (
    <section aria-label="Ahora" className="space-y-4 rounded-xl bg-card p-4 shadow-tarjeta ring-2 ring-marca sm:p-6">
      <Correccion video={video} />
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-4 sm:gap-x-6">
        <Miniatura texto={video.inicio} className="w-20 self-start sm:row-span-3 sm:w-44 sm:[&>span]:text-sm" />
        <div className="space-y-2">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground"><span className="font-medium text-marca-texto">Ahora</span><Persona nombre={video.creador} /></p>
          <h2 className="text-lg leading-tight font-semibold text-balance break-words sm:text-2xl">{video.nombre}</h2>
        </div>
        <div className="col-span-2 space-y-2 sm:col-span-1 sm:col-start-2">
          <div className="flex flex-wrap gap-2">
            {video.crudo ? (
              <a href={hrefSeguro(video.crudo.url)} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ variant: "outline" }), BOTON, "flex-1 sm:flex-none")}>
                <FolderOpen aria-hidden />Crudo<span className="sr-only"> (se abre en otra pestaña)</span>
              </a>
            ) : null}
            {video.guion ? <Button type="button" variant="outline" className={cn(BOTON, "flex-1 sm:flex-none")} onClick={() => setVentana("guion")}><FileText aria-hidden />Guion</Button> : null}
          </div>
          {tramo ? <p className="text-sm text-muted-foreground">{tramo}</p> : null}
        </div>
        <Button type="button" className={cn(BOTON, "col-span-2 sm:col-span-1 sm:col-start-2 sm:min-w-40 sm:justify-self-start")} onClick={() => setVentana("entregar")}>Entregar</Button>
      </div>
      {ventana === "guion" && video.guion ? <DialogoDeMedia titulo={video.nombre} onCerrar={cerrar}><Guion texto={video.guion} /></DialogoDeMedia> : null}
      {ventana === "entregar" ? <EntregarVideo pieza={video} onCerrar={cerrar} /> : null}
    </section>
  );
}

const TITULOS: Record<PasoDelEditor, string> = { "por-editar": "Por editar", "en-revision": "En revisión", aprobado: "Aprobado" };

/** Otro de sus videos, para adelantarlo o cambiar el link de lo que ya entregó. */
export function PanelDeMiVideo({ video, hrefAlCerrar }: { video: NonNullable<MiColaVista["abierto"]>; hrefAlCerrar: string }) {
  const cerrarFicha = useCerrarFicha();
  const cerrar = () => cerrarFicha(hrefAlCerrar);
  const [entregando, setEntregando] = useState(false);
  const entregado = video.paso !== "por-editar";
  return (
    <PanelLateral
      titulo={TITULOS[video.paso]}
      onCerrar={cerrar}
      cabecera={
        <div className="space-y-4">
          <Correccion video={video} />
          <div className="flex gap-4">
            <Miniatura texto={video.inicio} className="w-24 self-start" />
            <div className="min-w-0 flex-1 space-y-2 text-sm">
              <p className="text-base leading-snug font-semibold break-words">{video.nombre}</p>
              <Persona nombre={video.creador} />
            </div>
          </div>
        </div>
      }
      acciones={video.paso === "aprobado" ? null : (
        <Button type="button" className={cn(BOTON, "w-full sm:w-auto")} onClick={() => setEntregando(true)}>{entregado ? "Cambiar el link" : "Entregar"}</Button>
      )}
    >
      {entregado && video.editadoUrl ? <RenglonDePanel titulo="Editado"><EnlaceExterno href={video.editadoUrl}>Abrir en Frame</EnlaceExterno></RenglonDePanel> : null}
      {video.crudo ? (
        <RenglonDePanel titulo="Crudo">
          <p className="flex flex-wrap gap-x-3 text-sm"><EnlaceExterno href={video.crudo.url}>Abrir la carpeta</EnlaceExterno><span className="text-muted-foreground">{tramoDe(video)}</span></p>
        </RenglonDePanel>
      ) : null}
      {video.guion ? <RenglonDePanel titulo="Guion"><Guion texto={video.guion} /></RenglonDePanel> : null}
      {entregando ? <EntregarVideo pieza={video} cambiarLink={entregado} onCerrar={() => setEntregando(false)} alEntregar={cerrar} /> : null}
    </PanelLateral>
  );
}
