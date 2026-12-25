"use client";

import { useState } from "react";
import { reintentarTandaAccion, renombrarTandaAccion } from "@/app/(app)/media/guiones/transcribir/acciones";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { num } from "@/lib/format";
import type { TandaVista } from "@/lib/media/cargar-transcripciones";
import { LARGO_DEL_NOMBRE } from "@/lib/media/tandas-de-links";
import { DialogoDeMedia, ErrorDeAccion, Etiqueta, useAccionDeMedia } from "./dialogo-de-media";

export function AccionesDeTanda({ tanda }: { tanda: TandaVista }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [renombrando, setRenombrando] = useState(false);
  const porReintentar = tanda.conteo.fallaron + tanda.conteo.sinGuion + tanda.conteo.sinTraducir;
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" className="min-h-11 sm:min-h-7" onClick={() => setRenombrando(true)}>Cambiar el nombre</Button>
        {porReintentar > 0 ? (
          <Button type="button" size="sm" variant="outline" className="min-h-11 sm:min-h-7" disabled={pendiente} onClick={() => correr(() => reintentarTandaAccion(tanda.id), "De nuevo en cola")}>
            {porReintentar === 1 ? "Reintentar el que falló" : `Reintentar los ${num(porReintentar)} que fallaron`}
          </Button>
        ) : null}
      </div>
      <ErrorDeAccion error={error} />
      {renombrando ? <CambiarNombre tanda={tanda} onCerrar={() => setRenombrando(false)} /> : null}
    </>
  );
}

function CambiarNombre({ tanda, onCerrar }: { tanda: TandaVista; onCerrar: () => void }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [nombre, setNombre] = useState(tanda.titulo ?? "");
  return (
    <DialogoDeMedia titulo="Cambiar el nombre" onCerrar={onCerrar}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          correr(() => renombrarTandaAccion(tanda.id, nombre), "Nombre guardado", onCerrar);
        }}
      >
        <Etiqueta texto="Nombre" ayuda="Vacío, vuelve a decir cuántos links tiene.">
          <Input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={LARGO_DEL_NOMBRE} autoFocus />
        </Etiqueta>
        <ErrorDeAccion error={error} />
        <Button type="submit" className="min-h-11 sm:min-h-8" disabled={pendiente}>Guardar</Button>
      </form>
    </DialogoDeMedia>
  );
}
