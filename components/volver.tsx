"use client";

import { Enlace } from "@/components/enlace";
import { pasosAnteriores, retrocederA } from "@/lib/navegacion/historial";
import { accionDeVolver, destinoDeVolver } from "@/lib/navegacion/volver";

/**
 * El enlace "← {lista}" de la cabecera de una ficha (ticket 174, A-57). El origen viaja en
 * `desde` (ruta validada por `destinoDeVolver`); sin un `desde` valido, cae a `porDefecto`
 * (la lista natural del objeto). Un clic normal vuelve por el historial a la
 * ultima pantalla distinta de esta; el `href` sigue disponible para abrir en otra pestaña o sin JS.
 *
 * El estilo es el mismo que tenian los "← Volver a los deals/leads" de las dos fichas.
 */
export function Volver({
  desde,
  porDefecto,
}: {
  desde?: string;
  porDefecto: { href: string; etiqueta: string };
}) {
  const destino = destinoDeVolver(desde, porDefecto);

  return (
    <Enlace precarga="nunca"
      href={destino.href}
      onClick={(event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const accion = accionDeVolver(pasosAnteriores(), window.location.href, destino.href);
        // Sin entrada previa de la app, el Link navega solo a su href (destino de respaldo).
        if (accion.tipo !== "atras") return;
        event.preventDefault();
        retrocederA(accion.key);
      }}
      className="inline-block text-sm text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      ← {destino.etiqueta}
    </Enlace>
  );
}
