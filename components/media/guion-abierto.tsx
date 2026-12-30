"use client";

import { useState } from "react";
import { corregirGuionAccion, quitarGuionAccion } from "@/app/(app)/media/guiones/acciones";
import { Enlace } from "@/components/enlace";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fecha } from "@/lib/format";
import type { GuionAbierto as Guion } from "@/lib/media/guiones-por-grabar";
import { hrefDePorGrabar, type PedidoDePorGrabar } from "@/lib/media/pestanas";
import { useCerrarFicha } from "@/lib/navegacion/historial";
import { DistintivoDeClase, EscogerClase } from "./clase-de-guion";
import { campoTexto, copiar, DialogoDeMedia, EnlaceExterno, ErrorDeAccion, Etiqueta, useAccionDeMedia } from "./dialogo-de-media";
import { NOMBRE_DE_ORIGEN } from "./formularios-de-ficha";

const deDedo = "min-h-11 sm:min-h-8";

/** Un guion por grabar: leerlo, corregirlo o quitarlo. */
export function GuionAbierto({ guion, pedido }: { guion: Guion; pedido: PedidoDePorGrabar }) {
  const cerrarFicha = useCerrarFicha();
  const { pendiente, error, correr } = useAccionDeMedia();
  const [cerrado, setCerrado] = useState(false);
  const [modo, setModo] = useState<"leer" | "corregir" | "quitar">("leer");
  const [f, setF] = useState({ titulo: guion.titulo, texto: guion.texto, clase: guion.clase });
  // Se quita de una vez: la dirección sin el guion tarda lo que tarde el servidor.
  if (cerrado) return null;
  const cerrar = () => {
    setCerrado(true);
    cerrarFicha(hrefDePorGrabar({ ...pedido, guion: undefined }));
  };
  if (modo === "corregir") {
    return (
      <DialogoDeMedia titulo="Corregir el guion" onCerrar={cerrar}>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            correr(() => corregirGuionAccion(guion.id, f), "Guion guardado", () => setModo("leer"));
          }}
        >
          <Etiqueta texto="Título" ayuda="Al confirmar que se grabó, la pieza nace con este nombre.">
            <Input value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} maxLength={80} required />
          </Etiqueta>
          <Etiqueta texto="Guion">
            <textarea className={`${campoTexto} min-h-72`} value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} maxLength={20_000} required />
          </Etiqueta>
          <Etiqueta texto="Qué es">
            <EscogerClase valor={f.clase} onCambiar={(clase) => setF({ ...f, clase })} />
          </Etiqueta>
          <ErrorDeAccion error={error} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" className={deDedo} disabled={pendiente}>Guardar</Button>
            <Button type="button" variant="ghost" className={deDedo} onClick={() => { setF({ titulo: guion.titulo, texto: guion.texto, clase: guion.clase }); setModo("leer"); }}>Volver sin guardar</Button>
          </div>
        </form>
      </DialogoDeMedia>
    );
  }
  return (
    <DialogoDeMedia titulo={guion.titulo} descripcion={guion.videoUrl ? guion.creador : `${guion.creador}. De ${NOMBRE_DE_ORIGEN[guion.origen]}.`} onCerrar={cerrar}>
      <DistintivoDeClase clase={guion.clase} />
      {guion.grabacion ? (
        <p className="text-sm"><Enlace precarga="al-pasar" className="text-marca-texto underline-offset-4 hover:underline" href={`/media/grabaciones/${guion.grabacion.id}`}>Se graba el {fecha(guion.grabacion.fecha)}</Enlace></p>
      ) : null}
      {guion.videoUrl ? <p><EnlaceExterno href={guion.videoUrl}>Ver el video de referencia</EnlaceExterno></p> : null}
      <p className="max-w-prose text-sm leading-relaxed break-words whitespace-pre-wrap">{guion.texto}</p>
      <ErrorDeAccion error={error} />
      {modo === "quitar" ? (
        <div className="space-y-2 rounded-lg border p-3">
          <p className="text-sm">Se quita con lo que le hayas corregido y no se puede recuperar desde aquí.{guion.videoUrl ? " Si el video sigue en una colección, lo puedes volver a pasar." : ""}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="destructive" className={deDedo} disabled={pendiente} onClick={() => correr(() => quitarGuionAccion(guion.id), "Guion quitado", cerrar)}>Quitar el guion</Button>
            <Button type="button" variant="ghost" className={deDedo} onClick={() => setModo("leer")}>Dejarlo</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button type="button" className={deDedo} onClick={() => copiar(guion.texto, "guion")}>Copiar el guion</Button>
          <Button type="button" variant="outline" className={deDedo} onClick={() => setModo("corregir")}>Corregir</Button>
          {guion.grabacion || guion.motivo ? null : <Button type="button" variant="ghost" className={deDedo} onClick={() => setModo("quitar")}>Quitar</Button>}
        </div>
      )}
    </DialogoDeMedia>
  );
}
