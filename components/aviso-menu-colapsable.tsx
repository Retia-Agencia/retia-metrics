"use client";

import type { RefObject } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent } from "@/components/ui/popover";

const TEXTO = "Ahora puedes colapsar el menú";

/**
 * Aviso temporal del menú colapsable (Mani, 30-dic). Sale hasta que la persona lo cierra o usa el botón: las dos cosas
 * escriben la cookie del menú, y tenerla es haberlo visto. Para quitarlo se borra este archivo y su uso en `app-sidebar.tsx`.
 */
export function AvisoMenuColapsable({ boton, alCerrar }: { boton: RefObject<HTMLElement | null>; alCerrar: () => void }) {
  return (
    <Popover
      open
      // Un clic en otra parte de la pantalla no lo cierra: la persona pudo no haberlo visto.
      onOpenChange={(_, { reason }) => {
        // En celular el botón no se ve y el aviso tampoco: ahí Escape no lo gasta.
        if (reason === "escape-key" && boton.current?.offsetParent) alCerrar();
      }}
    >
      <PopoverContent
        anchor={boton}
        side="right"
        sideOffset={8}
        align="center"
        initialFocus={false}
        finalFocus={false}
        aria-label={TEXTO}
        className="relative hidden w-auto items-center gap-3 p-3 text-sm md:flex"
      >
        {/* La punta que señala el botón. */}
        <span aria-hidden className="absolute top-1/2 -left-1.5 size-3 -translate-y-1/2 rotate-45 border-b border-l bg-card" />
        {TEXTO}
        <Button size="sm" onClick={alCerrar}>
          Entendido
        </Button>
      </PopoverContent>
    </Popover>
  );
}
