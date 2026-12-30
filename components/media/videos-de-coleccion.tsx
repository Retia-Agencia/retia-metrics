"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { pasarAGuionesAccion, quitarVideosAccion, transcribirColeccionAccion } from "@/app/(app)/media/guiones/acciones";
import { Button } from "@/components/ui/button";
import { num } from "@/lib/format";
import type { ColeccionVista, VideoDeColeccion } from "@/lib/media/cargar-colecciones";
import { sirveComoGuion, tituloDelGuion } from "@/lib/media/guion-de-video";
import { hrefDeColeccion, hrefDePorGrabar } from "@/lib/media/pestanas";
import { BarraDeEscogidas, RejillaDeCartas, useEscogidas } from "./cartas-para-escoger";
import { VentanaDeColeccion } from "./datos-de-coleccion";
import { ErrorDeAccion, useAccionDeMedia } from "./dialogo-de-media";
import { linkCorto } from "./estado-de-transcripcion";
import { BadgeDeVideo } from "./estado-de-video";
import { MenuDeMas } from "./menu-de-mas";
import { Paginas } from "./paginas";
import { Vacio } from "./piezas-para-editar";
import { TarjetaDeVideo } from "./tarjeta-de-video";
import { VentanaDeFormulario } from "./ventana-de-formulario";
import { VideoDeLaColeccion } from "./video-de-coleccion";

const EN_COLA = "En cola. Puedes cerrar esta pantalla.";
const comoElegidos = (videos: readonly VideoDeColeccion[]) => videos.map(({ red, externalId }) => ({ red, externalId }));
const sePuedePasar = (video: VideoDeColeccion) => sirveComoGuion(video.estado) && !video.enGuiones;
const claveDe = (video: VideoDeColeccion) => video.clave;
const seEscoge = (video: VideoDeColeccion) => !video.enGuiones;

/** Los videos de una colección: se escogen y se pasan a guiones. El que ya es guion no se escoge, se abre. */
export function VideosDeColeccion({ coleccion }: { coleccion: ColeccionVista }) {
  const { id, creador, videos, total, pagina, paginas, sinTranscribir, abierto } = coleccion;
  const { pendiente, error, correr } = useAccionDeMedia();
  const router = useRouter();
  const [ventana, setVentana] = useState<"creador" | "transcribir" | null>(null);
  const cerrarVentana = () => setVentana(null);
  const { escogidas, agregar, quitar, soltar, opcion } = useEscogidas({ aLaVista: videos, claveDe, seEscoge });
  const porPasar = escogidas.filter(sePuedePasar);
  const listos = videos.filter((video) => sePuedePasar(video) && !video.grabado);
  const enEstaPagina = (video?: string) => hrefDeColeccion(id, { video, pagina: pagina > 1 ? String(pagina) : undefined });

  const pasar = (cuales: readonly VideoDeColeccion[], despues: () => void) =>
    correr(() => pasarAGuionesAccion(id, comoElegidos(cuales)), null, ({ creados }) => {
      toast.success(creados === 1 ? "1 guion por grabar" : `${num(creados)} guiones por grabar`, {
        action: creador ? { label: "Ver", onClick: () => router.push(hrefDePorGrabar({ creador: creador.id })) } : undefined,
      });
      despues();
    });
  const sacar = (cuales: readonly VideoDeColeccion[], despues: () => void) =>
    correr(() => quitarVideosAccion(id, comoElegidos(cuales)), cuales.length === 1 ? "Video quitado de la colección" : "Videos quitados de la colección", despues);

  return (
    <div className="space-y-4">
      {creador ? null : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-tono-alerta-suave p-3 text-sm">
          <p>Sin creador no se pueden sacar guiones.</p>
          <Button type="button" variant="outline" className="min-h-11 sm:min-h-8" onClick={() => setVentana("creador")}>Elegir creador</Button>
        </div>
      )}
      {total === 0 ? <Vacio>Todavía no tiene videos.</Vacio> : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">{total === 1 ? "1 video" : `${num(total)} videos`}</p>
            <div className="flex flex-wrap gap-2">
              {sinTranscribir > 0 ? (
                <Button type="button" variant="outline" className="min-h-11 sm:min-h-8" disabled={pendiente} onClick={() => (sinTranscribir === 1 ? correr(() => transcribirColeccionAccion(id), EN_COLA) : setVentana("transcribir"))}>
                  Transcribir {num(sinTranscribir)}
                </Button>
              ) : null}
              {listos.length > 1 ? (
                <Button type="button" variant="ghost" className="min-h-11 sm:min-h-8" onClick={() => agregar(listos)}>
                  {paginas > 1 ? "Elegir los de esta página" : "Elegir todos"}
                </Button>
              ) : null}
            </div>
          </div>
          <RejillaDeCartas>
            {videos.map((video) => (
              <li key={video.clave}>
                <TarjetaDeVideo
                  className="h-full"
                  titulo={tituloDelGuion(video.titulo, video.comienzo ?? "") || linkCorto(video.url)}
                  miniaturaUrl={video.miniaturaUrl}
                  texto={video.comienzo}
                  distintivo={<BadgeDeVideo {...video} />}
                  pie={[video.referente, video.vistas === null ? null : `${num(video.vistas)} vistas`].filter(Boolean).join(" · ")}
                  {...(seEscoge(video) ? opcion(video) : { href: enEstaPagina(video.clave) })}
                />
              </li>
            ))}
          </RejillaDeCartas>
          <Paginas pagina={pagina} paginas={paginas} hrefDe={(n) => hrefDeColeccion(id, { pagina: String(n) })} />
        </>
      )}
      <ErrorDeAccion error={error} />
      <BarraDeEscogidas
        cuantas={escogidas.length}
        onSoltar={soltar}
        aviso={porPasar.length === escogidas.length ? null : porPasar.length === 0 ? "Sin texto en español no se pueden pasar." : `Se ${porPasar.length === 1 ? "pasa" : "pasan"} ${num(porPasar.length)}: a los demás les falta el texto en español.`}
      >
        <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" onClick={() => router.push(enEstaPagina(escogidas.at(-1)!.clave), { scroll: false })}>Leer</Button>
        <Button type="button" className="min-h-11 sm:min-h-9" disabled={pendiente || porPasar.length === 0 || !creador} onClick={() => pasar(porPasar, soltar)}>Pasar a guion</Button>
        <MenuDeMas nombre="los elegidos" acciones={[{ texto: "Quitar de la colección", alPulsar: () => !pendiente && sacar(escogidas, soltar), destructiva: true }]} />
      </BarraDeEscogidas>
      {abierto ? (
        <VideoDeLaColeccion
          key={abierto.clave}
          video={abierto}
          hrefAlCerrar={enEstaPagina()}
          pendiente={pendiente}
          error={error}
          alPasar={creador && sePuedePasar(abierto) ? (cerrar) => pasar([abierto], () => { quitar(abierto.clave); cerrar(); }) : undefined}
          alQuitar={(cerrar) => sacar([abierto], () => { quitar(abierto.clave); cerrar(); })}
        />
      ) : null}
      {ventana === "creador" ? <VentanaDeColeccion coleccion={coleccion} creadores={coleccion.creadores} onCerrar={cerrarVentana} /> : null}
      {ventana === "transcribir" ? <VentanaDeTranscribir coleccionId={id} cuantos={sinTranscribir} onCerrar={cerrarVentana} /> : null}
    </div>
  );
}

function VentanaDeTranscribir({ coleccionId, cuantos, onCerrar }: { coleccionId: string; cuantos: number; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  return (
    <VentanaDeFormulario
      titulo={`Transcribir ${num(cuantos)} videos`}
      descripcion="Cada video se cobra."
      boton="Transcribir"
      accion={accion}
      onEnviar={() => accion.correr(() => transcribirColeccionAccion(coleccionId), EN_COLA, onCerrar)}
      onCerrar={onCerrar}
    />
  );
}
