"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Enlace } from "@/components/enlace";
import { num } from "@/lib/format";
import { hrefDeEdicion, hrefDeGrabacion } from "@/lib/media/pestanas";
import type { GrabacionVista, GuionLlevado } from "@/lib/media/tipos-de-grabacion";
import { DistintivoDeClase } from "./clase-de-guion";
import { CruceDeGrabacion } from "./cruce-de-grabacion";
import { EnviarGrabados } from "./enviar-grabados";
import { ETAPAS } from "./estado-de-pieza";
import { textoDelTramo } from "./minutos";
import { PanelLateral } from "./panel-lateral";
import { SumarGuiones } from "./sumar-guiones";
import { TextoDeGuion } from "./texto-de-guion";
import { TarjetaDeVideo } from "./tarjeta-de-video";

/** Los guiones de una grabación, en lo que toca: verlos, marcar qué se grabó o seguir cada video. */
export function GuionesDeGrabacion({ grabacion }: { grabacion: GrabacionVista }) {
  const { id, paso, guiones, crudos, libres } = grabacion;
  // Los que ya tenían motivo y se volvieron a abrir para cambiarlo.
  const [reabiertos, setReabiertos] = useState<ReadonlySet<string>>(new Set());
  const [leyendo, setLeyendo] = useState<GuionLlevado | null>(null);
  const crudoDe = (guion?: GuionLlevado) => (guion?.pieza?.crudo ? crudos[guion.pieza.crudo - 1]?.id ?? null : null);
  // Sin crudo todavía no se sabe qué se grabó: solo se marcan los que alguien abre.
  const seMarca = (guion: GuionLlevado) => !guion.pieza && (reabiertos.has(guion.id) || (crudos.length > 0 && guion.motivo === null));
  const numerados = guiones.map((guion, i) => ({ ...guion, numero: i + 1, crudoAnterior: crudoDe(guiones[i - 1]) }));
  const porMarcar = numerados.filter(seMarca);
  const resueltos = numerados.filter((guion) => !seMarca(guion));
  const porEnviar = guiones.flatMap(({ pieza }) => (pieza?.porEnviar ? [pieza.id] : []));
  const sePuedeMarcar = leyendo !== null && !leyendo.pieza && !seMarca(leyendo);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{guiones.length === 0 ? "Sin guiones" : `${num(guiones.length)} ${guiones.length === 1 ? "guion" : "guiones"}`}</h2>
        <div className="flex flex-wrap gap-2">
          <SumarGuiones grabacionId={id} libres={libres} principal={paso === "guiones"} />
          {porMarcar.length > 0 || paso !== "edicion" ? null : porEnviar.length > 0 ? (
            <EnviarGrabados piezaIds={porEnviar} editores={grabacion.editores} />
          ) : guiones.some((guion) => guion.pieza) ? (
            <Button variant="outline" className="min-h-11 sm:min-h-9" nativeButton={false} render={<Enlace precarga="al-pasar" href={hrefDeEdicion(grabacion.creadorId)} />}>Ver en Edición</Button>
          ) : null}
        </div>
      </div>

      {porMarcar.length > 0 ? (
        <CruceDeGrabacion
          grabacionId={id}
          guiones={porMarcar}
          crudos={crudos}
          tipos={grabacion.tipos}
          editores={grabacion.editores}
          onLeer={setLeyendo}
          onListo={() => setReabiertos(new Set())}
        />
      ) : null}

      {resueltos.length > 0 ? (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-2 md:grid-cols-2 xl:grid-cols-3">
          {resueltos.map((guion) => (
            <li key={guion.id}>
              <TarjetaDeVideo
                tamano="fila"
                className="h-full"
                titulo={guion.titulo}
                orden={guion.numero}
                texto={guion.comienzo}
                pie={guion.pieza ? dondeEsta(guion.pieza, crudos.length) : undefined}
                distintivo={<><DistintivoDeClase clase={guion.clase} /> <Resultado guion={guion} /></>}
                {...(guion.pieza ? { href: hrefDeGrabacion(id, guion.pieza.id) } : { alAbrir: () => setLeyendo(guion) })}
              />
            </li>
          ))}
        </ul>
      ) : null}

      {leyendo ? (
        <PanelLateral
          titulo={leyendo.titulo}
          cabecera={<DistintivoDeClase clase={leyendo.clase} />}
          onCerrar={() => setLeyendo(null)}
          acciones={sePuedeMarcar ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 sm:min-h-9"
              onClick={() => {
                setReabiertos(new Set([...reabiertos, leyendo.id]));
                setLeyendo(null);
              }}
            >
              {leyendo.motivo === null ? "No se grabó" : "Cambiar lo que pasó"}
            </Button>
          ) : undefined}
        >
          <TextoDeGuion key={leyendo.id} guionId={leyendo.id} comienzo={leyendo.comienzo} />
          {leyendo.notas ? <p className="mt-4 text-sm break-words whitespace-pre-wrap text-muted-foreground">Notas del documento: {leyendo.notas}</p> : null}
        </PanelLateral>
      ) : null}
    </div>
  );
}

/** En qué crudo y en qué minutos quedó. Con un solo crudo no hace falta decir cuál. */
const dondeEsta = ({ crudo, desdeSeg, hastaSeg }: NonNullable<GuionLlevado["pieza"]>, cuantos: number) =>
  [cuantos > 1 && crudo ? `Crudo ${crudo}` : null, textoDelTramo(desdeSeg, hastaSeg)].filter(Boolean).join(" · ") || undefined;

function Resultado({ guion: { pieza, motivo, volverAProponer } }: { guion: GuionLlevado }) {
  if (pieza) return <Badge variant={pieza.estado === "aprobado" || pieza.estado === "publicado" ? "exito" : "info"}>{pieza.estado ? ETAPAS[pieza.estado] : "Sin crudo"}</Badge>;
  if (motivo === null) return null;
  return (
    <span className="block space-y-1 text-xs text-muted-foreground">
      <Badge variant="neutro">No se grabó</Badge>
      <span className="line-clamp-2 break-words">{motivo}{volverAProponer ? "" : " (no se vuelve a proponer)"}</span>
    </span>
  );
}
