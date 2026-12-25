"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { agendarGrabacionAccion, anularGrabacionAccion, cambiarGrabacionAccion } from "@/app/(app)/media/grabaciones/acciones";
import type { GrabacionesVista, GrabacionVista } from "@/lib/media/tipos-de-grabacion";
import { DialogoDeMedia, ErrorDeAccion, Etiqueta, campoSelect, campoTexto, useAccionDeMedia } from "./dialogo-de-media";

/** Agendar una grabación, cambiarle el día o quién graba, y anularla. */

type Opcion = { id: string; nombre: string };

function CamposDeGrabacion({
  fecha,
  audiovisualId,
  audiovisuales,
  onCambiar,
}: {
  fecha: string;
  audiovisualId: string;
  audiovisuales: Opcion[];
  onCambiar: (cambios: { fecha?: string; audiovisualId?: string }) => void;
}) {
  return (
    <>
      <Etiqueta texto="Día de la grabación">
        <Input type="date" value={fecha} onChange={(e) => onCambiar({ fecha: e.target.value })} required />
      </Etiqueta>
      <Etiqueta texto="Quién graba (opcional)" ayuda="Verá la grabación en su pantalla y pegará ahí la carpeta. Si no eliges a nadie, la pegas tú.">
        <select className={campoSelect} value={audiovisualId} onChange={(e) => onCambiar({ audiovisualId: e.target.value })}>
          <option value="">Sin asignar</option>
          {audiovisuales.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
        </select>
      </Etiqueta>
    </>
  );
}

export function AgendarGrabacion({ creadores, audiovisuales, creadorId }: Pick<GrabacionesVista, "creadores" | "audiovisuales" | "creadorId">) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <Button type="button" onClick={() => setAbierto(true)}>Agendar grabación</Button>
      {abierto ? <DialogoDeAgendar creadores={creadores} audiovisuales={audiovisuales} creadorId={creadorId} onCerrar={() => setAbierto(false)} /> : null}
    </>
  );
}

function DialogoDeAgendar({ creadores, audiovisuales, creadorId, onCerrar }: Pick<GrabacionesVista, "creadores" | "audiovisuales" | "creadorId"> & { onCerrar: () => void }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const router = useRouter();
  const [f, setF] = useState({ creadorId: creadorId ?? "", fecha: "", audiovisualId: audiovisuales.length === 1 ? audiovisuales[0].id : "" });
  return (
    <DialogoDeMedia titulo="Agendar grabación" descripcion="Al guardarla eliges los guiones que se llevan." onCerrar={onCerrar}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          correr(
            () => agendarGrabacionAccion({ ...f, audiovisualId: f.audiovisualId || null }),
            "Grabación agendada",
            ({ id }) => router.push(`/media/grabaciones/${id}`),
          );
        }}
      >
        <Etiqueta texto="Creador">
          <select className={campoSelect} value={f.creadorId} onChange={(e) => setF({ ...f, creadorId: e.target.value })} required>
            <option value="">Elige…</option>
            {creadores.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </Etiqueta>
        <CamposDeGrabacion {...f} audiovisuales={audiovisuales} onCambiar={(cambios) => setF({ ...f, ...cambios })} />
        <ErrorDeAccion error={error} />
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onCerrar}>Volver</Button>
          <Button type="submit" disabled={pendiente}>Agendar</Button>
        </DialogFooter>
      </form>
    </DialogoDeMedia>
  );
}

export function AccionesDeGrabacion({ grabacion }: { grabacion: GrabacionVista }) {
  const [abierto, setAbierto] = useState<"cambiar" | "anular" | null>(null);
  const cerrar = () => setAbierto(null);
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" onClick={() => setAbierto("cambiar")}>Cambiar día o persona</Button>
      {grabacion.guiones.some((guion) => guion.pieza) ? null : (
        <Button type="button" variant="ghost" onClick={() => setAbierto("anular")}>Anular</Button>
      )}
      {abierto === "cambiar" ? <DialogoDeCambiar grabacion={grabacion} onCerrar={cerrar} /> : null}
      {abierto === "anular" ? <DialogoDeAnular grabacion={grabacion} onCerrar={cerrar} /> : null}
    </div>
  );
}

function DialogoDeCambiar({ grabacion, onCerrar }: { grabacion: GrabacionVista; onCerrar: () => void }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [f, setF] = useState({ fecha: grabacion.fecha, audiovisualId: grabacion.audiovisual?.id ?? "" });
  const actual = grabacion.audiovisual;
  // Quien ya la tenía sigue siendo una opción aunque se haya desactivado.
  const audiovisuales = actual && !grabacion.audiovisuales.some((a) => a.id === actual.id) ? [actual, ...grabacion.audiovisuales] : grabacion.audiovisuales;
  return (
    <DialogoDeMedia titulo="Cambiar la grabación" onCerrar={onCerrar}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          correr(() => cambiarGrabacionAccion(grabacion.id, { fecha: f.fecha, audiovisualId: f.audiovisualId || null }), "Cambios guardados", onCerrar);
        }}
      >
        <CamposDeGrabacion {...f} audiovisuales={audiovisuales} onCambiar={(cambios) => setF({ ...f, ...cambios })} />
        <ErrorDeAccion error={error} />
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onCerrar}>Volver</Button>
          <Button type="submit" disabled={pendiente}>Guardar cambios</Button>
        </DialogFooter>
      </form>
    </DialogoDeMedia>
  );
}

function DialogoDeAnular({ grabacion, onCerrar }: { grabacion: GrabacionVista; onCerrar: () => void }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const router = useRouter();
  const [motivo, setMotivo] = useState("");
  return (
    <DialogoDeMedia titulo="¿Anular la grabación?" descripcion="Sus guiones quedan libres para otra grabación." onCerrar={onCerrar}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          correr(() => anularGrabacionAccion(grabacion.id, motivo), "Grabación anulada", () => router.push("/media/grabaciones"));
        }}
      >
        <Etiqueta texto="¿Por qué se anula?">
          <textarea className={`${campoTexto} min-h-20`} value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} required autoFocus />
        </Etiqueta>
        <ErrorDeAccion error={error} />
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onCerrar}>Volver</Button>
          <Button type="submit" variant="destructive" disabled={pendiente}>Anular grabación</Button>
        </DialogFooter>
      </form>
    </DialogoDeMedia>
  );
}
