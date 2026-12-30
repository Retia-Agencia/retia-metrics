"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";

/**
 * El icono se decide con CSS (`.dark` la pone next-themes en <html>), no con estado.
 * Asi no hay desajuste de hidratacion ni un useEffect solo para saber si ya montamos.
 */
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();

  return (
    <Tooltip texto="Cambiar tema">
      <Button
        variant="ghost"
        size="icon"
        aria-label="Cambiar entre modo claro y oscuro"
        onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      >
        <Sun className="hidden size-4 dark:block" />
        <Moon className="size-4 dark:hidden" />
      </Button>
    </Tooltip>
  );
}
