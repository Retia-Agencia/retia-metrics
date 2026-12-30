"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { num } from "@/lib/format";
import type { GrabacionVista } from "@/lib/media/tipos-de-grabacion";
import { EnviarAEditor } from "./ventanas-de-edicion";

/** Los que se confirmaron sin enviar. */
export function EnviarGrabados({ piezaIds, grabacion: { creador, editores, susEditores } }: { piezaIds: string[]; grabacion: Pick<GrabacionVista, "creador" | "editores" | "susEditores"> }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <Button type="button" className="min-h-11 sm:min-h-9" onClick={() => setAbierta(true)}>Enviar {num(piezaIds.length)} a edición</Button>
      {abierta ? <EnviarAEditor piezaIds={piezaIds} creador={{ nombre: creador, susEditores }} editores={editores} titulo={`Enviar ${num(piezaIds.length)} ${piezaIds.length === 1 ? "video" : "videos"}`} aviso="Enviados a edición" onCerrar={() => setAbierta(false)} /> : null}
    </>
  );
}
