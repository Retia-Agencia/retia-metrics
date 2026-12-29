"use client";

import { useState } from "react";
import { agregarVideosAccion, pasarAGuionesAccion, quitarVideosAccion, transcribirColeccionAccion } from "@/app/(app)/media/guiones/acciones";
import { Enlace } from "@/components/enlace";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { num } from "@/lib/format";
import type { VideoDeColeccion } from "@/lib/media/cargar-colecciones";
import { sirveComoGuion } from "@/lib/media/guion-de-video";
import { hrefDeColeccion, hrefDePorGrabar } from "@/lib/media/pestanas";
import { Formulario, type DatosDeColeccion } from "./datos-de-coleccion";
import { campoTexto, ErrorDeAccion, Etiqueta, useAccionDeMedia } from "./dialogo-de-media";
import { linkCorto } from "./estado-de-transcripcion";
import { BadgesDeVideo } from "./estado-de-video";
import { Bloque, Vacio } from "./piezas-para-editar";

const videosEnTexto = (n: number) => `${num(n)} ${n === 1 ? "video" : "videos"}`;
const comoElegidos = (videos: readonly VideoDeColeccion[]) => videos.map(({ red, externalId }) => ({ red, externalId }));
const sePuedePasar = (video: VideoDeColeccion) => sirveComoGuion(video.estado) && !video.enGuiones;

/** Los videos de una colección: elegir, pasar a guiones, quitar y agregar más. */
export function VideosDeColeccion({ coleccion, videos }: { coleccion: DatosDeColeccion; videos: VideoDeColeccion[] }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());
  const [asignando, setAsignando] = useState(false);
  const elegidos = videos.filter((video) => marcados.has(video.clave));
  const porPasar = elegidos.filter(sePuedePasar);
  const listos = videos.filter((video) => sePuedePasar(video) && !video.grabado);
  const sinTranscribir = videos.filter((video) => video.estado === "sin_transcribir" && !video.grabado).length;
  const yaSonGuion = videos.filter((video) => video.enGuiones).length;
  const soltar = () => setMarcados(new Set());
  const marcar = (clave: string, marcado: boolean) => {
    const nuevos = new Set(marcados);
    if (marcado) nuevos.add(clave);
    else nuevos.delete(clave);
    setMarcados(nuevos);
  };
  const pasar = () =>
    correr(() => pasarAGuionesAccion(coleccion.id, comoElegidos(porPasar)), null, ({ creados }) => {
      toast.success(creados === 1 ? "1 guion por grabar" : `${num(creados)} guiones por grabar`);
      soltar();
    });

  return (
    <div className="space-y-6">
      {coleccion.creador ? null : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-tono-alerta-suave p-3 text-sm">
          <p>Para sacar guiones de aquí, di primero de qué creador es.</p>
          <Button type="button" variant="outline" className="min-h-11 sm:min-h-8" onClick={() => setAsignando(true)}>Elegir creador</Button>
        </div>
      )}
      <Bloque titulo={videos.length === 0 ? "Videos" : videosEnTexto(videos.length)}>
        {videos.length === 0 ? <Vacio>Esta colección está vacía. Pega abajo los links de los videos.</Vacio> : (
          <>
            <div className="flex flex-wrap gap-2">
              {listos.length > 0 ? (
                <Button type="button" variant="outline" className="min-h-11 sm:min-h-8" onClick={() => setMarcados(new Set(listos.map((video) => video.clave)))}>
                  Elegir {listos.length === 1 ? "el que está listo" : `los ${num(listos.length)} listos`}
                </Button>
              ) : null}
              {sinTranscribir > 0 ? (
                <Button type="button" variant="outline" className="min-h-11 sm:min-h-8" disabled={pendiente} onClick={() => correr(() => transcribirColeccionAccion(coleccion.id), "En cola. Puedes cerrar esta pantalla.")}>
                  Transcribir {sinTranscribir === 1 ? "el que falta" : `los ${num(sinTranscribir)} que faltan`}
                </Button>
              ) : null}
              {yaSonGuion > 0 && coleccion.creador ? (
                <Button variant="ghost" className="min-h-11 sm:min-h-8" nativeButton={false} render={<Enlace precarga="al-pasar" href={hrefDePorGrabar({ creador: coleccion.creador.id })} />}>Ver por grabar</Button>
              ) : null}
            </div>
            <ul className="divide-y rounded-lg border">
              {videos.map((video) => (
                <li key={video.clave} className="flex items-start gap-1 px-2 py-1">
                  <label className="flex size-11 shrink-0 items-center justify-center">
                    <input type="checkbox" className="size-4 accent-primary" checked={marcados.has(video.clave)} onChange={(e) => marcar(video.clave, e.target.checked)} />
                    <span className="sr-only">Elegir {video.titulo ?? video.comienzo ?? linkCorto(video.url)}</span>
                  </label>
                  <Enlace
                    precarga="nunca"
                    scroll={false}
                    href={hrefDeColeccion(coleccion.id, video.clave)}
                    className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-2 rounded-lg p-2 transition-colors duration-150 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <span className="min-w-0 flex-1 basis-56">
                      <span className="line-clamp-2 text-sm break-words">{video.titulo ?? video.comienzo ?? linkCorto(video.url)}</span>
                      {video.titulo || video.comienzo ? <span className="block text-xs break-all text-muted-foreground">{video.referente ? `${video.referente} · ` : ""}{linkCorto(video.url)}</span> : null}
                    </span>
                    <BadgesDeVideo estado={video.estado} enGuiones={video.enGuiones} grabado={video.grabado} />
                  </Enlace>
                </li>
              ))}
            </ul>
            {elegidos.length > 0 ? (
              <div className="sticky bottom-2 z-10 space-y-2 rounded-lg border bg-card p-3 shadow-tarjeta">
                <p className="text-sm" aria-live="polite">
                  {elegidos.length === 1 ? "1 elegido" : `${num(elegidos.length)} elegidos`}
                  {porPasar.length === elegidos.length ? "" : porPasar.length === 0
                    ? ". Ninguno se puede pasar: ya es guion o no tiene texto en español."
                    : `. ${num(porPasar.length)} se ${porPasar.length === 1 ? "puede" : "pueden"} pasar: los demás ya son guion o no tienen texto en español.`}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" className="min-h-11 sm:min-h-8" disabled={pendiente || porPasar.length === 0 || !coleccion.creador} onClick={pasar}>
                    Pasar a guiones
                  </Button>
                  <Button type="button" variant="outline" className="min-h-11 sm:min-h-8" disabled={pendiente} onClick={() => correr(() => quitarVideosAccion(coleccion.id, comoElegidos(elegidos)), "Quitados de la colección", soltar)}>
                    Quitar de la colección
                  </Button>
                  <Button type="button" variant="ghost" className="min-h-11 sm:min-h-8" onClick={soltar}>No elegir ninguno</Button>
                </div>
              </div>
            ) : null}
          </>
        )}
        <ErrorDeAccion error={error} />
      </Bloque>
      <AgregarVideos coleccionId={coleccion.id} />
      {asignando ? <Formulario coleccion={coleccion} creadores={coleccion.creadores} onCerrar={() => setAsignando(false)} /> : null}
    </div>
  );
}

function AgregarVideos({ coleccionId }: { coleccionId: string }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [texto, setTexto] = useState("");
  return (
    <Bloque titulo="Agregar videos">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          correr(() => agregarVideosAccion(coleccionId, texto), null, ({ agregados, repetidos, rechazados }) => {
            const partes = [
              agregados > 0 ? `${videosEnTexto(agregados)} en la colección` : "Ninguno nuevo",
              repetidos > 0 ? `${num(repetidos)} ya ${repetidos === 1 ? "estaba" : "estaban"}` : null,
              rechazados > 0 ? `${num(rechazados)} no se ${rechazados === 1 ? "pudo" : "pudieron"} leer` : null,
            ];
            toast.success(partes.filter(Boolean).join(". "));
            setTexto("");
          });
        }}
      >
        <Etiqueta texto="Links de Instagram o TikTok" ayuda="Uno o varios. Agregarlos no los transcribe todavía.">
          <textarea className={`${campoTexto} min-h-24`} value={texto} onChange={(e) => setTexto(e.target.value)} required />
        </Etiqueta>
        <ErrorDeAccion error={error} />
        <Button type="submit" variant="outline" className="min-h-11 sm:min-h-8" disabled={pendiente}>Agregar</Button>
      </form>
    </Bloque>
  );
}
