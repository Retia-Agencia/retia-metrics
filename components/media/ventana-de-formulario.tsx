"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { DialogoDeMedia, ErrorDeAccion, useAccionDeMedia } from "./dialogo-de-media";

type Accion = ReturnType<typeof useAccionDeMedia>;

/**
 * Todo formulario de Media se abre así, desde un botón: título, campos, el error del servidor junto a la acción y dos botones.
 * Vive abierta mientras está montada, así que arranca limpia cada vez. `accion` es lo que devuelve `useAccionDeMedia`.
 */
export function VentanaDeFormulario({
  titulo,
  descripcion,
  boton,
  salir = "Cancelar",
  destructiva = false,
  lista = true,
  accion: { pendiente, error },
  onEnviar,
  onCerrar,
  children,
}: {
  titulo: string;
  /** Solo si cambia lo que la persona hace. */
  descripcion?: string;
  boton: string;
  /** Otra palabra cuando lo principal ya quedó hecho y cerrar no cancela nada. */
  salir?: string;
  destructiva?: boolean;
  /** Falso mientras falte algo que el navegador no puede exigir por sí solo. */
  lista?: boolean;
  accion: Pick<Accion, "pendiente" | "error">;
  onEnviar: () => void;
  onCerrar: () => void;
  children?: ReactNode;
}) {
  return (
    <DialogoDeMedia titulo={titulo} descripcion={descripcion} onCerrar={onCerrar}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          // Una ventana dentro de otra: el envío es solo de esta.
          e.stopPropagation();
          onEnviar();
        }}
      >
        {children}
        <ErrorDeAccion error={error} />
        <DialogFooter>
          <Button type="button" variant="ghost" className="min-h-11 sm:min-h-9" onClick={onCerrar}>{salir}</Button>
          <Button type="submit" variant={destructiva ? "destructive" : "default"} className="min-h-11 sm:min-h-9" disabled={pendiente || !lista}>{boton}</Button>
        </DialogFooter>
      </form>
    </DialogoDeMedia>
  );
}
