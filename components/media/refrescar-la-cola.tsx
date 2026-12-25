"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Vuelve a leer la pantalla mientras está montado y la pestaña a la vista. La cola avanza igual sin él. */
export function RefrescarLaCola({ cadaSegundos }: { cadaSegundos: number }) {
  const router = useRouter();
  useEffect(() => {
    const refrescar = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const intervalo = window.setInterval(refrescar, cadaSegundos * 1000);
    document.addEventListener("visibilitychange", refrescar);
    return () => {
      window.clearInterval(intervalo);
      document.removeEventListener("visibilitychange", refrescar);
    };
  }, [router, cadaSegundos]);
  return null;
}
