"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

type Fallo = { ok: false; error: string; campo?: string };

/**
 * Corre una acción a la vez y deja su error a la vista. El `ref` frena el segundo clic que llega antes de que el botón se
 * bloquee, y una red caída es un error más: si saliera de aquí se llevaría la pantalla con lo escrito. Por lo mismo solo
 * se refresca cuando el servidor respondió: sin red, refrescar recarga la página entera.
 */
export function useAccion() {
  const router = useRouter();
  const enCurso = useRef(false);
  const [pendiente, empezar] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function correr<R extends { ok: true }>(accion: () => Promise<R | Fallo>, alSalirBien?: (r: R) => void, alFallar?: (fallo: Fallo) => void) {
    if (enCurso.current) return;
    enCurso.current = true;
    setError(null);
    empezar(async () => {
      try {
        const resultado = await accion();
        if (resultado.ok) {
          alSalirBien?.(resultado);
        } else {
          setError(resultado.error);
          alFallar?.(resultado);
        }
        router.refresh();
      } catch {
        setError("Se perdió la conexión y no sabemos si quedó guardado. Si lo repites, revisa después que no quede dos veces.");
      } finally {
        enCurso.current = false;
      }
    });
  }
  return { pendiente, error, setError, correr };
}
