"use client";

import { useCallback, useSyncExternalStore } from "react";
import { CircleHelpIcon } from "lucide-react";
import { Enlace } from "@/components/enlace";

const PARAMETRO = "info";
const EVENTO = "info-de-pagina";

/**
 * El estado del Info vive en la URL para que el enlace se comparta, pero se escribe con
 * `history.replaceState` y NO con `router.replace`: éste vuelve a pedirle al servidor la página entera de
 * Hoy (todas las consultas del reporte) en cada gesto. Un evento propio avisa a todos los que lo leen (el
 * botón, el panel y cada "?"), y `useSyncExternalStore` los mantiene al día sin pasar por la red.
 */
const leerDeLaUrl = () => new URLSearchParams(window.location.search).get(PARAMETRO);
const suscribir = (avisar: () => void) => {
  window.addEventListener(EVENTO, avisar);
  window.addEventListener("popstate", avisar);
  return () => {
    window.removeEventListener(EVENTO, avisar);
    window.removeEventListener("popstate", avisar);
  };
};

function escribirEnLaUrl(valor: string | null) {
  const url = new URL(window.location.href);
  if (valor === null) url.searchParams.delete(PARAMETRO);
  else url.searchParams.set(PARAMETRO, valor);
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  window.dispatchEvent(new Event(EVENTO));
}

/** Abre el Info en un apartado desde cualquier cliente (el panel de Configuración, por ejemplo). Sin red. */
export function abrirInfo(seccion: string) {
  escribirEnLaUrl(seccion);
}

function useInfoEnLaUrl() {
  const actual = useSyncExternalStore(suscribir, leerDeLaUrl, () => null);
  const cambiar = useCallback((valor: string | null) => escribirEnLaUrl(valor), []);
  return { actual, cambiar };
}

/** El "?" de una sección: abre el Info directo en su apartado. No se imprime. */
export function EnlaceAInfo({ seccion, etiqueta, href }: { seccion: string; etiqueta: string; href?: string }) {
  const { cambiar } = useInfoEnLaUrl();
  const props = {
    "aria-label": `Cómo se calcula: ${etiqueta}`,
    title: `Cómo se calcula: ${etiqueta}`,
    className: "inline-grid size-5 place-items-center rounded-full text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring print:hidden",
  };
  if (href) {
    return (
      <Enlace precarga="nunca" href={href} {...props}>
        <CircleHelpIcon className="size-4" aria-hidden="true" />
      </Enlace>
    );
  }
  return (
    <button
      type="button"
      onClick={() => cambiar(seccion)}
      {...props}
    >
      <CircleHelpIcon className="size-4" aria-hidden="true" />
    </button>
  );
}
