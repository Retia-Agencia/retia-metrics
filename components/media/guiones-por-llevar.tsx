"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { agregarGuionAccion, llevarGuionesAccion } from "@/app/(app)/media/grabaciones/acciones";
import { num } from "@/lib/format";
import { ORIGENES_DE_GUION, type OrigenDeGuion } from "@/lib/media/origenes-de-guion";
import type { GuionLibre } from "@/lib/media/tipos-de-grabacion";
import { DialogoDeMedia, ErrorDeAccion, Etiqueta, campoSelect, campoTexto, useAccionDeMedia } from "./dialogo-de-media";
import { NOMBRE_DE_ORIGEN } from "./formularios-de-ficha";
import { Bloque, Vacio } from "./piezas-para-editar";

/** Sumar guiones a la grabación: de los libres del creador, o uno nuevo. */
export function GuionesPorLlevar({ grabacionId, creador, libres }: { grabacionId: string; creador: string; libres: GuionLibre[] }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());
  const [escribiendo, setEscribiendo] = useState(false);
  const elegidos = libres.filter((guion) => marcados.has(guion.id)).map((guion) => guion.id);
  const marcar = (ids: string[], marcado: boolean) => {
    const nuevos = new Set(marcados);
    for (const id of ids) {
      if (marcado) nuevos.add(id);
      else nuevos.delete(id);
    }
    setMarcados(nuevos);
  };
  return (
    <Bloque titulo="Sumar guiones" descripcion={`Los que ${creador} todavía no ha grabado. Primero, los que se quedaron sin grabar.`}>
      {libres.length === 0 ? (
        <Vacio>No hay guiones libres de {creador}. Escribe uno nuevo.</Vacio>
      ) : (
        <>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-primary" checked={elegidos.length === libres.length} onChange={(e) => marcar(libres.map((guion) => guion.id), e.target.checked)} />
            Elegir todos
          </label>
          <ul className="max-h-80 divide-y overflow-y-auto rounded-lg border">
            {libres.map((guion) => (
              <li key={guion.id}>
                <label className="flex items-center gap-2 px-3 py-2 text-sm">
                  <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={marcados.has(guion.id)} onChange={(e) => marcar([guion.id], e.target.checked)} />
                  <span className="min-w-0 flex-1 break-words">{guion.titulo}</span>
                  {guion.motivo ? <Badge variant="alerta" className="max-w-full"><span className="truncate" title={guion.motivo}>No se grabó: {guion.motivo}</span></Badge> : null}
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
      <ErrorDeAccion error={error} />
      <div className="flex flex-wrap gap-2">
        {libres.length > 0 ? (
          <Button
            type="button"
            disabled={pendiente || elegidos.length === 0}
            onClick={() => correr(() => llevarGuionesAccion(grabacionId, elegidos), "Guiones agregados", () => setMarcados(new Set()))}
          >
            {elegidos.length === 0 ? "Llevar guiones" : `Llevar ${num(elegidos.length)} ${elegidos.length === 1 ? "guion" : "guiones"}`}
          </Button>
        ) : null}
        <Button type="button" variant="outline" onClick={() => setEscribiendo(true)}>Escribir uno nuevo</Button>
      </div>
      {escribiendo ? <GuionNuevo grabacionId={grabacionId} onCerrar={() => setEscribiendo(false)} /> : null}
    </Bloque>
  );
}

function GuionNuevo({ grabacionId, onCerrar }: { grabacionId: string; onCerrar: () => void }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [f, setF] = useState<{ titulo: string; texto: string; origen: OrigenDeGuion | "" }>({ titulo: "", texto: "", origen: "" });
  return (
    <DialogoDeMedia titulo="Guion nuevo" onCerrar={onCerrar}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          const { origen } = f;
          if (origen !== "") correr(() => agregarGuionAccion(grabacionId, { ...f, origen }), "Guion agregado", onCerrar);
        }}
      >
        <Etiqueta texto="Título" ayuda="Al confirmar que se grabó, la pieza nace con este nombre.">
          <Input value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} maxLength={80} required autoFocus />
        </Etiqueta>
        <Etiqueta texto="Guion">
          <textarea className={`${campoTexto} min-h-48`} value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} maxLength={20_000} required />
        </Etiqueta>
        <Etiqueta texto="De dónde salió">
          <select className={campoSelect} value={f.origen} onChange={(e) => setF({ ...f, origen: e.target.value as OrigenDeGuion | "" })} required>
            <option value="">Elige…</option>
            {ORIGENES_DE_GUION.map((o) => <option key={o} value={o}>{NOMBRE_DE_ORIGEN[o]}</option>)}
          </select>
        </Etiqueta>
        <ErrorDeAccion error={error} />
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onCerrar}>Volver</Button>
          <Button type="submit" disabled={pendiente}>Agregar guion</Button>
        </DialogFooter>
      </form>
    </DialogoDeMedia>
  );
}
