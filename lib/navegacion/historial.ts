"use client";

import { useRouter } from "next/navigation";
import { cierreDejaElHistorialIgual, type Paso } from "./volver";

interface Navegacion {
  currentEntry: { index: number } | null;
  entries(): { key: string; index: number; url: string | null }[];
  traverseTo(key: string): unknown;
}

/** Un navegador sin la Navigation API no dice que hay atras: ahi cada quien usa su enlace. */
const navegacion = () => (window as Window & { navigation?: Navegacion }).navigation;

export function pasosAnteriores(): Paso[] {
  const nav = navegacion();
  const actual = nav?.currentEntry?.index ?? 0;
  return (nav?.entries() ?? []).flatMap(({ key, index, url }) => (index < actual && url ? [{ key, url }] : []));
}

export const retrocederA = (key: string) => void navegacion()?.traverseTo(key);

/** Cierra una ficha que vive en la direccion (`?video=`) sin dejar pasos en el historial. `href` es la pantalla sin ella. */
export function useCerrarFicha(): (href: string) => void {
  const router = useRouter();
  return (href) => {
    if (cierreDejaElHistorialIgual(pasosAnteriores(), window.location.href, href)) router.back();
    else router.replace(href, { scroll: false });
  };
}
