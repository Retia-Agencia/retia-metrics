"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { guardarCapacidadAccion } from "@/app/(app)/media/edicion/acciones";
import { DIAS } from "@/lib/media/semana";
import type { AjustesVista } from "@/lib/media/cargar-ajustes";
import type { CapacidadVista } from "@/lib/media/tipos-de-edicion";
import { Etiqueta, campoSelect, useAccionDeMedia } from "./dialogo-de-media";
import { Bloque, Vacio } from "./piezas-para-editar";
import { ReglaDeCapacidad } from "./regla-de-capacidad";
import { VentanaDeFormulario } from "./ventana-de-formulario";

/** Cuánto edita cada quien (ticket 580): videos al día por editor y creador, y desde cuándo. */

export function CuantoEditaCadaQuien({
  capacidades,
  editores,
  creadores,
  hoy,
}: Pick<AjustesVista, "capacidades" | "editores"> & { creadores: AjustesVista["activos"]; hoy: string }) {
  const [abierta, setAbierta] = useState<CapacidadVista | "nueva" | null>(null);
  return (
    <div id="editores" className="scroll-mt-20">
    <Bloque titulo="Cuánto edita cada quien">
      {editores.length === 0 ? (
        <p className="rounded-lg bg-tono-alerta-suave p-3 text-sm text-tono-alerta">Todavía no hay editores. Los crea gerencia, con rol Editor.</p>
      ) : null}
      {capacidades.length === 0 ? (
        <Vacio>Anota cuántos videos edita cada quien al día. Sin eso no se sabe para cuándo grabar.</Vacio>
      ) : (
        <ul className="divide-y">
          {capacidades.map((c) => (
            <li key={`${c.editorId}-${c.creadorId}`} className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0">
              <div className="min-w-0">
                <p className="text-sm font-medium break-words">{c.editor} para {c.creador}</p>
                <ReglaDeCapacidad capacidad={c} />
              </div>
              <Button type="button" size="sm" variant="outline" aria-label={`Editar lo que ${c.editor} edita para ${c.creador}`} onClick={() => setAbierta(c)}>
                Editar
              </Button>
            </li>
          ))}
        </ul>
      )}
      {editores.length > 0 && creadores.length > 0 ? (
        <Button type="button" variant="outline" onClick={() => setAbierta("nueva")}>Agregar</Button>
      ) : null}
      {abierta ? (
        <FormularioDeCapacidad
          fila={abierta === "nueva" ? null : abierta}
          editores={editores}
          creadores={creadores}
          hoy={hoy}
          onCerrar={() => setAbierta(null)}
        />
      ) : null}
    </Bloque>
    </div>
  );
}

function FormularioDeCapacidad({
  fila,
  editores,
  creadores,
  hoy,
  onCerrar,
}: {
  fila: CapacidadVista | null;
  editores: AjustesVista["editores"];
  creadores: AjustesVista["activos"];
  hoy: string;
  onCerrar: () => void;
}) {
  const accion = useAccionDeMedia();
  const base = fila?.hoy ?? fila?.cambios[0];
  const [editorId, setEditorId] = useState(fila?.editorId ?? "");
  const [creadorId, setCreadorId] = useState(fila?.creadorId ?? "");
  const [videos, setVideos] = useState(String(base?.videosPorDia ?? 1));
  const [dias, setDias] = useState<number[]>(base?.diasQueEdita ?? [1, 2, 3, 4, 5]);
  const [rigeDesde, setRigeDesde] = useState(hoy);

  return (
    <VentanaDeFormulario
      titulo={fila ? `${fila.editor} para ${fila.creador}` : "Cuánto edita"}
      boton="Guardar"
      accion={accion}
      onEnviar={() => accion.correr(() => guardarCapacidadAccion({ editorId, creadorId, videosPorDia: Number(videos), diasQueEdita: dias, rigeDesde }), "Guardado", onCerrar)}
      onCerrar={onCerrar}
    >
      {fila ? null : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Etiqueta texto="Editor">
            <select className={campoSelect} value={editorId} onChange={(e) => setEditorId(e.target.value)} required autoFocus>
              <option value="">Elige…</option>
              {editores.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
            </select>
          </Etiqueta>
          <Etiqueta texto="Creador">
            <select className={campoSelect} value={creadorId} onChange={(e) => setCreadorId(e.target.value)} required>
              <option value="">Elige…</option>
              {creadores.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </Etiqueta>
        </div>
      )}
      <Etiqueta texto="Videos al día" ayuda="Con 0 deja de editar para este creador.">
        <Input type="number" inputMode="numeric" min={0} step={1} value={videos} onChange={(e) => setVideos(e.target.value)} required className="cifra" />
      </Etiqueta>
      <fieldset className="space-y-1">
        <legend className="text-xs font-medium text-muted-foreground">Días que edita</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {DIAS.map((d) => (
            <label key={d.valor} className="flex items-center gap-1.5 text-sm">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={dias.includes(d.valor)}
                onChange={(e) => setDias(e.target.checked ? [...dias, d.valor] : dias.filter((v) => v !== d.valor))}
              />
              {d.corto}
            </label>
          ))}
        </div>
      </fieldset>
      <Etiqueta texto="Rige desde">
        <Input type="date" min={hoy} value={rigeDesde} onChange={(e) => setRigeDesde(e.target.value)} required />
      </Etiqueta>
    </VentanaDeFormulario>
  );
}
