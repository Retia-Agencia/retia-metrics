"use client";

import { toast } from "sonner";
import { actualizarAprobacionesAccion, enviarMensajeARevisionAccion } from "@/app/(app)/p/[programa]/programa/acciones-pushes";
import { useAccion } from "@/components/pushes/usar-accion";
import { Button } from "@/components/ui/button";
import { ErrorDeAccion } from "@/components/media/dialogo-de-media";

export function ReintentarEnvio({ versionId }: { versionId: string }) {
  const { pendiente, error, correr } = useAccion();
  return (
    <div className="space-y-1">
      <Button
        type="button" size="sm" variant="outline" disabled={pendiente}
        onClick={() => correr(() => enviarMensajeARevisionAccion(versionId), () => toast.success("Enviado a revisión"))}
      >
        {pendiente ? "Enviando…" : "Volver a enviar"}
      </Button>
      <ErrorDeAccion error={error} />
    </div>
  );
}

export function ActualizarEstados({ programId }: { programId: string }) {
  const { pendiente, error, correr } = useAccion();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button" size="sm" variant="outline" disabled={pendiente}
        onClick={() => correr(() => actualizarAprobacionesAccion(programId), () => toast.success("Estados al día"))}
      >
        {pendiente ? "Consultando…" : "Actualizar"}
      </Button>
      <ErrorDeAccion error={error && `${error} Ves lo último que supimos.`} />
    </div>
  );
}
