"use client";

import { Input } from "@/components/ui/input";
import { crearTipoAccion } from "@/app/(app)/media/parrilla/acciones";
import type { RedDeContenido } from "@/lib/media/redes";
import { CampoDeRedes } from "./campo-de-redes";
import { Etiqueta } from "./dialogo-de-media";
import { ListaConCrear } from "./lista-con-crear";

export interface DatosDePieza {
  nombre: string;
  tipoId: string;
  redes: RedDeContenido[];
  fecha: string;
  cta: string;
}

/** Lo que el navegador no puede exigir por sí solo: el tipo y las redes. */
export const estaCompleta = ({ tipoId, redes }: Pick<DatosDePieza, "tipoId" | "redes">) => tipoId !== "" && redes.length > 0;

/** Para el `alCrear` de una lista de tipos: uno creado al vuelo es de los que hace un editor. Quién lo hace se cambia en Ajustes. */
export const crearTipoDeVideo = (nombre: string) => crearTipoAccion({ nombre, clase: "se_edita" });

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
      <Etiqueta texto="Nombre">
        <Input className="h-11 sm:h-9" value={datos.nombre} onChange={(e) => onCambiar({ nombre: e.target.value })} maxLength={80} required autoFocus={enfocarNombre} />
      </Etiqueta>
      <ListaConCrear etiqueta="Tipo" valor={datos.tipoId || null} opciones={tipos} onCambiar={(tipoId) => onCambiar({ tipoId })} alCrear={crearTipoDeVideo} />
      <CampoDeRedes valor={datos.redes} onCambiar={(redes) => onCambiar({ redes })} />
      <Etiqueta texto="Día en que sale (opcional)">
        <Input className="h-11 sm:h-9" type="date" value={datos.fecha} onChange={(e) => onCambiar({ fecha: e.target.value })} />
      </Etiqueta>
      <Etiqueta texto="Llamado a la acción (opcional)">
        <Input className="h-11 sm:h-9" value={datos.cta} onChange={(e) => onCambiar({ cta: e.target.value })} maxLength={200} placeholder="Agenda tu llamada" />
      </Etiqueta>
    </>
  );
}
