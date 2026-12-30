"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** El encabezado que abre y cierra una tanda. Lo abierto vive en la dirección: `href` es adónde lleva el clic, sin dejar pasos en el historial. */
export function BotonDeTanda({ abierta, href, className, children }: { abierta: boolean; href: string; className: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <button type="button" aria-expanded={abierta} onClick={() => router.replace(href, { scroll: false })} className={cn("flex w-full cursor-pointer items-center justify-between gap-3 text-left", className)}>
      {children}
      <ChevronDown aria-hidden className={cn("size-4 shrink-0 text-muted-foreground", abierta && "rotate-180")} />
    </button>
  );
}
