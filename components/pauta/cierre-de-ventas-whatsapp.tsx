"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  guardarCierreDeVentasAccion,
  type ResultadoAccionCierreDeVentas,
} from "@/app/(app)/p/[programa]/programa/acciones-cierre-de-ventas";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { EntradaCierreDeVentasWhatsapp } from "@/lib/catalogo/cierres-de-ventas-whatsapp";

/** El cierre de ventas de la mañana (ticket 509): activo y grupo de ventas del programa. */
export function CierreDeVentasWhatsapp({
  programId,
  configuracion,
  puedeEditar,
}: {
  programId: string;
  configuracion: EntradaCierreDeVentasWhatsapp | null;
  puedeEditar: boolean;
}) {
  const router = useRouter();
  const [pendiente, startTransition] = useTransition();
  const [borrador, setBorrador] = useState<EntradaCierreDeVentasWhatsapp>({
    activo: configuracion?.activo ?? false,
    destino: configuracion?.destino ?? "",
  });
  const deshabilitado = pendiente || !puedeEditar;

  function guardar() {
    startTransition(async () => {
      const resultado: ResultadoAccionCierreDeVentas = await guardarCierreDeVentasAccion(programId, borrador);
      if (!resultado.ok) {
        toast.error("No se pudo guardar", { description: resultado.error });
        return;
      }
      toast.success("Cierre de ventas guardado");
      router.refresh();
    });
  }

  return (
    <div className="space-y-5 text-sm">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="font-medium">Enviar cierre de ventas</p>
          <p className="text-muted-foreground">
            A las 7:30 a. m., las citas, llamadas realizadas y ventas de ayer por closer. El lunes trae sábado y domingo.
          </p>
        </div>
        <Switch
          checked={borrador.activo}
          onCheckedChange={(checked) => setBorrador((actual) => ({ ...actual, activo: checked }))}
          disabled={deshabilitado}
          aria-label="Enviar cierre de ventas por WhatsApp"
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="grupo-cierre-de-ventas" className="font-medium">Grupo de ventas</label>
        <Input
          id="grupo-cierre-de-ventas"
          value={borrador.destino}
          onChange={(evento) => setBorrador((actual) => ({ ...actual, destino: evento.target.value }))}
          disabled={deshabilitado}
          placeholder="120363000000000000@g.us"
        />
      </div>

      {puedeEditar ? (
        <div className="flex justify-end">
          <Button type="button" onClick={guardar} disabled={pendiente}>Guardar cierre</Button>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">Solo quien administra puede cambiar esta configuración.</p>
      )}
    </div>
  );
}
