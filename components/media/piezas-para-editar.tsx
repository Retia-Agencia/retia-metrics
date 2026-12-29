"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { entregarAccion } from "@/app/(app)/media/edicion/acciones";
import type { PiezaParaEditar } from "@/lib/media/tipos-de-edicion";
import { EnlaceExterno, ErrorDeAccion, Etiqueta, useAccionDeMedia } from "./dialogo-de-media";
import { textoDelTramo } from "./minutos";

/** Lo que comparten Media › Edición y la cola del editor (ticket 580). */

export function Bloque({ titulo, descripcion, children }: { titulo: string; descripcion?: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{titulo}</h2>
        </CardTitle>
        {descripcion ? <CardDescription>{descripcion}</CardDescription> : null}
      </CardHeader>
      <CardContent className="space-y-3">{children}</CardContent>
    </Card>
  );
}

export function Vacio({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{children}</p>;
}

/** El guion (plegado) y el crudo con su tramo: con esto se edita. */
export function GuionYCrudo({ pieza }: { pieza: PiezaParaEditar }) {
  const tramo = pieza.crudo ? textoDelTramo(pieza.crudo.desdeSeg, pieza.crudo.hastaSeg) : null;
  return (
    <div className="space-y-2">
      {pieza.notaDeCorreccion ? <p className="max-w-prose rounded-lg bg-tono-alerta-suave p-3 text-sm break-words whitespace-pre-wrap text-tono-alerta">Corregir: {pieza.notaDeCorreccion}</p> : null}
      {pieza.guion ? (
        <details>
          <summary className="cursor-pointer rounded-lg py-1 text-sm font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
            Guion
          </summary>
          <p className="max-w-prose pt-2 text-sm leading-relaxed break-words whitespace-pre-wrap">{pieza.guion}</p>
        </details>
      ) : (
        <p className="text-sm text-muted-foreground">Sin guion.</p>
      )}
      {pieza.crudo ? (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <EnlaceExterno href={pieza.crudo.url}>Abrir la carpeta del crudo</EnlaceExterno>
          {tramo ? <span>{tramo}</span> : null}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">Sin crudo.</p>
      )}
    </div>
  );
}

/** Pegar el link de Frame: lo usa el editor y, por él, media. */
export function FormularioDeEntrega({
  pieza,
  boton = "Entregar",
  aviso = "Video entregado",
  autoFocus = false,
  alEntregar,
}: {
  pieza: Pick<PiezaParaEditar, "id" | "nombre" | "editadoUrl">;
  boton?: string;
  aviso?: string;
  autoFocus?: boolean;
  alEntregar?: () => void;
}) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [url, setUrl] = useState(pieza.editadoUrl ?? "");
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        correr(() => entregarAccion(pieza.id, url.trim()), aviso, alEntregar);
      }}
    >
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1 basis-56">
          <Etiqueta texto="Link del video en Frame">
            <Input type="url" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} required autoFocus={autoFocus} />
          </Etiqueta>
        </div>
        <Button type="submit" disabled={pendiente} aria-label={`${boton}: ${pieza.nombre}`}>{boton}</Button>
      </div>
      <ErrorDeAccion error={error} />
    </form>
  );
}
