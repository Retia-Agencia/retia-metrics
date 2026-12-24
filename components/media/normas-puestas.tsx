"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { quitarCambioDeUnDiaAccion, quitarNormaAccion } from "@/app/(app)/media/parrilla/acciones";
import { sumarDias } from "@/lib/dias-habiles";
import { fecha, horaSuelta, num } from "@/lib/format";
import type { CreadorConParrilla, TipoVista } from "@/lib/media/cargar-normas";
import { espaciosDelDia, tramosDesde } from "@/lib/media/espacios-del-dia";
import type { NormaGuardada } from "@/lib/media/normas";
import { cuantosPorTipo, diaDe, type Semana } from "@/lib/media/semana";
import { DialogoDeMedia, ErrorDeAccion, useAccionDeMedia } from "./dialogo-de-media";
import { DialogoDeUnDia } from "./dialogo-de-un-dia";
import { Bloque, Vacio } from "./piezas-para-editar";

/** Qué semana rige y cuáles vienen, por fechas, y los días que se cambiaron sueltos. */
export function NormasPuestas({ creador, tipos, hoy, alEditar }: { creador: CreadorConParrilla; tipos: TipoVista[]; hoy: string; alEditar: (norma: NormaGuardada) => void }) {
  const { normas, cambios } = creador.parrilla;
  const { pendiente, error, correr } = useAccionDeMedia();
  const [porQuitar, setPorQuitar] = useState<NormaGuardada | null>(null);
  const [unDia, setUnDia] = useState(false);
  const tramos = tramosDesde(normas, hoy);
  const nombreDe = (tipoId: string) => tipos.find((tipo) => tipo.id === tipoId)?.nombre ?? "Tipo borrado";

  function resumen(semana: Semana | undefined): string {
    const cuenta = [...cuantosPorTipo(semana ?? [])];
    return cuenta.length === 0 ? "No se publica nada." : `Por semana: ${cuenta.map(([tipoId, n]) => `${num(n)} de ${nombreDe(tipoId)}`).join(", ")}.`;
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Bloque titulo="Las semanas que están puestas">
        {normas.length === 0 ? <Vacio>Todavía no hay ninguna.</Vacio> : (
          <ul className="divide-y">
            {tramos.map(({ desde, norma }, i) => {
              const hasta = tramos[i + 1] ? sumarDias(tramos[i + 1].desde, -1) : null;
              const primeraVez = tramos.findIndex((tramo) => tramo.norma === norma) === i;
              return (
                <li key={desde} className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1 basis-52">
                    <h3 className="text-sm font-medium">
                      {desde === hoy ? "Rige hoy" : `Desde el ${fecha(desde)}`}{hasta ? `, hasta el ${fecha(hasta)}` : ""}
                    </h3>
                    <p className="text-sm text-muted-foreground">{!primeraVez && norma ? "Vuelve una de las anteriores. " : ""}{resumen(norma?.espacios)}</p>
                  </div>
                  {norma && norma.desde > hoy && primeraVez ? (
                    <span className="flex gap-2">
                      <Button type="button" variant="outline" className="min-h-11 sm:min-h-8" aria-label={`Cambiar la semana que empieza el ${fecha(norma.desde)}`} onClick={() => alEditar(norma)}>Cambiar</Button>
                      <Button type="button" variant="ghost" className="min-h-11 sm:min-h-8" aria-label={`Quitar la semana que empieza el ${fecha(norma.desde)}`} onClick={() => setPorQuitar(norma)}>Quitar</Button>
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Bloque>

      <Bloque titulo="Cambios de un solo día" descripcion="Un festivo sin publicar, un video de más. La semana no se toca.">
        {cambios.length > 0 ? (
          <ul className="divide-y">
            {cambios.map((cambio) => (
              <li key={cambio.id} className="flex items-center justify-between gap-3 py-2 first:pt-0">
                <p className="min-w-0 text-sm break-words">
                  <span className="block font-medium first-letter:uppercase">{diaDe(cambio.fecha).largo} {fecha(cambio.fecha)}</span>
                  <span className="block text-muted-foreground">
                    {cambio.espacio.nombre}, {horaSuelta(cambio.espacio.hora)}: {cambio.tipoId ? nombreDe(cambio.tipoId) : "cerrado"}
                  </span>
                </p>
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-11 sm:min-h-8"
                  disabled={pendiente}
                  aria-label={`Quitar el cambio de ${cambio.espacio.nombre} el ${fecha(cambio.fecha)}`}
                  onClick={() => correr(() => quitarCambioDeUnDiaAccion(cambio.id), "Cambio quitado")}
                >
                  Quitar
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        <Button type="button" variant="outline" className="min-h-11 sm:min-h-8" disabled={!tipos.some((tipo) => tipo.activo)} onClick={() => setUnDia(true)}>Cambiar un día</Button>
        {porQuitar ? null : <ErrorDeAccion error={error} />}
      </Bloque>

      {unDia ? <DialogoDeUnDia creador={creador} espaciosDe={(dia) => espaciosDelDia(dia, creador.parrilla)} tipos={tipos} hoy={hoy} onCerrar={() => setUnDia(false)} /> : null}
      {porQuitar ? (
        <DialogoDeMedia titulo="Quitar esta semana" descripcion={`La que empieza el ${fecha(porQuitar.desde)} deja de estar puesta y sigue rigiendo la anterior.`} onCerrar={() => setPorQuitar(null)}>
          <ErrorDeAccion error={error} />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setPorQuitar(null)}>Volver</Button>
            <Button type="button" variant="destructive" disabled={pendiente} onClick={() => correr(() => quitarNormaAccion(porQuitar.id), "Semana quitada", () => setPorQuitar(null))}>Quitar</Button>
          </DialogFooter>
        </DialogoDeMedia>
      ) : null}
    </div>
  );
}
