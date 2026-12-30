"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { num } from "@/lib/format";
import type { VideoAbierto } from "@/lib/media/cargar-colecciones";
import { useCerrarFicha } from "@/lib/navegacion/historial";
import { copiar, DialogoDeMedia, EnlaceExterno, ErrorDeAccion } from "./dialogo-de-media";
import { BadgeDeVideo } from "./estado-de-video";
import { MenuDeMas } from "./menu-de-mas";
import { Miniatura } from "./tarjeta-de-video";

/** Un video abierto: su guion limpio y, si se quiere comparar, lo que dice el original. Sin `alPasar`, no se puede pasar a guion. */
export function VideoDeLaColeccion({ video, hrefAlCerrar, pendiente, error, alPasar, alQuitar }: {
  video: VideoAbierto;
  hrefAlCerrar: string;
  pendiente: boolean;
  error: string | null;
  alPasar?: (cerrar: () => void) => void;
  alQuitar: (cerrar: () => void) => void;
}) {
  const cerrarFicha = useCerrarFicha();
  const [cerrado, setCerrado] = useState(false);
  const [original, setOriginal] = useState(false);
  // Se quita de una vez: la dirección sin el video tarda lo que tarde el servidor.
  if (cerrado) return null;
  const cerrar = () => {
    setCerrado(true);
    cerrarFicha(hrefAlCerrar);
  };
  const hayDos = video.limpio !== null && video.crudo !== null;
  const texto = original ? video.crudo : (video.limpio ?? video.crudo);
  return (
    <DialogoDeMedia titulo={video.titulo ?? "Guion del video"} onCerrar={cerrar}>
      <div className="flex items-start gap-4">
        {video.miniaturaUrl ? <Miniatura url={video.miniaturaUrl} className="w-24" /> : null}
        <div className="min-w-0 space-y-1 text-sm">
          <BadgeDeVideo {...video} />
          {video.referente ? <p className="break-words">{video.referente}</p> : null}
          {video.vistas === null ? null : <p className="text-muted-foreground">{num(video.vistas)} vistas</p>}
          <EnlaceExterno href={video.url}>Ver el video</EnlaceExterno>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {alPasar ? <Button type="button" className="min-h-11 sm:min-h-9" disabled={pendiente} onClick={() => alPasar(cerrar)}>Pasar a guion</Button> : null}
        {texto ? <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" onClick={() => copiar(texto, "guion")}>Copiar</Button> : null}
        <MenuDeMas
          nombre={video.titulo ?? "este video"}
          acciones={[
            ...(hayDos ? [{ texto: original ? "Ver el limpio" : "Ver el original", alPulsar: () => setOriginal(!original) }] : []),
            { texto: "Quitar de la colección", alPulsar: () => !pendiente && alQuitar(cerrar), destructiva: true },
          ]}
        />
      </div>
      <ErrorDeAccion error={error} />
      {texto ? <p className="max-w-prose text-sm leading-relaxed break-words whitespace-pre-wrap">{texto}</p> : <p className="text-sm text-muted-foreground">Todavía no tiene texto.</p>}
    </DialogoDeMedia>
  );
}
