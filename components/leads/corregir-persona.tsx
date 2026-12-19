"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { corregirPersonaAccion, deshacerCorreccionDePersonaAccion } from "@/app/(app)/p/[programa]/leads/acciones";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

interface DatosDeLaFicha {
  nombre: string | null;
  email: string;
  telefono: string | null;
  cedula: string | null;
}

const CAMPOS = [
  { llave: "nombre", etiqueta: "Nombre", tipo: "text", maximo: 120 },
  { llave: "email", etiqueta: "Correo", tipo: "email", maximo: 320 },
  { llave: "telefono", etiqueta: "Teléfono", tipo: "tel", maximo: 40 },
  { llave: "cedula", etiqueta: "Cédula", tipo: "text", maximo: 60 },
] as const;

type Borrador = Record<(typeof CAMPOS)[number]["llave"], string>;

const borradorDe = (persona: DatosDeLaFicha): Borrador => ({
  nombre: persona.nombre ?? "",
  email: persona.email,
  telefono: persona.telefono ?? "",
  cedula: persona.cedula ?? "",
});

/**
 * Corregir la persona desde su ficha (ticket 546): nombre, correo, teléfono y cédula en un paso, para cuando quien compró
 * no es quien se registró. Solo se muestra si `puedeEditar` (proyección de `escribeEnLaPersona`); la reja de verdad es
 * `corregirPersona` en el servidor. El aviso de éxito ofrece deshacer la corrección.
 */
export function CorregirPersona({ leadId, persona, puedeEditar }: { leadId: string; persona: DatosDeLaFicha; puedeEditar: boolean }) {
  const router = useRouter();
  const id = useId();
  const [abierto, setAbierto] = useState(false);
  const [borrador, setBorrador] = useState<Borrador>(() => borradorDe(persona));
  const [pendiente, iniciar] = useTransition();
  if (!puedeEditar) return null;

  function deshacer(operacionId: string) {
    iniciar(async () => {
      const r = await deshacerCorreccionDePersonaAccion({ leadId, operacionId });
      if (r.ok) {
        toast.success("Corrección deshecha");
        router.refresh();
      } else {
        toast.error(r.error, { duration: 6000 });
      }
    });
  }

  function guardar() {
    iniciar(async () => {
      const r = await corregirPersonaAccion({ leadId, ...borrador });
      if (r.ok) {
        toast.success("Persona corregida", {
          description: "El deal y su origen no cambian; el correo y el teléfono anteriores quedan como contactos.",
          duration: 10000,
          action: { label: "Deshacer", onClick: () => deshacer(r.operacionId) },
        });
        setAbierto(false);
        router.refresh();
      } else {
        toast.error(r.error, { duration: 6000 });
      }
    });
  }

  return (
    <>
      <Button
        type="button"
        size="xs"
        variant="ghost"
        onClick={() => {
          setBorrador(borradorDe(persona));
          setAbierto(true);
        }}
      >
        Corregir datos
      </Button>
      <Dialog open={abierto} onOpenChange={(siguiente) => !pendiente && setAbierto(siguiente)}>
        <DialogContent className="max-w-md">
          <form
            className="space-y-4"
            onSubmit={(evento) => {
              evento.preventDefault();
              guardar();
            }}
          >
            <DialogHeader>
              <DialogTitle>Corregir la persona</DialogTitle>
              <DialogDescription>
                Para cuando quien compró no es quien se registró. El deal, sus llamadas y su origen no cambian. El correo y el
                teléfono anteriores quedan como contactos de esta persona.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              {CAMPOS.map((campo) => (
                <div key={campo.llave} className="space-y-1">
                  <label htmlFor={`${id}-${campo.llave}`} className="text-xs text-muted-foreground">{campo.etiqueta}</label>
                  <Input
                    id={`${id}-${campo.llave}`}
                    type={campo.tipo}
                    value={borrador[campo.llave]}
                    onChange={(evento) => setBorrador((actual) => ({ ...actual, [campo.llave]: evento.target.value }))}
                    disabled={pendiente}
                    required={campo.llave === "email"}
                    autoComplete="off"
                    maxLength={campo.maximo}
                  />
                </div>
              ))}
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" disabled={pendiente} onClick={() => setAbierto(false)}>Cancelar</Button>
              <Button type="submit" disabled={pendiente}>{pendiente ? "Guardando…" : "Guardar"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
