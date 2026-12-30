"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { textoDeGuionAccion } from "@/app/(app)/media/grabaciones/acciones";

/** El guion entero. La pantalla solo trae cómo empieza: el resto se pide al abrirlo, y mientras llega se lee el comienzo. */
export function TextoDeGuion({ guionId, comienzo }: { guionId: string; comienzo: string }) {
  const [leido, setLeido] = useState<Awaited<ReturnType<typeof textoDeGuionAccion>> | null>(null);
  const [intento, setIntento] = useState(0);
  useEffect(() => {
    let vigente = true;
    textoDeGuionAccion(guionId)
      .catch(() => ({ ok: false as const, error: "No pudimos traer el guion. Revisa tu conexión." }))
      .then((resultado) => vigente && setLeido(resultado));
    return () => {
      vigente = false;
    };
  }, [guionId, intento]);
  return (
    <div className="space-y-3 text-sm" aria-busy={leido === null}>
      <p className="max-w-prose leading-relaxed break-words whitespace-pre-wrap">{leido?.ok ? leido.texto : comienzo}</p>
      {leido === null ? <p className="text-muted-foreground" role="status">Cargando el resto</p> : null}
      {leido && !leido.ok ? (
        <div role="alert" className="flex flex-wrap items-center gap-2">
          <p className="text-destructive">{leido.error}</p>
          <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" onClick={() => { setLeido(null); setIntento(intento + 1); }}>Reintentar</Button>
        </div>
      ) : null}
    </div>
  );
}
