import { useEffect } from "react";

/** Uno para toda la app: solo hay una pantalla abierta, y el enlace que la abandona puede estar en cualquier parte. */
let hayCambios = false;

/** Mientras `hay` sea verdadero, `Enlace` y el navegador preguntan antes de salir de la pantalla. */
export function useCambiosSinAplicar(hay: boolean): void {
  useEffect(() => {
    if (!hay) return;
    const alCerrar = (evento: BeforeUnloadEvent) => evento.preventDefault();
    hayCambios = true;
    window.addEventListener("beforeunload", alCerrar);
    return () => {
      hayCambios = false;
      window.removeEventListener("beforeunload", alCerrar);
    };
  }, [hay]);
}

/** Falso si la persona prefiere quedarse con lo que no ha aplicado. */
export function seguirSinAplicar(): boolean {
  return !hayCambios || window.confirm("Tienes cambios sin aplicar. Si sigues, se pierden.");
}
