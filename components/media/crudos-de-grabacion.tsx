"use client";

import { useState } from "react";
import { Pencil, Plus, Trash2, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { corregirCrudoAccion, pegarCrudoAccion, quitarCrudoAccion } from "@/app/(app)/media/grabaciones/acciones";
import type { CrudoVista } from "@/lib/media/tipos-de-grabacion";
import { EnlaceExterno, Etiqueta, useAccionDeMedia } from "./dialogo-de-media";
import { VentanaDeFormulario } from "./ventana-de-formulario";

/** Los crudos de una grabación: los usan audiovisual y media. Cada uno es el link de una carpeta. */

/** `principal`: es lo que toca hacer en la pantalla. */
export function BotonDeCrudo({ grabacionId, de, principal = false }: { grabacionId: string; /** Creador y día, para quien no ve la pantalla. */ de: string; principal?: boolean }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <Button type="button" variant={principal ? "default" : "outline"} className="min-h-11 sm:min-h-9" aria-label={`Agregar el crudo: ${de}`} onClick={() => setAbierta(true)}>
        <Plus aria-hidden />Crudo
      </Button>
      {abierta ? <VentanaDelLink titulo="Crudo" aviso="Crudo guardado" enviar={(url) => pegarCrudoAccion(grabacionId, url)} onCerrar={() => setAbierta(false)} /> : null}
    </>
  );
}

/** Los que hay, cada uno con su lápiz y su caneca. Sin crudos no pinta nada. */
export function ListaDeCrudos({ grabacionId, crudos }: { grabacionId: string; crudos: CrudoVista[] }) {
  const [abierta, setAbierta] = useState<{ que: "corregir" | "borrar"; crudo: CrudoVista } | null>(null);
  const cerrar = () => setAbierta(null);
  if (crudos.length === 0) return null;
  return (
    <>
      <ul className="flex flex-wrap gap-2">
        {crudos.map((crudo, i) => {
          const nombre = crudos.length === 1 ? "Crudo" : `Crudo ${i + 1}`;
          return (
            <li key={crudo.id} className="flex items-center rounded-lg bg-muted/60 pl-3">
              <Video aria-hidden className="mr-2 size-4 shrink-0 text-muted-foreground" />
              <span className="mr-1"><EnlaceExterno href={crudo.url}>{nombre}</EnlaceExterno></span>
              <Button type="button" variant="ghost" className="size-11 sm:size-9" aria-label={`Editar el link de ${nombre}`} onClick={() => setAbierta({ que: "corregir", crudo })}><Pencil aria-hidden /></Button>
              <Button type="button" variant="ghost" className="size-11 sm:size-9" aria-label={`Borrar ${nombre}`} onClick={() => setAbierta({ que: "borrar", crudo })}><Trash2 aria-hidden /></Button>
            </li>
          );
        })}
      </ul>
      {abierta?.que === "corregir" ? (
        <VentanaDelLink titulo="Editar el crudo" aviso="Link corregido" inicial={abierta.crudo.url} enviar={(url) => corregirCrudoAccion(grabacionId, abierta.crudo.id, url)} onCerrar={cerrar} />
      ) : null}
      {abierta?.que === "borrar" ? <BorrarCrudo grabacionId={grabacionId} crudoId={abierta.crudo.id} onCerrar={cerrar} /> : null}
    </>
  );
}

function VentanaDelLink({ titulo, aviso, inicial = "", enviar, onCerrar }: { titulo: string; aviso: string; inicial?: string; enviar: (url: string) => ReturnType<typeof pegarCrudoAccion>; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const [url, setUrl] = useState(inicial);
  return (
    <VentanaDeFormulario titulo={titulo} boton="Guardar" accion={accion} onCerrar={onCerrar} onEnviar={() => accion.correr(() => enviar(url.trim()), aviso, onCerrar)}>
      <Etiqueta texto="Link de la carpeta">
        <Input className="h-11 sm:h-9" type="url" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} required autoFocus />
      </Etiqueta>
    </VentanaDeFormulario>
  );
}

function BorrarCrudo({ grabacionId, crudoId, onCerrar }: { grabacionId: string; crudoId: string; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  return (
    <VentanaDeFormulario
      titulo="¿Borrar el crudo?"
      descripcion="La carpeta de Drive no se toca."
      boton="Borrar"
      destructiva
      accion={accion}
      onCerrar={onCerrar}
      onEnviar={() => accion.correr(() => quitarCrudoAccion(grabacionId, crudoId), "Crudo borrado", onCerrar)}
    />
  );
}
