import { ChevronDown } from "lucide-react";
import { Enlace } from "@/components/enlace";
import { fechaHoraEnBogota } from "@/lib/format";
import type { TandaVista, TranscribirVista, VideoVista } from "@/lib/media/cargar-transcripciones";
import { hrefDeTranscribir, type PedidoDeTranscribir } from "@/lib/media/pestanas";
import { resumenDeTanda } from "@/lib/media/tandas-de-links";
import { cn } from "@/lib/utils";
import { AccionesDeTanda } from "./acciones-de-tanda";
import { BadgeDeTranscripcion, linkCorto } from "./estado-de-transcripcion";
import { Vacio } from "./piezas-para-editar";

const filaConFoco = "rounded-lg p-2 transition-colors duration-150 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50";

/** Las tandas de la más nueva a la más vieja; la abierta muestra sus videos. */
export function TandasDeLinks({ vista, pedido }: { vista: TranscribirVista; pedido: PedidoDeTranscribir }) {
  if (vista.tandas.length === 0) return <Vacio>{vista.soloFallos ? "Nada por resolver: ningún video falló." : "Todavía no hay links transcritos. Pega los primeros arriba."}</Vacio>;
  return (
    <ul className="divide-y rounded-xl bg-card px-2 shadow-tarjeta">
      {vista.tandas.map((tanda) => <Tanda key={tanda.id} tanda={tanda} videos={vista.abierta?.id === tanda.id ? vista.abierta.videos : null} pedido={pedido} />)}
    </ul>
  );
}

function Tanda({ tanda, videos, pedido }: { tanda: TandaVista; videos: VideoVista[] | null; pedido: PedidoDeTranscribir }) {
  return (
    <li className="py-1">
      <Enlace
        precarga="nunca"
        scroll={false}
        href={hrefDeTranscribir({ ...pedido, tanda: videos ? undefined : tanda.id })}
        aria-expanded={videos !== null}
        className={cn("flex items-center justify-between gap-3", filaConFoco)}
      >
        <span className="min-w-0">
          <span className="block font-medium break-words">{tanda.nombre}</span>
          <span className="block text-sm text-muted-foreground">
            {fechaHoraEnBogota(tanda.creada)}{tanda.autor ? ` · ${tanda.autor}` : ""}
          </span>
          <span className="block text-sm">{resumenDeTanda(tanda.conteo)}</span>
        </span>
        <ChevronDown aria-hidden className={cn("size-4 shrink-0 text-muted-foreground", videos && "rotate-180")} />
      </Enlace>
      {videos ? (
        <div className="space-y-2 px-2 pb-3">
          <AccionesDeTanda tanda={tanda} />
          <ul className="divide-y border-t">
            {videos.map((video) => <Video key={video.id} video={video} pedido={pedido} />)}
          </ul>
        </div>
      ) : null}
    </li>
  );
}

function Video({ video, pedido }: { video: VideoVista; pedido: PedidoDeTranscribir }) {
  return (
    <li className="py-1">
      <Enlace precarga="nunca" scroll={false} href={hrefDeTranscribir({ ...pedido, guion: video.id })} className={cn("flex flex-wrap items-start justify-between gap-2", filaConFoco)}>
        <span className="min-w-0 flex-1 basis-56">
          {video.comienzo ? <span className="line-clamp-2 text-sm break-words">{video.comienzo}</span> : null}
          <span className="block text-xs break-all text-muted-foreground">{linkCorto(video.url)}</span>
          {video.error ? <span className="block text-xs text-muted-foreground">{video.error}</span> : null}
        </span>
        <BadgeDeTranscripcion estado={video.estado} sinTraducir={video.sinTraducir} />
      </Enlace>
    </li>
  );
}
