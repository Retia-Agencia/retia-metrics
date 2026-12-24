"use client";

import Image from "next/image";
import { ExternalLink, Reply } from "lucide-react";
import { EnlaceExterno } from "@/components/media/dialogo-de-media";
import type { MensajeDePush } from "@/lib/queries/pushes-del-programa";
import { conEjemplos } from "@/lib/pushes/vocabulario";

/** WhatsApp pinta en negrilla lo que va entre asteriscos. */
const conNegrillas = (texto: string) =>
  texto.split(/(\*[^*\n]+\*)/).map((parte, indice) =>
    /^\*[^*\n]+\*$/.test(parte) ? <strong key={indice}>{parte.slice(1, -1)}</strong> : parte);

function Archivo({ url, tipoMime }: { url: string; tipoMime: string }) {
  if (tipoMime === "application/pdf") return <EnlaceExterno href={url}>Ver el PDF</EnlaceExterno>;
  if (tipoMime === "video/mp4") {
    return <video src={url} controls preload="metadata" aria-label="Video del mensaje" className="max-h-64 w-full rounded-md" />;
  }
  return <Image src={url} alt="Imagen del mensaje" width={320} height={180} unoptimized className="h-auto max-h-64 w-full rounded-md object-contain" />;
}

export function VistaPrevia({ slug, mensaje: { cuerpo, archivo, botones } }: { slug: string; mensaje: MensajeDePush }) {
  return (
    <figure className="space-y-2">
      <div className="rounded-xl bg-muted p-3 sm:p-4">
        <div className="max-w-xs space-y-2 rounded-lg border bg-card p-3 text-sm">
          {archivo ? <Archivo url={`/p/${slug}/archivos/${archivo.id}`} tipoMime={archivo.tipoMime} /> : null}
          <p className="break-words whitespace-pre-wrap">{conNegrillas(conEjemplos(cuerpo))}</p>
          {botones.map((boton, indice) => {
            const Icono = boton.accion === "link" ? ExternalLink : Reply;
            return (
              <p key={indice} className="flex items-center justify-center gap-1.5 border-t pt-2 text-center font-medium break-words text-marca-texto">
                <Icono aria-hidden className="size-3.5 shrink-0" />
                {boton.texto}
              </p>
            );
          })}
        </div>
      </div>
      <figcaption className="text-xs text-muted-foreground">Los datos de la persona y de la cita son inventados.</figcaption>
    </figure>
  );
}
