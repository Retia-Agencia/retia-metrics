"use client";

import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { agregarGuionAccion, llevarGuionesAccion } from "@/app/(app)/media/grabaciones/acciones";
import { ORIGENES_DE_GUION, type OrigenDeGuion } from "@/lib/media/origenes-de-guion";
import type { GuionLibre } from "@/lib/media/tipos-de-grabacion";
import { Etiqueta, campoSelect, campoTexto, useAccionDeMedia } from "./dialogo-de-media";
import { EscogerGuiones } from "./escoger-guiones";
import { NOMBRE_DE_ORIGEN } from "./formularios-de-ficha";
import { PegarDocumento } from "./pegar-documento";
import { VentanaDeFormulario } from "./ventana-de-formulario";

/** «+ Guiones»: se escogen de los libres del creador, se escribe uno o se pega el documento del día. Sin libres, abre de una vez el que se escribe. */
export function SumarGuiones({ grabacionId, libres, principal }: { grabacionId: string; libres: GuionLibre[]; /** Es lo que toca hacer en la pantalla. */ principal: boolean }) {
  const [ventana, setVentana] = useState<"escoger" | "escribir" | "documento" | null>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const cerrar = () => {
    setVentana(null);
    // La ventana pudo abrirse desde otra que ya no está: el foco vuelve al botón de la página.
    requestAnimationFrame(() => boton.current?.focus());
  };
  const pegar = () => setVentana("documento");
  return (
    <>
      <Button ref={boton} type="button" variant={principal ? "default" : "outline"} className="min-h-11 sm:min-h-9" onClick={() => setVentana(libres.length > 0 ? "escoger" : "escribir")}>
        <Plus aria-hidden />Guiones
      </Button>
      {ventana === "escoger" ? <Escoger grabacionId={grabacionId} libres={libres} onEscribir={() => setVentana("escribir")} onDocumento={pegar} onCerrar={cerrar} /> : null}
      {ventana === "escribir" ? <Escribir grabacionId={grabacionId} onDocumento={pegar} onCerrar={cerrar} /> : null}
      {ventana === "documento" ? <PegarDocumento grabacionId={grabacionId} onCerrar={cerrar} /> : null}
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

function Escribir({ grabacionId, onDocumento, onCerrar }: { grabacionId: string; onDocumento: () => void; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const [f, setF] = useState<{ titulo: string; texto: string; origen: OrigenDeGuion | "" }>({ titulo: "", texto: "", origen: "" });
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
      <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" onClick={onDocumento}>Pegar documento</Button>
      <Etiqueta texto="Título">
        <Input className="h-11 sm:h-9" value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} maxLength={80} required autoFocus />
      </Etiqueta>
      <Etiqueta texto="Guion">
        <textarea className={`${campoTexto} min-h-48`} value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} maxLength={20_000} required />
      </Etiqueta>
      <Etiqueta texto="De dónde salió">
        <select className={`${campoSelect} h-11 sm:h-9`} value={f.origen} onChange={(e) => setF({ ...f, origen: e.target.value as OrigenDeGuion | "" })} required>
          <option value="">Elegir</option>
          {ORIGENES_DE_GUION.map((o) => <option key={o} value={o}>{NOMBRE_DE_ORIGEN[o]}</option>)}
        </select>
      </Etiqueta>
    </VentanaDeFormulario>
  );
}
