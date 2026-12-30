"use client";

import { Badge } from "@/components/ui/badge";
import { num } from "@/lib/format";
import type { GuionLibre } from "@/lib/media/tipos-de-grabacion";

/** Los guiones libres de un creador, para marcar los que van a una grabación. */
export function EscogerGuiones({ guiones, marcados, onCambiar }: { guiones: GuionLibre[]; marcados: ReadonlySet<string>; onCambiar: (marcados: ReadonlySet<string>) => void }) {
  const alternar = (id: string) => {
    const nuevos = new Set(marcados);
    if (!nuevos.delete(id)) nuevos.add(id);
    onCambiar(nuevos);
  };
  return (
    <fieldset className="space-y-1">
      <legend className="sr-only">Guiones</legend>
      <label className="flex min-h-11 items-center gap-2 text-sm font-medium sm:min-h-9">
        <input
          type="checkbox"
          className="size-4 accent-primary"
          checked={marcados.size === guiones.length}
          onChange={(e) => onCambiar(new Set(e.target.checked ? guiones.map((guion) => guion.id) : []))}
        />
        Todos <span className="cifra font-normal text-muted-foreground">{num(marcados.size)} de {num(guiones.length)}</span>
      </label>
      <ul className="max-h-64 divide-y overflow-y-auto rounded-lg border">
        {guiones.map((guion) => (
          <li key={guion.id}>
            <label className="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 text-sm sm:min-h-9">
              <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={marcados.has(guion.id)} onChange={() => alternar(guion.id)} />
              <span className="min-w-0 flex-1 break-words">{guion.titulo}</span>
              {guion.motivo ? <Badge variant="alerta" className="max-w-full"><span className="truncate" title={guion.motivo}>No se grabó: {guion.motivo}</span></Badge> : null}
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
