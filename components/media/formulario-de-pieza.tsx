"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { crearPiezaAccion } from "@/app/(app)/media/acciones";
import { campanaDePieza } from "@/lib/atribucion/campana-de-pieza";
import { sanearUtm } from "@/lib/atribucion/sanear-utm";
import { CamposDePieza, type DatosDePieza } from "./campos-de-pieza";
import { BloqueDeLink, DialogoDeMedia, ErrorDeAccion, Etiqueta, campoSelect, useAccionDeMedia } from "./dialogo-de-media";
import type { OpcionesDeMedia } from "@/lib/media/tipos-de-vista";

/**
 * "Crear pieza": el formulario y, al crear, la confirmacion DENTRO del mismo pop-up (el link
 * con su UTM y copiar), nunca una tarjeta suelta en la pagina. La vista previa del UTM usa las
 * mismas funciones puras que el servidor, asi que no puede diferir del link real.
 */
export function FormularioDePieza({ opciones, onCerrar }: { opciones: OpcionesDeMedia; onCerrar: () => void }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const vacio: DatosDePieza & { creadorId: string } = {
    nombre: "",
    creadorId: opciones.creadores.length === 1 ? opciones.creadores[0].id : "",
    tipoId: "",
    red: opciones.redes[0] ?? "",
    fecha: "",
    cta: "",
  };
  const [f, setF] = useState(vacio);
  const [creada, setCreada] = useState<{ titulo: string; link?: string; desglose?: { nombre: string; valor: string }[]; sinLink?: string } | null>(null);
  const elCreador = opciones.creadores.find((c) => c.id === f.creadorId);
  const elTipo = opciones.tipos.find((t) => t.id === f.tipoId);
  const campana =
    elCreador && elTipo
      ? sanearUtm(campanaDePieza({ parteUtm: elTipo.parteUtm, creadorSlug: elCreador.slug, fechaPublicacion: f.fecha || null, permanente: false }))
      : null;

  if (creada) {
    return (
      <DialogoDeMedia titulo="Pieza creada" descripcion={creada.titulo} onCerrar={onCerrar}>
        {creada.link ? (
          <>
            <p className="text-sm text-muted-foreground">Usa este link en la publicación. Es el que atribuye los leads a esta pieza.</p>
            <BloqueDeLink url={creada.link} desglose={creada.desglose ?? []} />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{creada.sinLink}</p>
        )}
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => { setCreada(null); setF({ ...vacio, creadorId: f.creadorId, tipoId: f.tipoId, red: f.red }); }}>Crear otra</Button>
          <Button type="button" onClick={onCerrar}>Listo</Button>
        </DialogFooter>
      </DialogoDeMedia>
    );
  }

  return (
    <DialogoDeMedia titulo="Crear pieza" descripcion="Un contenido concreto (un reel, una historia). Si ya sabes qué día sale, al crearla recibes su link." onCerrar={onCerrar}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          correr(
            () => crearPiezaAccion({
              nombre: f.nombre,
              creadorId: f.creadorId,
              tipoId: f.tipoId,
              red: f.red as never,
              cta: f.cta || null,
              permanente: false,
              fechaPublicacion: f.fecha || null,
            }),
            "Pieza creada",
            (r) => setCreada({ titulo: `${f.nombre} · ${elCreador?.nombre ?? ""}`, link: r.link, desglose: r.desglose, sinLink: r.sinLink }),
          );
        }}
      >
        <Etiqueta texto="Creador">
          <select className={campoSelect} value={f.creadorId} onChange={(e) => setF({ ...f, creadorId: e.target.value })} required>
            <option value="">Elige un creador…</option>
            {opciones.creadores.map((c) => <option key={c.id} value={c.id}>{c.nombre} · {c.programa ?? "sin programa"}</option>)}
          </select>
        </Etiqueta>
        <CamposDePieza datos={f} onCambiar={(cambios) => setF({ ...f, ...cambios })} tipos={opciones.tipos} redes={opciones.redes} />

        <div className="space-y-1 rounded-lg border bg-muted/40 p-3 text-xs">
          <p className="font-medium">{f.fecha ? "Así quedará el UTM del link" : "El UTM del link, al que le falta el día en que sale"}</p>
          <p className="font-mono">utm_source=<b>{f.red}</b></p>
          <p className="font-mono">utm_medium=<b>{opciones.medioDeContenido}</b></p>
          <p className="break-all font-mono">utm_campaign=<b>{campana ?? "(elige creador y tipo)"}</b></p>
          <p className="font-mono">utm_content=<b>(código de la pieza, se genera al crearla)</b></p>
        </div>

        <ErrorDeAccion error={error} />
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onCerrar}>Cancelar</Button>
          <Button type="submit" disabled={pendiente}>Crear pieza</Button>
        </DialogFooter>
      </form>
    </DialogoDeMedia>
  );
}
