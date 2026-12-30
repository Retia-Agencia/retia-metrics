"use client";

import { useRef } from "react";
import { Ellipsis } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** Lo que se hace de vez en cuando, detrás de «⋯», para que la acción principal quede sola. */
export function MenuDeMas({ nombre, acciones }: { nombre: string; acciones: { texto: string; alPulsar: () => void; destructiva?: boolean }[] }) {
  const boton = useRef<HTMLButtonElement>(null);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger ref={boton} render={<Button type="button" variant="ghost" className="size-11 sm:size-9" aria-label={`Más acciones: ${nombre}`} />}>
        <Ellipsis aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {acciones.map(({ texto, alPulsar, destructiva }) => (
          <DropdownMenuItem key={texto} variant={destructiva ? "destructive" : "default"} className="min-h-11 sm:min-h-8" onClick={() => {
              // La opción desaparece con el menú: si abre una ventana, el foco tiene que poder volver a «⋯».
              boton.current?.focus();
              alPulsar();
            }}>{texto}</DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
