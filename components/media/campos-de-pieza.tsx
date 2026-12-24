"use client";

import { Input } from "@/components/ui/input";
import { Etiqueta, campoSelect } from "./dialogo-de-media";

export interface DatosDePieza {
  nombre: string;
  tipoId: string;
  red: string;
  fecha: string;
  cta: string;
}

/** Los campos que comparten crear y editar una pieza. */
export function CamposDePieza({
  datos,
  onCambiar,
  tipos,
  redes,
  enfocarNombre = false,
}: {
  datos: DatosDePieza;
  onCambiar: (cambios: Partial<DatosDePieza>) => void;
  tipos: { id: string; nombre: string }[];
  redes: readonly string[];
  enfocarNombre?: boolean;
}) {
  return (
    <>
      <Etiqueta texto="Nombre de la pieza" ayuda="Cómo la reconoce el equipo, p. ej. “Reel objeción del precio”. Solo se ve en el CRM.">
        <Input value={datos.nombre} onChange={(e) => onCambiar({ nombre: e.target.value })} maxLength={80} required autoFocus={enfocarNombre} />
      </Etiqueta>
      <div className="grid grid-cols-2 gap-3">
        <Etiqueta texto="Tipo de pieza">
          <select className={campoSelect} value={datos.tipoId} onChange={(e) => onCambiar({ tipoId: e.target.value })} required>
            <option value="">Elige…</option>
            {tipos.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
          </select>
        </Etiqueta>
        <Etiqueta texto="Red">
          <select className={campoSelect} value={datos.red} onChange={(e) => onCambiar({ red: e.target.value })} required>
            {redes.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </Etiqueta>
      </div>
      <Etiqueta texto="Fecha de publicación (opcional)">
        <Input type="date" value={datos.fecha} onChange={(e) => onCambiar({ fecha: e.target.value })} />
      </Etiqueta>
      <Etiqueta texto="Llamado a la acción (opcional)" ayuda="Lo que le pides a la audiencia, p. ej. “agenda tu llamada”. Es una nota para el equipo; no viaja en el link.">
        <Input value={datos.cta} onChange={(e) => onCambiar({ cta: e.target.value })} maxLength={200} />
      </Etiqueta>
    </>
  );
}
