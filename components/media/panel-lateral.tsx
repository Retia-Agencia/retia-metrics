"use client";

import type { ReactNode } from "react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

/**
 * El detalle de algo sin salir de la pantalla: a la derecha en el computador, pantalla completa en el celular. Arriba lo que es
 * (`cabecera`), después UNA acción principal (`acciones`) y abajo los datos que ya existen, en `RenglonDePanel`. `onCerrar`
 * corre con Escape, el velo o «Cerrar».
 */
export function PanelLateral({ titulo, cabecera, acciones, onCerrar, children }: { titulo: string; cabecera?: ReactNode; acciones?: ReactNode; onCerrar: () => void; children?: ReactNode }) {
  return (
    <Sheet open onOpenChange={(abierto) => !abierto && onCerrar()}>
      <SheetContent>
        <div className="space-y-5">
          <SheetTitle className="min-h-7 pr-20 break-words">{titulo}</SheetTitle>
          {cabecera}
          {acciones}
          {children ? <div>{children}</div> : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** Un dato del panel con lo que se le puede hacer a la derecha. Lo que no existe no lleva renglón. */
export function RenglonDePanel({ titulo, accion, children, className }: { titulo: string; accion?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <section className={cn("space-y-2 border-t py-3", className)}>
      <div className="flex min-h-8 items-center justify-between gap-2">
        <h3 className="text-sm font-medium">{titulo}</h3>
        {accion ? <div className="flex items-center gap-1">{accion}</div> : null}
      </div>
      {children}
    </section>
  );
}
