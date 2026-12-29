"use client";

import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { aprobarAccion, enviarAEditorAccion, intercambiarEnColaAccion, pedirCorreccionAccion } from "@/app/(app)/media/edicion/acciones";
import { fecha, num } from "@/lib/format";
import { anclaPorAprobar } from "@/lib/media/pestanas";
import type { EdicionVista, PiezaEnEdicion } from "@/lib/media/tipos-de-edicion";
import { DialogoDeMedia, EnlaceExterno, ErrorDeAccion, Etiqueta, campoTexto, campoSelect, useAccionDeMedia } from "./dialogo-de-media";
import { Bloque, FormularioDeEntrega, Vacio } from "./piezas-para-editar";

/** Media › Edición (ticket 580): por aprobar, por enviar y la cola de cada editor. */

type Editor = EdicionVista["editores"][number];
type PorRevisar = EdicionVista["porAprobar"][number];

export function PorAprobar({ piezas }: { piezas: PorRevisar[] }) {
  return (
    <Bloque titulo="Por aprobar">
      {piezas.length === 0 ? (
        <Vacio>Nada por aprobar. Cuando un editor entregue un video, lo revisas aquí.</Vacio>
      ) : (
        <ul className="divide-y">
          {piezas.map((p) => <FilaPorAprobar key={p.id} pieza={p} />)}
        </ul>
      )}
    </Bloque>
  );
}

function FilaPorAprobar({ pieza }: { pieza: PorRevisar }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [corrigiendo, setCorrigiendo] = useState(false);
  return (
    <li id={anclaPorAprobar(pieza.id)} className="scroll-mt-20 space-y-2 py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <DatosDePieza pieza={pieza} extra={`Edita ${pieza.editor}`} />
          {pieza.editadoUrl ? <EnlaceExterno href={pieza.editadoUrl}>Ver el video</EnlaceExterno> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={pendiente} aria-label={`Aprobar: ${pieza.nombre}`} onClick={() => correr(() => aprobarAccion(pieza.id), "Video aprobado")}>
            Aprobar
          </Button>
          <Button type="button" variant="outline" aria-label={`Pedir corrección: ${pieza.nombre}`} onClick={() => setCorrigiendo(true)}>
            Pedir corrección
          </Button>
        </div>
      </div>
      <ErrorDeAccion error={error} />
      {corrigiendo ? <PedirCorreccion pieza={pieza} onCerrar={() => setCorrigiendo(false)} /> : null}
    </li>
  );
}

function PedirCorreccion({ pieza, onCerrar }: { pieza: PorRevisar; onCerrar: () => void }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [nota, setNota] = useState("");
  return (
    <DialogoDeMedia titulo="¿Pedir corrección?" descripcion={`«${pieza.nombre}» vuelve a la cola de ${pieza.editor}.`} onCerrar={onCerrar}>
      <Etiqueta texto="Qué hay que corregir (opcional)" ayuda="Le llega al editor. Los comentarios sobre el video van en Frame.">
        <textarea className={`${campoTexto} min-h-24`} value={nota} onChange={(e) => setNota(e.target.value)} maxLength={2000} />
      </Etiqueta>
      <ErrorDeAccion error={error} />
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onCerrar}>Volver</Button>
        <Button type="button" disabled={pendiente} onClick={() => correr(() => pedirCorreccionAccion(pieza.id, nota), "Devuelto al editor", onCerrar)}>
          Pedir corrección
        </Button>
      </DialogFooter>
    </DialogoDeMedia>
  );
}

export function PorEnviar({ piezas, editores }: { piezas: PiezaEnEdicion[]; editores: Editor[] }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(new Set());
  const [editorId, setEditorId] = useState("");
  // En el orden de la lista, que es el de la cola; lo que ya salió de ella deja de contar.
  const elegidas = piezas.filter((p) => marcadas.has(p.id)).map((p) => p.id);
  const todas = piezas.length > 0 && elegidas.length === piezas.length;
  const marcar = (id: string, marcada: boolean) => {
    const nuevas = new Set(marcadas);
    if (marcada) nuevas.add(id);
    else nuevas.delete(id);
    setMarcadas(nuevas);
  };

  return (
    <Bloque titulo="Por enviar">
      {piezas.length === 0 ? (
        <Vacio>Nada por enviar. Las piezas llegan aquí cuando tienen su crudo.</Vacio>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            correr(
              () => enviarAEditorAccion({ piezaIds: elegidas, editorId }),
              elegidas.length === 1 ? "Video enviado" : "Videos enviados",
              () => setMarcadas(new Set()),
            );
          }}
        >
          <label className="flex items-center gap-3 text-sm font-medium">
            <input type="checkbox" className="size-4 accent-primary" checked={todas} onChange={(e) => setMarcadas(new Set(e.target.checked ? piezas.map((p) => p.id) : []))} />
            Seleccionar todas
          </label>
          <ul className="divide-y border-y">
            {piezas.map((p) => (
              <li key={p.id}>
                <label className="flex items-start gap-3 py-3">
                  <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-primary" checked={marcadas.has(p.id)} onChange={(e) => marcar(p.id, e.target.checked)} />
                  <DatosDePieza pieza={p} />
                </label>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1 basis-48 sm:max-w-64">
              <SelectorDeEditor texto="Enviar a" editores={editores} valor={editorId} onCambiar={setEditorId} />
            </div>
            <Button type="submit" disabled={pendiente || elegidas.length === 0 || editores.length === 0}>
              {elegidas.length === 0 ? "Enviar" : `Enviar ${num(elegidas.length)}`}
            </Button>
          </div>
          <ErrorDeAccion error={error} />
        </form>
      )}
    </Bloque>
  );
}

export function Colas({ colas, editores }: { colas: EdicionVista["colas"]; editores: Editor[] }) {
  return (
    <Bloque titulo="Las colas" descripcion="Cada editor hace sus videos de arriba hacia abajo.">
      {colas.length === 0 ? (
        <Vacio>Ningún editor tiene videos en cola. Envíalos desde «Por enviar».</Vacio>
      ) : (
        <div className="space-y-5">
          {colas.map((cola) => (
            <section key={cola.editorId} className="space-y-2">
              <h3 className="text-sm font-medium">{cola.editor}</h3>
              <ol className="divide-y border-t">
                {cola.piezas.map((p, i) => (
                  <FilaDeCola
                    key={p.id}
                    pieza={p}
                    anterior={cola.piezas[i - 1]?.id}
                    siguiente={cola.piezas[i + 1]?.id}
                    otros={editores.filter((e) => e.id !== cola.editorId)}
                  />
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}
    </Bloque>
  );
}

function FilaDeCola({ pieza, anterior, siguiente, otros }: { pieza: PiezaEnEdicion; anterior?: string; siguiente?: string; otros: Editor[] }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [abierto, setAbierto] = useState<"cambiar" | "entregar" | null>(null);
  const alternar = (cual: "cambiar" | "entregar") => setAbierto(abierto === cual ? null : cual);
  const mover = (conId: string) => correr(() => intercambiarEnColaAccion(pieza.id, conId), "Orden guardado");

  return (
    <li className="space-y-3 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <DatosDePieza pieza={pieza} />
        <div className="flex flex-wrap items-center gap-1">
          <BotonDeOrden nombre={`Subir: ${pieza.nombre}`} disabled={pendiente || !anterior} onClick={() => anterior && mover(anterior)}>
            <ArrowUp aria-hidden />
          </BotonDeOrden>
          <BotonDeOrden nombre={`Bajar: ${pieza.nombre}`} disabled={pendiente || !siguiente} onClick={() => siguiente && mover(siguiente)}>
            <ArrowDown aria-hidden />
          </BotonDeOrden>
          {otros.length > 0 ? (
            <Button type="button" size="sm" variant="ghost" aria-label={`Cambiar de editor: ${pieza.nombre}`} aria-expanded={abierto === "cambiar"} onClick={() => alternar("cambiar")}>Cambiar de editor</Button>
          ) : null}
          <Button type="button" size="sm" variant="ghost" aria-label={`Entregar en su nombre: ${pieza.nombre}`} aria-expanded={abierto === "entregar"} onClick={() => alternar("entregar")}>Entregar en su nombre</Button>
        </div>
      </div>
      <ErrorDeAccion error={error} />
      {abierto === "cambiar" ? <CambiarDeEditor piezaId={pieza.id} editores={otros} onHecho={() => setAbierto(null)} /> : null}
      {abierto === "entregar" ? <FormularioDeEntrega pieza={pieza} autoFocus alEntregar={() => setAbierto(null)} /> : null}
    </li>
  );
}

/** Sigue enfocable al deshabilitarse: con teclado no se pierde el puesto al llegar al borde. */
function BotonDeOrden({ nombre, disabled, onClick, children }: { nombre: string; disabled: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <Button type="button" size="icon-sm" variant="outline" aria-label={nombre} disabled={disabled} focusableWhenDisabled className="aria-disabled:opacity-50" onClick={onClick}>
      {children}
    </Button>
  );
}

function CambiarDeEditor({ piezaId, editores, onHecho }: { piezaId: string; editores: Editor[]; onHecho: () => void }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [editorId, setEditorId] = useState("");
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        correr(() => enviarAEditorAccion({ piezaIds: [piezaId], editorId }), "Cambió de editor", onHecho);
      }}
    >
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1 basis-48 sm:max-w-64">
          <SelectorDeEditor texto="Pasar a" editores={editores} valor={editorId} onCambiar={setEditorId} autoFocus />
        </div>
        <Button type="submit" disabled={pendiente}>Cambiar</Button>
      </div>
      <ErrorDeAccion error={error} />
    </form>
  );
}

function SelectorDeEditor({ texto, editores, valor, onCambiar, autoFocus }: { texto: string; editores: Editor[]; valor: string; onCambiar: (id: string) => void; autoFocus?: boolean }) {
  return (
    <Etiqueta texto={texto}>
      <select className={campoSelect} value={valor} onChange={(e) => onCambiar(e.target.value)} required autoFocus={autoFocus}>
        <option value="">Elige editor…</option>
        {editores.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
      </select>
    </Etiqueta>
  );
}

/** Solo `span`: también va dentro del `label` de una casilla. */
function DatosDePieza({ pieza, extra }: { pieza: PiezaEnEdicion; extra?: string }) {
  return (
    <span className="block min-w-0">
      <span className="block text-sm font-medium break-words">{pieza.nombre}</span>
      <span className="block text-xs text-muted-foreground">
        {[pieza.creador, pieza.tipo, pieza.fecha ? `Publicación: ${fecha(pieza.fecha)}` : "Sin fecha de publicación", extra].filter(Boolean).join(" · ")}
      </span>
    </span>
  );
}
