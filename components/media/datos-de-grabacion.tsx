"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { agendarGrabacionAccion, anularGrabacionAccion, cambiarGrabacionAccion, guionesParaAgendarAccion } from "@/app/(app)/media/grabaciones/acciones";
import { num } from "@/lib/format";
import { hrefDeGrabacion, hrefDeGrabaciones } from "@/lib/media/pestanas";
import { GUIONES_POR_LLEVAR, type GrabacionesVista, type GrabacionVista, type GuionLibre } from "@/lib/media/tipos-de-grabacion";
import { ErrorDeAccion, Etiqueta, campoSelect, campoTexto, useAccionDeMedia } from "./dialogo-de-media";
import { EscogerGuiones } from "./escoger-guiones";
import { ListaConCrear } from "./lista-con-crear";
import { MenuDeMas } from "./menu-de-mas";
import { VentanaDeFormulario } from "./ventana-de-formulario";

/** Agendar una grabación, cambiarle el día o quién graba, y anularla. */

type Opcion = { id: string; nombre: string };

function CamposDeGrabacion({
  fecha,
  audiovisualId,
  audiovisuales,
  onCambiar,
}: {
  fecha: string;
  audiovisualId: string;
  audiovisuales: Opcion[];
  onCambiar: (cambios: { fecha?: string; audiovisualId?: string }) => void;
}) {
  return (
    <>
      <Etiqueta texto="Día">
        <Input className="h-11 sm:h-9" type="date" value={fecha} onChange={(e) => onCambiar({ fecha: e.target.value })} required />
      </Etiqueta>
      <Etiqueta texto="Quién graba" ayuda={audiovisualId === "" ? "Sin nadie asignado, el crudo lo agregas tú." : undefined}>
        <select className={`${campoSelect} h-11 sm:h-9`} value={audiovisualId} onChange={(e) => onCambiar({ audiovisualId: e.target.value })}>
          <option value="">Sin asignar</option>
          {audiovisuales.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
        </select>
      </Etiqueta>
    </>
  );
}

type ParaAgendar = Pick<GrabacionesVista, "creadores" | "audiovisuales"> & Partial<Pick<GrabacionesVista, "creadorId">>;

export function AgendarGrabacion(props: ParaAgendar) {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <Button type="button" className="min-h-11 sm:min-h-9" onClick={() => setAbierta(true)}><Plus aria-hidden />Grabación</Button>
      {abierta ? <VentanaDeAgendar {...props} onCerrar={() => setAbierta(false)} /> : null}
    </>
  );
}

/** Los guiones que nadie ha agendado, por creador: al pulsar uno se abre agendar con los suyos para escoger. */
export function GuionesSinFecha({ sinFecha, ...props }: Pick<GrabacionesVista, "sinFecha"> & Omit<ParaAgendar, "creadorId">) {
  const [creadorId, setCreadorId] = useState<string | null>(null);
  if (sinFecha.length === 0) return null;
  const total = sinFecha.reduce((suma, { guiones }) => suma + guiones, 0);
  return (
    <section aria-label="Guiones sin fecha" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-card p-3 shadow-tarjeta">
      <h2 className="text-sm font-semibold">{num(total)} {total === 1 ? "guion" : "guiones"} sin fecha</h2>
      <div className="flex flex-wrap gap-2">
        {sinFecha.map(({ id, nombre, guiones }) => (
          <Button key={id} type="button" variant="outline" className="min-h-11 sm:min-h-9" aria-label={`${nombre} ${num(guiones)}: agendar`} onClick={() => setCreadorId(id)}>
            {nombre} <span className="cifra text-muted-foreground">{num(guiones)}</span>
          </Button>
        ))}
      </div>
      {creadorId ? <VentanaDeAgendar {...props} creadorId={creadorId} onCerrar={() => setCreadorId(null)} /> : null}
    </section>
  );
}

/** Los libres del creador escogido. Nulo mientras llegan. */
function useGuionesLibres(creadorId: string): { guiones: GuionLibre[]; error: string | null } | null {
  const [leidos, setLeidos] = useState<{ de: string; guiones: GuionLibre[]; error: string | null } | null>(null);
  useEffect(() => {
    if (creadorId === "") return;
    let sigue = true;
    const guardar = (guiones: GuionLibre[], error: string | null) => sigue && setLeidos({ de: creadorId, guiones, error });
    guionesParaAgendarAccion(creadorId).then(
      (r) => (r.ok ? guardar(r.guiones, null) : guardar([], r.error)),
      () => guardar([], "No se pudieron leer sus guiones. Puedes agendar y sumarlos después."),
    );
    return () => {
      sigue = false;
    };
  }, [creadorId]);
  return leidos?.de === creadorId ? leidos : null;
}

/** `elegidos` son los que ya se escogieron en otra pantalla: van marcados, y salen aunque no quepan en la lista de libres. */
export function VentanaDeAgendar({ creadores, audiovisuales, creadorId: elegido, elegidos = [], onCerrar }: ParaAgendar & { elegidos?: readonly GuionLibre[]; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const router = useRouter();
  const [creadorId, setCreadorId] = useState(() => (creadores.length === 1 ? creadores[0] : creadores.find(({ id }) => id === elegido))?.id ?? "");
  const [f, setF] = useState({ fecha: "", audiovisualId: audiovisuales.length === 1 ? audiovisuales[0].id : "" });
  // Sin elegidos no va ninguno: agendarlos todos sin querer es fácil de no ver.
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(() => new Set(elegidos.map((guion) => guion.id)));
  const libres = useGuionesLibres(creadorId);
  const guiones = [...elegidos, ...(libres?.guiones ?? []).filter(({ id }) => !elegidos.some((guion) => guion.id === id))].slice(0, GUIONES_POR_LLEVAR);
  return (
    <VentanaDeFormulario
      titulo="Grabación"
      boton={marcados.size === 0 ? "Agendar" : `Agendar con ${num(marcados.size)} ${marcados.size === 1 ? "guion" : "guiones"}`}
      lista={creadorId !== "" && libres !== null}
      accion={accion}
      onCerrar={onCerrar}
      onEnviar={() =>
        accion.correr(
          () => agendarGrabacionAccion({ creadorId, fecha: f.fecha, audiovisualId: f.audiovisualId || null, guionIds: [...marcados] }),
          "Grabación agendada",
          ({ id }) => id && router.push(hrefDeGrabacion(id)),
        )
      }
    >
      <ListaConCrear
        etiqueta="Creador"
        valor={creadorId || null}
        opciones={creadores}
        onCambiar={(id) => {
          setCreadorId(id);
          if (id !== creadorId) setMarcados(new Set());
        }}
      />
      <CamposDeGrabacion {...f} audiovisuales={audiovisuales} onCambiar={(cambios) => setF({ ...f, ...cambios })} />
      {guiones.length > 0 ? <EscogerGuiones guiones={guiones} marcados={marcados} onCambiar={setMarcados} /> : null}
      <ErrorDeAccion error={libres?.error ?? null} />
    </VentanaDeFormulario>
  );
}

export function AccionesDeGrabacion({ grabacion }: { grabacion: GrabacionVista }) {
  const [ventana, setVentana] = useState<"cambiar" | "anular" | null>(null);
  const cerrar = () => setVentana(null);
  return (
    <>
      <MenuDeMas
        nombre={grabacion.creador}
        acciones={[
          { texto: "Cambiar día o persona", alPulsar: () => setVentana("cambiar") },
          ...(grabacion.guiones.some((guion) => guion.pieza) ? [] : [{ texto: "Anular", alPulsar: () => setVentana("anular"), destructiva: true }]),
        ]}
      />
      {ventana === "cambiar" ? <Cambiar grabacion={grabacion} onCerrar={cerrar} /> : null}
      {ventana === "anular" ? <Anular grabacion={grabacion} onCerrar={cerrar} /> : null}
    </>
  );
}

function Cambiar({ grabacion, onCerrar }: { grabacion: GrabacionVista; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const [f, setF] = useState({ fecha: grabacion.fecha, audiovisualId: grabacion.audiovisual?.id ?? "" });
  const actual = grabacion.audiovisual;
  // Quien ya la tenía sigue siendo una opción aunque se haya desactivado.
  const audiovisuales = actual && !grabacion.audiovisuales.some((a) => a.id === actual.id) ? [actual, ...grabacion.audiovisuales] : grabacion.audiovisuales;
  return (
    <VentanaDeFormulario
      titulo="Cambiar la grabación"
      boton="Guardar"
      accion={accion}
      onCerrar={onCerrar}
      onEnviar={() => accion.correr(() => cambiarGrabacionAccion(grabacion.id, { fecha: f.fecha, audiovisualId: f.audiovisualId || null }), "Cambios guardados", onCerrar)}
    >
      <CamposDeGrabacion {...f} audiovisuales={audiovisuales} onCambiar={(cambios) => setF({ ...f, ...cambios })} />
    </VentanaDeFormulario>
  );
}

function Anular({ grabacion, onCerrar }: { grabacion: GrabacionVista; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const router = useRouter();
  const [motivo, setMotivo] = useState("");
  return (
    <VentanaDeFormulario
      titulo="¿Anular la grabación?"
      descripcion="Sus guiones quedan libres para otra."
      boton="Anular"
      destructiva
      accion={accion}
      onCerrar={onCerrar}
      onEnviar={() => accion.correr(() => anularGrabacionAccion(grabacion.id, motivo), "Grabación anulada", () => router.push(hrefDeGrabaciones()))}
    >
      <Etiqueta texto="Por qué">
        <textarea className={`${campoTexto} min-h-20`} value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} required autoFocus />
      </Etiqueta>
    </VentanaDeFormulario>
  );
}
