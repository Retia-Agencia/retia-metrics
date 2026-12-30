"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { crearPiezaAccion } from "@/app/(app)/media/acciones";
import { nombreDeRed } from "@/lib/media/redes";
import type { LinkDeRed } from "@/lib/atribucion/link-de-pieza";
import { CamposDePieza, estaCompleta, type DatosDePieza } from "./campos-de-pieza";
import { DialogoDeMedia, copiar, useAccionDeMedia } from "./dialogo-de-media";
import { ListaConCrear, type OpcionDeLista } from "./lista-con-crear";
import { VentanaDeFormulario } from "./ventana-de-formulario";

type Listas = { creadores: OpcionDeLista[]; tipos: OpcionDeLista[]; creadorId: string | null };

/** Un video que no sale de una grabación: un carrusel, una historia, algo que ya estaba hecho. */
export function CrearPieza(listas: Listas) {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <Button type="button" className="min-h-11 sm:min-h-9" disabled={listas.creadores.length === 0} onClick={() => setAbierta(true)}>Crear pieza</Button>
      {abierta ? <Formulario {...listas} onCerrar={() => setAbierta(false)} /> : null}
    </>
  );
}

function Formulario({ creadores, tipos, creadorId: escogido, onCerrar }: Listas & { onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const [creadorId, setCreadorId] = useState(() => (creadores.length === 1 ? creadores[0] : creadores.find(({ id }) => id === escogido))?.id ?? null);
  const [f, setF] = useState<DatosDePieza>({ nombre: "", tipoId: "", redes: [], fecha: "", cta: "" });
  const [links, setLinks] = useState<LinkDeRed[] | null>(null);

  // Solo hay link si ya tiene día: se copia de una vez.
  if (links) {
    return (
      <DialogoDeMedia titulo="Pieza creada" descripcion="Pon en cada red su link: así se sabe quién llegó por este video." onCerrar={onCerrar}>
        <div className="flex flex-wrap gap-2">
          {links.map(({ red, url }) => (
            <Button key={red} type="button" variant="outline" className="min-h-11 sm:min-h-9" onClick={() => copiar(url)}>Copiar link{red ? ` de ${nombreDeRed(red)}` : ""}</Button>
          ))}
        </div>
        <DialogFooter>
          <Button type="button" className="min-h-11 sm:min-h-9" onClick={onCerrar}>Listo</Button>
        </DialogFooter>
      </DialogoDeMedia>
    );
  }

  return (
    <VentanaDeFormulario
      titulo="Crear pieza"
      boton="Crear"
      lista={creadorId !== null && estaCompleta(f)}
      accion={accion}
      onCerrar={onCerrar}
      onEnviar={() => {
        if (!creadorId) return;
        accion.correr(
          () => crearPiezaAccion({ nombre: f.nombre, creadorId, tipoId: f.tipoId, redes: f.redes, cta: f.cta || null, permanente: false, fechaPublicacion: f.fecha || null }),
          "Pieza creada",
          (r) => (r.links ? setLinks(r.links) : onCerrar()),
        );
      }}
    >
      <ListaConCrear etiqueta="Creador" valor={creadorId} opciones={creadores} onCambiar={setCreadorId} />
      <CamposDePieza datos={f} onCambiar={(cambios) => setF((antes) => ({ ...antes, ...cambios }))} tipos={tipos} />
    </VentanaDeFormulario>
  );
}
