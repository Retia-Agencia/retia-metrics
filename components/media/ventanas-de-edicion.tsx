"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { enviarAEditorAccion, entregarAccion, pedirCorreccionAccion } from "@/app/(app)/media/edicion/acciones";
import { num } from "@/lib/format";
import type { PiezaParaEditar } from "@/lib/media/tipos-de-edicion";
import { Etiqueta, campoTexto, useAccionDeMedia } from "./dialogo-de-media";
import { ListaConCrear, type OpcionDeLista } from "./lista-con-crear";
import { VentanaDeFormulario } from "./ventana-de-formulario";

/** Los formularios de los pasos de edición: los abren el panel de la pieza, Media › Edición y la pantalla del editor. */

/** Enviar a la cola de alguien o, si un video ya está en una (`editorActualId`), pasarlo a otra. */
export function EnviarAEditor({
  piezaIds,
  editorActualId,
  editores,
  titulo = editorActualId ? "Cambiar de editor" : "Enviar a un editor",
  aviso = "Video enviado",
  onCerrar,
}: { piezaIds: string[]; editorActualId?: string | null; editores: OpcionDeLista[]; titulo?: string; aviso?: string; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const otros = editores.filter(({ id }) => id !== editorActualId);
  const [editorId, setEditorId] = useState(otros.length === 1 ? otros[0].id : null);
  return (
    <VentanaDeFormulario
      titulo={titulo}
      descripcion={otros.length === 0 ? sinEditores(editorActualId ? "otro editor" : "editores") : undefined}
      boton="Enviar"
      lista={editorId !== null}
      accion={accion}
      onCerrar={onCerrar}
      onEnviar={() => {
        if (editorId) accion.correr(() => enviarAEditorAccion({ piezaIds, editorId, desdeEditorId: editorActualId }), aviso, onCerrar);
      }}
    >
      {otros.length > 0 ? <ListaConCrear etiqueta="Editor" valor={editorId} opciones={otros} onCambiar={setEditorId} /> : null}
    </VentanaDeFormulario>
  );
}

const sinEditores = (quien: string) => `No hay ${quien}. Los crea gerencia, con rol Editor.`;

/** Lo que `enviarAEditor` recibe de una vez. */
const MAXIMO_POR_ENVIO = 100;

/** Enviar varios de una vez: llegan todos marcados y se quita lo que no va. Entran a la cola en el orden de la lista. */
export function EnviarVarios({ videos, total, editores, onCerrar }: { videos: { id: string; nombre: string; creador: string }[]; total: number; editores: OpcionDeLista[]; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const ofrecidos = videos.slice(0, MAXIMO_POR_ENVIO);
  const [quitados, setQuitados] = useState<ReadonlySet<string>>(new Set());
  const [editorId, setEditorId] = useState(editores.length === 1 ? editores[0].id : null);
  const elegidos = ofrecidos.filter(({ id }) => !quitados.has(id)).map(({ id }) => id);
  const marcar = (id: string, marcado: boolean) => {
    const nuevos = new Set(quitados);
    if (marcado) nuevos.delete(id);
    else nuevos.add(id);
    setQuitados(nuevos);
  };
  return (
    <VentanaDeFormulario
      titulo="Enviar a un editor"
      descripcion={editores.length === 0 ? sinEditores("editores") : undefined}
      boton={elegidos.length > 0 ? `Enviar ${num(elegidos.length)}` : "Enviar"}
      lista={editorId !== null && elegidos.length > 0}
      accion={accion}
      onCerrar={onCerrar}
      onEnviar={() => {
        if (editorId) accion.correr(() => enviarAEditorAccion({ piezaIds: elegidos, editorId }), elegidos.length === 1 ? "Video enviado" : "Videos enviados", onCerrar);
      }}
    >
      {editores.length > 0 ? <ListaConCrear etiqueta="Editor" valor={editorId} opciones={editores} onCambiar={setEditorId} /> : null}
      <fieldset className="space-y-1">
        <legend className="text-xs font-medium text-muted-foreground">Videos</legend>
        <label className="flex min-h-11 items-center gap-3 text-sm font-medium sm:min-h-9">
          <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={elegidos.length === ofrecidos.length} onChange={(e) => setQuitados(new Set(e.target.checked ? [] : ofrecidos.map(({ id }) => id)))} />
          {total > ofrecidos.length ? `Los primeros ${num(ofrecidos.length)} de ${num(total)}` : "Todos"}
        </label>
        <ul className="max-h-64 divide-y overflow-y-auto border-y">
          {ofrecidos.map(({ id, nombre, creador }) => (
            <li key={id}>
              <label className="flex min-h-11 items-center gap-3 py-2 text-sm">
                <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={!quitados.has(id)} onChange={(e) => marcar(id, e.target.checked)} />
                <span className="min-w-0"><span className="block break-words">{nombre}</span><span className="block text-xs text-muted-foreground">{creador}</span></span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
    </VentanaDeFormulario>
  );
}

/** Pegar el link de Frame: lo usa el editor y, por él, media. Con `cambiarLink`, corrige el de algo que ya entregó. */
export function EntregarVideo({ pieza, cambiarLink = false, onCerrar, alEntregar = onCerrar }: { pieza: Pick<PiezaParaEditar, "id" | "editadoUrl">; cambiarLink?: boolean; onCerrar: () => void; alEntregar?: () => void }) {
  const accion = useAccionDeMedia();
  const [url, setUrl] = useState(pieza.editadoUrl ?? "");
  return (
    <VentanaDeFormulario
      titulo={cambiarLink ? "Cambiar el link" : "Entregar"}
      boton={cambiarLink ? "Guardar" : "Entregar"}
      accion={accion}
      onCerrar={onCerrar}
      onEnviar={() => accion.correr(() => entregarAccion(pieza.id, url.trim()), cambiarLink ? "Link guardado" : "Video entregado", alEntregar)}
    >
      <Etiqueta texto="Link del video en Frame">
        <Input type="url" placeholder="https://…" className="h-11 text-base sm:h-9 sm:text-sm" value={url} onChange={(e) => setUrl(e.target.value)} required autoFocus />
      </Etiqueta>
    </VentanaDeFormulario>
  );
}

export function PedirCorreccion({ piezaId, onCerrar }: { piezaId: string; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const [nota, setNota] = useState("");
  return (
    <VentanaDeFormulario titulo="Corregir" boton="Corregir" lista={nota.trim() !== ""} accion={accion} onCerrar={onCerrar} onEnviar={() => accion.correr(() => pedirCorreccionAccion(piezaId, nota), "Devuelto al editor", onCerrar)}>
      <Etiqueta texto="Qué cambiar">
        <textarea className={`${campoTexto} min-h-24`} value={nota} onChange={(e) => setNota(e.target.value)} maxLength={2000} required autoFocus />
      </Etiqueta>
    </VentanaDeFormulario>
  );
}
