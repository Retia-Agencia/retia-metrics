"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { fijarCedulaAccion } from "@/app/(app)/p/[programa]/leads/acciones";
import { Button } from "@/components/ui/button";

/**
 * El campo "Cédula" de la persona (ticket 517), editable en el sitio, para las dos fichas (la del deal y la
 * del lead). Va dentro de un `<dl>`, como `Dato`. `puedeEditar` es PROYECCIÓN de la capacidad
 * `escribeEnLaPersona`: la reja de verdad es `fijarCedula` en el servidor, que rechaza igual una petición
 * forjada. Quien no puede escribir ve el valor (o "—") sin botón. Vacío al guardar = borrar. Tras
 * escribir hace `router.refresh()`: `revalidatePath` no refresca la pantalla que acaba de escribir.
 */
export function CampoCedula({ leadId, cedula, puedeEditar }: { leadId: string; cedula: string | null; puedeEditar: boolean }) {
  const router = useRouter();
  const id = useId();
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(cedula ?? "");
  const [pendiente, iniciar] = useTransition();

  function guardar() {
    iniciar(async () => {
      const r = await fijarCedulaAccion({ leadId, cedula: texto });
      if (r.ok) {
        toast.success(r.cedula ? "Cédula guardada" : "Cédula borrada");
        setEditando(false);
        router.refresh();
      } else {
        toast.error(r.error, { duration: 6000 });
      }
    });
  }

  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">
        <label htmlFor={editando ? id : undefined}>Cédula</label>
      </dt>
      <dd className="break-words text-sm">
        {editando ? (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(evento) => {
              evento.preventDefault();
              guardar();
            }}
          >
            <input
              id={id}
              value={texto}
              onChange={(evento) => setTexto(evento.target.value)}
              disabled={pendiente}
              autoFocus
              autoComplete="off"
              inputMode="text"
              maxLength={60}
              placeholder="Cédula, CE o pasaporte"
              className="h-8 w-44 max-w-full rounded-lg border border-border bg-background px-3 text-sm outline-none transition-colors duration-150 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
            />
            <Button type="submit" size="xs" disabled={pendiente}>Guardar</Button>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              disabled={pendiente}
              onClick={() => {
                setTexto(cedula ?? "");
                setEditando(false);
              }}
            >
              Cancelar
            </Button>
          </form>
        ) : (
          <span className="flex flex-wrap items-center gap-2">
            <span className={cedula ? "cifra" : "text-muted-foreground"}>{cedula ?? "—"}</span>
            {puedeEditar ? (
              <Button
                type="button"
                size="xs"
                variant="ghost"
                onClick={() => {
                  setTexto(cedula ?? "");
                  setEditando(true);
                }}
                aria-label={cedula ? "Editar la cédula" : "Agregar la cédula"}
              >
                {cedula ? "Editar" : "Agregar"}
              </Button>
            ) : null}
          </span>
        )}
      </dd>
    </div>
  );
}
