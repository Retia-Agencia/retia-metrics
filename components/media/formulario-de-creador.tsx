"use client";

import { useState } from "react";
import { crearCreadorAccion, editarCreadorAccion } from "@/app/(app)/media/acciones";
import { Input } from "@/components/ui/input";
import type { CreadorConLinksVista, OpcionesDeMedia } from "@/lib/media/tipos-de-vista";
import { Etiqueta, campoSelect, useAccionDeMedia } from "./dialogo-de-media";
import { VentanaDeFormulario } from "./ventana-de-formulario";

/** Crear un creador o, con `creador`, corregir su nombre y su programa. */
export function FormularioDeCreador({ creador, opciones, onCerrar }: { creador?: CreadorConLinksVista; opciones: OpcionesDeMedia; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const [c, setC] = useState({ nombre: creador?.nombre ?? "", programId: creador ? (creador.programId ?? "") : "" });
  const cambiaDePrograma = creador !== undefined && c.programId !== (creador.programId ?? "");
  // Uno que ya no se ofrece sigue siendo el suyo: sin él, el selector mostraría otro.
  const suPrograma = creador?.programId && !opciones.programas.some((p) => p.id === creador.programId) ? { id: creador.programId, nombre: creador.programa ?? "Otro programa" } : null;
  return (
    <VentanaDeFormulario
      titulo={creador ? `Editar a ${creador.nombre}` : "Nuevo creador"}
      boton={creador ? "Guardar" : "Crear"}
      accion={accion}
      onEnviar={() => {
        const datos = { nombre: c.nombre, programId: c.programId || null };
        accion.correr(() => (creador ? editarCreadorAccion(creador.id, datos) : crearCreadorAccion(datos)), creador ? "Creador guardado" : "Creador creado", onCerrar);
      }}
      onCerrar={onCerrar}
    >
      <Etiqueta texto="Nombre">
        <Input value={c.nombre} onChange={(e) => setC({ ...c, nombre: e.target.value })} maxLength={80} required autoFocus />
      </Etiqueta>
      <Etiqueta texto="Programa" ayuda="Sin programa, sus videos no llevan link ni miden ventas.">
        <select className={campoSelect} required={!opciones.conSinPrograma} value={c.programId} onChange={(e) => setC({ ...c, programId: e.target.value })}>
          {opciones.conSinPrograma ? <option value="">Sin programa</option> : <option value="" disabled>Elige un programa</option>}
          {[...(suPrograma ? [suPrograma] : []), ...opciones.programas].map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select>
      </Etiqueta>
      {cambiaDePrograma ? (
        <p className="rounded-lg bg-tono-alerta-suave p-3 text-sm text-tono-alerta">
          El cambio vale para las piezas nuevas; las que ya existen se quedan como están.
          {creador.links.length === 0 ? "" : c.programId ? " Sus links fijos se reemplazan por otros: cambia los que ya compartiste." : " Sus links fijos dejan de medir."}
        </p>
      ) : null}
    </VentanaDeFormulario>
  );
}
