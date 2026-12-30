"use client";

import { useEffect, useState } from "react";
import { loQueSeOyoAccion } from "@/app/(app)/media/grabaciones/acciones-cruce";
import { linkDelVideo } from "@/lib/media/crudo-de-pieza";
import { claveDeToma, type Hallazgo, type TomaHallada } from "@/lib/media/hallazgos-del-cruce";
import { aMinutos } from "@/lib/media/minutos";
import type { CrudoVista } from "@/lib/media/tipos-de-grabacion";
import { EnlaceExterno } from "./dialogo-de-media";
import { RenglonDePanel } from "./panel-lateral";

/**
 * Lo que el cruce encontró de un guion: qué se oyó, en qué video y, si se dijo varias veces, cuál toma va. `toma`: la que se lee.
 * `escogida`: la que tiene la fila; puede no tener ninguna, o una que cambió al buscar otra vez.
 */
export function TomasDelGuion({ guionId, hallazgo, toma, escogida, crudos, onEscoger }: { guionId: string; hallazgo: Hallazgo; toma: TomaHallada; escogida: TomaHallada | null; crudos: CrudoVista[]; onEscoger: (toma: TomaHallada) => void }) {
  const clave = escogida && claveDeToma(escogida);
  const cambio = clave !== null && !hallazgo.tomas.some((una) => claveDeToma(una) === clave);
  const dondeEsta = ({ crudoId, nombre, desdeSeg, hastaSeg }: TomaHallada) =>
    [crudos.length > 1 ? `Crudo ${crudos.findIndex((crudo) => crudo.id === crudoId) + 1}` : null, nombre, `${aMinutos(desdeSeg)} a ${aMinutos(hastaSeg)}`].filter(Boolean).join(" · ");
  return (
    <>
      <RenglonDePanel titulo="Se oyó">
        <SeOyo key={claveDeToma(toma)} guionId={guionId} toma={toma} />
        <p className="flex flex-wrap gap-x-3 text-sm">
          <EnlaceExterno href={linkDelVideo(toma.videoId)}>Abrir el video</EnlaceExterno>
          <span className="min-w-0 break-words text-muted-foreground">{dondeEsta(toma)}</span>
        </p>
        {hallazgo.seParece ? <p className="text-sm text-muted-foreground">Se parece al {hallazgo.seParece}</p> : null}
      </RenglonDePanel>
      {hallazgo.tomas.length > 1 || (cambio && hallazgo.tomas.length > 0) ? (
        <RenglonDePanel titulo="Tomas">
          <div role="radiogroup" aria-label="Tomas">
            {hallazgo.tomas.map((una) => (
              <label key={claveDeToma(una)} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm sm:min-h-9">
                <input type="radio" name={`toma-${guionId}`} className="size-4 shrink-0 accent-primary" checked={claveDeToma(una) === clave} onChange={() => onEscoger(una)} />
                <span className="min-w-0 break-words">{dondeEsta(una)}</span>
              </label>
            ))}
          </div>
        </RenglonDePanel>
      ) : null}
    </>
  );
}

function SeOyo({ guionId, toma: { crudoId, videoId, desdeSeg, hastaSeg } }: { guionId: string; toma: TomaHallada }) {
  const [oido, setOido] = useState<string | null>(null);
  useEffect(() => {
    let sigue = true;
    const guardar = (texto: string) => {
      if (sigue) setOido(texto);
    };
    loQueSeOyoAccion(crudoId, guionId, { videoId, desdeSeg, hastaSeg }).then(
      (r) => guardar(r.ok ? r.texto : r.error),
      () => guardar("No se pudo leer lo que se oyó. Cierra y vuelve a abrir."),
    );
    return () => {
      sigue = false;
    };
  }, [guionId, crudoId, videoId, desdeSeg, hastaSeg]);
  return <p className="max-w-prose text-sm leading-relaxed break-words" aria-live="polite">{oido ?? "Leyendo…"}</p>;
}
