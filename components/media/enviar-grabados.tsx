"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { enviarAEditorAccion } from "@/app/(app)/media/edicion/acciones";
import { num } from "@/lib/format";
import { useAccionDeMedia } from "./dialogo-de-media";
import { ListaConCrear, type OpcionDeLista } from "./lista-con-crear";
import { VentanaDeFormulario } from "./ventana-de-formulario";

/** Los que se confirmaron sin enviar. */
export function EnviarGrabados({ piezaIds, editores }: { piezaIds: string[]; editores: OpcionDeLista[] }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <Button type="button" className="min-h-11 sm:min-h-9" onClick={() => setAbierta(true)}>Enviar {num(piezaIds.length)} a edición</Button>
      {abierta ? <Ventana piezaIds={piezaIds} editores={editores} onCerrar={() => setAbierta(false)} /> : null}
    </>
  );
}

function Ventana({ piezaIds, editores, onCerrar }: { piezaIds: string[]; editores: OpcionDeLista[]; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const [editorId, setEditorId] = useState(editores.length === 1 ? editores[0].id : null);
  return (
    <VentanaDeFormulario
      titulo={`Enviar ${num(piezaIds.length)} ${piezaIds.length === 1 ? "video" : "videos"}`}
      descripcion={editores.length === 0 ? "No hay editores. Los crea gerencia, con rol Editor." : undefined}
      boton="Enviar"
      lista={editorId !== null}
      accion={accion}
      onCerrar={onCerrar}
      onEnviar={() => {
        if (editorId) accion.correr(() => enviarAEditorAccion({ piezaIds, editorId }), "Enviados a edición", onCerrar);
      }}
    >
      {editores.length > 0 ? <ListaConCrear etiqueta="Editor" valor={editorId} opciones={editores} onCambiar={setEditorId} /> : null}
    </VentanaDeFormulario>
  );
}
