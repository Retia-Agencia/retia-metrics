"use client";

import { useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { reintentarVideoAccion, revisarLinksAccion, transcribirLinksAccion } from "@/app/(app)/media/guiones/transcribir/acciones";
import { Enlace } from "@/components/enlace";
import { Button } from "@/components/ui/button";
import { num } from "@/lib/format";
import { hrefDeTranscribir, type PedidoDeTranscribir } from "@/lib/media/pestanas";
import type { Revision } from "@/lib/media/tandas-de-links";
import { campoTexto, Etiqueta, EnlaceExterno, useAccionDeMedia } from "./dialogo-de-media";
import { linkCorto } from "./estado-de-transcripcion";
import { VentanaDeFormulario } from "./ventana-de-formulario";

export function PegarLinks({ pedido }: { pedido: PedidoDeTranscribir }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <Button type="button" className="min-h-11 sm:min-h-8" onClick={() => setAbierta(true)}><Plus aria-hidden />Links</Button>
      {abierta ? <VentanaDeLinks pedido={pedido} onCerrar={() => setAbierta(false)} /> : null}
    </>
  );
}

/** Primero dice en qué va cada link; después transcribe solo los nuevos. */
function VentanaDeLinks({ pedido, onCerrar }: { pedido: PedidoDeTranscribir; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const { pendiente, correr } = accion;
  const [texto, setTexto] = useState("");
  const [revision, setRevision] = useState<Revision | null>(null);
  const nuevos = revision?.nuevos.length ?? 0;

  const revisar = () => correr(() => revisarLinksAccion(texto), null, (r) => setRevision(r.revision));
  const transcribir = () => correr(() => transcribirLinksAccion(texto), "En cola. Puedes cerrar esta pantalla.", onCerrar);

  return (
    <VentanaDeFormulario titulo="Links" boton={nuevos > 0 ? `Transcribir ${num(nuevos)}` : "Revisar"} accion={accion} onEnviar={nuevos > 0 ? transcribir : revisar} onCerrar={onCerrar}>
      <Etiqueta texto="Instagram o TikTok, uno o varios">
        <textarea
          className={`${campoTexto} min-h-32 text-base sm:text-sm`}
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setRevision(null);
          }}
          required
          autoFocus
        />
      </Etiqueta>
      <div aria-live="polite" className="space-y-3">
        {revision ? (
          <>
            <Grupo titulo="Nuevos" cuantos={revision.nuevos.length}>
              {revision.nuevos.map((link) => <Fila key={link.url} url={link.url} />)}
            </Grupo>
            <Grupo titulo="Ya transcritos" cuantos={revision.transcritos.length}>
              {revision.transcritos.map((link) => (
                <Fila key={link.id} url={link.url}>
                  <LeerElGuion pedido={pedido} onCerrar={onCerrar} id={link.id} />
                </Fila>
              ))}
            </Grupo>
            <Grupo titulo="En cola" cuantos={revision.enCola.length}>
              {revision.enCola.map((link) => <Fila key={link.id} url={link.url} />)}
            </Grupo>
            <Grupo titulo="Fallaron antes" cuantos={revision.fallaron.length}>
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
            <Grupo titulo="Ya grabados" cuantos={revision.grabados.length}>
              {revision.grabados.map((link) => <Fila key={link.url} url={link.url}>{link.guionId ? <LeerElGuion pedido={pedido} onCerrar={onCerrar} id={link.guionId} /> : null}</Fila>)}
            </Grupo>
            <Grupo titulo="No se pueden leer" cuantos={revision.rechazados.length}>
              {revision.rechazados.map((link) => (
                <li key={link.texto} className="py-2 text-sm">
                  <span className="block break-all">{link.texto}</span>
                  <span className="block text-muted-foreground">{link.razon}</span>
                </li>
              ))}
            </Grupo>
          </>
        ) : null}
      </div>
    </VentanaDeFormulario>
  );
}

function LeerElGuion({ pedido, id, onCerrar }: { pedido: PedidoDeTranscribir; id: string; onCerrar: () => void }) {
  return (
    <Button
      size="sm"
      variant="outline"
      className="min-h-11 sm:min-h-7"
      nativeButton={false}
      render={<Enlace precarga="nunca" scroll={false} href={hrefDeTranscribir({ ...pedido, guion: id })} onNavigate={onCerrar} />}
    >
      Leer el guion
    </Button>
  );
}

function Grupo({ titulo, cuantos, children }: { titulo: string; cuantos: number; children: ReactNode }) {
  if (cuantos === 0) return null;
  return (
    <section>
      <h3 className="text-sm font-medium">{titulo} <span className="cifra">{num(cuantos)}</span></h3>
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
