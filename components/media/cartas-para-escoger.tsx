"use client";

import { useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { num } from "@/lib/format";

/** Lo que comparten las pantallas de Media donde se escogen varias cartas: la rejilla, lo escogido y la barra de abajo. */

export function RejillaDeCartas({ children }: { children: ReactNode }) {
  return <ul className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">{children}</ul>;
}

/**
 * Lo escogido, en orden. Guarda la carta entera y no solo su id: al cambiar de página, las de la anterior ya no están en la
 * pantalla. De las que sí están (`aLaVista`) vale la de ahora: la que ya no se puede escoger se suelta sola.
 */
export function useEscogidas<T>({ aLaVista, claveDe, seEscoge }: { aLaVista: readonly T[]; claveDe: (carta: T) => string; seEscoge: (carta: T) => boolean }) {
  const [guardadas, setEscogidas] = useState<readonly T[]>([]);
  const escogidas = guardadas.map((carta) => aLaVista.find((otra) => claveDe(otra) === claveDe(carta)) ?? carta).filter(seEscoge);
  const lugarDe = (clave: string) => escogidas.findIndex((carta) => claveDe(carta) === clave);
  const agregar = (cartas: readonly T[]) =>
    setEscogidas((antes) => [...antes, ...cartas.filter((carta) => !antes.some((otra) => claveDe(otra) === claveDe(carta)))]);
  const quitar = (clave: string) => setEscogidas((antes) => antes.filter((carta) => claveDe(carta) !== clave));
  return {
    escogidas,
    agregar,
    quitar,
    soltar: () => setEscogidas([]),
    /** Lo que `TarjetaDeVideo` necesita para poderse marcar y desmarcar. */
    opcion(carta: T) {
      const lugar = lugarDe(claveDe(carta));
      return {
        seleccionada: lugar >= 0,
        numero: lugar >= 0 ? lugar + 1 : undefined,
        alAbrir: () => (lugar >= 0 ? quitar(claveDe(carta)) : agregar([carta])),
      };
    },
  };
}

/** Pegada abajo mientras haya algo escogido: cuántas van, y qué se hace con ellas (`children`, con una sola acción principal). */
export function BarraDeEscogidas({ cuantas, aviso, onSoltar, children }: { cuantas: number; aviso?: string | null; onSoltar: () => void; children: ReactNode }) {
  if (cuantas === 0) return null;
  return (
    <div className="sticky bottom-2 z-10 space-y-2 rounded-xl bg-card p-2 pl-3 shadow-flotante ring-1 ring-foreground/10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p aria-live="polite" className="flex items-center gap-1 text-sm">
          <span><span className="cifra font-semibold">{num(cuantas)}</span> {cuantas === 1 ? "elegido" : "elegidos"}</span>
          <Button type="button" variant="ghost" className="size-11 sm:size-9" aria-label="No elegir ninguno" onClick={onSoltar}><X aria-hidden /></Button>
        </p>
        <div className="flex items-center gap-2">{children}</div>
      </div>
      {aviso ? <p className="pb-1 text-sm text-muted-foreground">{aviso}</p> : null}
    </div>
  );
}
