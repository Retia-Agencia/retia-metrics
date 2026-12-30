"use client";

import { useState } from "react";
import { llevarGuionesAccion } from "@/app/(app)/media/grabaciones/acciones";
import { Button } from "@/components/ui/button";
import { fecha, num } from "@/lib/format";
import type { GuionPorGrabar, PorGrabarVista } from "@/lib/media/guiones-por-grabar";
import { VentanaDeAgendar } from "./datos-de-grabacion";
import { DialogoDeMedia, useAccionDeMedia } from "./dialogo-de-media";
import { VentanaDeFormulario } from "./ventana-de-formulario";

export type ParaLlevar = Pick<PorGrabarVista, "creadores" | "audiovisuales" | "proximas">;

/** A qué grabación van estos guiones, todos de un mismo creador. Sin ninguna agendada, lo que sigue es agendarla. */
export function LlevarAGrabacion({ guiones, creadores, audiovisuales, proximas, onCerrar, alLlevar }: {
  guiones: readonly Pick<GuionPorGrabar, "id" | "titulo" | "motivo" | "creadorId" | "creador" | "faltoEn">[];
  onCerrar: () => void;
  alLlevar: () => void;
} & ParaLlevar) {
  const accion = useAccionDeMedia();
  const { creadorId, creador } = guiones[0]!;
  const suyas = proximas.filter((grabacion) => grabacion.creadorId === creadorId && !guiones.some((guion) => guion.faltoEn === grabacion.id));
  const [grabacionId, setGrabacionId] = useState(suyas[0]?.id);
  const [agendando, setAgendando] = useState(false);
  // De un creador inactivo no se agenda.
  const suCreador = creadores.filter(({ id }) => id === creadorId);
  if (agendando) return <VentanaDeAgendar creadores={suCreador} audiovisuales={audiovisuales} elegidos={guiones} onCerrar={onCerrar} />;
  const agendar = suCreador.length > 0 ? <Button type="button" variant={suyas.length === 0 ? "default" : "ghost"} className="min-h-11 sm:min-h-9" onClick={() => setAgendando(true)}>{suyas.length === 0 ? "Agendar" : "Agendar otra"}</Button> : null;
  if (!grabacionId) {
    return (
      <DialogoDeMedia titulo="Llevar a grabar" onCerrar={onCerrar}>
        <p className="text-sm">{creador} {agendar ? "no tiene otra grabación agendada" : "está inactivo y no se le puede agendar"}.</p>
        {agendar}
      </DialogoDeMedia>
    );
  }
  return (
    <VentanaDeFormulario
      titulo={guiones.length === 1 ? "Llevar 1 guion a grabar" : `Llevar ${num(guiones.length)} guiones a grabar`}
      boton="Llevar"
      accion={accion}
      onCerrar={onCerrar}
      onEnviar={() => accion.correr(() => llevarGuionesAccion(grabacionId, guiones.map((guion) => guion.id)), guiones.length === 1 ? "Guion en la grabación" : "Guiones en la grabación", alLlevar)}
    >
      <fieldset className="space-y-1">
        <legend className="mb-1 text-xs font-medium text-muted-foreground">Grabación de {creador}</legend>
        {suyas.map((grabacion) => (
          <label key={grabacion.id} className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm hover:bg-accent sm:min-h-9">
            <input type="radio" name="grabacion" className="size-4 accent-primary" checked={grabacion.id === grabacionId} onChange={() => setGrabacionId(grabacion.id)} />
            {fecha(grabacion.fecha)}
          </label>
        ))}
      </fieldset>
      {agendar}
    </VentanaDeFormulario>
  );
}
