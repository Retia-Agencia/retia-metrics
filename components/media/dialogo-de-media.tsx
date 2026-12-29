"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { ResultadoAccion } from "@/app/(app)/media/acciones";
import { hrefSeguro } from "@/lib/enlaces/guardados";

/** Piezas comunes de los pop-ups de media: marco, campo con etiqueta, link con su desglose y la accion con aviso. */

export const campoSelect = "h-9 w-full rounded-lg border border-border bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export const campoTexto = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

/** Vive abierto mientras esta montado: el padre lo monta al abrir, asi el formulario arranca limpio. */
export function DialogoDeMedia({
  titulo,
  descripcion,
  onCerrar,
  children,
}: {
  titulo: string;
  descripcion?: string;
  onCerrar: () => void;
  children: React.ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          {descripcion ? <DialogDescription>{descripcion}</DialogDescription> : null}
        </DialogHeader>
        <div className="min-w-0 space-y-4">{children}</div>
      </DialogContent>
    </Dialog>
  );
}

export function Etiqueta({ texto, ayuda, children }: { texto: string; ayuda?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="block text-xs font-medium text-muted-foreground">{texto}</span>
      {children}
      {ayuda ? <span className="block text-xs text-muted-foreground">{ayuda}</span> : null}
    </label>
  );
}

export function copiar(texto: string, que: "link" | "guion" = "link") {
  navigator.clipboard.writeText(texto).then(
    () => toast.success(que === "link" ? "Link copiado" : "Guion copiado"),
    () => toast.error(`No se pudo copiar el ${que}`),
  );
}

export function EnlaceExterno({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={hrefSeguro(href)}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1.5 rounded-lg text-sm text-marca-texto underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {children}
      <ExternalLink aria-hidden className="size-3.5 shrink-0" />
      <span className="sr-only">(se abre en otra pestaña)</span>
    </a>
  );
}

/** El error del servidor junto a la acción que lo causó: el aviso flotante se va solo. */
export function ErrorDeAccion({ error }: { error: string | null }) {
  return error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null;
}

const SIN_CONEXION = "Se perdió la conexión y no sabemos si quedó guardado. Si lo repites, revisa después que no quede dos veces.";

/** Corre una server action con aviso de exito o error y refresca la pagina. */
export function useAccionDeMedia() {
  const router = useRouter();
  const [pendiente, empezar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  function correr<R extends ResultadoAccion>(accion: () => Promise<R>, ok: string | null, despues?: (r: Extract<R, { ok: true }>) => void) {
    const avisarError = (texto: string) => {
      setError(texto);
      toast.error(texto);
    };
    setError(null);
    empezar(async () => {
      let r: R;
      try {
        r = await accion();
      } catch (causa) {
        // `fetch` rechaza con TypeError cuando se cae la red; un `redirect` del servidor llega por aquí y tiene que seguir.
        if (!(causa instanceof TypeError)) throw causa;
        // Sin `router.refresh()`: sin red recarga la página entera y se pierde lo escrito.
        avisarError(SIN_CONEXION);
        return;
      }
      if (r.ok) {
        if (ok) toast.success(ok);
        despues?.(r as Extract<R, { ok: true }>);
        router.refresh();
      } else {
        avisarError(r.error);
      }
    });
  }
  return { pendiente, error, correr };
}

/** El link con su boton de copiar y, debajo, cada parametro del UTM con un nombre que se entiende (`desglose` lo arma el servidor). */
export function BloqueDeLink({ red, url, desglose }: { red: string | null; url: string; desglose: { nombre: string; valor: string }[] }) {
  return (
    <div className="space-y-2">
      <p className="break-all rounded-lg border bg-muted/40 p-2 font-mono text-xs">{url}</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        {desglose.map((d) => (
          <div key={d.nombre} className="contents">
            <dt className="text-muted-foreground">{d.nombre}</dt>
            <dd className="break-all font-mono">{d.valor}</dd>
          </div>
        ))}
      </dl>
      <Button type="button" size="sm" variant="outline" aria-label={red ? `Copiar link de ${red}` : undefined} onClick={() => copiar(url)}>Copiar link</Button>
    </div>
  );
}
