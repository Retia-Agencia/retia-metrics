import type { ReactNode } from "react";
import { Enlace } from "@/components/enlace";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { diaCercano, horaSuelta, num } from "@/lib/format";
import type { SaludDeCreador } from "@/lib/media/cargar-inicio";
import { hrefDeAjustes, hrefDeCreadorEnAjustes, hrefDeEdicion, hrefDeGrabaciones, hrefDeParrilla } from "@/lib/media/pestanas";
import { diaDe } from "@/lib/media/semana";
import type { NivelDeDia } from "@/lib/media/tiras-de-la-semana";
import { cn } from "@/lib/utils";
import { FALTA } from "./estado-de-espacio";
import { Persona } from "./persona";
import { Bloque, Vacio } from "./piezas-para-editar";

/** Media › Hoy (tickets 581 y 588): lo más urgente, lo que espera a media y hasta dónde alcanza cada creador. */

const ENLACE = "rounded-lg text-marca-texto underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

export function LoMasUrgente({ fila, hoy }: { fila: SaludDeCreador | undefined; hoy: string }) {
  if (!fila) return <Vacio>Todavía no hay creadores activos. <Enlace precarga="al-pasar" href={hrefDeAjustes("creadores")} className={ENLACE}>Agrégalos en Ajustes</Enlace>.</Vacio>;
  return (
    <section aria-label="Lo más urgente" className="flex flex-wrap items-end justify-between gap-4 rounded-xl bg-primary p-5 text-primary-foreground shadow-tarjeta md:p-7">
      <p className="max-w-[18ch] text-2xl leading-tight font-semibold tracking-tight text-balance md:text-4xl">{queHacer(fila, hoy)}</p>
      <Button variant="secondary" size="lg" className="min-h-11 bg-card text-foreground hover:bg-card/90" nativeButton={false} render={<Enlace precarga="al-pasar" href={loQueToca(fila).href} />}>Abrir</Button>
    </section>
  );
}

function queHacer({ creador, queHacer: { accion, dia } }: SaludDeCreador, hoy: string): string {
  switch (accion) {
    case "anotar_editor": return `Anota quién edita para ${creador}`;
    case "grabar": return `Graba con ${creador} ${dia === hoy ? "hoy" : `a más tardar ${diaCercano(dia, hoy)}`}`;
    case "aprobar": return `Aprueba los videos de ${creador}: falta uno para ${diaCercano(dia, hoy)}`;
    case "editar": return `Edita más videos de ${creador}: falta uno para ${diaCercano(dia, hoy)}`;
  }
}

function loQueToca({ creadorId, queHacer: { accion } }: SaludDeCreador): { texto: string; href: string } {
  switch (accion) {
    case "anotar_editor": return { texto: "Anotar editor", href: hrefDeCreadorEnAjustes(creadorId) };
    case "grabar": return { texto: "Grabar", href: hrefDeGrabaciones(creadorId) };
    case "aprobar": return { texto: "Aprobar", href: hrefDeEdicion(creadorId) };
    case "editar": return { texto: "Editar", href: hrefDeEdicion(creadorId) };
  }
}

/** Tres puertas con su cuenta. En cero no llevan a nada: no salen. */
export function Pendientes({ porEnviar, porAprobar, porPublicar }: { porEnviar: number; porAprobar: number; porPublicar: number }) {
  const puertas = [
    { texto: "Por enviar", cuantos: porEnviar, href: hrefDeEdicion() },
    { texto: "Por aprobar", cuantos: porAprobar, href: hrefDeEdicion() },
    { texto: "Por publicar", cuantos: porPublicar, href: hrefDeParrilla("semana") },
  ].filter(({ cuantos }) => cuantos > 0);
  if (puertas.length === 0) return null;
  return (
    <ul className="grid grid-cols-3 gap-3">
      {puertas.map(({ texto, cuantos, href }) => (
        <li key={texto}>
          <Enlace precarga="al-pasar" href={href} className="block rounded-xl bg-card p-3 shadow-tarjeta outline-none transition-shadow duration-150 hover:ring-2 hover:ring-marca/40 focus-visible:ring-3 focus-visible:ring-ring/50 sm:p-4">
            <span className="cifra block text-2xl font-semibold">{num(cuantos)}</span>
            <span className="block text-sm text-muted-foreground">{texto}</span>
          </Enlace>
        </li>
      ))}
    </ul>
  );
}

const NIVELES: Record<NivelDeDia, { texto: string; clase: string }> = {
  lleno: { texto: "completo", clase: "bg-tono-exito" },
  medio: { texto: "a medias", clase: "bg-tono-alerta/60" },
  vacio: { texto: "vacío", clase: "bg-tono-peligro-suave ring-1 ring-tono-peligro/50 ring-inset" },
  no_toca: { texto: "no toca", clase: "bg-muted" },
};

export function HastaDondeAlcanza({ creadores, hoy }: { creadores: SaludDeCreador[]; hoy: string }) {
  if (creadores.length === 0) return null;
  return (
    <Bloque titulo="Hasta dónde alcanza">
      <ul className="divide-y">
        {creadores.map((fila) => {
          const { texto, href } = loQueToca(fila);
          return (
            <li key={fila.creadorId} className="space-y-3 py-4 first:pt-0 last:pb-0">
              <div className="flex items-center justify-between gap-3">
                <h3 className="min-w-0 text-sm font-medium"><Persona nombre={fila.creador} /></h3>
                <Button variant="outline" className="min-h-11 shrink-0 sm:min-h-8" nativeButton={false} render={<Enlace precarga="al-pasar" href={href} aria-label={`${texto}: ${fila.creador}`} />}>{texto}</Button>
              </div>
              <div className="grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
                <span />
                <span aria-hidden className="grid grid-cols-7 gap-1 text-center">{fila.tiras.map(({ dia }) => <span key={dia}>{INICIALES[diaDe(dia).valor]}</span>)}</span>
                <span>Edición</span>
                <Tira que="Edición" dias={fila.tiras.map(({ dia, edicion }) => ({ dia, nivel: edicion }))} />
                <span>Parrilla</span>
                <Tira que="Parrilla" dias={fila.tiras.map(({ dia, parrilla }) => ({ dia, nivel: parrilla }))} />
              </div>
              <p className="text-sm text-muted-foreground"><Fechas fila={fila} hoy={hoy} /></p>
            </li>
          );
        })}
      </ul>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
        {Object.values(NIVELES).map(({ texto, clase }) => (
          <li key={texto} className="inline-flex items-center gap-1.5 first-letter:uppercase"><span aria-hidden className={cn("size-3 rounded-sm", clase)} />{texto}</li>
        ))}
      </ul>
    </Bloque>
  );
}

/** Por `diaDeLaSemana`: 0 es domingo. */
const INICIALES = ["D", "L", "M", "M", "J", "V", "S"];

function Tira({ que, dias }: { que: string; dias: { dia: string; nivel: NivelDeDia }[] }) {
  return (
    <div role="img" aria-label={`${que}: ${dias.map(({ dia, nivel }) => `${diaDe(dia).largo} ${NIVELES[nivel].texto}`).join(", ")}`} className="grid grid-cols-7 gap-1">
      {dias.map(({ dia, nivel }) => <span key={dia} className={cn("h-5 rounded-sm", NIVELES[nivel].clase)} />)}
    </div>
  );
}

/** Las dos fechas que deciden: hasta cuándo hay qué editar y cuál es el primer espacio sin video. */
function Fechas({ fila: { creadorId, edicion, publicacion }, hoy }: { fila: SaludDeCreador; hoy: string }): ReactNode {
  const hueco = publicacion?.vacio;
  return (
    <>
      {edicion ? (edicion.trabajoHasta ? `Hay qué editar hasta ${diaCercano(edicion.trabajoHasta, hoy)}. ` : "No queda nada por editar. ") : null}
      {hueco
        ? `Primer espacio sin video: ${diaCercano(hueco.dia, hoy)}, ${horaSuelta(hueco.hora)} (${FALTA[hueco.falta].toLowerCase()}).`
        : publicacion
          ? publicacion.hayHasta && `La parrilla está completa hasta ${diaCercano(publicacion.hayHasta, hoy)}.`
          : <>Todavía no tiene espacios en la parrilla. <Enlace precarga="al-pasar" href={hrefDeParrilla("semana", { creador: creadorId, horario: creadorId })} className={ENLACE}>Ponérselos</Enlace></>}
    </>
  );
}

/** Un bloque sin nada adentro no ocupa espacio: todo en una línea. */
export function NadaPorHoy() {
  return <Card><CardContent className="text-sm text-muted-foreground">Nada por hoy.</CardContent></Card>;
}
