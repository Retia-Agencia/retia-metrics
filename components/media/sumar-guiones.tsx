"use client";

import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { agregarGuionAccion, llevarGuionesAccion } from "@/app/(app)/media/grabaciones/acciones";
import { ORIGENES_DE_GUION, type OrigenDeGuion } from "@/lib/media/origenes-de-guion";
import type { ClaseDeGuion } from "@/lib/media/clases-de-guion";
import type { GuionLibre } from "@/lib/media/tipos-de-grabacion";
import { Etiqueta, campoSelect, campoTexto, useAccionDeMedia } from "./dialogo-de-media";
import { EscogerClase } from "./clase-de-guion";
import { EscogerGuiones } from "./escoger-guiones";
import { NOMBRE_DE_ORIGEN } from "./formularios-de-ficha";
import { DOCUMENTO_VACIO, PegarDocumento } from "./pegar-documento";
import { VentanaDeFormulario } from "./ventana-de-formulario";

type GuionEscrito = { titulo: string; texto: string; clase: ClaseDeGuion; origen: OrigenDeGuion | "" };
const GUION_VACIO: GuionEscrito = { titulo: "", texto: "", clase: "guion", origen: "" };

/** «+ Guiones»: se escogen de los libres del creador, se pega el documento del día o se escribe uno. Sin libres, abre de una vez el documento, que es como el equipo los escribe. */
export function SumarGuiones({ grabacionId, libres, principal }: { grabacionId: string; libres: GuionLibre[]; /** Es lo que toca hacer en la pantalla. */ principal: boolean }) {
  const [ventana, setVentana] = useState<"escoger" | "escribir" | "documento" | null>(null);
  // Viven aquí para ir de una ventana a la otra sin perder lo escrito.
  const [documento, setDocumento] = useState(DOCUMENTO_VACIO);
  const [escrito, setEscrito] = useState(GUION_VACIO);
  const boton = useRef<HTMLButtonElement>(null);
  const cerrar = () => {
    setVentana(null);
    setDocumento(DOCUMENTO_VACIO);
    setEscrito(GUION_VACIO);
    // La ventana pudo abrirse desde otra que ya no está: el foco vuelve al botón de la página.
    requestAnimationFrame(() => boton.current?.focus());
  };
  const pegar = () => setVentana("documento");
  const escribir = () => setVentana("escribir");
  return (
    <>
      <Button ref={boton} type="button" variant={principal ? "default" : "outline"} className="min-h-11 sm:min-h-9" onClick={() => setVentana(libres.length > 0 ? "escoger" : "documento")}>
        <Plus aria-hidden />Guiones
      </Button>
      {ventana === "escoger" ? <Escoger grabacionId={grabacionId} libres={libres} onEscribir={escribir} onDocumento={pegar} onCerrar={cerrar} /> : null}
      {ventana === "escribir" ? <Escribir grabacionId={grabacionId} escrito={escrito} onCambiar={setEscrito} onDocumento={pegar} onCerrar={cerrar} /> : null}
      {ventana === "documento" ? <PegarDocumento grabacionId={grabacionId} pegado={documento} onCambiar={setDocumento} onEscribir={escribir} onCerrar={cerrar} /> : null}
    </>
  );
}

function Escoger({ grabacionId, libres, onEscribir, onDocumento, onCerrar }: { grabacionId: string; libres: GuionLibre[]; onEscribir: () => void; onDocumento: () => void; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());
  return (
    <VentanaDeFormulario
      titulo="Guiones"
      boton="Agregar"
      lista={marcados.size > 0}
      accion={accion}
      onCerrar={onCerrar}
      onEnviar={() => accion.correr(() => llevarGuionesAccion(grabacionId, [...marcados]), "Guiones agregados", onCerrar)}
    >
      <EscogerGuiones guiones={libres} marcados={marcados} onCambiar={setMarcados} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" onClick={onEscribir}><Plus aria-hidden />Escribir uno</Button>
        <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" onClick={onDocumento}>Pegar documento</Button>
      </div>
    </VentanaDeFormulario>
  );
}

function Escribir({ grabacionId, escrito: f, onCambiar: setF, onDocumento, onCerrar }: { grabacionId: string; escrito: GuionEscrito; onCambiar: (escrito: GuionEscrito) => void; onDocumento: () => void; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  return (
    <VentanaDeFormulario
      titulo="Guion nuevo"
      boton="Agregar"
      accion={accion}
      onCerrar={onCerrar}
      onEnviar={() => {
        const { origen } = f;
        if (origen !== "") accion.correr(() => agregarGuionAccion(grabacionId, { ...f, origen }), "Guion agregado", onCerrar);
      }}
    >
      <Etiqueta texto="Título">
        <Input className="h-11 sm:h-9" value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} maxLength={80} required autoFocus />
      </Etiqueta>
      <Etiqueta texto="Guion">
        <textarea className={`${campoTexto} min-h-48`} value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} maxLength={20_000} required />
      </Etiqueta>
      <Etiqueta texto="Qué es">
        <EscogerClase valor={f.clase} onCambiar={(clase) => setF({ ...f, clase })} />
      </Etiqueta>
      <Etiqueta texto="De dónde salió">
        <select className={`${campoSelect} h-11 sm:h-9`} value={f.origen} onChange={(e) => setF({ ...f, origen: e.target.value as OrigenDeGuion | "" })} required>
          <option value="">Elegir</option>
          {ORIGENES_DE_GUION.map((o) => <option key={o} value={o}>{NOMBRE_DE_ORIGEN[o]}</option>)}
        </select>
      </Etiqueta>
      <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" onClick={onDocumento}>Pegar documento</Button>
    </VentanaDeFormulario>
  );
}
