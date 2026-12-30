"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { quitarCambioDeUnDiaAccion, quitarNormaAccion } from "@/app/(app)/media/parrilla/acciones";
import { sumarDias } from "@/lib/dias-habiles";
import { fecha, horaSuelta, num } from "@/lib/format";
import type { CreadorConParrilla, TipoVista } from "@/lib/media/cargar-normas";
import { tramosDesde } from "@/lib/media/espacios-del-dia";
import type { NormaGuardada } from "@/lib/media/normas";
import { cuantosPorTipo, diaDe, type Semana } from "@/lib/media/semana";
import { DialogoDeMedia, ErrorDeAccion, useAccionDeMedia } from "./dialogo-de-media";

/** Qué horario rige y cuáles vienen, por fechas, y los días que se cambiaron sueltos. Sin nada puesto no ocupa espacio. */
export function NormasPuestas({ creador, tipos, hoy, alEditar }: { creador: CreadorConParrilla; tipos: TipoVista[]; hoy: string; alEditar: (norma: NormaGuardada) => void }) {
  const { normas, cambios } = creador.parrilla;
  const { pendiente, error, correr } = useAccionDeMedia();
  const [porQuitar, setPorQuitar] = useState<NormaGuardada | null>(null);
  const tramos = tramosDesde(normas, hoy);
  const nombreDe = (tipoId: string) => tipos.find((tipo) => tipo.id === tipoId)?.nombre ?? "Tipo borrado";

  function resumen(semana: Semana | undefined): string {
    const cuenta = [...cuantosPorTipo(semana ?? [])];
    return cuenta.length === 0 ? "No se publica nada." : `Por semana: ${cuenta.map(([tipoId, n]) => `${num(n)} de ${nombreDe(tipoId)}`).join(", ")}.`;
  }

  // Con un solo horario que ya viene rigiendo no hay nada que cambiar ni quitar: es el de la rejilla.
  const hayPuestas = normas.some((norma) => norma.desde >= hoy);
  return (
    <>
      {hayPuestas ? (
        <section className="space-y-2 border-t pt-3">
          <h3 className="text-sm font-medium">Horarios puestos</h3>
          <ul className="divide-y">
            {tramos.map(({ desde, norma }, i) => {
              const hasta = tramos[i + 1] ? sumarDias(tramos[i + 1].desde, -1) : null;
              const primeraVez = tramos.findIndex((tramo) => tramo.norma === norma) === i;
              return (
                <li key={desde} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
                  <div className="min-w-0 flex-1 basis-52 text-sm">
                    <p>{desde === hoy ? "Rige hoy" : `Desde el ${fecha(desde)}`}{hasta ? `, hasta el ${fecha(hasta)}` : ""}</p>
                    <p className="text-muted-foreground">{!primeraVez && norma ? "Vuelve uno de los anteriores. " : ""}{resumen(norma?.espacios)}</p>
                  </div>
                  {norma && norma.desde >= hoy && primeraVez ? (
                    <span className="flex gap-1">
                      <Button type="button" variant="ghost" className="min-h-11 sm:min-h-8" aria-label={`Cambiar el horario que empieza el ${fecha(norma.desde)}`} onClick={() => alEditar(norma)}>Cambiar</Button>
                      <Button type="button" variant="ghost" className="min-h-11 sm:min-h-8" aria-label={`Quitar el horario que empieza el ${fecha(norma.desde)}`} onClick={() => setPorQuitar(norma)}>Quitar</Button>
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {cambios.length > 0 ? (
        <section className="space-y-2 border-t pt-3">
          <h3 className="text-sm font-medium">Cambios de un solo día</h3>
          <ul className="divide-y">
            {cambios.map((cambio) => (
              <li key={cambio.id} className="flex items-center justify-between gap-3 py-1 text-sm">
                <p className="min-w-0 break-words first-letter:uppercase">
                  {diaDe(cambio.fecha).largo} {fecha(cambio.fecha)}, {horaSuelta(cambio.espacio.hora)}: {cambio.tipoId ? nombreDe(cambio.tipoId) : "cerrado"}
                </p>
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-11 sm:min-h-8"
                  disabled={pendiente}
                  aria-label={`Quitar el cambio de las ${horaSuelta(cambio.espacio.hora)} el ${fecha(cambio.fecha)}`}
                  onClick={() => correr(() => quitarCambioDeUnDiaAccion(cambio.id), "Cambio quitado")}
                >
                  Quitar
                </Button>
              </li>
            ))}
          </ul>
          {porQuitar ? null : <ErrorDeAccion error={error} />}
        </section>
      ) : null}

      {porQuitar ? (
        <DialogoDeMedia titulo="Quitar este horario" descripcion={`El que empieza el ${fecha(porQuitar.desde)} deja de estar puesto. Si había uno antes, vuelve a regir.`} onCerrar={() => setPorQuitar(null)}>
          <ErrorDeAccion error={error} />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setPorQuitar(null)}>Volver</Button>
            <Button type="button" variant="destructive" disabled={pendiente} onClick={() => correr(() => quitarNormaAccion(porQuitar.id), "Horario quitado", () => setPorQuitar(null))}>Quitar</Button>
          </DialogFooter>
        </DialogoDeMedia>
      ) : null}
    </>
  );
}
