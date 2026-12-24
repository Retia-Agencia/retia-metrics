"use client";

import { useRef } from "react";
import { confirmarArchivoDePushAccion, pedirSubidaDePushAccion } from "@/app/(app)/p/[programa]/programa/acciones-pushes";
import { SubirArchivo } from "@/components/archivos/subir-archivo";
import type { Borrador, Cambiar } from "@/components/pushes/borrador";
import { campoSelect, campoTexto, EnlaceExterno, Etiqueta } from "@/components/media/dialogo-de-media";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LARGO_MAXIMO_BOTON, LARGO_MAXIMO_CUERPO, LINKS_MAXIMOS, VARIABLES_DE_PUSH, type VariableDePush } from "@/lib/pushes/vocabulario";

const NOMBRE_DE_DATO: Record<VariableDePush, string> = {
  nombre: "Nombre", closer: "Closer", fecha: "Fecha", hora: "Hora", link: "Link de la cita", programa: "Programa",
};
const NOMBRE_DE_ARCHIVO = { "image/jpeg": "Imagen", "image/png": "Imagen", "application/pdf": "PDF", "video/mp4": "Video" };

type Props = { borrador: Borrador; cambiar: Cambiar };

function Texto({ borrador: { cuerpo }, cambiar }: Props) {
  const area = useRef<HTMLTextAreaElement>(null);

  function insertar(dato: VariableDePush) {
    const { selectionStart: inicio, selectionEnd: fin } = area.current!;
    const texto = `{{${dato}}}`;
    if (cuerpo.length - (fin - inicio) + texto.length > LARGO_MAXIMO_CUERPO) return;
    cambiar({ cuerpo: cuerpo.slice(0, inicio) + texto + cuerpo.slice(fin) });
    // El cursor se mueve cuando el texto nuevo ya está pintado.
    requestAnimationFrame(() => {
      area.current?.focus();
      area.current?.setSelectionRange(inicio + texto.length, inicio + texto.length);
    });
  }

  return (
    <div className="space-y-2">
      <Etiqueta texto="Texto" ayuda={`${cuerpo.length} de ${LARGO_MAXIMO_CUERPO} caracteres. No puede empezar ni terminar con un dato.`}>
        <textarea
          ref={area} rows={7} maxLength={LARGO_MAXIMO_CUERPO} className={campoTexto}
          value={cuerpo} onChange={(e) => cambiar({ cuerpo: e.target.value })}
        />
      </Etiqueta>
      <div role="group" aria-label="Insertar un dato en el texto" className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">Insertar:</span>
        {VARIABLES_DE_PUSH.map((dato) => (
          <Button key={dato} type="button" size="sm" variant="outline" onClick={() => insertar(dato)}>{NOMBRE_DE_DATO[dato]}</Button>
        ))}
      </div>
    </div>
  );
}

function Archivo({ borrador: { archivo }, cambiar, programId, slug, subiendo, alSubir }: Props & {
  programId: string; slug: string; subiendo: boolean; alSubir: (subiendo: boolean) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-xs font-medium text-muted-foreground">Archivo (opcional)</legend>
      {archivo ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <EnlaceExterno href={`/p/${slug}/archivos/${archivo.id}`}>Ver {NOMBRE_DE_ARCHIVO[archivo.tipoMime]}</EnlaceExterno>
          <Button type="button" size="sm" variant="ghost" disabled={subiendo} onClick={() => cambiar({ archivo: null })}>Quitar</Button>
        </div>
      ) : null}
      <SubirArchivo
        paraPush conCamara={false}
        textoDelBoton={archivo ? "Cambiar archivo" : "Subir archivo"}
        textoDeExito={() => "Archivo subido."}
        ayuda="Imagen o PDF de máximo 5 MB, o video MP4 de máximo 16 MB."
        pedirSubida={(meta) => {
          alSubir(true);
          return pedirSubidaDePushAccion({ programId, ...meta });
        }}
        alFallarSubida={() => alSubir(false)}
        alSubir={async (archivoId) => {
          try {
            const respuesta = await confirmarArchivoDePushAccion(archivoId);
            if (!respuesta.ok) throw new Error(respuesta.error);
            cambiar({ archivo: respuesta.archivo });
          } finally {
            alSubir(false);
          }
        }}
      />
      {subiendo ? <p role="status" className="text-sm">Subiendo el archivo. Un video puede tardar; no cierres esta ventana.</p> : null}
    </fieldset>
  );
}

function Botones({ borrador, cambiar }: Props) {
  const { tipoDeBotones, links, confirmar, reagendar } = borrador;
  const cambiarLink = (indice: number, cambios: Partial<(typeof links)[number]>) =>
    cambiar({ links: links.map((link, i) => i === indice ? { ...link, ...cambios } : link) });
  function elegir(tipo: Borrador["tipoDeBotones"]) {
    cambiar({
      tipoDeBotones: tipo,
      ...(tipo === "respuestas" && { confirmar: { ...confirmar, puesto: true }, reagendar: { ...reagendar, puesto: true } }),
    });
  }
  return (
    <div className="space-y-3">
      <Etiqueta
        texto="Botones"
        ayuda="Confirmar y Reagendar no se mezclan con un botón de link: juntos no se ven en WhatsApp de escritorio. Si necesitas los dos, pon el link en el texto."
      >
        <select className={campoSelect} value={tipoDeBotones} onChange={(e) => elegir(e.target.value as Borrador["tipoDeBotones"])}>
          <option value="ninguno">Sin botones</option>
          <option value="respuestas">Confirmar y Reagendar</option>
          <option value="link">Abrir un link</option>
        </select>
      </Etiqueta>
      {tipoDeBotones === "respuestas" ? (["confirmar", "reagendar"] as const).map((accion) => {
        const { puesto, texto } = borrador[accion];
        const nombre = accion === "confirmar" ? "Confirmar" : "Reagendar";
        return (
          <div key={accion} className="grid items-center gap-2 sm:grid-cols-[8rem_1fr]">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox" className="size-4 accent-primary" checked={puesto}
                onChange={(e) => cambiar({ [accion]: { puesto: e.target.checked, texto } })}
              />
              {nombre}
            </label>
            <Input
              aria-label={`Texto del botón ${nombre}`} required={puesto} disabled={!puesto} maxLength={LARGO_MAXIMO_BOTON}
              value={texto} onChange={(e) => cambiar({ [accion]: { puesto, texto: e.target.value } })}
            />
          </div>
        );
      }) : null}
      {tipoDeBotones === "link" ? (
        <>
          {links.map(({ texto, url }, indice) => (
            <div key={indice} className="grid gap-2 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
              <Etiqueta texto="Texto del botón">
                <Input required maxLength={LARGO_MAXIMO_BOTON} value={texto} onChange={(e) => cambiarLink(indice, { texto: e.target.value })} />
              </Etiqueta>
              <Etiqueta texto="Link">
                <Input required type="url" placeholder="https://" value={url} onChange={(e) => cambiarLink(indice, { url: e.target.value })} />
              </Etiqueta>
              {links.length > 1 ? (
                <Button type="button" variant="ghost" aria-label={`Quitar el botón ${indice + 1}`} onClick={() => cambiar({ links: links.filter((_, i) => i !== indice) })}>
                  Quitar
                </Button>
              ) : null}
            </div>
          ))}
          {links.length < LINKS_MAXIMOS ? (
            <Button type="button" size="sm" variant="outline" onClick={() => cambiar({ links: [...links, { texto: "", url: "" }] })}>Agregar otro link</Button>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

export function PasoMensaje(props: Parameters<typeof Archivo>[0]) {
  return (
    <div className="space-y-5">
      <Texto {...props} />
      <Archivo {...props} />
      <Botones {...props} />
    </div>
  );
}
