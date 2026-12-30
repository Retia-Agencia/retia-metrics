"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { Enlace } from "@/components/enlace";
import { Button } from "@/components/ui/button";
import { moverAEspacioAccion, pasarAlProximoEspacioAccion } from "@/app/(app)/media/parrilla/acciones";
import { fechaCorta, horaSuelta } from "@/lib/format";
import type { EstadoDePieza } from "@/lib/media/estado-de-pieza";
import { hrefDeGrabaciones, hrefDeParrilla, hrefDeTablero, type PedidoDeParrilla } from "@/lib/media/pestanas";
import { diaDe } from "@/lib/media/semana";
import type { EspacioVista, FilaDeSemana, PiezaEnParrilla, SemanaVista } from "@/lib/media/tipos-de-parrilla";
import { cn } from "@/lib/utils";
import { ErrorDeAccion, useAccionDeMedia } from "./dialogo-de-media";
import { ESTADOS_DE_ESPACIO, FALTA } from "./estado-de-espacio";
import { ETAPAS } from "./estado-de-pieza";
import { Persona } from "./persona";
import { Miniatura } from "./tarjeta-de-video";

/**
 * La semana de la parrilla (tickets 326 y 588): por creador, siete días con sus espacios. Uno lleno abre el panel de su video;
 * uno vacío dice qué falta y lleva a hacerlo. Con `moviendo`, los que sirven dicen «Aquí».
 */

const FOCO = "outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
const CAJA = "block w-full rounded-lg p-1.5 text-left text-xs";
const HUECO = "grid min-h-24 w-full place-content-center justify-items-center gap-1 rounded-lg border border-dashed p-2 text-center text-xs font-medium break-words";
const GRIS = "text-muted-foreground";

/** Lo que llena un espacio vacío, según hasta dónde llegó el video que lo espera. */
const LO_QUE_SIGUE: Partial<Record<EstadoDePieza, string>> = { grabado: "Enviar", enviado: "Entregar", editado: "Aprobar" };

/** `pedido`: el filtro y la semana que se ven; con él se arma cada enlace. */
export function SemanaDeParrilla({ filas, moviendo, hoy, pedido }: Pick<SemanaVista, "filas" | "moviendo"> & { hoy: string; pedido: PedidoDeParrilla }) {
  const router = useRouter();
  const { pendiente, error, correr } = useAccionDeMedia();
  const recibe = (dia: string, { estado, clase, pieza }: EspacioVista) =>
    moviendo !== null && dia >= hoy && estado !== "publicada" && clase === moviendo.clase && pieza?.id !== moviendo.id;
  const hayDonde = filas.some(({ dias }) => dias.some(({ dia, espacios }) => espacios.some((espacio) => recibe(dia, espacio))));

  return (
    <div className="space-y-6" aria-busy={pendiente}>
      <ErrorDeAccion error={error} />
      {moviendo && !hayDonde ? <p className="text-sm">Esta semana no hay otro espacio para este tipo de contenido. Mira la siguiente.</p> : null}
      {filas.map((fila) => {
        const vacia = fila.dias.every(({ espacios, sinEspacio }) => espacios.length + sinEspacio.length === 0);
        return (
          <section key={fila.creadorId} aria-label={fila.creador} className="space-y-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <h3 className="min-w-0 text-sm font-semibold"><Persona nombre={fila.creador} /></h3>
              {fila.conHorario ? null : (
                <Button variant="outline" size="sm" className="min-h-11 sm:min-h-8" nativeButton={false} render={<Enlace precarga="nunca" scroll={false} href={hrefDeParrilla("semana", { ...pedido, horario: fila.creadorId })} />}>
                  Poner su horario
                </Button>
              )}
            </div>
            {vacia && !fila.conHorario ? null : (
              <Dias dias={fila.dias} hoy={hoy}>
                {({ dia, espacios, sinEspacio }) => (
                  <>
                    {espacios.map((espacio) => recibe(dia, espacio) ? (
                      <Aqui
                        key={espacio.id}
                        espacio={espacio}
                        dia={dia}
                        pendiente={pendiente}
                        alEscoger={() => correr(() => moverAEspacioAccion(moviendo!.id, { espacioId: espacio.id, dia }), "Video movido", () => router.replace(hrefDeParrilla("semana", pedido), { scroll: false }))}
                      />
                    ) : espacio.pieza ? (
                      <Lleno key={espacio.id} hora={espacio.hora} estado={espacio.estado} falta={espacio.falta} pieza={espacio.pieza} dia={dia} moviendo={moviendo} pedido={pedido} />
                    ) : (
                      <Vacio key={espacio.id} espacio={espacio} dia={dia} creadorId={fila.creadorId} inerte={moviendo !== null} pedido={pedido} />
                    ))}
                    {sinEspacio.map((pieza) => <Lleno key={pieza.id} hora={null} estado={pieza.estado} falta={pieza.paso ? null : pieza.falta} pieza={pieza} dia={dia} moviendo={moviendo} pedido={pedido} />)}
                    {espacios.length + sinEspacio.length === 0 ? <p className={cn(HUECO, GRIS)}>Libre</p> : null}
                  </>
                )}
              </Dias>
            )}
          </section>
        );
      })}
    </div>
  );
}

type Dia = FilaDeSemana["dias"][number];

/** Las siete columnas. Donde no caben se desplazan de lado y abren en hoy. */
function Dias({ dias, hoy, children }: { dias: Dia[]; hoy: string; children: (dia: Dia) => ReactNode }) {
  const marco = useRef<HTMLDivElement>(null);
  const lunes = dias[0].dia;
  useLayoutEffect(() => {
    const deHoy = marco.current?.querySelector<HTMLElement>('[aria-current="date"]');
    // Solo la fila: `scrollIntoView` movería también la página.
    if (marco.current) marco.current.scrollLeft = deHoy?.offsetLeft ?? 0;
  }, [lunes]);
  return (
    <div ref={marco} className="relative -mx-1 grid snap-x snap-proximity grid-cols-[repeat(7,42vw)] gap-2 overflow-x-auto p-1 pb-2 sm:grid-cols-[repeat(7,minmax(7.375rem,1fr))]">
      {dias.map((uno) => (
        <div key={uno.dia} aria-current={uno.dia === hoy ? "date" : undefined} className="min-w-0 snap-start space-y-2">
          <h4 className={cn("px-1 text-xs font-medium", uno.dia === hoy ? "text-marca-texto" : GRIS)}>
            {diaDe(uno.dia).corto} {Number(uno.dia.slice(8))}{uno.dia === hoy ? " · hoy" : ""}
          </h4>
          {children(uno)}
        </div>
      ))}
    </div>
  );
}

const cuando = (dia: string, hora: string | null) => `${diaDe(dia).largo} ${fechaCorta(dia)}, ${hora ? horaSuelta(hora) : "sin hora"}`;

/** Con video: abre su panel. `hora` nula: tiene ese día, pero ninguno de sus espacios. */
function Lleno({ hora, estado, falta, pieza, dia, moviendo, pedido }: Pick<EspacioVista, "estado" | "falta"> & { hora: string | null; pieza: PiezaEnParrilla; dia: string; moviendo: SemanaVista["moviendo"]; pedido: PedidoDeParrilla }) {
  const texto = falta ? FALTA[falta] : pieza.paso ? ETAPAS[pieza.paso] : ESTADOS_DE_ESPACIO[estado].texto;
  const tono = falta ? "text-tono-peligro" : pieza.paso === "publicado" ? "text-tono-exito" : pieza.paso === "aprobado" ? "text-marca-texto" : estado === "lo_sube_el_creador" ? GRIS : "text-tono-alerta";
  const contenido = (
    <>
      <Miniatura url={pieza.miniaturaUrl} texto={pieza.nombre} className="aspect-square w-full rounded-md [&>span]:text-xs [&>span]:font-medium" />
      <span className="flex flex-wrap items-baseline justify-between gap-x-1 px-0.5 pt-1.5">
        <span className={cn("tabular-nums", GRIS)}>{hora ? horaSuelta(hora) : "Sin hora"}</span>
        <span className={cn("font-medium", tono)}>{falta ? <TriangleAlert aria-hidden className="mr-0.5 inline size-3 align-[-0.1em]" /> : null}{texto}</span>
      </span>
    </>
  );
  if (moviendo) {
    const esEl = pieza.id === moviendo.id;
    return <div aria-current={esEl || undefined} className={cn(CAJA, "bg-card shadow-tarjeta", esEl ? "ring-2 ring-marca" : "opacity-50")}>{contenido}</div>;
  }
  return (
    <Enlace
      precarga="nunca"
      scroll={false}
      href={hrefDeParrilla("semana", { ...pedido, pieza: pieza.id })}
      aria-label={`${pieza.nombre}: ${texto}. ${cuando(dia, hora)}`}
      title={pieza.nombre}
      className={cn(CAJA, FOCO, "bg-card shadow-tarjeta transition-shadow duration-150 hover:ring-2 hover:ring-marca/40")}
    >
      {contenido}
    </Enlace>
  );
}

function Vacio({ espacio, dia, creadorId, inerte, pedido }: { espacio: EspacioVista; dia: string; creadorId: string; inerte: boolean; pedido: PedidoDeParrilla }) {
  const { hora, estado, espera, tipo } = espacio;
  const sigue = espera?.paso && LO_QUE_SIGUE[espera.paso];
  const accion = estado === "vacio"
    ? espera && sigue
      ? { texto: sigue, sobre: `«${espera.nombre}»`, href: hrefDeParrilla("semana", { ...pedido, pieza: espera.id }), tono: "border-tono-alerta text-tono-alerta" }
      : { texto: "Grabar", sobre: tipo, href: hrefDeGrabaciones(creadorId), tono: "border-tono-peligro text-tono-peligro" }
    : estado === "por_disenar" ? { texto: "Diseñar", sobre: tipo, href: hrefDeTablero({ creador: creadorId }), tono: "border-tono-alerta text-tono-alerta" } : null;
  const contenido = <><span className="font-normal tabular-nums">{horaSuelta(hora)}</span><span>{accion?.texto ?? ESTADOS_DE_ESPACIO[estado].texto}</span></>;
  if (!accion || inerte) return <div title={tipo} className={cn(HUECO, GRIS, inerte && "opacity-50")}>{contenido}</div>;
  return (
    <Enlace precarga="nunca" scroll={!accion.href.includes("pieza=")} href={accion.href} title={accion.sobre} aria-label={`${accion.texto} ${accion.sobre}. ${cuando(dia, hora)}`} className={cn(HUECO, FOCO, accion.tono, "transition-colors duration-150 hover:bg-muted")}>
      {contenido}
    </Enlace>
  );
}

function Aqui({ espacio: { hora, pieza }, dia, pendiente, alEscoger }: { espacio: EspacioVista; dia: string; pendiente: boolean; alEscoger: () => void }) {
  const loQuePasa = pieza && (pieza.vuelveALaFila ? `«${pieza.nombre}» pasa a otro espacio` : `«${pieza.nombre}» se queda sin día`);
  return (
    <button type="button" disabled={pendiente} onClick={alEscoger} aria-label={`Aquí, ${cuando(dia, hora)}${loQuePasa ? `; ${loQuePasa}` : ""}`} className={cn(HUECO, FOCO, "border-2 border-solid border-marca bg-marca-suave text-marca-texto disabled:opacity-60")}>
      <span className="font-normal tabular-nums">{horaSuelta(hora)}</span>
      <span className="text-sm">Aquí</span>
      {loQuePasa ? <span className="line-clamp-3 font-normal">{loQuePasa}</span> : null}
    </button>
  );
}

/** Reemplaza la cabecera mientras se escoge a dónde va un video. */
export function MoviendoVideo({ video, hrefAlTerminar }: { video: NonNullable<SemanaVista["moviendo"]>; hrefAlTerminar: string }) {
  const router = useRouter();
  const { pendiente, error, correr } = useAccionDeMedia();
  const titulo = useRef<HTMLHeadingElement>(null);
  // Se llega desde el panel, que ya se cerró: sin esto el foco se pierde y un lector no dice que hay que escoger.
  useEffect(() => titulo.current?.focus(), []);
  const terminar = () => router.replace(hrefAlTerminar, { scroll: false });
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <h2 ref={titulo} tabIndex={-1} className="mr-1 min-w-0 outline-none text-lg font-semibold break-words">Elige dónde va «{video.nombre}»</h2>
        {video.conDia && video.vuelveALaFila ? (
          <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" disabled={pendiente} onClick={() => correr(() => pasarAlProximoEspacioAccion(video.id), "Pasa a su próximo espacio", terminar)}>Pasar al próximo espacio</Button>
        ) : null}
        <Button type="button" variant="ghost" className="min-h-11 sm:min-h-9" onClick={terminar}>Cancelar</Button>
      </div>
      <ErrorDeAccion error={error} />
    </div>
  );
}
