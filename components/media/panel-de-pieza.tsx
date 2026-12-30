"use client";

import { useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { salioAyerAccion } from "@/app/(app)/media/acciones";
import { aprobarAccion, enviarAEditorAccion, pedirCorreccionAccion } from "@/app/(app)/media/edicion/acciones";
import { moverAEspacioAccion, pasarAlProximoEspacioAccion } from "@/app/(app)/media/parrilla/acciones";
import { fechaCorta, horaSuelta, num } from "@/lib/format";
import { nombreDeRed, nombresDeRedes } from "@/lib/media/redes";
import { diaDe } from "@/lib/media/semana";
import type { DestinoDePieza } from "@/lib/media/tipos-de-parrilla";
import type { PiezaAbierta } from "@/lib/media/tipos-de-vista";
import { useCerrarFicha } from "@/lib/navegacion/historial";
import { DialogoDeMedia, EnlaceExterno, ErrorDeAccion, Etiqueta, campoSelect, campoTexto, copiar, useAccionDeMedia } from "./dialogo-de-media";
import { BarraDePasos, ETAPAS } from "./estado-de-pieza";
import { AnularPieza, EditarPieza, GuionDePieza, PublicarPieza, type CampoAEnfocar } from "./formularios-de-ficha";
import { ListaConCrear, type OpcionDeLista } from "./lista-con-crear";
import { MenuDeMas } from "./menu-de-mas";
import { textoDelTramo } from "./minutos";
import { PanelLateral, RenglonDePanel } from "./panel-lateral";
import { Persona } from "./persona";
import { FormularioDeEntrega } from "./piezas-para-editar";
import { Miniatura } from "./tarjeta-de-video";
import { TodaviaNoLaPublique } from "./todavia-no-la-publique";
import { VentanaDeFormulario } from "./ventana-de-formulario";

type Ventana = "enviar" | "entregar" | "corregir" | "publicar" | "mover" | "guion" | "anular" | { editar: CampoAEnfocar };

const BOTON = "min-h-11 sm:min-h-9";

/**
 * El panel de una pieza (ticket 588): en qué va, UNA acción principal (la que sigue) y solo los datos que ya tiene. Se abre con
 * `?pieza=` desde Hoy y el Tablero; `hrefAlCerrar` es la misma pantalla sin ella.
 */
export function PanelDePieza({ pieza, editores, tipos, hoy, hrefAlCerrar }: { pieza: PiezaAbierta; editores: OpcionDeLista[]; tipos: OpcionDeLista[]; hoy: string; hrefAlCerrar: string }) {
  const cerrarFicha = useCerrarFicha();
  const cerrar = () => cerrarFicha(hrefAlCerrar);
  const [ventana, setVentana] = useState<Ventana | null>(null);
  const { pendiente, error, correr } = useAccionDeMedia();
  const cerrarVentana = () => setVentana(null);
  const { estado, lugar } = pieza;
  const publicada = estado === "publicado";
  const principal = accionPrincipal(pieza);
  const boton = (texto: string, alPulsar: () => void, secundario = false) => (
    <Button type="button" className={BOTON} variant={secundario ? "outline" : "default"} disabled={pendiente} onClick={alPulsar}>{texto}</Button>
  );
  const dia = publicada ? pieza.fecha : lugar?.dia;

  return (
    <PanelLateral
      titulo={ETAPAS[estado ?? "guionado"]}
      onCerrar={cerrar}
      cabecera={
        <div className="space-y-4">
          <div className="flex gap-4">
            <Miniatura texto={pieza.guion?.texto.slice(0, 160)} className="w-24 self-start sm:w-28" />
            <div className="min-w-0 flex-1 space-y-2 text-sm">
              <p className="text-base leading-snug font-semibold break-words">{pieza.nombre}</p>
              <p className="flex flex-wrap gap-x-3 gap-y-1"><Persona nombre={pieza.creador} />{pieza.editor ? <Persona nombre={pieza.editor.nombre} className="text-muted-foreground" /> : null}</p>
              <p className="text-muted-foreground first-letter:uppercase">
                {dia ? `${diaDe(dia).largo} ${fechaCorta(dia)}${lugar?.hora && !publicada ? `, ${horaSuelta(lugar.hora)}` : ""}` : "Sin día"}
              </p>
              {pieza.atrasada ? <Badge variant="peligro">Atrasada</Badge> : null}
            </div>
          </div>
          <BarraDePasos estado={estado} />
          {pieza.notaDeCorreccion ? <p className="rounded-lg bg-tono-alerta-suave p-3 text-sm break-words whitespace-pre-wrap text-tono-alerta">Por corregir: {pieza.notaDeCorreccion}</p> : null}
        </div>
      }
      acciones={
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {principal === "grabar" ? boton("Agregar el crudo", () => setVentana({ editar: "crudo" })) : null}
            {principal === "enviar" ? boton("Enviar", () => setVentana("enviar")) : null}
            {principal === "entregar" ? boton("Entregar", () => setVentana("entregar")) : null}
            {principal === "aprobar" ? boton("Aprobar", () => correr(() => aprobarAccion(pieza.id), "Video aprobado")) : null}
            {principal === "publicar" ? boton("Publicar", () => setVentana("publicar")) : null}
            {estado === "editado" || estado === "aprobado" ? boton("Corregir", () => setVentana("corregir"), true) : null}
            {estado === "aprobado" ? boton("Mover", () => setVentana("mover"), true) : null}
            {publicada && pieza.fecha === hoy ? boton("Salió ayer", () => correr(() => salioAyerAccion(pieza.id), "Queda como publicada ayer"), true) : null}
            {publicada ? <TodaviaNoLaPublique piezaId={pieza.id} /> : null}
            <span className="ml-auto">
              <MenuDeMas
                nombre={pieza.nombre}
                acciones={[
                  { texto: "Editar", alPulsar: () => setVentana({ editar: "nombre" }) },
                  ...(estado === "enviado" ? [{ texto: "Cambiar de editor", alPulsar: () => setVentana("enviar") }] : []),
                  ...(!publicada && estado !== "aprobado" ? [{ texto: "Mover", alPulsar: () => setVentana("mover") }] : []),
                  ...(!publicada && principal !== "publicar" ? [{ texto: "Ya se publicó", alPulsar: () => setVentana("publicar") }] : []),
                  { texto: "Anular", alPulsar: () => setVentana("anular"), destructiva: true },
                ]}
              />
            </span>
          </div>
          <ErrorDeAccion error={error} />
        </div>
      }
    >
      <Datos pieza={pieza} abrir={setVentana} />

      {ventana === "enviar" ? <Enviar pieza={pieza} editores={editores} onCerrar={cerrarVentana} /> : null}
      {ventana === "entregar" ? (
        <DialogoDeMedia titulo="Entregar" onCerrar={cerrarVentana}>
          <FormularioDeEntrega pieza={pieza} autoFocus alEntregar={cerrarVentana} />
        </DialogoDeMedia>
      ) : null}
      {ventana === "corregir" ? <Corregir pieza={pieza} onCerrar={cerrarVentana} /> : null}
      {ventana === "publicar" ? <PublicarPieza pieza={pieza} lugar={lugar?.dia === hoy && lugar.espacioId ? { dia: hoy, espacioId: lugar.espacioId } : undefined} onCerrar={cerrarVentana} /> : null}
      {ventana === "mover" ? <Mover pieza={pieza} onCerrar={cerrarVentana} /> : null}
      {ventana === "guion" ? <GuionDePieza pieza={pieza} onCerrar={cerrarVentana} /> : null}
      {ventana === "anular" ? <AnularPieza pieza={pieza} onCerrar={cerrarVentana} onAnulada={cerrar} /> : null}
      {ventana !== null && typeof ventana === "object" ? <EditarPieza pieza={pieza} tipos={tipos} enfocar={ventana.editar} onCerrar={cerrarVentana} /> : null}
    </PanelLateral>
  );
}

/** La que sigue. Lo que no pasa por un editor no se envía ni se entrega: solo se publica. */
function accionPrincipal({ estado, clase }: PiezaAbierta): "grabar" | "enviar" | "entregar" | "aprobar" | "publicar" | null {
  switch (estado) {
    case "publicado": return null;
    case "aprobado": return "publicar";
    case "editado": return "aprobar";
    case "enviado": return "entregar";
    case "grabado": return clase === "se_edita" ? "enviar" : "publicar";
    case null: return clase === "se_edita" ? "grabar" : "publicar";
  }
}

function Datos({ pieza, abrir }: { pieza: PiezaAbierta; abrir: (ventana: Ventana) => void }) {
  const { estado, guion, crudo, link, trajo } = pieza;
  const publicada = estado === "publicado";
  const editar = (texto: string, queCosa: string, ventana: Ventana) => (
    <Button type="button" size="sm" variant="ghost" className="min-h-11 sm:min-h-8" aria-label={`${texto} ${queCosa}`} onClick={() => abrir(ventana)}>{texto}</Button>
  );
  // Se copia al publicar: antes de aprobarla no le sirve a nadie, salvo en lo que no pasa por un editor.
  const conLink = estado === "aprobado" || publicada || pieza.clase !== "se_edita";
  return (
    <>
      {publicada && trajo ? (
        <RenglonDePanel titulo="Lo que trajo">
          <dl className="flex gap-6 text-sm">
            {[["Leads", trajo.leads], ["Citas", trajo.citas], ["Ventas", trajo.ventas]].map(([que, cuantos]) => (
              <div key={que} className="flex flex-col-reverse"><dt className="text-muted-foreground">{que}</dt><dd className="cifra text-lg font-semibold">{num(Number(cuantos))}</dd></div>
            ))}
          </dl>
        </RenglonDePanel>
      ) : null}
      <RenglonDePanel titulo="Guion" accion={editar(guion ? "Editar" : "Agregar", "el guion", "guion")}>
        {guion ? <Plegado texto={guion.texto} /> : null}
      </RenglonDePanel>
      {crudo ? (
        <RenglonDePanel titulo="Crudo" accion={editar("Editar", "el crudo", { editar: "crudo" })}>
          <p className="flex flex-wrap gap-x-3 text-sm"><EnlaceExterno href={crudo.url}>Abrir la carpeta</EnlaceExterno><span className="text-muted-foreground">{textoDelTramo(crudo.desdeSeg, crudo.hastaSeg)}</span></p>
        </RenglonDePanel>
      ) : null}
      {pieza.editadoUrl ? <RenglonDePanel titulo="Editado"><EnlaceExterno href={pieza.editadoUrl}>Abrir en Frame</EnlaceExterno></RenglonDePanel> : null}
      {conLink ? (
        <RenglonDePanel titulo="Link para la publicación">
          {link.ok ? (
            <div className="flex flex-wrap gap-2">
              {link.links.map(({ red, url }) => (
                <Button key={red} type="button" size="sm" variant="outline" className="min-h-11 sm:min-h-8" onClick={() => copiar(url)}>Copiar{red ? ` el de ${nombreDeRed(red)}` : ""}</Button>
              ))}
            </div>
          ) : <p className="text-sm text-muted-foreground">{link.motivo}</p>}
        </RenglonDePanel>
      ) : null}
      {publicada ? (
        <RenglonDePanel titulo="Publicado en" accion={editar("Editar", "los links del video", "publicar")}>
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {pieza.redes.map(({ red, publicadaUrl }) => (publicadaUrl
              ? <EnlaceExterno key={red} href={publicadaUrl}>{nombreDeRed(red)}</EnlaceExterno>
              : <span key={red} className="text-muted-foreground">{nombreDeRed(red)}, sin link</span>))}
          </p>
        </RenglonDePanel>
      ) : null}
      {pieza.copy ? <RenglonDePanel titulo="Copy" accion={editar("Editar", "el copy", { editar: "copy" })}><Plegado texto={pieza.copy} /></RenglonDePanel> : null}
      {pieza.cta ? <RenglonDePanel titulo="Llamado a la acción"><p className="text-sm break-words">{pieza.cta}</p></RenglonDePanel> : null}
      <RenglonDePanel titulo="Tipo y redes" accion={editar("Editar", "el tipo y las redes", { editar: "nombre" })}>
        <p className="text-sm">{pieza.tipo}{pieza.redes.length > 0 ? `. ${nombresDeRedes(pieza.redes)}` : ""}</p>
      </RenglonDePanel>
    </>
  );
}

/** Lo que cabe sin plegar en un celular. */
const RENGLONES = 4;
const LETRAS_POR_RENGLON = 40;

/** Un texto largo empieza plegado: los demás datos quedan a la vista. */
function Plegado({ texto }: { texto: string }): ReactNode {
  const [abierto, setAbierto] = useState(false);
  const renglones = texto.split("\n").reduce((suma, linea) => suma + Math.max(Math.ceil(linea.length / LETRAS_POR_RENGLON), 1), 0);
  return (
    <div className="text-sm">
      <p className={abierto ? "break-words whitespace-pre-wrap" : "line-clamp-4 break-words whitespace-pre-wrap"}>{texto}</p>
      {renglones > RENGLONES ? <Button type="button" size="sm" variant="link" className="min-h-11 px-0 sm:min-h-8" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>{abierto ? "Ver menos" : "Ver todo"}</Button> : null}
    </div>
  );
}

function Enviar({ pieza, editores, onCerrar }: { pieza: PiezaAbierta; editores: OpcionDeLista[]; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const otros = editores.filter(({ id }) => id !== pieza.editor?.id);
  const [editorId, setEditorId] = useState(otros.length === 1 ? otros[0].id : null);
  return (
    <VentanaDeFormulario
      titulo={pieza.editor ? "Cambiar de editor" : "Enviar a un editor"}
      descripcion={otros.length === 0 ? `No hay ${pieza.editor ? "otro editor" : "editores"}. Los crea gerencia, con rol Editor.` : undefined}
      boton="Enviar"
      lista={editorId !== null}
      accion={accion}
      onCerrar={onCerrar}
      onEnviar={() => {
        if (editorId) accion.correr(() => enviarAEditorAccion({ piezaIds: [pieza.id], editorId }), "Video enviado", onCerrar);
      }}
    >
      {otros.length > 0 ? <ListaConCrear etiqueta="Editor" valor={editorId} opciones={otros} onCambiar={setEditorId} /> : null}
    </VentanaDeFormulario>
  );
}

function Corregir({ pieza, onCerrar }: { pieza: PiezaAbierta; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const [nota, setNota] = useState("");
  return (
    <VentanaDeFormulario titulo="Corregir" descripcion="Vuelve al editor." boton="Pedir corrección" accion={accion} onCerrar={onCerrar} onEnviar={() => accion.correr(() => pedirCorreccionAccion(pieza.id, nota), "Devuelto al editor", onCerrar)}>
      <Etiqueta texto="Qué cambiar (opcional)">
        <textarea className={`${campoTexto} min-h-24`} value={nota} onChange={(e) => setNota(e.target.value)} maxLength={2000} autoFocus />
      </Etiqueta>
    </VentanaDeFormulario>
  );
}

const claveDe = (destino: DestinoDePieza) => `${destino.dia} ${destino.espacioId}`;

function Mover({ pieza, onCerrar }: { pieza: PiezaAbierta; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const [clave, setClave] = useState("");
  const destino = pieza.destinos.find((uno) => claveDe(uno) === clave);
  const sinDestinos = pieza.destinos.length === 0;
  return (
    <VentanaDeFormulario
      titulo="Mover"
      descripcion={sinDestinos ? "No hay otro espacio para este tipo de contenido en los próximos 14 días." : undefined}
      boton="Mover"
      lista={destino !== undefined}
      accion={accion}
      onCerrar={onCerrar}
      onEnviar={() => {
        if (destino) accion.correr(() => moverAEspacioAccion(pieza.id, { espacioId: destino.espacioId, dia: destino.dia }), "Pieza movida", onCerrar);
      }}
    >
      {sinDestinos ? null : (
        <Etiqueta texto="A qué espacio" ayuda={destino?.pieza ? `«${destino.pieza.nombre}» pasa a otro espacio.` : undefined}>
          <select className={`${campoSelect} h-11 sm:h-9`} value={clave} onChange={(e) => setClave(e.target.value)} required autoFocus>
            <option value="">Elegir</option>
            {pieza.destinos.map((uno) => (
              <option key={claveDe(uno)} value={claveDe(uno)}>{diaDe(uno.dia).largo} {fechaCorta(uno.dia)}, {horaSuelta(uno.hora)}, {uno.tipo}{uno.pieza ? `: ahí va «${uno.pieza.nombre}»` : ""}</option>
            ))}
          </select>
        </Etiqueta>
      )}
      {pieza.lugar?.vuelveALaFila ? (
        <Button type="button" variant="outline" className={BOTON} disabled={accion.pendiente} onClick={() => accion.correr(() => pasarAlProximoEspacioAccion(pieza.id), "Pasa a su próximo espacio", onCerrar)}>Pasar al próximo espacio</Button>
      ) : null}
    </VentanaDeFormulario>
  );
}
