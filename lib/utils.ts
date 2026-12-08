import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

// Esta lista debe seguir a las `--shadow-*` del `@theme` de app/globals.css.
const twMerge = extendTailwindMerge({ extend: { theme: { shadow: ["tarjeta", "flotante"] } } })

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
