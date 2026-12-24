"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { comprimirComprobante, prepararParaPush } from "@/lib/archivos/comprimir";
import type { TipoPermitido } from "@/lib/archivos/reglas";

type ResultadoDeSubida =
  | { ok: true; archivoId: string; subida: { url: string; metodo: "PUT"; cabeceras: Record<string, string> } }
  | { ok: false; error: string };

export function SubirArchivo({
  pedirSubida,
  alSubir,
  alFallarSubida,
  varios = false,
  conCamara = true,
  paraPush = false,
  textoDelBoton = "Elegir archivo",
  textoDeExito = () => "Comprobante guardado.",
  ayuda = "Imagen o PDF, máximo 5 MB.",
}: {
  pedirSubida(meta: { tipoMime: TipoPermitido; bytes: number }): Promise<ResultadoDeSubida>;
  /** Recibe el id del archivo y el nombre del archivo ya preparado (una imagen sale como .jpg). */
  alSubir(archivoId: string, nombre: string): void | Promise<void>;
  /** El almacén no recibió el archivo. No se llama si el archivo no sirve (tipo, tamaño) ni si falla `alSubir`. */
  alFallarSubida?(): void;
  /** Varios archivos a la vez, uno tras otro: el que falla dice su nombre y no detiene a los demás. */
  varios?: boolean;
  /** `capture` abre la cámara en el teléfono y no deja elegir un PDF: solo el comprobante lo quiere. */
  conCamara?: boolean;
  /** Admite además un video MP4: `pedirSubida` recibe su tipo aunque la firma no lo nombre, y el servidor lo revisa. */
  paraPush?: boolean;
  textoDelBoton?: string;
  /** Recibe cuántos archivos se guardaron. */
  textoDeExito?(guardados: number): string;
  ayuda?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [estado, setEstado] = useState<"listo" | "preparando" | "subiendo" | "confirmando">("listo");
  const ocupado = estado !== "listo";

  async function subir(preparado: File): Promise<string> {
    const solicitud = await pedirSubida({ tipoMime: preparado.type as TipoPermitido, bytes: preparado.size });
    if (!solicitud.ok) throw new Error(solicitud.error);

    setEstado("subiendo");
    const respuesta = await fetch(solicitud.subida.url, {
      method: "PUT",
      headers: solicitud.subida.cabeceras,
      body: preparado,
    });
    if (!respuesta.ok) throw new Error("No se pudo subir el archivo.");
    return solicitud.archivoId;
  }

  async function subirUno(archivo: File) {
    setEstado("preparando");
    const preparado = await (paraPush ? prepararParaPush : comprimirComprobante)(archivo);
    const archivoId = await subir(preparado).catch((error: unknown) => {
      alFallarSubida?.();
      throw error;
    });

    setEstado("confirmando");
    await alSubir(archivoId, preparado.name);
  }

  async function seleccionar(archivos: File[]) {
    if (archivos.length === 0) return;
    let guardados = 0;
    const fallos: string[] = [];
    try {
      for (const archivo of archivos) {
        try {
          await subirUno(archivo);
          guardados++;
        } catch (error) {
          const motivo = error instanceof Error ? error.message : "No se pudo subir el archivo.";
          fallos.push(varios ? `${archivo.name}: ${motivo}` : motivo);
        }
      }
      if (guardados > 0) toast.success(textoDeExito(guardados));
      // Un solo aviso, después del éxito: los avisos se apilan y solo el último queda a la vista.
      if (fallos.length > 0) {
        toast.error(<span className="whitespace-pre-line">{fallos.join("\n")}</span>, varios ? { duration: 10000 } : undefined);
      }
    } finally {
      setEstado("listo");
      if (input.current) input.current.value = "";
    }
  }

  const texto = estado === "preparando"
    ? "Preparando…"
    : estado === "subiendo"
      ? "Subiendo…"
      : estado === "confirmando"
        ? "Confirmando…"
        : textoDelBoton;

  return (
    <div className="space-y-2">
      <input
        ref={input}
        className="sr-only"
        type="file"
        accept={paraPush ? "image/*,application/pdf,video/mp4" : "image/*,application/pdf"}
        multiple={varios}
        {...(conCamara ? { capture: "environment" as const } : {})}
        disabled={ocupado}
        onChange={(evento) => void seleccionar(Array.from(evento.target.files ?? []))}
      />
      <Button type="button" onClick={() => input.current?.click()} disabled={ocupado}>
        {texto}
      </Button>
      <p className="text-xs text-muted-foreground">{ayuda}</p>
    </div>
  );
}
