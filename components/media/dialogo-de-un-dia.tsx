"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cambiarCadaSemanaAccion, cambiarUnDiaAccion } from "@/app/(app)/media/parrilla/acciones";
import { fecha as fechaLegible, horaSuelta } from "@/lib/format";
import type { CreadorConParrilla, TipoVista } from "@/lib/media/cargar-normas";
import { espaciosDelDia, type EspacioDelDia } from "@/lib/media/espacios-del-dia";
import { diaDe } from "@/lib/media/semana";
import { DialogoDeMedia, ErrorDeAccion, Etiqueta, campoSelect, useAccionDeMedia } from "./dialogo-de-media";

const CERRADO = "";

/** Abre, cambia o cierra un espacio en una fecha, solo ese día o todas las semanas desde ahí. Con `inicial`, el día y el espacio ya vienen escogidos. */
export function DialogoDeUnDia({
  creador,
  tipos,
  hoy,
  inicial,
  onCerrar,
}: {
  creador: Pick<CreadorConParrilla, "id" | "nombre"> & Partial<Pick<CreadorConParrilla, "parrilla">>;
  tipos: Pick<TipoVista, "id" | "nombre" | "activo">[];
  hoy: string;
  /** Sin `espacio` abre uno nuevo. */
  inicial?: { dia: string; espacio: EspacioDelDia | null };
  onCerrar: () => void;
}) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const activos = tipos.filter((tipo) => tipo.activo);
  const [nuevo] = useState(() => ({ id: crypto.randomUUID() as string, nombre: "Extra", hora: "15:00", tipoId: activos[0]?.id ?? CERRADO }));
  // Uno por día escogido: repetir el guardado cae en el mismo espacio, y otro día no pisa el que ya se creó.
  const [idNuevo, setIdNuevo] = useState<string>(() => crypto.randomUUID());
  const [dia, setDia] = useState(inicial?.dia ?? hoy);
  const [espacio, setEspacio] = useState<EspacioDelDia>(inicial?.espacio ?? nuevo);
  const [cadaSemana, setCadaSemana] = useState(false);

  const delDia = inicial?.espacio ? [inicial.espacio] : dia && creador.parrilla ? espaciosDelDia(dia, creador.parrilla) : [];
  const esNuevo = espacio.id === nuevo.id;
  const seOfrecen = tipos.filter((tipo) => tipo.activo || tipo.id === delDia.find((e) => e.id === espacio.id)?.tipoId);
  const nombreDe = (tipoId: string) => tipos.find((tipo) => tipo.id === tipoId)?.nombre ?? "Tipo borrado";

  return (
    <DialogoDeMedia titulo={inicial ? (esNuevo ? `Abrir un espacio de ${creador.nombre}` : `Cambiar «${espacio.nombre}» de ${creador.nombre}`) : `Cambiar un día de ${creador.nombre}`} onCerrar={onCerrar}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          const { tipoId, ...suyo } = espacio;
          const entrada = { creadorId: creador.id, fecha: dia, espacio: { id: suyo.id, nombre: suyo.nombre, hora: suyo.hora }, tipoId: tipoId || null };
          correr(() => (cadaSemana ? cambiarCadaSemanaAccion({ ...entrada, idNuevo }) : cambiarUnDiaAccion(entrada)), "Cambio guardado", onCerrar);
        }}
      >
        {inicial ? null : (
          <>
            <Etiqueta texto="Día">
              <Input
                type="date"
                className="h-11 sm:h-9"
                min={hoy}
                value={dia}
                onChange={(e) => {
                  setDia(e.target.value);
                  setIdNuevo(crypto.randomUUID());
                  // Los espacios de otro día son otros.
                  if (!esNuevo) setEspacio(nuevo);
                }}
                required
              />
            </Etiqueta>
            <Etiqueta texto="Espacio">
              <select className={campoSelect} value={espacio.id} onChange={(e) => setEspacio(delDia.find((suyo) => suyo.id === e.target.value) ?? nuevo)}>
                <option value={nuevo.id}>Abrir uno nuevo</option>
                {delDia.map((suyo) => <option key={suyo.id} value={suyo.id}>{suyo.nombre}, {horaSuelta(suyo.hora)}: {nombreDe(suyo.tipoId)}</option>)}
              </select>
            </Etiqueta>
          </>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {esNuevo ? (
            <Etiqueta texto="Nombre">
              <Input className="h-11 sm:h-9" maxLength={40} value={espacio.nombre} onChange={(e) => setEspacio({ ...espacio, nombre: e.target.value })} required />
            </Etiqueta>
          ) : null}
          <Etiqueta texto="Hora">
            <Input type="time" className="h-11 sm:h-9" value={espacio.hora} onChange={(e) => setEspacio({ ...espacio, hora: e.target.value })} required />
          </Etiqueta>
          <Etiqueta texto="Qué se publica">
            <select className={campoSelect} value={espacio.tipoId} onChange={(e) => setEspacio({ ...espacio, tipoId: e.target.value })}>
              {esNuevo ? null : <option value={CERRADO}>Nada: cerrar el espacio</option>}
              {seOfrecen.map((tipo) => <option key={tipo.id} value={tipo.id}>{tipo.nombre}</option>)}
            </select>
          </Etiqueta>
        </div>
        {dia ? (
          <fieldset className="space-y-1">
            <legend className="text-xs font-medium text-muted-foreground">Cuándo aplica</legend>
            {[
              { valor: false, texto: `Solo el ${diaDe(dia).largo} ${fechaLegible(dia)}` },
              { valor: true, texto: `Todos los ${diaDe(dia).plural} desde ese día` },
            ].map(({ valor, texto }) => (
              <label key={texto} className="flex min-h-11 items-center gap-2 text-sm sm:min-h-8">
                <input type="radio" name="cuando" className="size-4 accent-primary" checked={cadaSemana === valor} onChange={() => setCadaSemana(valor)} />
                {texto}
              </label>
            ))}
            {cadaSemana ? <p className="text-xs text-muted-foreground">También cambia las semanas que ya están puestas para después.</p> : null}
          </fieldset>
        ) : null}
        <ErrorDeAccion error={error} />
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onCerrar}>Volver</Button>
          <Button type="submit" disabled={pendiente}>Guardar</Button>
        </DialogFooter>
      </form>
    </DialogoDeMedia>
  );
}
