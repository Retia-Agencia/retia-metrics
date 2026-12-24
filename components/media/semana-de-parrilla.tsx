"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Enlace } from "@/components/enlace";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { moverAEspacioAccion, pasarAlProximoEspacioAccion } from "@/app/(app)/media/parrilla/acciones";
import { diaCercano, fechaCorta, horaSuelta } from "@/lib/format";
import { hrefDeParrilla } from "@/lib/media/pestanas";
import { diaDe } from "@/lib/media/semana";
import type { EspacioVista, FilaDeSemana, SemanaVista } from "@/lib/media/tipos-de-parrilla";
import { cn } from "@/lib/utils";
import { DialogoDeMedia, ErrorDeAccion, Etiqueta, campoSelect, useAccionDeMedia } from "./dialogo-de-media";
import { DialogoDeUnDia } from "./dialogo-de-un-dia";
import { ESTADOS_DE_ESPACIO, FALTA } from "./estado-de-espacio";
import { tinteDeTipo } from "./tinte-de-tipo";

/**
 * La semana de la parrilla (ticket 326): una fila por creador y una columna por día. En el celular las mismas casillas se
 * leen día por día. El fondo de la casilla dice cómo va; la etiqueta, de qué tipo es. En computador una pieza se arrastra a otro espacio; en cualquier pantalla se mueve desde su casilla.
 */
type Clase = EspacioVista["clase"];
type PiezaMovible = { id: string; nombre: string; aMano: boolean; clase: Clase };
/** Lo que se tocó: un espacio, o una pieza que ese día no tiene espacio. */
type Casilla = { fila: FilaDeSemana; dia: string; espacio: EspacioVista | null; pieza: PiezaMovible | null };

const comoVa = ({ estado, falta, listaEl }: EspacioVista, hoy: string) =>
  falta ? FALTA[falta] : estado === "en_camino" && listaEl ? `Lista ${diaCercano(listaEl, hoy)}` : ESTADOS_DE_ESPACIO[estado].texto;

export function SemanaDeParrilla({ filas, tipos, hoy }: Pick<SemanaVista, "filas" | "tipos"> & { hoy: string }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [abierta, setAbierta] = useState<Casilla | null>(null);
  const [cambiando, setCambiando] = useState<{ fila: FilaDeSemana; dia: string; espacio: EspacioVista | null } | null>(null);
  const [arrastrada, setArrastrada] = useState<(PiezaMovible & { creadorId: string }) | null>(null);
  const dias = filas[0]?.dias.map(({ dia }) => dia) ?? [];

  const recibe = (fila: FilaDeSemana, dia: string, espacio: EspacioVista) =>
    arrastrada !== null && arrastrada.creadorId === fila.creadorId && arrastrada.clase === espacio.clase && dia >= hoy
    && espacio.estado !== "publicada" && espacio.pieza?.id !== arrastrada.id;

  const arrastrar = (fila: FilaDeSemana, pieza: PiezaMovible | null) =>
    pieza && !pendiente
      ? {
          draggable: true,
          onDragStart: (e: React.DragEvent) => {
            // Firefox no empieza a arrastrar sin datos.
            e.dataTransfer.setData("text/plain", pieza.nombre);
            e.dataTransfer.effectAllowed = "move";
            setArrastrada({ ...pieza, creadorId: fila.creadorId });
          },
          onDragEnd: () => setArrastrada(null),
        }
      : {};

  return (
    <>
      <ErrorDeAccion error={error} />
      <div
        aria-busy={pendiente}
        className={cn("space-y-6 lg:grid lg:grid-flow-col lg:grid-cols-[7rem_repeat(7,minmax(0,1fr))] lg:gap-1.5 lg:space-y-0", pendiente && "opacity-60")}
        style={{ gridTemplateRows: `auto repeat(${filas.length}, auto)` }}
      >
        <div className="hidden lg:contents">
          <span />
          {filas.map((fila) => <NombreDeCreador key={fila.creadorId} fila={fila} />)}
        </div>
        {dias.map((dia, i) => (
          <section key={dia} aria-label={`${diaDe(dia).largo} ${fechaCorta(dia)}`} className="space-y-3 lg:contents">
            <h3 aria-current={dia === hoy ? "date" : undefined} className={cn("rounded-lg px-2 py-1 text-sm font-medium first-letter:uppercase lg:text-center lg:text-xs", dia === hoy ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
              {diaDe(dia).largo} {fechaCorta(dia)}
            </h3>
            {filas.map((fila) => {
              const { espacios, sinEspacio } = fila.dias[i];
              return (
                <div key={fila.creadorId} className={cn("min-w-0 space-y-1.5 rounded-lg lg:p-1", dia === hoy && "lg:bg-muted/60")}>
                  {dia >= hoy || espacios.length + sinEspacio.length > 0 ? <p className="text-xs font-medium text-muted-foreground lg:hidden">{fila.creador}</p> : null}
                  {espacios.map((espacio) => {
                    const movible = espacio.pieza && espacio.estado !== "publicada" ? { ...espacio.pieza, clase: espacio.clase } : null;
                    const aqui = recibe(fila, dia, espacio);
                    return (
                      <div
                        key={espacio.id}
                        {...arrastrar(fila, movible)}
                        onDragOver={(e) => { if (aqui) e.preventDefault(); }}
                        onDrop={(e) => {
                          if (!aqui || !arrastrada) return;
                          e.preventDefault();
                          correr(() => moverAEspacioAccion(arrastrada.id, { espacioId: espacio.id, dia }), "Pieza movida");
                          setArrastrada(null);
                        }}
                        className={cn("rounded-lg", movible && "lg:cursor-grab", aqui && "ring-3 ring-ring/50")}
                      >
                        <button
                          type="button"
                          onClick={() => setAbierta({ fila, dia, espacio, pieza: movible })}
                          className={cn("min-h-11 w-full cursor-[inherit] rounded-lg border border-transparent px-2 py-1.5 text-left text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50", ESTADOS_DE_ESPACIO[espacio.estado].celda, espacio.falta && "border-dashed border-tono-peligro")}
                        >
                          <span className="block">{horaSuelta(espacio.hora)}</span>
                          {espacio.pieza ? <span className="line-clamp-2 block font-medium break-words">{espacio.pieza.nombre}</span> : null}
                          <Tipo tipos={tipos} {...(espacio.pieza ?? espacio)} />
                          <span className="block break-words">{comoVa(espacio, hoy)}</span>
                        </button>
                      </div>
                    );
                  })}
                  {sinEspacio.map(({ publicada, ...pieza }) => (
                    <div key={pieza.id} {...arrastrar(fila, publicada ? null : pieza)}>
                      <button
                        type="button"
                        onClick={() => setAbierta({ fila, dia, espacio: null, pieza: publicada ? null : pieza })}
                        disabled={publicada}
                        className={cn("min-h-11 w-full rounded-lg border px-2 py-1.5 text-left text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50", publicada && ESTADOS_DE_ESPACIO.publicada.celda)}
                      >
                        <span className="line-clamp-2 block font-medium break-words">{pieza.nombre}</span>
                        <Tipo tipos={tipos} {...pieza} />
                        <span className="block break-words">{publicada ? "Publicada" : "Sin espacio"}</span>
                      </button>
                    </div>
                  ))}
                  {dia >= hoy ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-11 w-full text-muted-foreground lg:h-7"
                      aria-label={`Abrir un espacio de ${fila.creador} el ${diaDe(dia).largo} ${fechaCorta(dia)}`}
                      onClick={() => setCambiando({ fila, dia, espacio: null })}
                    >
                      <Plus aria-hidden /> Espacio
                    </Button>
                  ) : null}
                </div>
              );
            })}
          </section>
        ))}
      </div>
      {abierta ? (
        <DialogoDeCasilla
          casilla={abierta}
          hoy={hoy}
          onCerrar={() => setAbierta(null)}
          alCambiarEspacio={(espacio) => {
            setCambiando({ fila: abierta.fila, dia: abierta.dia, espacio });
            setAbierta(null);
          }}
        />
      ) : null}
      {cambiando ? (
        <DialogoDeUnDia
          creador={{ id: cambiando.fila.creadorId, nombre: cambiando.fila.creador }}
          tipos={tipos}
          hoy={hoy}
          inicial={cambiando}
          onCerrar={() => setCambiando(null)}
        />
      ) : null}
    </>
  );
}

function Tipo({ tipos, tipoId, tipo }: { tipos: SemanaVista["tipos"]; tipoId: string; tipo: string }) {
  return <span className={cn("my-0.5 block w-fit max-w-full rounded px-1 font-medium break-words", tinteDeTipo(tipos, tipoId))}>{tipo}</span>;
}

function NombreDeCreador({ fila }: { fila: FilaDeSemana }) {
  const sinEspacios = fila.dias.every(({ espacios }) => espacios.length === 0);
  return (
    <div className="space-y-1 py-1 text-sm font-medium break-words">
      <p>{fila.creador}</p>
      {sinEspacios ? (
        <Enlace precarga="al-pasar" href={hrefDeParrilla("normas", { creador: fila.creadorId })} className="text-xs font-normal text-marca-texto underline underline-offset-4">
          Ponle sus espacios
        </Enlace>
      ) : null}
    </div>
  );
}

function DialogoDeCasilla({ casilla, hoy, onCerrar, alCambiarEspacio }: { casilla: Casilla; hoy: string; onCerrar: () => void; alCambiarEspacio: (espacio: EspacioVista) => void }) {
  const { fila, dia, espacio, pieza } = casilla;
  const { pendiente, error, correr } = useAccionDeMedia();
  const [destino, setDestino] = useState("");
  const destinos = pieza ? fila.destinos.filter((d) => d.clase === pieza.clase && d.pieza?.id !== pieza.id) : [];
  const elegido = destinos.find((d) => `${d.dia} ${d.espacioId}` === destino);
  const cuando = `${diaDe(dia).largo} ${fechaCorta(dia)}`;
  return (
    <DialogoDeMedia
      titulo={pieza?.nombre ?? espacio?.pieza?.nombre ?? "Espacio sin pieza"}
      descripcion={espacio ? `${fila.creador}, ${cuando} a las ${horaSuelta(espacio.hora)}, ${espacio.tipo}. ${comoVa(espacio, hoy)}.` : `${fila.creador}, ${cuando}, sin espacio.`}
      onCerrar={onCerrar}
    >
      {pieza ? (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (elegido) correr(() => moverAEspacioAccion(pieza.id, { espacioId: elegido.espacioId, dia: elegido.dia }), "Pieza movida", onCerrar);
          }}
        >
          <Etiqueta texto="Mover a" ayuda={destinos.length === 0 ? "No hay otro espacio para esta clase de contenido en esta semana ni en la que sigue." : undefined}>
            <select className={cn(campoSelect, "h-11 sm:h-9")} value={destino} onChange={(e) => setDestino(e.target.value)} disabled={destinos.length === 0} required>
              <option value="">Elige un espacio</option>
              {destinos.map((d) => (
                <option key={`${d.dia} ${d.espacioId}`} value={`${d.dia} ${d.espacioId}`}>
                  {diaDe(d.dia).largo} {fechaCorta(d.dia)}, {horaSuelta(d.hora)}, {d.tipo}{d.pieza ? `: ahí va «${d.pieza.nombre}»` : ""}
                </option>
              ))}
            </select>
          </Etiqueta>
          {elegido?.pieza ? <p className="text-sm text-muted-foreground">«{elegido.pieza.nombre}» pasa a otro espacio.</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" className="min-h-11 sm:min-h-9" disabled={pendiente || !elegido}>Mover</Button>
            {pieza.aMano ? (
              <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" disabled={pendiente} onClick={() => correr(() => pasarAlProximoEspacioAccion(pieza.id), "Pasa a su próximo espacio", onCerrar)}>
                Pasar al próximo espacio
              </Button>
            ) : null}
          </div>
        </form>
      ) : null}
      <ErrorDeAccion error={error} />
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onCerrar}>Volver</Button>
        {espacio && dia >= hoy && espacio.estado !== "publicada" ? (
          <Button type="button" variant="outline" onClick={() => alCambiarEspacio(espacio)}>Cambiar el espacio</Button>
        ) : null}
      </DialogFooter>
    </DialogoDeMedia>
  );
}
