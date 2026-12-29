"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { archivarColeccionAccion, crearColeccionAccion, editarColeccionAccion } from "@/app/(app)/media/guiones/acciones";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { ColeccionVista } from "@/lib/media/cargar-colecciones";
import { LARGO_DE_COLECCION } from "@/lib/media/guion-de-video";
import { hrefDeColeccion } from "@/lib/media/pestanas";
import { campoSelect, DialogoDeMedia, ErrorDeAccion, Etiqueta, useAccionDeMedia } from "./dialogo-de-media";

/** Crear una colección, cambiarle el nombre o el creador, y archivarla. */

export type DatosDeColeccion = Omit<ColeccionVista, "videos" | "abierto">;

export function NuevaColeccion({ creadores }: Pick<ColeccionVista, "creadores">) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <Button type="button" onClick={() => setAbierto(true)}>Nueva colección</Button>
      {abierto ? <Formulario creadores={creadores} onCerrar={() => setAbierto(false)} /> : null}
    </>
  );
}

export function AccionesDeColeccion({ coleccion }: { coleccion: DatosDeColeccion }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [editando, setEditando] = useState(false);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => setEditando(true)}>Nombre y creador</Button>
        <Button
          type="button"
          variant="ghost"
          disabled={pendiente}
          onClick={() => correr(() => archivarColeccionAccion(coleccion.id, coleccion.activo), coleccion.activo ? "Colección archivada" : "Colección en uso otra vez")}
        >
          {coleccion.activo ? "Archivar" : "Volver a usar"}
        </Button>
      </div>
      <ErrorDeAccion error={error} />
      {editando ? <Formulario coleccion={coleccion} creadores={coleccion.creadores} onCerrar={() => setEditando(false)} /> : null}
    </div>
  );
}

export function Formulario({ coleccion, creadores, onCerrar }: { coleccion?: DatosDeColeccion; creadores: ColeccionVista["creadores"]; onCerrar: () => void }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const router = useRouter();
  const [nombre, setNombre] = useState(coleccion?.nombre ?? "");
  const [creadorId, setCreadorId] = useState(coleccion?.creador?.id ?? "");
  const actual = coleccion?.creador;
  const yaNoEsta = actual && !creadores.some((creador) => creador.id === actual.id);
  return (
    <DialogoDeMedia titulo={coleccion ? "Nombre y creador" : "Nueva colección"} onCerrar={onCerrar}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          const entrada = { nombre, creadorId: creadorId || null };
          if (coleccion) correr(() => editarColeccionAccion(coleccion.id, entrada), "Colección guardada", onCerrar);
          else correr(() => crearColeccionAccion(entrada), "Colección creada", ({ id }) => router.push(hrefDeColeccion(id)));
        }}
      >
        <Etiqueta texto="Nombre">
          <Input className="h-11 sm:h-9" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={LARGO_DE_COLECCION} required autoFocus />
        </Etiqueta>
        <Etiqueta texto="Creador" ayuda="Sin creador la ve todo media, pero sus videos no se pueden pasar a guiones.">
          <select className={campoSelect} value={creadorId} onChange={(e) => setCreadorId(e.target.value)}>
            <option value="">Sin creador</option>
            {yaNoEsta ? <option value={actual.id}>{actual.nombre} (desactivado)</option> : null}
            {creadores.map((creador) => <option key={creador.id} value={creador.id}>{creador.nombre}</option>)}
          </select>
        </Etiqueta>
        <ErrorDeAccion error={error} />
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onCerrar}>Volver</Button>
          <Button type="submit" disabled={pendiente}>{coleccion ? "Guardar" : "Crear"}</Button>
        </DialogFooter>
      </form>
    </DialogoDeMedia>
  );
}
