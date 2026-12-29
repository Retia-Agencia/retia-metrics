"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { VideoAbierto } from "@/lib/media/cargar-colecciones";
import { hrefDeColeccion } from "@/lib/media/pestanas";
import { useCerrarFicha } from "@/lib/navegacion/historial";
import { copiar, DialogoDeMedia, EnlaceExterno } from "./dialogo-de-media";
import { linkCorto } from "./estado-de-transcripcion";
import { BadgesDeVideo } from "./estado-de-video";

/** Un video abierto: su guion limpio y, si se quiere comparar, lo que dice el original. */
export function VideoDeLaColeccion({ coleccionId, video }: { coleccionId: string; video: VideoAbierto }) {
  const cerrarFicha = useCerrarFicha();
  const [cerrado, setCerrado] = useState(false);
  const [original, setOriginal] = useState(false);
  // Se quita de una vez: la dirección sin el video tarda lo que tarde el servidor.
  if (cerrado) return null;
  const cerrar = () => {
    setCerrado(true);
    cerrarFicha(hrefDeColeccion(coleccionId));
  };
  const hayDos = video.limpio !== null && video.crudo !== null;
  const texto = original ? video.crudo : (video.limpio ?? video.crudo);
  return (
    <DialogoDeMedia titulo={video.titulo ?? "Guion del video"} onCerrar={cerrar}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <BadgesDeVideo estado={video.estado} enGuiones={video.enGuiones} grabado={video.grabado} />
        <span className="min-w-0 break-all"><EnlaceExterno href={video.url}>{linkCorto(video.url)}</EnlaceExterno></span>
      </div>
      {texto ? <p className="max-w-prose text-sm leading-relaxed break-words whitespace-pre-wrap">{texto}</p> : <p className="text-sm text-muted-foreground">Este video todavía no tiene guion.</p>}
      <div className="flex flex-wrap gap-2">
        {texto ? <Button type="button" className="min-h-11 sm:min-h-8" onClick={() => copiar(texto, "guion")}>Copiar el guion</Button> : null}
        {hayDos ? <Button type="button" variant="outline" className="min-h-11 sm:min-h-8" onClick={() => setOriginal(!original)}>{original ? "Ver el limpio" : "Ver el original"}</Button> : null}
      </div>
    </DialogoDeMedia>
  );
}
