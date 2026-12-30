"use client";

import { useState, type ReactNode } from "react";
import { Enlace } from "@/components/enlace";
import { repiteElComienzo } from "@/lib/media/guion-de-video";
import { cn } from "@/lib/utils";

/**
 * La imagen de un video o, si no hay o ya venció, cómo empieza su guion. El alto y el ancho los pone quien la usa
 * (`className`); la proporción es 4:5.
 */
export function Miniatura({ url, texto, className }: { url?: string | null; texto?: string | null; className?: string }) {
  // La dirección que falló, no un sí o no: si llega otra, se vuelve a intentar.
  const [fallo, setFallo] = useState<string | null>(null);
  // La que falló antes de que React tomara la página ya no avisa por `onError`: se le pregunta al montarla.
  const revisar = (img: HTMLImageElement | null) => {
    if (url && img?.complete && img.naturalWidth === 0) setFallo(url);
  };
  return (
    <span aria-hidden className={cn("relative block aspect-4/5 shrink-0 overflow-hidden rounded-lg bg-marca-suave", className)}>
      {url && url !== fallo ? (
        // eslint-disable-next-line @next/next/no-img-element -- viene de Instagram, TikTok o del almacén: optimizarla exigiría abrir la lista de dominios.
        <img ref={revisar} src={url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFallo(url)} className="absolute inset-0 size-full object-cover" />
      ) : (
        <span data-sin-imagen className="absolute inset-0 overflow-hidden p-[8%] text-[0.625rem] leading-tight break-words text-marca-texto">{texto}</span>
      )}
    </span>
  );
}

type Destino = { href: string; alAbrir?: never } | { alAbrir: () => void; href?: never };

/**
 * La tarjeta de un video en cualquier pantalla de Media. `carta`: la imagen manda, para escoger entre muchos (con
 * `seleccionada` y `numero` si se escogen varios). `fila`: imagen pequeña y texto al lado, para listas. `mini`: sin imagen, para
 * columnas angostas.
 */
export function TarjetaDeVideo({
  titulo,
  orden,
  miniaturaUrl,
  texto,
  tamano = "carta",
  distintivo,
  pie,
  seleccionada,
  numero,
  className,
  ...destino
}: {
  titulo: string;
  /** Su lugar en la lista, delante del título. */
  orden?: number;
  miniaturaUrl?: string | null;
  /** Cómo empieza el guion: es lo que se ve cuando no hay imagen. */
  texto?: string | null;
  tamano?: "carta" | "fila" | "mini";
  /** Un `Badge` sobre la imagen o, sin una grande, bajo el título. */
  distintivo?: ReactNode;
  /** Creador, tipo, fecha: una línea. */
  pie?: ReactNode;
  /** Sin definir, la tarjeta abre algo. Definida, es una opción que se marca y se desmarca. */
  seleccionada?: boolean;
  /** El lugar en que quedó escogida. */
  numero?: number;
  className?: string;
} & Destino) {
  const repetido = repiteElComienzo(titulo, texto);
  const nombre = orden === undefined ? titulo : `${orden}. ${titulo}`;
  const contenido = tamano === "carta" ? (
    <>
      <span className="relative block">
        {/* La franja de arriba queda siempre libre: ahí van el número y el distintivo, y al escoger la carta el texto no se mueve. */}
        <Miniatura url={miniaturaUrl} texto={texto} className="w-full [&>span]:pt-10 [&>span]:text-xs" />
        {distintivo ? <span className="absolute top-2 right-2">{distintivo}</span> : null}
        {numero !== undefined ? (
          <span className="cifra absolute top-2 left-2 grid size-7 place-items-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">{numero}</span>
        ) : null}
      </span>
      {/* Sin imagen, el comienzo ya se lee arriba: abajo queda solo como nombre de la carta para el lector de pantalla. */}
      <span className={cn("line-clamp-2 text-sm font-medium break-words", repetido && "group-has-[[data-sin-imagen]]/tarjeta:sr-only")}>{nombre}</span>
      {pie ? <span className="block text-xs text-muted-foreground">{pie}</span> : null}
    </>
  ) : (
    <>
      {/* En la miniatura de una fila el texto no se alcanza a leer: si repite el título, la que sobra es ella. */}
      {tamano === "fila" && (miniaturaUrl || !repetido) ? <Miniatura url={miniaturaUrl} texto={texto} className="w-12 rounded-md [&>span]:text-[0.5rem]" /> : null}
      <span className="min-w-0 flex-1 space-y-1">
        <span className="line-clamp-2 text-sm leading-snug font-medium break-words">{nombre}</span>
        {pie ? <span className="block text-xs text-muted-foreground">{pie}</span> : null}
        {distintivo ? <span className="block">{distintivo}</span> : null}
      </span>
    </>
  );
  const clases = cn(
    "group/tarjeta w-full rounded-xl bg-card p-2 text-left shadow-tarjeta outline-none transition-shadow duration-150 hover:ring-2 hover:ring-marca/40 focus-visible:ring-3 focus-visible:ring-ring/50",
    tamano === "carta" ? "grid content-start gap-2" : "flex items-start gap-2.5",
    seleccionada && "ring-2 ring-marca hover:ring-marca",
    className,
  );
  return destino.href !== undefined ? (
    <Enlace precarga="nunca" scroll={false} href={destino.href} className={clases}>{contenido}</Enlace>
  ) : (
    <button type="button" onClick={destino.alAbrir} aria-pressed={seleccionada} className={clases}>{contenido}</button>
  );
}
