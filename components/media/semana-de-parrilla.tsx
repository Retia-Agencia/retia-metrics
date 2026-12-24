"use client";

import { useState } from "react";
import { Plus, TriangleAlert } from "lucide-react";
import { Enlace } from "@/components/enlace";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { moverAEspacioAccion, pasarAlProximoEspacioAccion } from "@/app/(app)/media/parrilla/acciones";
import { fechaCorta, horaSuelta } from "@/lib/format";
import { hrefDeFicha, hrefDeParrilla, hrefPorAprobar } from "@/lib/media/pestanas";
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
type Casilla = { fila: FilaDeSemana; dia: string; espacio: EspacioVista | null; pieza: { id: string; nombre: string } | null; movible: PiezaMovible | null };

/** Tiene pieza, pero no va a estar lista ese día. */
const noAlcanza = ({ pieza, falta }: EspacioVista) => pieza !== null && falta !== null;

function comoVa(espacio: EspacioVista): string {
  const { estado, falta, listaEl } = espacio;
  const lista = listaEl && `Lista el ${diaDe(listaEl).corto} ${fechaCorta(listaEl)}`;
  if (falta) return noAlcanza(espacio) ? ["No alcanza", FALTA[falta], lista].filter(Boolean).join(". ") : FALTA[falta];
  return (estado === "en_camino" && lista) || ESTADOS_DE_ESPACIO[estado].texto;
}

export function SemanaDeParrilla({ filas, tipos, hoy }: Pick<SemanaVista, "filas" | "tipos"> & { hoy: string }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [abierta, setAbierta] = useState<Casilla | null>(null);
  const [cambiando, setCambiando] = useState<{ fila: FilaDeSemana; dia: string; espacio: EspacioVista | null } | null>(null);
  const [arrastrada, setArrastrada] = useState<(PiezaMovible & { creadorId: string }) | null>(null);
  const dias = filas[0]?.dias.map(({ dia }) => dia) ?? [];
  const sinNada = (i: number) => filas.every((fila) => fila.dias[i].espacios.length + fila.dias[i].sinEspacio.length === 0);
  // En el celular los días van uno debajo del otro: en la semana actual, los que ya pasaron vacíos solo alejan el de hoy.
  const sobraEnCelular = (dia: string, i: number) => dias.includes(hoy) && dia < hoy && sinNada(i);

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
      {filas.some(sinEspacios) ? (
        <div className="space-y-2 lg:hidden">
          {filas.filter(sinEspacios).map((fila) => <NombreDeCreador key={fila.creadorId} fila={fila} />)}
        </div>
      ) : null}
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
          <section key={dia} aria-label={`${diaDe(dia).largo} ${fechaCorta(dia)}`} className={cn("space-y-3 lg:contents", sobraEnCelular(dia, i) && "max-lg:hidden")}>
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
                          onClick={() => setAbierta({ fila, dia, espacio, pieza: espacio.pieza, movible })}
                          className={cn("min-h-11 w-full cursor-[inherit] rounded-lg border border-transparent px-2 py-1.5 text-left text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50", ESTADOS_DE_ESPACIO[espacio.falta ? "vacio" : espacio.estado].celda)}
                        >
                          <span className="block">{horaSuelta(espacio.hora)}</span>
                          {espacio.pieza ? <span className="line-clamp-2 block font-medium break-words">{espacio.pieza.nombre}</span> : null}
                          <Tipo tipos={tipos} {...(espacio.pieza ?? espacio)} />
                          <span className="block break-words">
                            {noAlcanza(espacio) ? <TriangleAlert aria-hidden className="mr-1 inline size-3 align-[-0.1em]" /> : null}
                            {comoVa(espacio)}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                  {sinEspacio.map(({ publicada, ...pieza }) => (
                    <div key={pieza.id} {...arrastrar(fila, publicada ? null : pieza)}>
                      <button
                        type="button"
                        onClick={() => setAbierta({ fila, dia, espacio: null, pieza, movible: publicada ? null : pieza })}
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
  // Sobre el fondo de la página: varios tintes son translúcidos y encima del color de la casilla no se leen.
  return (
    <span className="my-0.5 block w-fit max-w-full overflow-hidden rounded bg-background">
      <span className={cn("block px-1 font-medium break-words", tinteDeTipo(tipos, tipoId))}>{tipo}</span>
    </span>
  );
}

const sinEspacios = (fila: FilaDeSemana) => fila.dias.every(({ espacios }) => espacios.length === 0);

function NombreDeCreador({ fila }: { fila: FilaDeSemana }) {
  return (
    <div className="space-y-1 py-1 text-sm font-medium break-words">
      <p>{fila.creador}</p>
      {sinEspacios(fila) ? (
        <Enlace precarga="al-pasar" href={hrefDeParrilla("normas", { creador: fila.creadorId })} className="text-xs font-normal text-marca-texto underline underline-offset-4">
          Ponle sus espacios
        </Enlace>
      ) : null}
    </div>
  );
}

const ENLACE = "rounded-lg py-1 text-marca-texto underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

function DialogoDeCasilla({ casilla, hoy, onCerrar, alCambiarEspacio }: { casilla: Casilla; hoy: string; onCerrar: () => void; alCambiarEspacio: (espacio: EspacioVista) => void }) {
  const { fila, dia, espacio, pieza, movible } = casilla;
  const { pendiente, error, correr } = useAccionDeMedia();
  const [destino, setDestino] = useState("");
  const destinos = movible ? fila.destinos.filter((d) => d.clase === movible.clase && d.pieza?.id !== movible.id) : [];
  const elegido = destinos.find((d) => `${d.dia} ${d.espacioId}` === destino);
  const cuando = `${diaDe(dia).largo} ${fechaCorta(dia)}`;
  const porAprobar = espacio?.falta === "aprobacion" ? pieza ?? espacio.espera : null;
  return (
    <DialogoDeMedia
      titulo={pieza?.nombre ?? "Espacio sin pieza"}
      descripcion={espacio ? `${fila.creador}, ${cuando} a las ${horaSuelta(espacio.hora)}, ${espacio.tipo}. ${comoVa(espacio)}.` : `${fila.creador}, ${cuando}, sin espacio.`}
      onCerrar={onCerrar}
    >
      {pieza || porAprobar ? (
        <p className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
          {porAprobar ? <Enlace precarga="al-pasar" href={hrefPorAprobar(fila.creadorId, porAprobar.id)} className={ENLACE}>Aprobar «{porAprobar.nombre}»</Enlace> : null}
          {pieza ? <Enlace precarga="al-pasar" href={hrefDeFicha(fila.creadorId, pieza.id)} className={ENLACE}>Ver su ficha</Enlace> : null}
        </p>
      ) : null}
      {movible ? (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (elegido) correr(() => moverAEspacioAccion(movible.id, { espacioId: elegido.espacioId, dia: elegido.dia }), "Pieza movida", onCerrar);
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
            {movible.aMano ? (
              <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" disabled={pendiente} onClick={() => correr(() => pasarAlProximoEspacioAccion(movible.id), "Pasa a su próximo espacio", onCerrar)}>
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
