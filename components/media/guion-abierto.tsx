"use client";

import { useState } from "react";
import { corregirGuionAccion, quitarGuionAccion } from "@/app/(app)/media/guiones/acciones";
import { Enlace } from "@/components/enlace";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fecha } from "@/lib/format";
import type { GrabacionProxima, GuionAbierto as Guion } from "@/lib/media/guiones-por-grabar";
import { hrefDeGrabacion, hrefDePorGrabar, type PedidoDePorGrabar } from "@/lib/media/pestanas";
import { useCerrarFicha } from "@/lib/navegacion/historial";
import { DistintivoDeClase, EscogerClase } from "./clase-de-guion";
import { campoTexto, copiar, DialogoDeMedia, EnlaceExterno, Etiqueta, useAccionDeMedia } from "./dialogo-de-media";
import { NOMBRE_DE_ORIGEN } from "./formularios-de-ficha";
import { LlevarAGrabacion } from "./llevar-a-grabacion";
import { MenuDeMas } from "./menu-de-mas";
import { Miniatura } from "./tarjeta-de-video";
import { VentanaDeFormulario } from "./ventana-de-formulario";

const deDedo = "min-h-11 sm:min-h-9";

/** Un guion por grabar: leerlo, corregirlo, llevarlo a una grabación o quitarlo. `alSalir` corre cuando deja de poderse escoger. */
export function GuionAbierto({ guion, pedido, proximas, alSalir }: { guion: Guion; pedido: PedidoDePorGrabar; proximas: GrabacionProxima[]; alSalir: () => void }) {
  const cerrarFicha = useCerrarFicha();
  const accion = useAccionDeMedia();
  const [cerrado, setCerrado] = useState(false);
  const [modo, setModo] = useState<"leer" | "corregir" | "llevar" | "quitar">("leer");
  const [f, setF] = useState({ titulo: guion.titulo, texto: guion.texto, clase: guion.clase });
  // Se quita de una vez: la dirección sin el guion tarda lo que tarde el servidor.
  if (cerrado) return null;
  const cerrar = () => {
    setCerrado(true);
    cerrarFicha(hrefDePorGrabar({ ...pedido, guion: undefined }));
  };
  const salir = () => {
    alSalir();
    cerrar();
  };
  const leer = () => setModo("leer");
  if (modo === "corregir") {
    return (
      <VentanaDeFormulario
        titulo="Corregir el guion"
        boton="Guardar"
        accion={accion}
        onEnviar={() => accion.correr(() => corregirGuionAccion(guion.id, f), "Guion guardado", leer)}
        onCerrar={() => {
          setF({ titulo: guion.titulo, texto: guion.texto, clase: guion.clase });
          leer();
        }}
      >
        <Etiqueta texto="Título" ayuda="Así se va a llamar el video.">
          <Input className="h-11 sm:h-9" value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} maxLength={80} required />
        </Etiqueta>
        <Etiqueta texto="Guion">
          <textarea className={`${campoTexto} min-h-72 text-base sm:text-sm`} value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} maxLength={20_000} required />
        </Etiqueta>
        <Etiqueta texto="Qué es">
          <EscogerClase valor={f.clase} onCambiar={(clase) => setF({ ...f, clase })} />
        </Etiqueta>
      </VentanaDeFormulario>
    );
  }
  if (modo === "llevar") return <LlevarAGrabacion guiones={[guion]} proximas={proximas} onCerrar={leer} alLlevar={salir} />;
  if (modo === "quitar") {
    return (
      <VentanaDeFormulario
        titulo="Quitar el guion"
        descripcion={`Se pierde lo que le hayas corregido.${guion.videoUrl ? " Si el video sigue en una colección, lo puedes volver a pasar." : ""}`}
        boton="Quitar"
        destructiva
        accion={accion}
        onEnviar={() => accion.correr(() => quitarGuionAccion(guion.id), "Guion quitado", salir)}
        onCerrar={leer}
      />
    );
  }
  return (
    <DialogoDeMedia titulo={guion.titulo} descripcion={guion.videoUrl ? guion.creador : `${guion.creador}. De ${NOMBRE_DE_ORIGEN[guion.origen]}.`} onCerrar={cerrar}>
      <DistintivoDeClase clase={guion.clase} />
      {guion.miniaturaUrl || guion.videoUrl || guion.motivo ? (
        <div className="flex items-start gap-4">
          {guion.miniaturaUrl ? <Miniatura url={guion.miniaturaUrl} className="w-24" /> : null}
          <div className="min-w-0 space-y-1 text-sm">
            {guion.motivo ? <p className="break-words">No se grabó: {guion.motivo}</p> : null}
            {guion.videoUrl ? <EnlaceExterno href={guion.videoUrl}>Ver el video de referencia</EnlaceExterno> : null}
          </div>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {guion.grabacion ? (
          <Button className={deDedo} nativeButton={false} render={<Enlace precarga="al-pasar" href={hrefDeGrabacion(guion.grabacion.id)} />}>Se graba el {fecha(guion.grabacion.fecha)}</Button>
        ) : (
          <Button type="button" className={deDedo} onClick={() => setModo("llevar")}>Llevar a grabar</Button>
        )}
        <Button type="button" variant="outline" className={deDedo} onClick={() => setModo("corregir")}>Corregir</Button>
        <MenuDeMas
          nombre={guion.titulo}
          acciones={[
            { texto: "Copiar", alPulsar: () => copiar(guion.texto, "guion") },
            ...(guion.grabacion || guion.motivo ? [] : [{ texto: "Quitar", alPulsar: () => setModo("quitar"), destructiva: true }]),
          ]}
        />
      </div>
      <p className="max-w-prose text-sm leading-relaxed break-words whitespace-pre-wrap">{guion.texto}</p>
    </DialogoDeMedia>
  );
}
