"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { anularPiezaAccion, editarPiezaAccion, guardarGuionAccion, marcarPublicadaAccion } from "@/app/(app)/media/acciones";
import { ORIGENES_DE_GUION, type OrigenDeGuion } from "@/lib/media/origenes-de-guion";
import { nombreDeRed, type RedDeContenido } from "@/lib/media/redes";
import type { PiezaVista } from "@/lib/media/tipos-de-vista";
import { EscogerClase } from "./clase-de-guion";
import { CamposDePieza, estaCompleta } from "./campos-de-pieza";
import { Etiqueta, campoSelect, campoTexto, useAccionDeMedia } from "./dialogo-de-media";
import { PATRON_DE_MINUTOS, aMinutos, aSegundos } from "@/lib/media/minutos";
import { VentanaDeFormulario } from "./ventana-de-formulario";

/** Los formularios que abre el panel de una pieza, cada uno en su ventana. */

export type CampoAEnfocar = "nombre" | "crudo" | "copy";

export const NOMBRE_DE_ORIGEN: Record<OrigenDeGuion, string> = {
  cockpit: "Cockpit",
  instagram: "Instagram",
  idea_del_creador: "Idea del creador",
};

/** Marcar que ya salió (en `lugar`, si le tocaba hoy) y, en una pieza publicada, agregar o cambiar el link del video en cada red. */
export function PublicarPieza({ pieza, lugar, onCerrar }: { pieza: Pick<PiezaVista, "id" | "redes" | "estado">; lugar?: { dia: string; espacioId: string }; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const [links, setLinks] = useState(() => pieza.redes.map(({ red, publicadaUrl }) => ({ red, url: publicadaUrl ?? "" })));
  const publicada = pieza.estado === "publicado";
  return (
    <VentanaDeFormulario
      titulo={publicada ? "Links del video" : "¿Ya salió?"}
      descripcion={publicada ? undefined : "Si no tienes el link, lo agregas después."}
      boton={publicada ? "Guardar" : "Ya salió"}
      accion={accion}
      onCerrar={onCerrar}
      onEnviar={() => accion.correr(() => marcarPublicadaAccion(pieza.id, { links, ...lugar }), publicada ? "Links guardados" : "Publicado", onCerrar)}
    >
      <LinksDelVideo links={links} onCambiar={setLinks} />
    </VentanaDeFormulario>
  );
}

export type LinkEscrito = { red: RedDeContenido; url: string };

/** El link del video publicado en cada red. El que falte se deja vacío y se agrega después. */
export function LinksDelVideo({ links, onCambiar }: { links: LinkEscrito[]; onCambiar: (links: LinkEscrito[]) => void }) {
  return links.map(({ red, url }, i) => (
    <Etiqueta key={red} texto={`Link en ${nombreDeRed(red)} (opcional)`}>
      <Input type="url" placeholder="https://…" value={url} onChange={(e) => onCambiar(links.map((link) => (link.red === red ? { red, url: e.target.value } : link)))} autoFocus={i === 0} />
    </Etiqueta>
  ));
}

export function GuionDePieza({ pieza, onCerrar }: { pieza: PiezaVista; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const [texto, setTexto] = useState(pieza.guion?.texto ?? "");
  const [clase, setClase] = useState(pieza.guion?.clase ?? "guion");
  const [origen, setOrigen] = useState<OrigenDeGuion | "">(pieza.guion?.origen ?? "");
  return (
    <VentanaDeFormulario
      titulo="Guion"
      boton="Guardar"
      accion={accion}
      onCerrar={onCerrar}
      onEnviar={() => {
        if (origen !== "") accion.correr(() => guardarGuionAccion(pieza.id, { texto, clase, origen }), "Guion guardado", onCerrar);
      }}
    >
      {pieza.guion?.compartido ? (
        <p className="rounded-lg bg-tono-alerta-suave p-3 text-sm text-tono-alerta">Este guion lo comparten varias piezas. Lo que cambies aquí cambia en todas.</p>
      ) : null}
      <Etiqueta texto="Guion">
        <textarea className={`${campoTexto} min-h-60`} value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={20_000} required autoFocus />
      </Etiqueta>
      <Etiqueta texto="Qué es">
        <EscogerClase valor={clase} onCambiar={setClase} />
      </Etiqueta>
      <Etiqueta texto="De dónde salió">
        <select className={campoSelect} value={origen} onChange={(e) => setOrigen(e.target.value as OrigenDeGuion | "")} required>
          <option value="">Elige…</option>
          {ORIGENES_DE_GUION.map((o) => <option key={o} value={o}>{NOMBRE_DE_ORIGEN[o]}</option>)}
        </select>
      </Etiqueta>
    </VentanaDeFormulario>
  );
}

export function EditarPieza({ pieza, tipos: activos, enfocar, onCerrar }: { pieza: PiezaVista; tipos: { id: string; nombre: string }[]; enfocar: CampoAEnfocar; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const [fechaAlAbrir] = useState(pieza.fecha ?? "");
  const [f, setF] = useState({
    nombre: pieza.nombre,
    tipoId: pieza.tipoId,
    redes: pieza.redes.map(({ red }) => red),
    fecha: pieza.fecha ?? "",
    cta: pieza.cta ?? "",
    copy: pieza.copy ?? "",
    crudoUrl: pieza.crudo?.url ?? "",
    desde: enMinutos(pieza.crudo?.desdeSeg),
    hasta: enMinutos(pieza.crudo?.hastaSeg),
  });
  // El catálogo solo trae los tipos activos: el de esta pieza sigue siendo una opción aunque ya no lo esté.
  const tipos = activos.some((t) => t.id === pieza.tipoId) ? activos : [{ id: pieza.tipoId, nombre: pieza.tipo }, ...activos];
  const conCrudo = f.crudoUrl.trim() !== "";
  return (
    <VentanaDeFormulario
      titulo="Editar"
      boton="Guardar"
      lista={estaCompleta(f)}
      accion={accion}
      onCerrar={onCerrar}
      onEnviar={() =>
        accion.correr(
          () => editarPiezaAccion(pieza.id, {
            nombre: f.nombre,
            tipoId: f.tipoId,
            redes: f.redes,
            cta: f.cta || null,
            copy: f.copy || null,
            fechaPublicacion: f.fecha === fechaAlAbrir ? undefined : f.fecha || null,
            crudoUrl: f.crudoUrl.trim() || null,
            crudoDesdeSeg: conCrudo ? aSegundos(f.desde) : null,
            crudoHastaSeg: conCrudo ? aSegundos(f.hasta) : null,
          }),
          "Cambios guardados",
          onCerrar,
        )
      }
    >
      <CamposDePieza datos={f} onCambiar={(cambios) => setF((antes) => ({ ...antes, ...cambios }))} tipos={tipos} enfocarNombre={enfocar === "nombre"} />
      <Etiqueta texto="Carpeta del crudo (opcional)">
        <Input type="url" placeholder="https://…" value={f.crudoUrl} onChange={(e) => setF({ ...f, crudoUrl: e.target.value })} autoFocus={enfocar === "crudo"} />
      </Etiqueta>
      {conCrudo ? (
        <div className="grid grid-cols-2 gap-3">
          <CampoDeMinutos texto="Desde el minuto (opcional)" valor={f.desde} onCambiar={(desde) => setF({ ...f, desde })} />
          <CampoDeMinutos texto="Hasta el minuto (opcional)" valor={f.hasta} onCambiar={(hasta) => setF({ ...f, hasta })} />
        </div>
      ) : null}
      <Etiqueta texto="Copy (opcional)" ayuda="El texto que acompaña la publicación.">
        <textarea className={`${campoTexto} min-h-32`} value={f.copy} onChange={(e) => setF({ ...f, copy: e.target.value })} maxLength={5000} autoFocus={enfocar === "copy"} />
      </Etiqueta>
    </VentanaDeFormulario>
  );
}

function enMinutos(segundos: number | null | undefined): string {
  return segundos === null || segundos === undefined ? "" : aMinutos(segundos);
}

export function CampoDeMinutos({ texto, valor, onCambiar }: { texto: string; valor: string; onCambiar: (valor: string) => void }) {
  return (
    <Etiqueta texto={texto}>
      <Input
        value={valor}
        onChange={(e) => onCambiar(e.target.value)}
        pattern={PATRON_DE_MINUTOS}
        title="Escríbelo como minutos:segundos, por ejemplo 12:05, o con la hora, 1:02:05."
        placeholder="12:05"
        className="cifra"
      />
    </Etiqueta>
  );
}

export function AnularPieza({ pieza, onCerrar, onAnulada }: { pieza: PiezaVista; onCerrar: () => void; onAnulada: () => void }) {
  const accion = useAccionDeMedia();
  const [motivo, setMotivo] = useState("");
  return (
    <VentanaDeFormulario
      titulo={`¿Anular «${pieza.nombre}»?`}
      descripcion="Solo si se creó por error. No se puede deshacer."
      boton="Anular"
      destructiva
      accion={accion}
      onCerrar={onCerrar}
      onEnviar={() => accion.correr(() => anularPiezaAccion(pieza.id, motivo.trim()), "Pieza anulada", onAnulada)}
    >
      <Etiqueta texto="Por qué">
        <textarea className={`${campoTexto} min-h-20`} value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} required autoFocus />
      </Etiqueta>
    </VentanaDeFormulario>
  );
}
