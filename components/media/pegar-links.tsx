"use client";

import { useState, type ReactNode } from "react";
import { reintentarVideoAccion, revisarLinksAccion, transcribirLinksAccion } from "@/app/(app)/media/guiones/transcribir/acciones";
import { Enlace } from "@/components/enlace";
import { Button } from "@/components/ui/button";
import { num } from "@/lib/format";
import { hrefDeTranscribir, type PedidoDeTranscribir } from "@/lib/media/pestanas";
import type { Revision } from "@/lib/media/tandas-de-links";
import { campoTexto, ErrorDeAccion, Etiqueta, EnlaceExterno, useAccionDeMedia } from "./dialogo-de-media";
import { linkCorto } from "./estado-de-transcripcion";
import { Bloque } from "./piezas-para-editar";

/** Pegar links, ver en qué va cada uno y transcribir solo los nuevos. */
export function PegarLinks({ pedido }: { pedido: PedidoDeTranscribir }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [texto, setTexto] = useState("");
  const [revision, setRevision] = useState<Revision | null>(null);

  const revisar = () => correr(() => revisarLinksAccion(texto), null, (r) => setRevision(r.revision));
  const limpiar = () => {
    setTexto("");
    setRevision(null);
  };

  return (
    <Bloque titulo="Transcribir links">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          revisar();
        }}
      >
        <Etiqueta texto="Links de Instagram o TikTok" ayuda="Uno o varios. Puedes pegar un mensaje completo: se leen solo los links.">
          <textarea
            className={`${campoTexto} min-h-24`}
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value);
              setRevision(null);
            }}
            required
          />
        </Etiqueta>
        {revision ? null : <Button type="submit" className="min-h-11 sm:min-h-8" disabled={pendiente}>{pendiente ? "Revisando…" : "Revisar"}</Button>}
      </form>
      <div aria-live="polite">
        {revision ? (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {revision.nuevos.length > 0 ? (
                <Button type="button" className="min-h-11 sm:min-h-8" disabled={pendiente} onClick={() => correr(() => transcribirLinksAccion(texto), "En cola. Puedes cerrar esta pantalla.", limpiar)}>
                  Transcribir {num(revision.nuevos.length)}
                </Button>
              ) : null}
              <Button type="button" variant="outline" className="min-h-11 sm:min-h-8" disabled={pendiente} onClick={limpiar}>Limpiar</Button>
            </div>
            <Grupo titulo="Nuevos" ayuda="Son los únicos que se transcriben." cuantos={revision.nuevos.length}>
              {revision.nuevos.map((link) => <Fila key={link.url} url={link.url} />)}
            </Grupo>
            <Grupo titulo="Ya transcritos" cuantos={revision.transcritos.length}>
              {revision.transcritos.map((link) => (
                <Fila key={link.id} url={link.url}>
                  <LeerElGuion pedido={pedido} id={link.id} />
                </Fila>
              ))}
            </Grupo>
            <Grupo titulo="En cola" ayuda="Ya se están transcribiendo." cuantos={revision.enCola.length}>
              {revision.enCola.map((link) => <Fila key={link.id} url={link.url} />)}
            </Grupo>
            <Grupo titulo="Fallaron antes" ayuda="Pegarlos otra vez no los arregla: reinténtalos." cuantos={revision.fallaron.length}>
              {revision.fallaron.map((link) => (
                <Fila key={link.id} url={link.url}>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-11 sm:min-h-7"
                    disabled={pendiente}
                    aria-label={`Reintentar ${linkCorto(link.url)}`}
                    onClick={() => correr(() => reintentarVideoAccion(link.id), "De nuevo en cola", revisar)}
                  >
                    Reintentar
                  </Button>
                </Fila>
              ))}
            </Grupo>
            <Grupo titulo="Ya grabados" ayuda="El equipo ya grabó estos videos." cuantos={revision.grabados.length}>
              {revision.grabados.map((link) => <Fila key={link.url} url={link.url}>{link.guionId ? <LeerElGuion pedido={pedido} id={link.guionId} /> : null}</Fila>)}
            </Grupo>
            <Grupo titulo="No se pueden leer" cuantos={revision.rechazados.length}>
              {revision.rechazados.map((link) => (
                <li key={link.texto} className="py-2 text-sm">
                  <span className="block break-all">{link.texto}</span>
                  <span className="block text-muted-foreground">{link.razon}</span>
                </li>
              ))}
            </Grupo>
          </div>
        ) : null}
      </div>
      <ErrorDeAccion error={error} />
    </Bloque>
  );
}

function LeerElGuion({ pedido, id }: { pedido: PedidoDeTranscribir; id: string }) {
  return (
    <Button
      size="sm"
      variant="outline"
      className="min-h-11 sm:min-h-7"
      nativeButton={false}
      render={<Enlace precarga="nunca" scroll={false} href={hrefDeTranscribir({ ...pedido, guion: id })} />}
    >
      Leer el guion
    </Button>
  );
}

function Grupo({ titulo, ayuda, cuantos, children }: { titulo: string; ayuda?: string; cuantos: number; children: ReactNode }) {
  if (cuantos === 0) return null;
  return (
    <section>
      <h3 className="text-sm font-medium">{titulo} <span className="cifra">{num(cuantos)}</span></h3>
      {ayuda ? <p className="text-xs text-muted-foreground">{ayuda}</p> : null}
      <ul className="max-h-64 divide-y overflow-y-auto">{children}</ul>
    </section>
  );
}

function Fila({ url, children }: { url: string; children?: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <span className="min-w-0 break-all"><EnlaceExterno href={url}>{linkCorto(url)}</EnlaceExterno></span>
      {children}
    </li>
  );
}
