"use client";

import { Button } from "@/components/ui/button";
import { buscarEnElAudioAccion } from "@/app/(app)/media/grabaciones/acciones-cruce";
import { num } from "@/lib/format";
import type { CruceDeCrudo } from "@/lib/media/cruce-de-crudo";
import { enMarcha } from "@/lib/media/hallazgos-del-cruce";
import type { CrudoVista, GrabacionVista } from "@/lib/media/tipos-de-grabacion";
import { ErrorDeAccion, useAccionDeMedia } from "./dialogo-de-media";
import { RefrescarLaCola } from "./refrescar-la-cola";

/** Pedir que se busquen los guiones en el audio y ver cómo va, un renglón por crudo. */
export function BuscarEnElAudio({ crudos, busqueda: { disponible, cruces } }: { crudos: CrudoVista[] } & Pick<GrabacionVista, "busqueda">) {
  if (!disponible || crudos.length === 0) return null;
  const andando = cruces.filter(enMarcha);
  return (
    <div className="divide-y rounded-xl bg-card px-3 shadow-tarjeta">
      {crudos.map((crudo, i) => (
        <BusquedaDeCrudo key={crudo.id} crudoId={crudo.id} nombre={crudos.length > 1 ? `Crudo ${i + 1}` : null} cruce={cruces.find((cruce) => cruce.crudoId === crudo.id)} />
      ))}
      {andando.length > 0 ? <RefrescarLaCola cadaSegundos={andando.every((cruce) => cruce.motivo !== null) ? 300 : 60} /> : null}
    </div>
  );
}

function BusquedaDeCrudo({ crudoId, nombre, cruce }: { crudoId: string; nombre: string | null; cruce: CruceDeCrudo | undefined }) {
  const accion = useAccionDeMedia();
  const boton = (texto: string, variante: "outline" | "ghost") => (
    <Button
      type="button"
      variant={variante}
      className="min-h-11 sm:min-h-9"
      aria-label={nombre ? `${texto}, ${nombre}` : undefined}
      disabled={accion.pendiente}
      onClick={() => accion.correr(() => buscarEnElAudioAccion(crudoId), null)}
    >
      {texto}
    </Button>
  );
  return (
    <div className="space-y-1 py-2">
      <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 text-sm sm:min-h-9">
        {nombre ? <span className="font-medium">{nombre}</span> : null}
        {!cruce ? boton("Buscar en el audio", "outline") : enMarcha(cruce) ? (
          <Avance avance={cruce.avance} motivo={cruce.motivo} nombre={nombre} />
        ) : cruce.estado === "fallo" ? (
          <>
            <span className="min-w-0 flex-1 basis-48 break-words">{cruce.motivo}</span>
            {boton("Reintentar", "outline")}
          </>
        ) : (
          <>
            {cruce.ilegibles > 0 ? <span className="text-muted-foreground">{num(cruce.ilegibles)} {cruce.ilegibles === 1 ? "video no se pudo oír" : "videos no se pudieron oír"}</span> : null}
            {boton("Buscar otra vez", "ghost")}
          </>
        )}
      </div>
      <ErrorDeAccion error={accion.error} />
    </div>
  );
}

function Avance({ avance, motivo, nombre }: Pick<CruceDeCrudo, "avance" | "motivo"> & { nombre: string | null }) {
  const texto = avance ? `${num(avance.oidos)} de ${num(avance.total)}` : null;
  return (
    <>
      {avance ? (
        <>
          <div
            role="progressbar"
            aria-label={nombre ? `Búsqueda en el ${nombre}` : "Búsqueda en el audio"}
            aria-valuemin={0}
            aria-valuemax={avance.total}
            aria-valuenow={avance.oidos}
            aria-valuetext={texto ?? undefined}
            className="h-2.5 min-w-24 flex-1 overflow-hidden rounded-full bg-muted sm:max-w-xs"
          >
            <div className="h-full rounded-full bg-marca" style={{ width: `${avance.total > 0 ? (avance.oidos / avance.total) * 100 : 0}%` }} />
          </div>
          <span className="tabular-nums">{texto}</span>
        </>
      ) : motivo ? null : <span className="text-muted-foreground">En cola</span>}
      {motivo ? <span className="min-w-0 basis-full break-words text-muted-foreground">{motivo}</span> : null}
    </>
  );
}
