"use client";

import { useState } from "react";
import type { ResultadoAccion } from "@/app/(app)/media/acciones";
import { Button } from "@/components/ui/button";
import { num } from "@/lib/format";
import { ErrorDeAccion, useAccionDeMedia } from "./dialogo-de-media";

/** Lo que ya no se usa, detrás de un botón: se ve al pedirlo y se puede activar otra vez. */
export function Desactivados({ filas, alActivar, aviso }: { filas: { id: string; nombre: string }[]; alActivar: (id: string) => Promise<ResultadoAccion>; aviso: string }) {
  const [abierto, setAbierto] = useState(false);
  const { pendiente, error, correr } = useAccionDeMedia();
  if (filas.length === 0) return null;
  return (
    <div className="space-y-1">
      <Button type="button" variant="ghost" className="min-h-11 text-muted-foreground sm:min-h-8" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>Desactivados ({num(filas.length)})</Button>
      {abierto ? (
        <ul className="divide-y">
          {filas.map(({ id, nombre }) => (
            <li key={id} className="flex items-center justify-between gap-3 py-1.5 text-sm text-muted-foreground">
              <span className="min-w-0 break-words">{nombre}</span>
              <Button type="button" variant="outline" className="min-h-11 sm:min-h-8" disabled={pendiente} aria-label={`Activar ${nombre}`} onClick={() => correr(() => alActivar(id), aviso)}>Activar</Button>
            </li>
          ))}
        </ul>
      ) : null}
      <ErrorDeAccion error={error} />
    </div>
  );
}
