"use client";

import { Button } from "@/components/ui/button";
import { quitarPublicadaAccion } from "@/app/(app)/media/acciones";
import { ErrorDeAccion, useAccionDeMedia } from "./dialogo-de-media";

/** Deshace «Publicar», desde Hoy o desde el panel de la pieza. */
export function TodaviaNoLaPublique({ piezaId, alDeshacer }: { piezaId: string; alDeshacer?: () => void }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  return (
    <>
      <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" disabled={pendiente} onClick={() => correr(() => quitarPublicadaAccion(piezaId), "Ya no está como publicada", alDeshacer)}>
        Todavía no la publiqué
      </Button>
      <ErrorDeAccion error={error} />
    </>
  );
}
