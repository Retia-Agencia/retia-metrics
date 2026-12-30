"use client";

import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { fecha } from "@/lib/format";
import type { OpcionesDeMedia, PiezaVista } from "@/lib/media/tipos-de-vista";
import { nombresDeRedes } from "@/lib/media/redes";
import { BloqueDeLink, EnlaceExterno } from "./dialogo-de-media";
import { BadgeDeEstado, PasosDePieza } from "./estado-de-pieza";
import { AnularPieza, EditarPieza, GuionDePieza, NOMBRE_DE_ORIGEN, PublicarPieza, type CampoAEnfocar } from "./formularios-de-ficha";
import { textoDelTramo } from "./minutos";
import { TodaviaNoLaPublique } from "./todavia-no-la-publique";

type Modo = { tipo: "ver" } | { tipo: "publicar" } | { tipo: "guion" } | { tipo: "anular" } | { tipo: "editar"; enfocar: CampoAEnfocar };

/** La ficha de una pieza (ticket 333): en qué va, lo que ya tiene y lo que se puede hacer. Un formulario a la vez, en el mismo panel. */
export function FichaDePieza({ pieza, opciones, onCerrar }: { pieza: PiezaVista; opciones: OpcionesDeMedia; onCerrar: () => void }) {
  const [modo, setModo] = useState<Modo>({ tipo: "ver" });
  const titulo = useRef<HTMLDivElement>(null);
  const publicada = pieza.estado === "publicado";
  const editar = (enfocar: CampoAEnfocar) => setModo({ tipo: "editar", enfocar });
  // El botón que tenía el foco desaparece con el formulario: el título siempre está.
  const volver = () => {
    titulo.current?.focus();
    setModo({ tipo: "ver" });
  };

  return (
    <Sheet open onOpenChange={(abierta) => !abierta && onCerrar()} disablePointerDismissal={modo.tipo !== "ver"}>
      <SheetContent>
        <div className="space-y-5">
          <header className="space-y-3">
            <div ref={titulo} tabIndex={-1} className="space-y-1 pr-20 outline-none">
              <SheetTitle className="break-words">{pieza.nombre}</SheetTitle>
              <SheetDescription className="text-muted-foreground">
                {pieza.creador}, {pieza.programa ?? "sin programa"}. {pieza.tipo}{pieza.redes.length > 0 ? ` en ${nombresDeRedes(pieza.redes)}` : ""}.
              </SheetDescription>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <BadgeDeEstado estado={pieza.estado} atrasada={pieza.atrasada} />
              <span>{pieza.fecha ? `Publicación: ${fecha(pieza.fecha)}` : "Sin fecha de publicación"}</span>
            </div>
            <PasosDePieza estado={pieza.estado} cumplidos={pieza.cumplidos} />
          </header>

          {modo.tipo === "publicar" ? <PublicarPieza pieza={pieza} onVolver={volver} /> : null}
          {modo.tipo === "guion" ? <GuionDePieza pieza={pieza} onVolver={volver} /> : null}
          {modo.tipo === "editar" ? <EditarPieza pieza={pieza} opciones={opciones} enfocar={modo.enfocar} onVolver={volver} /> : null}
          {modo.tipo === "anular" ? <AnularPieza pieza={pieza} onVolver={volver} onAnulada={onCerrar} /> : null}

          {modo.tipo === "ver" ? (
            <>
              <div className="flex flex-wrap gap-2">
                {publicada ? <TodaviaNoLaPublique piezaId={pieza.id} /> : <Button type="button" onClick={() => setModo({ tipo: "publicar" })}>Ya publiqué</Button>}
                <Button type="button" variant="outline" onClick={() => editar("nombre")}>Editar</Button>
                <Button type="button" variant="ghost" onClick={() => setModo({ tipo: "anular" })}>Anular</Button>
              </div>

              <div className="divide-y border-t">
                <Seccion titulo={pieza.link.ok && pieza.link.links.length > 1 ? "Links con UTM, uno por red" : "Link con UTM"}>
                  {pieza.link.ok ? pieza.link.links.map((link) => <BloqueDeLink key={link.red} {...link} />) : <p className="text-sm text-muted-foreground">{pieza.link.motivo}</p>}
                </Seccion>

                <Seccion titulo="Guion" accion={{ texto: pieza.guion ? "Editar guion" : "Agregar guion", alPulsar: () => setModo({ tipo: "guion" }) }}>
                  {pieza.guion ? (
                    <>
                      <p className="text-xs text-muted-foreground">
                        Origen: {NOMBRE_DE_ORIGEN[pieza.guion.origen]}.{pieza.guion.compartido ? " Lo comparten varias piezas." : ""}
                      </p>
                      <p className="text-sm break-words whitespace-pre-wrap">{pieza.guion.texto}</p>
                    </>
                  ) : null}
                </Seccion>

                <Seccion titulo="Crudo" accion={{ texto: pieza.crudo ? "Editar crudo" : "Agregar crudo", alPulsar: () => editar("crudo") }}>
                  {pieza.crudo ? (
                    <>
                      <EnlaceExterno href={pieza.crudo.url}>Abrir la carpeta del crudo</EnlaceExterno>
                      {pieza.crudo.desdeSeg !== null ? <p className="text-sm">{textoDelTramo(pieza.crudo.desdeSeg, pieza.crudo.hastaSeg)}</p> : null}
                    </>
                  ) : null}
                </Seccion>

                {pieza.editadoUrl ? (
                  <Seccion titulo="Video editado">
                    <EnlaceExterno href={pieza.editadoUrl}>Abrir el video editado</EnlaceExterno>
                  </Seccion>
                ) : null}

                {publicada ? (
                  <Seccion titulo="Video publicado" accion={{ texto: pieza.redes.some((red) => red.publicadaUrl) ? "Cambiar links" : "Agregar links", alPulsar: () => setModo({ tipo: "publicar" }) }}>
                    {pieza.redes.map(({ red, publicadaUrl }) => (publicadaUrl ? <p key={red}><EnlaceExterno href={publicadaUrl}>Abrir el video en {red}</EnlaceExterno></p> : null))}
                  </Seccion>
                ) : null}

                <Seccion titulo="Copy" accion={{ texto: pieza.copy ? "Editar copy" : "Agregar copy", alPulsar: () => editar("copy") }}>
                  {pieza.copy ? <p className="text-sm break-words whitespace-pre-wrap">{pieza.copy}</p> : null}
                </Seccion>

                {pieza.cta ? (
                  <Seccion titulo="Llamado a la acción">
                    <p className="text-sm break-words">{pieza.cta}</p>
                  </Seccion>
                ) : null}
              </div>
            </>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function Seccion({ titulo, accion, children }: { titulo: string; accion?: { texto: string; alPulsar: () => void }; children?: ReactNode }) {
  return (
    <section className="space-y-2 py-4">
      <div className="flex min-h-7 items-center justify-between gap-2">
        <h3 className="text-sm font-medium">{titulo}</h3>
        {accion ? <Button type="button" size="sm" variant="outline" onClick={accion.alPulsar}>{accion.texto}</Button> : null}
      </div>
      {children}
    </section>
  );
}
