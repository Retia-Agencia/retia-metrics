"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

/** La fila se desplaza de lado y abre con la pestaña activa a la vista. Mueve solo la fila: `scrollIntoView` movería también la página. */
export function FilaDePestanas({ activa, children }: { activa: string; children: ReactNode }) {
  const fila = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const pestana = fila.current?.querySelector('[aria-current="page"]');
    if (!fila.current || !pestana) return;
    const marco = fila.current.getBoundingClientRect();
    const suya = pestana.getBoundingClientRect();
    fila.current.scrollLeft += suya.left - marco.left - (marco.width - suya.width) / 2;
  }, [activa]);
  return <nav ref={fila} aria-label="Secciones de media" className="-ml-1 flex min-w-0 flex-1 gap-1 overflow-x-auto p-1">{children}</nav>;
}
