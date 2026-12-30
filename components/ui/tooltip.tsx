"use client"

import type { ReactElement } from "react"
import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip"

/**
 * El nombre de un control de solo ícono, al pasar el mouse o enfocarlo con teclado. Es ayuda visual: el nombre
 * accesible lo pone el control. En celular no se pinta (no hay hover).
 */
function Tooltip({
  texto,
  disabled,
  children,
}: {
  texto: string
  disabled?: boolean
  children: ReactElement
}) {
  return (
    <TooltipPrimitive.Root disabled={disabled}>
      <TooltipPrimitive.Trigger delay={150} render={children} />
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Positioner side="right" sideOffset={8} className="z-50 hidden md:block">
          <TooltipPrimitive.Popup
            data-slot="tooltip-content"
            className="max-w-64 rounded-md bg-foreground px-2 py-1 text-xs font-medium text-background"
          >
            {texto}
          </TooltipPrimitive.Popup>
        </TooltipPrimitive.Positioner>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  )
}

export { Tooltip }
