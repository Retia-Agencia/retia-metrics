"use client";

import { useState } from "react";
import { activarCreadorAccion, crearCreadorAccion, crearLinkFijoAccion, editarCreadorAccion, type ResultadoAccion } from "@/app/(app)/media/acciones";
import { guardarCapacidadAccion } from "@/app/(app)/media/edicion/acciones";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fechaCorta } from "@/lib/format";
import { esRedDeContenido, nombreDeRed } from "@/lib/media/redes";
import { DIAS } from "@/lib/media/semana";
import type { CapacidadVista } from "@/lib/media/tipos-de-edicion";
import type { CreadorConLinksVista, OpcionesDeMedia } from "@/lib/media/tipos-de-vista";
import { crearTipoDeVideo } from "./campos-de-pieza";
import { Etiqueta, campoSelect, copiar, useAccionDeMedia } from "./dialogo-de-media";
import { ListaConCrear, type OpcionDeLista } from "./lista-con-crear";
import { VentanaDeFormulario } from "./ventana-de-formulario";

const SELECT = `${campoSelect} h-11 sm:h-9`;
const BOTON = "min-h-11 sm:min-h-8";
const SIN_RED = "";
const DE_LUNES_A_VIERNES = [1, 2, 3, 4, 5];

/** Cuánto edita una persona para el creador, como se está escribiendo. */
interface Renglon {
  editorId: string;
  editor: string;
  videos: string;
  dias: number[];
  /** El día de un cambio que ya estaba programado; nulo: lo que rige hoy o alguien nuevo, y vale desde el día que se escoja. */
  programado: string | null;
  /** Como está guardado; nulo si es nuevo. */
  antes: { videosPorDia: number; diasQueEdita: number[] } | null;
}

/** Lo que rige hoy y, aparte, cada cambio que viene. Quien hoy tiene 0 ya no edita para el creador. */
const renglonesDe = (capacidades: readonly CapacidadVista[]): Renglon[] =>
  capacidades.flatMap(({ editorId, editor, hoy, cambios }) => [
    ...(hoy && hoy.videosPorDia > 0 ? [{ regla: hoy, programado: null }] : []),
    ...cambios.map((regla) => ({ regla, programado: regla.rigeDesde })),
  ].map(({ regla, programado }) => ({ editorId, editor, videos: String(regla.videosPorDia), dias: regla.diasQueEdita, programado, antes: regla })));

const cambio = ({ antes, videos, dias }: Renglon) =>
  antes === null || Number(videos) !== antes.videosPorDia || dias.length !== antes.diasQueEdita.length || dias.some((dia) => !antes.diasQueEdita.includes(dia));

/** Todo lo de un creador en una ventana: su nombre, su programa, quién le edita y sus links fijos. Sin `creador`, lo crea. */
export function VentanaDeCreador({
  creador,
  capacidades,
  editores,
  opciones,
  hoy,
  onCerrar,
}: {
  creador?: CreadorConLinksVista;
  /** Solo las suyas. */
  capacidades: CapacidadVista[];
  editores: OpcionDeLista[];
  opciones: OpcionesDeMedia;
  hoy: string;
  onCerrar: () => void;
}) {
  const accion = useAccionDeMedia();
  const [c, setC] = useState({ nombre: creador?.nombre ?? "", programId: creador?.programId ?? "" });
  const [renglones, setRenglones] = useState(() => renglonesDe(capacidades));
  const [rigeDesde, setRigeDesde] = useState(hoy);
  const [encima, setEncima] = useState<"link" | "desactivar" | null>(null);
  const cambiaDePrograma = creador !== undefined && c.programId !== (creador.programId ?? "");
  const cambiados = renglones.filter(cambio);
  // Uno que ya no se ofrece sigue siendo el suyo: sin él, el selector mostraría otro.
  const suPrograma = creador?.programId && !opciones.programas.some((p) => p.id === creador.programId) ? { id: creador.programId, nombre: creador.programa ?? "Otro programa" } : null;

  /** Una acción tras otra; se detiene en la primera que falle. Repetirlas no duplica nada. */
  async function guardar(): Promise<ResultadoAccion> {
    const datos = { nombre: c.nombre, programId: c.programId || null };
    if (!creador) return crearCreadorAccion(datos);
    if (c.nombre !== creador.nombre || cambiaDePrograma) {
      const guardado = await editarCreadorAccion(creador.id, datos);
      if (!guardado.ok) return guardado;
    }
    for (const { editorId, videos, dias, programado } of cambiados) {
      const guardado = await guardarCapacidadAccion({ editorId, creadorId: creador.id, videosPorDia: Number(videos), diasQueEdita: dias, rigeDesde: programado ?? rigeDesde });
      if (!guardado.ok) return guardado;
    }
    return { ok: true };
  }

  return (
    <VentanaDeFormulario
      titulo={creador ? "Editar creador" : "Nuevo creador"}
      boton={creador ? "Guardar" : "Crear"}
      accion={accion}
      onEnviar={() => accion.correr(guardar, creador ? "Creador guardado" : "Creador creado", onCerrar)}
      onCerrar={onCerrar}
    >
      <Etiqueta texto="Nombre">
        <Input className="h-11 sm:h-9" value={c.nombre} onChange={(e) => setC({ ...c, nombre: e.target.value })} maxLength={80} required autoFocus={!creador} />
      </Etiqueta>
      <Etiqueta texto="Programa" ayuda={c.programId ? undefined : "Sin programa, sus videos no llevan link ni miden ventas."}>
        <select className={SELECT} required={!opciones.conSinPrograma} value={c.programId} onChange={(e) => setC({ ...c, programId: e.target.value })}>
          {opciones.conSinPrograma ? <option value="">Sin programa</option> : <option value="" disabled>Elige un programa</option>}
          {[...(suPrograma ? [suPrograma] : []), ...opciones.programas].map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select>
      </Etiqueta>
      {cambiaDePrograma ? (
        <p className="rounded-lg bg-tono-alerta-suave p-3 text-sm text-tono-alerta">
          El cambio vale para las piezas nuevas; las que ya existen se quedan como están.
          {creador.links.length === 0 ? "" : c.programId ? " Sus links fijos se reemplazan por otros: cambia los que ya compartiste." : " Sus links fijos dejan de medir."}
        </p>
      ) : null}

      {creador ? (
        <>
          <Editores renglones={renglones} editores={editores} onCambiar={setRenglones} />
          {cambiados.some(({ programado }) => programado === null) ? (
            <Etiqueta texto="Rige desde">
              <Input type="date" className="h-11 sm:h-9" min={hoy} value={rigeDesde} onChange={(e) => setRigeDesde(e.target.value)} required />
            </Etiqueta>
          ) : null}
          <section className="space-y-1 border-t pt-4">
            <h3 className="text-sm font-medium">Links fijos</h3>
            {creador.links.map(({ id, red, link }) => {
              const cual = red ? nombreDeRed(red) : "Sin red";
              return (
                <div key={id} className="flex min-h-11 items-center justify-between gap-3 text-sm sm:min-h-8">
                  <span className="min-w-0 break-words">{cual}{link.ok ? null : <span className="text-muted-foreground">. {link.motivo}</span>}</span>
                  {link.ok ? <Button type="button" size="sm" variant="ghost" className={BOTON} aria-label={`Copiar el link fijo: ${cual}`} onClick={() => copiar(link.url)}>Copiar</Button> : null}
                </div>
              );
            })}
            <Button type="button" variant="outline" className={BOTON} onClick={() => setEncima("link")}>+ Link</Button>
          </section>
          <div className="border-t pt-4">
            <Button type="button" variant="ghost" className={`${BOTON} text-destructive`} onClick={() => setEncima("desactivar")}>Desactivar</Button>
          </div>
          {encima === "link" ? <VentanaDeLinkFijo creador={creador} opciones={opciones} onCerrar={() => setEncima(null)} /> : null}
          {encima === "desactivar" ? <DesactivarCreador creador={creador} onCerrar={() => setEncima(null)} onDesactivado={onCerrar} /> : null}
        </>
      ) : null}
    </VentanaDeFormulario>
  );
}

/** Quién le edita: cuántos videos al día y qué días. */
function Editores({ renglones, editores, onCambiar }: { renglones: Renglon[]; editores: OpcionDeLista[]; onCambiar: (renglones: Renglon[]) => void }) {
  const [agregando, setAgregando] = useState(false);
  const editar = (i: number, cambios: Partial<Renglon>) => onCambiar(renglones.map((renglon, j) => (i === j ? { ...renglon, ...cambios } : renglon)));
  const porAgregar = editores.filter(({ id }) => !renglones.some(({ editorId, programado }) => editorId === id && programado === null));
  return (
    <section className="space-y-4 border-t pt-4">
      <h3 className="text-sm font-medium">Quién edita</h3>
      {renglones.map((renglon, i) => {
        const { editorId, editor, videos, dias, programado } = renglon;
        const quien = programado ? `${editor}, desde el ${fechaCorta(programado)}` : editor;
        return (
          <fieldset key={`${editorId} ${programado}`} className="space-y-2">
            <legend className="sr-only">{quien}</legend>
            <label className="flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0 break-words">{quien}<span className="block text-xs text-muted-foreground">Videos al día{videos !== "" && Number(videos) === 0 ? ". Con 0 deja de editar" : ""}</span></span>
              <Input type="number" inputMode="numeric" min={0} max={100} step={1} className="cifra h-11 w-20 shrink-0 sm:h-9" value={videos} onChange={(e) => editar(i, { videos: e.target.value })} required />
            </label>
            {Number(videos) > 0 ? (
              <div className="grid grid-cols-7 gap-1">
                {DIAS.map(({ valor, corto, largo }) => (
                  <label key={valor} className="grid min-h-11 cursor-pointer place-items-center rounded-lg border text-xs text-muted-foreground has-checked:border-primary has-checked:bg-primary/10 has-checked:text-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50 sm:min-h-8">
                    <input
                      type="checkbox"
                      className="sr-only"
                      aria-label={largo}
                      checked={dias.includes(valor)}
                      onChange={(e) => editar(i, { dias: e.target.checked ? [...dias, valor] : dias.filter((dia) => dia !== valor) })}
                    />
                    {corto}
                  </label>
                ))}
              </div>
            ) : null}
          </fieldset>
        );
      })}
      {editores.length === 0 ? <p className="text-sm text-muted-foreground">Todavía no hay editores. Los crea gerencia, con rol Editor.</p> : null}
      {agregando ? (
        <ListaConCrear
          etiqueta="Editor"
          valor={null}
          opciones={porAgregar}
          onCambiar={(id) => {
            const { nombre } = porAgregar.find((editor) => editor.id === id)!;
            onCambiar([...renglones, { editorId: id, editor: nombre, videos: "1", dias: DE_LUNES_A_VIERNES, programado: null, antes: null }]);
            setAgregando(false);
          }}
        />
      ) : porAgregar.length > 0 ? <Button type="button" variant="outline" className={BOTON} onClick={() => setAgregando(true)}>+ Editor</Button> : null}
    </section>
  );
}

function VentanaDeLinkFijo({ creador, opciones, onCerrar }: { creador: CreadorConLinksVista; opciones: OpcionesDeMedia; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const [red, setRed] = useState(SIN_RED);
  const [tipoId, setTipoId] = useState<string | null>(null);
  return (
    <VentanaDeFormulario
      titulo={`Link fijo de ${creador.nombre}`}
      boton="Agregar"
      lista={tipoId !== null}
      accion={accion}
      onEnviar={() => {
        if (tipoId) accion.correr(() => crearLinkFijoAccion({ creadorId: creador.id, tipoId, red: esRedDeContenido(red) ? red : null }), "Link fijo agregado", onCerrar);
      }}
      onCerrar={onCerrar}
    >
      <Etiqueta texto="Red">
        <select className={SELECT} value={red} onChange={(e) => setRed(e.target.value)}>
          <option value={SIN_RED}>Sin red</option>
          {opciones.redes.map((r) => <option key={r} value={r}>{nombreDeRed(r)}</option>)}
        </select>
      </Etiqueta>
      <ListaConCrear etiqueta="Tipo" valor={tipoId} opciones={opciones.tipos} onCambiar={setTipoId} alCrear={crearTipoDeVideo} />
    </VentanaDeFormulario>
  );
}

function DesactivarCreador({ creador, onCerrar, onDesactivado }: { creador: CreadorConLinksVista; onCerrar: () => void; onDesactivado: () => void }) {
  const accion = useAccionDeMedia();
  return (
    <VentanaDeFormulario
      titulo={`¿Desactivar a ${creador.nombre}?`}
      descripcion="Deja de salir en Media. Lo que ya publicó sigue contando y puedes activarlo otra vez."
      boton="Desactivar"
      destructiva
      accion={accion}
      onEnviar={() => accion.correr(() => activarCreadorAccion(creador.id, false), "Creador desactivado", onDesactivado)}
      onCerrar={onCerrar}
    />
  );
}
