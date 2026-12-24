"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { corregirCrudoAccion, pegarCrudoAccion, quitarCrudoAccion } from "@/app/(app)/media/grabaciones/acciones";
import type { CrudoVista } from "@/lib/media/tipos-de-grabacion";
import { EnlaceExterno, ErrorDeAccion, Etiqueta, useAccionDeMedia } from "./dialogo-de-media";

/** Los crudos de una grabación y dónde pegar el siguiente: lo usan audiovisual y media. */
export function CrudosDeGrabacion({ grabacionId, crudos }: { grabacionId: string; crudos: CrudoVista[] }) {
  return (
    <div className="space-y-4">
      {crudos.length > 0 ? (
        <ul className="divide-y">
          {crudos.map((crudo, i) => <FilaDeCrudo key={crudo.id} grabacionId={grabacionId} crudo={crudo} nombre={`Crudo ${i + 1}`} />)}
        </ul>
      ) : null}
      <FormularioDeLink
        etiqueta={crudos.length === 0 ? "Link de la carpeta" : "¿Hay otra carpeta? Pega su link"}
        boton={crudos.length === 0 ? "Entregar carpeta" : "Agregar carpeta"}
        aviso="Carpeta recibida"
        enviar={(url) => pegarCrudoAccion(grabacionId, url)}
      />
    </div>
  );
}

function FormularioDeLink({
  etiqueta,
  boton,
  aviso,
  inicial = "",
  enviar,
  onListo,
  onCancelar,
}: {
  etiqueta: string;
  boton: string;
  aviso: string;
  inicial?: string;
  enviar: (url: string) => ReturnType<typeof pegarCrudoAccion>;
  onListo?: () => void;
  onCancelar?: () => void;
}) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [url, setUrl] = useState(inicial);
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        correr(() => enviar(url.trim()), aviso, () => {
          setUrl("");
          onListo?.();
        });
      }}
    >
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1 basis-56">
          <Etiqueta texto={etiqueta}>
            <Input type="url" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} required autoFocus={onCancelar !== undefined} />
          </Etiqueta>
        </div>
        {onCancelar ? <Button type="button" variant="ghost" onClick={onCancelar}>Volver</Button> : null}
        <Button type="submit" disabled={pendiente}>{boton}</Button>
      </div>
      <ErrorDeAccion error={error} />
    </form>
  );
}

function FilaDeCrudo({ grabacionId, crudo, nombre }: { grabacionId: string; crudo: CrudoVista; nombre: string }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [corrigiendo, setCorrigiendo] = useState(false);
  return (
    <li className="space-y-2 py-3 first:pt-0 last:pb-0">
      {corrigiendo ? (
        <FormularioDeLink
          etiqueta={`Link correcto de ${nombre}`}
          boton="Guardar link"
          aviso="Link corregido"
          inicial={crudo.url}
          enviar={(url) => corregirCrudoAccion(grabacionId, crudo.id, url)}
          onListo={() => setCorrigiendo(false)}
          onCancelar={() => setCorrigiendo(false)}
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="font-medium">{nombre}</span>
            <EnlaceExterno href={crudo.url}>Abrir la carpeta</EnlaceExterno>
          </p>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="outline" aria-label={`Corregir el link de ${nombre}`} onClick={() => setCorrigiendo(true)}>Corregir link</Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={pendiente}
              aria-label={`Quitar ${nombre}`}
              onClick={() => correr(() => quitarCrudoAccion(grabacionId, crudo.id), `${nombre} se quitó`)}
            >
              Quitar
            </Button>
          </div>
        </div>
      )}
      <ErrorDeAccion error={error} />
    </li>
  );
}
