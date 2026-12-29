"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { anularPiezaAccion, editarPiezaAccion, guardarGuionAccion, marcarPublicadaAccion } from "@/app/(app)/media/acciones";
import { ORIGENES_DE_GUION, type OrigenDeGuion } from "@/lib/media/origenes-de-guion";
import type { RedDeContenido } from "@/lib/media/redes";
import type { OpcionesDeMedia, PiezaVista } from "@/lib/media/tipos-de-vista";
import { CamposDePieza } from "./campos-de-pieza";
import { ErrorDeAccion, Etiqueta, campoSelect, campoTexto, useAccionDeMedia } from "./dialogo-de-media";
import { PATRON_DE_MINUTOS, aMinutos, aSegundos } from "./minutos";

/** Los formularios que la ficha de una pieza abre dentro del mismo panel, uno a la vez. */

export type CampoAEnfocar = "nombre" | "crudo" | "copy";

export const NOMBRE_DE_ORIGEN: Record<OrigenDeGuion, string> = {
  cockpit: "Cockpit",
  instagram: "Instagram",
  idea_del_creador: "Idea del creador",
};

function Formulario({
  boton,
  destructivo = false,
  pendiente,
  error,
  onEnviar,
  onVolver,
  children,
}: {
  boton: string;
  destructivo?: boolean;
  pendiente: boolean;
  error: string | null;
  onEnviar: () => void;
  onVolver: () => void;
  children: ReactNode;
}) {
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        onEnviar();
      }}
    >
      {children}
      <ErrorDeAccion error={error} />
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onVolver}>Volver</Button>
        <Button type="submit" variant={destructivo ? "destructive" : "default"} disabled={pendiente}>{boton}</Button>
      </DialogFooter>
    </form>
  );
}

/** «Ya publiqué» y, en una pieza ya publicada, agregar o cambiar el link del video en cada red. */
export function PublicarPieza({ pieza, onVolver }: { pieza: PiezaVista; onVolver: () => void }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [links, setLinks] = useState(() => pieza.redes.map(({ red, publicadaUrl }) => ({ red, url: publicadaUrl ?? "" })));
  const publicada = pieza.estado === "publicado";
  return (
    <Formulario
      boton={publicada ? "Guardar links" : "Marcar como publicada"}
      pendiente={pendiente}
      error={error}
      onVolver={onVolver}
      onEnviar={() => correr(() => marcarPublicadaAccion(pieza.id, { links }), publicada ? "Links guardados" : "Marcada como publicada", onVolver)}
    >
      <LinksDelVideo links={links} onCambiar={setLinks} />
    </Formulario>
  );
}

export type LinkEscrito = { red: RedDeContenido; url: string };

/** El link del video publicado en cada red. El que falte se deja vacío y se agrega después. */
export function LinksDelVideo({ links, onCambiar }: { links: LinkEscrito[]; onCambiar: (links: LinkEscrito[]) => void }) {
  return links.map(({ red, url }, i) => (
    <Etiqueta key={red} texto={`Link del video en ${red} (opcional)`}>
      <Input type="url" placeholder="https://…" value={url} onChange={(e) => onCambiar(links.map((link) => (link.red === red ? { red, url: e.target.value } : link)))} autoFocus={i === 0} />
    </Etiqueta>
  ));
}

export function GuionDePieza({ pieza, onVolver }: { pieza: PiezaVista; onVolver: () => void }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [texto, setTexto] = useState(pieza.guion?.texto ?? "");
  const [origen, setOrigen] = useState<OrigenDeGuion | "">(pieza.guion?.origen ?? "");
  return (
    <Formulario
      boton="Guardar guion"
      pendiente={pendiente}
      error={error}
      onVolver={onVolver}
      onEnviar={() => {
        if (origen !== "") correr(() => guardarGuionAccion(pieza.id, { texto, origen }), "Guion guardado", onVolver);
      }}
    >
      {pieza.guion?.compartido ? (
        <p className="rounded-lg bg-tono-alerta-suave p-3 text-sm text-tono-alerta">Este guion lo comparten varias piezas. Lo que cambies aquí cambia en todas.</p>
      ) : null}
      <Etiqueta texto="Guion">
        <textarea className={`${campoTexto} min-h-60`} value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={20_000} required autoFocus />
      </Etiqueta>
      <Etiqueta texto="De dónde salió">
        <select className={campoSelect} value={origen} onChange={(e) => setOrigen(e.target.value as OrigenDeGuion | "")} required>
          <option value="">Elige…</option>
          {ORIGENES_DE_GUION.map((o) => <option key={o} value={o}>{NOMBRE_DE_ORIGEN[o]}</option>)}
        </select>
      </Etiqueta>
    </Formulario>
  );
}

export function EditarPieza({ pieza, opciones, enfocar, onVolver }: { pieza: PiezaVista; opciones: OpcionesDeMedia; enfocar: CampoAEnfocar; onVolver: () => void }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [fechaAlAbrir] = useState(pieza.fecha ?? "");
  const [f, setF] = useState({
    nombre: pieza.nombre,
    tipoId: pieza.tipoId,
    redes: pieza.redes.map(({ red }) => red),
    fecha: pieza.fecha ?? "",
    cta: pieza.cta ?? "",
    copy: pieza.copy ?? "",
    crudoUrl: pieza.crudo?.url ?? "",
    desde: enMinutos(pieza.crudo?.desdeSeg),
    hasta: enMinutos(pieza.crudo?.hastaSeg),
  });
  // El catálogo solo trae los tipos activos: el de esta pieza sigue siendo una opción aunque ya no lo esté.
  const tipos = opciones.tipos.some((t) => t.id === pieza.tipoId) ? opciones.tipos : [{ id: pieza.tipoId, nombre: pieza.tipo }, ...opciones.tipos];
  const conCrudo = f.crudoUrl.trim() !== "";
  return (
    <Formulario
      boton="Guardar cambios"
      pendiente={pendiente}
      error={error}
      onVolver={onVolver}
      onEnviar={() =>
        correr(
          () => editarPiezaAccion(pieza.id, {
            nombre: f.nombre,
            tipoId: f.tipoId,
            redes: f.redes,
            cta: f.cta || null,
            copy: f.copy || null,
            fechaPublicacion: f.fecha === fechaAlAbrir ? undefined : f.fecha || null,
            crudoUrl: f.crudoUrl.trim() || null,
            crudoDesdeSeg: conCrudo ? aSegundos(f.desde) : null,
            crudoHastaSeg: conCrudo ? aSegundos(f.hasta) : null,
          }),
          "Cambios guardados",
          onVolver,
        )
      }
    >
      <CamposDePieza datos={f} onCambiar={(cambios) => setF({ ...f, ...cambios })} tipos={tipos} enfocarNombre={enfocar === "nombre"} />
      <Etiqueta texto="Carpeta del crudo (opcional)">
        <Input type="url" placeholder="https://…" value={f.crudoUrl} onChange={(e) => setF({ ...f, crudoUrl: e.target.value })} autoFocus={enfocar === "crudo"} />
      </Etiqueta>
      {conCrudo ? (
        <div className="grid grid-cols-2 gap-3">
          <CampoDeMinutos texto="Desde el minuto (opcional)" valor={f.desde} onCambiar={(desde) => setF({ ...f, desde })} />
          <CampoDeMinutos texto="Hasta el minuto (opcional)" valor={f.hasta} onCambiar={(hasta) => setF({ ...f, hasta })} />
        </div>
      ) : null}
      <Etiqueta texto="Copy (opcional)" ayuda="El texto que acompaña la publicación.">
        <textarea className={`${campoTexto} min-h-32`} value={f.copy} onChange={(e) => setF({ ...f, copy: e.target.value })} maxLength={5000} autoFocus={enfocar === "copy"} />
      </Etiqueta>
    </Formulario>
  );
}

function enMinutos(segundos: number | null | undefined): string {
  return segundos === null || segundos === undefined ? "" : aMinutos(segundos);
}

export function CampoDeMinutos({ texto, valor, onCambiar }: { texto: string; valor: string; onCambiar: (valor: string) => void }) {
  return (
    <Etiqueta texto={texto}>
      <Input
        value={valor}
        onChange={(e) => onCambiar(e.target.value)}
        pattern={PATRON_DE_MINUTOS}
        title="Escríbelo como minutos:segundos, por ejemplo 12:05, o con la hora, 1:02:05."
        placeholder="12:05"
        className="cifra"
      />
    </Etiqueta>
  );
}

export function AnularPieza({ pieza, onVolver, onAnulada }: { pieza: PiezaVista; onVolver: () => void; onAnulada: () => void }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [motivo, setMotivo] = useState("");
  return (
    <Formulario
      boton="Anular pieza"
      destructivo
      pendiente={pendiente}
      error={error}
      onVolver={onVolver}
      onEnviar={() => correr(() => anularPiezaAccion(pieza.id, motivo.trim()), "Pieza anulada", onAnulada)}
    >
      <Etiqueta texto="¿Por qué se anula? Solo para una pieza creada por error.">
        <textarea className={`${campoTexto} min-h-20`} value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} required autoFocus />
      </Etiqueta>
    </Formulario>
  );
}
