"use client";

import { Input } from "@/components/ui/input";
import { REDES_DE_CONTENIDO, type RedDeContenido } from "@/lib/media/redes";
import { Etiqueta, campoSelect } from "./dialogo-de-media";

export interface DatosDePieza {
  nombre: string;
  tipoId: string;
  redes: RedDeContenido[];
  fecha: string;
  cta: string;
}

/** En qué redes sale: una o varias. Quedan en el orden de la lista, no en el que se marcan. */
export function CampoDeRedes({ texto, ayuda, valor, onCambiar }: { texto: string; ayuda?: string; valor: readonly RedDeContenido[]; onCambiar: (redes: RedDeContenido[]) => void }) {
  return (
    <fieldset className="space-y-1">
      <legend className="text-xs font-medium text-muted-foreground">{texto}</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {REDES_DE_CONTENIDO.map((red) => (
          <label key={red} className="flex min-h-9 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={valor.includes(red)}
              onChange={(e) => onCambiar(REDES_DE_CONTENIDO.filter((otra) => (otra === red ? e.target.checked : valor.includes(otra))))}
            />
            {red}
          </label>
        ))}
      </div>
      {ayuda ? <p className="text-xs text-muted-foreground">{ayuda}</p> : null}
    </fieldset>
  );
}

/** Los campos que comparten crear y editar una pieza. */
export function CamposDePieza({
  datos,
  onCambiar,
  tipos,
  enfocarNombre = false,
}: {
  datos: DatosDePieza;
  onCambiar: (cambios: Partial<DatosDePieza>) => void;
  tipos: { id: string; nombre: string }[];
  enfocarNombre?: boolean;
}) {
  return (
    <>
      <Etiqueta texto="Nombre de la pieza" ayuda="Cómo la reconoce el equipo, p. ej. “Reel objeción del precio”. Solo se ve en el CRM.">
        <Input value={datos.nombre} onChange={(e) => onCambiar({ nombre: e.target.value })} maxLength={80} required autoFocus={enfocarNombre} />
      </Etiqueta>
      <Etiqueta texto="Tipo de pieza">
        <select className={campoSelect} value={datos.tipoId} onChange={(e) => onCambiar({ tipoId: e.target.value })} required>
          <option value="">Elige…</option>
          {tipos.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
        </select>
      </Etiqueta>
      <CampoDeRedes texto="Redes" valor={datos.redes} onCambiar={(redes) => onCambiar({ redes })} />
      <Etiqueta texto="Fecha de publicación (opcional)">
        <Input type="date" value={datos.fecha} onChange={(e) => onCambiar({ fecha: e.target.value })} />
      </Etiqueta>
      <Etiqueta texto="Llamado a la acción (opcional)" ayuda="Lo que le pides a la audiencia, p. ej. “agenda tu llamada”. Es una nota para el equipo; no viaja en el link.">
        <Input value={datos.cta} onChange={(e) => onCambiar({ cta: e.target.value })} maxLength={200} />
      </Etiqueta>
    </>
  );
}
