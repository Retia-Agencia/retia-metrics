"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { guardarCapacidadAccion } from "@/app/(app)/media/edicion/acciones";
import { fecha, num } from "@/lib/format";
import type { CapacidadVista, EdicionVista } from "@/lib/media/tipos-de-edicion";
import { DialogoDeMedia, ErrorDeAccion, Etiqueta, campoSelect, useAccionDeMedia } from "./dialogo-de-media";
import { Bloque, Vacio } from "./piezas-para-editar";

/** Cuánto edita cada quien (ticket 580): videos al día por editor y creador, y desde cuándo. */

/** De lunes a domingo; el número es el de `diaDeLaSemana` (0 es domingo). */
const DIAS = [
  { valor: 1, corto: "lun" },
  { valor: 2, corto: "mar" },
  { valor: 3, corto: "mié" },
  { valor: 4, corto: "jue" },
  { valor: 5, corto: "vie" },
  { valor: 6, corto: "sáb" },
  { valor: 0, corto: "dom" },
];

type Regla = Pick<NonNullable<CapacidadVista["hoy"]>, "videosPorDia" | "diasQueEdita">;

function textoDeRegla(regla: Regla, creador: string): string {
  if (regla.videosPorDia === 0) return `Ya no edita para ${creador}`;
  const dias = DIAS.filter((d) => regla.diasQueEdita.includes(d.valor)).map((d) => d.corto).join(", ");
  return `${num(regla.videosPorDia)} ${regla.videosPorDia === 1 ? "video" : "videos"} al día: ${dias}`;
}

export function CuantoEditaCadaQuien({
  capacidades,
  editores,
  creadores,
  creadorId,
  hoy,
}: Pick<EdicionVista, "capacidades" | "editores" | "creadores" | "creadorId"> & { hoy: string }) {
  const [abierta, setAbierta] = useState<CapacidadVista | "nueva" | null>(null);
  return (
    <Bloque titulo="Cuánto edita cada quien">
      {capacidades.length === 0 ? (
        <Vacio>Todavía no está anotado cuánto edita nadie. Sin eso, a los editores no les toca ningún video en el día: agrégalo.</Vacio>
      ) : (
        <ul className="divide-y">
          {capacidades.map((c) => (
            <li key={`${c.editorId}-${c.creadorId}`} className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0">
              <div className="min-w-0">
                <p className="text-sm font-medium break-words">{c.editor} para {c.creador}</p>
                <p className="text-sm">{c.hoy ? `${textoDeRegla(c.hoy, c.creador)} (desde el ${fecha(c.hoy.rigeDesde)})` : "Todavía no empieza"}</p>
                {c.cambios.map((cambio) => (
                  <p key={cambio.rigeDesde} className="text-xs text-muted-foreground">
                    Desde el {fecha(cambio.rigeDesde)}. {textoDeRegla(cambio, c.creador)}
                  </p>
                ))}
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
          creadorInicial={creadorId ?? ""}
          hoy={hoy}
          onCerrar={() => setAbierta(null)}
        />
      ) : null}
    </Bloque>
  );
}

function FormularioDeCapacidad({
  fila,
  editores,
  creadores,
  creadorInicial,
  hoy,
  onCerrar,
}: {
  fila: CapacidadVista | null;
  editores: EdicionVista["editores"];
  creadores: EdicionVista["creadores"];
  creadorInicial: string;
  hoy: string;
  onCerrar: () => void;
}) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const base = fila?.hoy ?? fila?.cambios[0];
  const [editorId, setEditorId] = useState(fila?.editorId ?? "");
  const [creadorId, setCreadorId] = useState(fila?.creadorId ?? creadorInicial);
  const [videos, setVideos] = useState(String(base?.videosPorDia ?? 1));
  const [dias, setDias] = useState<number[]>(base?.diasQueEdita ?? [1, 2, 3, 4, 5]);
  const [rigeDesde, setRigeDesde] = useState(hoy);

  return (
    <DialogoDeMedia
      titulo={fila ? `${fila.editor} para ${fila.creador}` : "Cuánto edita"}
      descripcion="El cambio rige desde la fecha que elijas. Lo anterior no se toca."
      onCerrar={onCerrar}
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          correr(() => guardarCapacidadAccion({ editorId, creadorId, videosPorDia: Number(videos), diasQueEdita: dias, rigeDesde }), "Guardado", onCerrar);
        }}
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
        <ErrorDeAccion error={error} />
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onCerrar}>Volver</Button>
          <Button type="submit" disabled={pendiente}>Guardar</Button>
        </DialogFooter>
      </form>
    </DialogoDeMedia>
  );
}
