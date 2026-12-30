"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { activarTipoAccion, asignarEncargadoAccion, borrarTipoAccion, crearTipoAccion, editarTipoAccion, guardarReglasAccion } from "@/app/(app)/media/parrilla/acciones";
import type { CreadorConParrilla, NormasVista, TipoVista } from "@/lib/media/cargar-normas";
import type { ReglasDeParrilla } from "@/lib/media/reglas-de-parrilla";
import type { ClaseDeContenido } from "@/lib/media/semana";
import { num } from "@/lib/format";
import { ErrorDeAccion, Etiqueta, campoSelect, useAccionDeMedia } from "./dialogo-de-media";
import { Bloque, Vacio } from "./piezas-para-editar";
import { VentanaDeFormulario } from "./ventana-de-formulario";

const QUIEN_LO_HACE: Record<ClaseDeContenido, string> = {
  se_edita: "Lo edita un editor",
  se_disena: "Se diseña",
  la_sube_el_creador: "Lo sube el creador",
};

/** Lo que es igual para todos los creadores, en Ajustes: los tipos de contenido y las reglas con que se agenda. */
export function TiposDeContenido({ tipos }: { tipos: TipoVista[] }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [abierto, setAbierto] = useState<TipoVista | "nuevo" | null>(null);
  return (
    <div id="tipos" className="scroll-mt-20">
      <Bloque titulo="Tipos de contenido">
        {tipos.length === 0 ? <Vacio>Todavía no hay ninguno. Crea el primero, por ejemplo Reel.</Vacio> : (
          <ul className="divide-y">
            {tipos.map((tipo) => (
              <li key={tipo.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 first:pt-0">
                <div className="min-w-0 text-sm">
                  <p className="flex flex-wrap items-center gap-2 font-medium break-words">
                    {tipo.nombre}
                    {tipo.activo ? null : <Badge variant="neutro">Desactivado</Badge>}
                  </p>
                  <p className="text-muted-foreground">{QUIEN_LO_HACE[tipo.clase]}</p>
                </div>
                <span className="flex gap-1">
                  <Button type="button" variant="outline" className="min-h-11 sm:min-h-8" aria-label={`Editar ${tipo.nombre}`} onClick={() => setAbierto(tipo)}>Editar</Button>
                  {tipo.enUso || !tipo.activo ? (
                    <Button
                      type="button"
                      variant="ghost"
                      className="min-h-11 sm:min-h-8"
                      disabled={pendiente}
                      aria-label={`${tipo.activo ? "Desactivar" : "Activar"} ${tipo.nombre}`}
                      onClick={() => correr(() => activarTipoAccion(tipo.id, !tipo.activo), tipo.activo ? "Tipo desactivado" : "Tipo activado")}
                    >
                      {tipo.activo ? "Desactivar" : "Activar"}
                    </Button>
                  ) : (
                    <Button type="button" variant="ghost" className="min-h-11 sm:min-h-8" disabled={pendiente} aria-label={`Borrar ${tipo.nombre}`} onClick={() => correr(() => borrarTipoAccion(tipo.id), "Tipo borrado")}>Borrar</Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
        <ErrorDeAccion error={error} />
        <Button type="button" variant="outline" className="min-h-11 sm:min-h-8" onClick={() => setAbierto("nuevo")}>Nuevo tipo</Button>
      </Bloque>
      {abierto ? <FormularioDeTipo tipo={abierto === "nuevo" ? null : abierto} onCerrar={() => setAbierto(null)} /> : null}
    </div>
  );
}

function FormularioDeTipo({ tipo, onCerrar }: { tipo: TipoVista | null; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const [nombre, setNombre] = useState(tipo?.nombre ?? "");
  const [clase, setClase] = useState<ClaseDeContenido>(tipo?.clase ?? "se_edita");
  return (
    <VentanaDeFormulario
      titulo={tipo ? `Editar ${tipo.nombre}` : "Nuevo tipo"}
      boton="Guardar"
      accion={accion}
      onEnviar={() => {
        if (tipo) accion.correr(() => editarTipoAccion(tipo.id, { nombre, clase }), "Tipo guardado", onCerrar);
        else accion.correr(() => crearTipoAccion({ nombre, clase }), "Tipo creado", onCerrar);
      }}
      onCerrar={onCerrar}
    >
      <Etiqueta texto="Nombre">
        <Input className="h-11 sm:h-9" maxLength={60} value={nombre} onChange={(e) => setNombre(e.target.value)} required autoFocus />
      </Etiqueta>
      <Etiqueta texto="Quién lo hace" ayuda={tipo?.enUso ? "Ya se usó, así que esto no cambia. Si ahora lo hace otra persona, crea otro tipo." : undefined}>
        <select className={campoSelect} value={clase} disabled={tipo?.enUso} onChange={(e) => setClase(e.target.value as ClaseDeContenido)}>
          {Object.entries(QUIEN_LO_HACE).map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
        </select>
      </Etiqueta>
    </VentanaDeFormulario>
  );
}

const cuantosDias = (dias: number) => `${num(dias)} ${dias === 1 ? "día" : "días"}`;

export function ReglasDeLaParrilla({ reglas }: { reglas: ReglasDeParrilla }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <div id="reglas" className="scroll-mt-20">
      <Bloque titulo="Tiempos y reglas">
        <dl className="divide-y text-sm">
          {[
            ["El crudo le llega al editor en", `${cuantosDias(reglas.diasParaElCrudo)} ${reglas.diasParaElCrudo === 1 ? "hábil" : "hábiles"}`],
            ["De editado a publicado", cuantosDias(reglas.diasParaPublicar)],
            ["Si falta un video de ese tipo", reglas.siFaltaTipo === "usar_otro" ? "Se usa otro" : "Queda vacío"],
          ].map(([que, cuanto]) => (
            <div key={que} className="flex flex-wrap justify-between gap-x-4 py-2 first:pt-0">
              <dt className="text-muted-foreground">{que}</dt>
              <dd className="font-medium">{cuanto}</dd>
            </div>
          ))}
        </dl>
        <Button type="button" variant="outline" className="min-h-11 sm:min-h-8" onClick={() => setAbierto(true)}>Cambiar</Button>
      </Bloque>
      {abierto ? <FormularioDeReglas reglas={reglas} onCerrar={() => setAbierto(false)} /> : null}
    </div>
  );
}

function FormularioDeReglas({ reglas, onCerrar }: { reglas: ReglasDeParrilla; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const [crudo, setCrudo] = useState(String(reglas.diasParaElCrudo));
  const [publicar, setPublicar] = useState(String(reglas.diasParaPublicar));
  const [siFaltaTipo, setSiFaltaTipo] = useState(reglas.siFaltaTipo);
  return (
    <VentanaDeFormulario
      titulo="Tiempos y reglas"
      descripcion="Valen para todos los creadores."
      boton="Guardar"
      accion={accion}
      onEnviar={() => accion.correr(() => guardarReglasAccion({ diasParaElCrudo: Number(crudo), diasParaPublicar: Number(publicar), siFaltaTipo }), "Reglas guardadas", onCerrar)}
      onCerrar={onCerrar}
    >
      <Etiqueta texto="Días hábiles para que el crudo le llegue al editor">
        <Input type="number" inputMode="numeric" min={0} max={30} step={1} className="cifra h-11 sm:h-9" value={crudo} onChange={(e) => setCrudo(e.target.value)} required autoFocus />
      </Etiqueta>
      <Etiqueta texto="Días entre que se entrega editado y se puede publicar">
        <Input type="number" inputMode="numeric" min={0} max={30} step={1} className="cifra h-11 sm:h-9" value={publicar} onChange={(e) => setPublicar(e.target.value)} required />
      </Etiqueta>
      <Etiqueta texto="Si no hay un video del tipo que pide el espacio">
        <select className={campoSelect} value={siFaltaTipo} onChange={(e) => setSiFaltaTipo(e.target.value as typeof siFaltaTipo)}>
          <option value="usar_otro">Usar uno de otro tipo</option>
          <option value="dejar_vacio">Dejarlo vacío y avisar</option>
        </select>
      </Etiqueta>
    </VentanaDeFormulario>
  );
}

/** Quién de media lleva al creador. Se guarda al escoger. */
export function EncargadoDelCreador({ creador, personas }: { creador: CreadorConParrilla; personas: NormasVista["personas"] }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const yaNoEsta = creador.encargadoId !== null && !personas.some((persona) => persona.id === creador.encargadoId);
  return (
    <div className="max-w-xs space-y-1">
      <Etiqueta texto={`Quién lleva a ${creador.nombre}`}>
        <select className={campoSelect} value={creador.encargadoId ?? ""} disabled={pendiente} onChange={(e) => correr(() => asignarEncargadoAccion(creador.id, e.target.value || null), "Guardado")}>
          <option value="">Nadie todavía</option>
          {yaNoEsta ? <option value={creador.encargadoId!}>Una persona que ya no está activa</option> : null}
          {personas.map((persona) => <option key={persona.id} value={persona.id}>{persona.nombre}</option>)}
        </select>
      </Etiqueta>
      <ErrorDeAccion error={error} />
    </div>
  );
}
