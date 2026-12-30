"use client";

import { useState } from "react";
import { abandonarVideoAccion, reintentarVideoAccion } from "@/app/(app)/media/guiones/transcribir/acciones";
import { Button } from "@/components/ui/button";
import type { GuionVista } from "@/lib/media/cargar-transcripciones";
import { hrefDeTranscribir, type PedidoDeTranscribir } from "@/lib/media/pestanas";
import { idiomaDelVideo, sePuedeAbandonar, sePuedeReintentar } from "@/lib/media/tandas-de-links";
import { useCerrarFicha } from "@/lib/navegacion/historial";
import { copiar, DialogoDeMedia, EnlaceExterno, ErrorDeAccion, useAccionDeMedia } from "./dialogo-de-media";
import { BadgeDeTranscripcion, linkCorto } from "./estado-de-transcripcion";

/** Un video abierto: su guion y lo que se puede hacer con él. */
export function GuionTranscrito({ video, pedido }: { video: GuionVista; pedido: PedidoDeTranscribir }) {
  const cerrarFicha = useCerrarFicha();
  const { pendiente, error, correr } = useAccionDeMedia();
  const [cerrado, setCerrado] = useState(false);
  const idioma = video.guion ? idiomaDelVideo(video.idioma) : null;
  const { guion } = video;
  // Se quita de una vez: la dirección sin el guion tarda lo que tarde el servidor.
  if (cerrado) return null;
  const cerrar = () => {
    setCerrado(true);
    cerrarFicha(hrefDeTranscribir({ ...pedido, guion: undefined }));
  };
  return (
    <DialogoDeMedia titulo="Guion del video" onCerrar={cerrar}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <BadgeDeTranscripcion estado={video.estado} sinTraducir={video.sinTraducir} />
        <span className="min-w-0 break-all"><EnlaceExterno href={video.url}>{linkCorto(video.url)}</EnlaceExterno></span>
      </div>
      {idioma ? <p className="text-sm text-muted-foreground">{video.sinTraducir ? `El video está en ${idioma}.` : `Traducido. El video está en ${idioma}.`}</p> : null}
      {video.error ? <p className="text-sm">{video.error}</p> : null}
      {guion ? <p className="max-w-prose text-sm leading-relaxed break-words whitespace-pre-wrap">{guion}</p> : null}
      <div className="flex flex-wrap gap-2">
        {guion ? <Button type="button" className="min-h-11 sm:min-h-8" onClick={() => copiar(guion, "guion")}>Copiar el guion</Button> : null}
        {sePuedeReintentar(video) ? (
          <Button type="button" variant="outline" className="min-h-11 sm:min-h-8" disabled={pendiente} onClick={() => correr(() => reintentarVideoAccion(video.id), "De nuevo en cola")}>
            {video.sinTraducir ? "Volver a traducir" : "Reintentar"}
          </Button>
        ) : null}
        {sePuedeAbandonar(video.estado) ? (
          <Button type="button" variant="outline" className="min-h-11 sm:min-h-8" disabled={pendiente} onClick={() => correr(() => abandonarVideoAccion(video.id), "Video abandonado")}>
            Abandonar
          </Button>
        ) : null}
      </div>
      <ErrorDeAccion error={error} />
    </DialogoDeMedia>
  );
}
