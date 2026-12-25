"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { confirmarGrabacionAccion } from "@/app/(app)/media/grabaciones/acciones";
import { num } from "@/lib/format";
import { MOTIVOS_DE_NO_GRABADO, type MotivoDeNoGrabado } from "@/lib/media/estado-de-grabacion";
import type { DecisionDeGuion } from "@/lib/media/grabaciones";
import { REDES_DE_CONTENIDO } from "@/lib/media/redes";
import type { CrudoVista, GrabacionVista, GuionLlevado } from "@/lib/media/tipos-de-grabacion";
import { ErrorDeAccion, Etiqueta, campoSelect, useAccionDeMedia } from "./dialogo-de-media";
import { CampoDeMinutos } from "./formularios-de-ficha";
import { aSegundos, textoDelTramo } from "./minutos";
import { Bloque, Vacio } from "./piezas-para-editar";

/** Los guiones que se llevaron y qué pasó con cada uno. Lo que se marca no se guarda hasta confirmar. */

const NOMBRE_DE_MOTIVO: Record<MotivoDeNoGrabado, string> = { falto_tiempo: "Faltó tiempo", no_gusto: "No gustó" };

type Red = (typeof REDES_DE_CONTENIDO)[number];
interface Borrador {
  /** Nulo: se volvió a abrir un guion con motivo y todavía no se marca otra cosa. */
  seGrabo: boolean | null;
  crudoId: string;
  desde: string;
  hasta: string;
  /** Vacío: el de toda la grabación. */
  tipoId: string;
  red: Red | "";
  motivo: MotivoDeNoGrabado | "";
}
const EN_BLANCO: Borrador = { seGrabo: null, crudoId: "", desde: "", hasta: "", tipoId: "", red: "", motivo: "" };

export function ConfirmarGrabacion({ grabacion }: { grabacion: Pick<GrabacionVista, "id" | "guiones" | "crudos" | "tipos"> }) {
  const { guiones, crudos, tipos } = grabacion;
  const { pendiente, error, correr } = useAccionDeMedia();
  const [borradores, setBorradores] = useState<Record<string, Borrador>>({});
  const [tipoId, setTipoId] = useState(tipos.length === 1 ? tipos[0].id : "");
  const [red, setRed] = useState<Red | "">("");

  const unicoCrudo = crudos.length === 1 ? crudos[0].id : "";
  const cambiar = (id: string, cambios: Partial<Borrador>) =>
    setBorradores((antes) => ({ ...antes, [id]: { ...(antes[id] ?? { ...EN_BLANCO, crudoId: unicoCrudo }), ...cambios } }));
  const soltar = (id: string) => setBorradores((antes) => Object.fromEntries(Object.entries(antes).filter(([otro]) => otro !== id)));

  const abiertos = guiones.filter((guion) => !guion.pieza && (guion.motivo === null || borradores[guion.id]));
  const decididos = abiertos.flatMap((guion) => {
    const borrador = borradores[guion.id];
    return borrador && borrador.seGrabo !== null ? [{ id: guion.id, ...borrador }] : [];
  });
  const grabados = decididos.filter((d) => d.seGrabo).length;

  const confirmar = () => {
    const decisiones: DecisionDeGuion[] = decididos.map((d) =>
      d.seGrabo
        ? { seGrabo: true, guionId: d.id, crudoId: d.crudoId, desdeSeg: aSegundos(d.desde), hastaSeg: aSegundos(d.hasta), tipoId: d.tipoId || tipoId, red: (d.red || red) as Red }
        : { seGrabo: false, guionId: d.id, motivo: d.motivo as MotivoDeNoGrabado });
    correr(() => confirmarGrabacionAccion(grabacion.id, decisiones), "Grabación confirmada", () => setBorradores({}));
  };

  if (guiones.length === 0) {
    return (
      <Bloque titulo="Guiones">
        <Vacio>Esta grabación todavía no lleva guiones.</Vacio>
      </Bloque>
    );
  }
  return (
    <Bloque titulo={`Guiones (${num(guiones.length)})`} descripcion={abiertos.length > 0 ? "Marca qué se grabó y qué no. Puedes confirmar por partes." : undefined}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          confirmar();
        }}
      >
        {abiertos.length === 0 ? null : crudos.length === 0 ? (
          <p className="rounded-lg bg-tono-alerta-suave p-3 text-sm text-tono-alerta">Para marcar lo que sí se grabó falta el link de la carpeta.</p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Etiqueta texto="Tipo de las piezas">
                <select className={campoSelect} value={tipoId} onChange={(e) => setTipoId(e.target.value)} required={grabados > 0}>
                  <option value="">Elige…</option>
                  {tipos.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
                </select>
              </Etiqueta>
              <Etiqueta texto="Red de las piezas">
                <SelectDeRed valor={red} vacio="Elige…" onCambiar={setRed} required={grabados > 0} />
              </Etiqueta>
            </div>
            <MarcarRango
              crudos={crudos}
              total={guiones.length}
              onMarcar={(crudoId, desde, hasta) => {
                for (const guion of guiones.slice(desde - 1, hasta)) if (!guion.pieza) cambiar(guion.id, { seGrabo: true, crudoId });
              }}
            />
          </>
        )}
        <ol className="divide-y">
          {guiones.map((guion, i) => (
            <li key={guion.id} className="space-y-3 py-4 first:pt-0 last:pb-0">
              <div className="flex items-start gap-3">
                <span aria-hidden className="cifra w-6 shrink-0 text-right text-sm text-muted-foreground">{i + 1}</span>
                <div className="min-w-0 flex-1 space-y-2">
                  <h3 className="font-medium break-words"><span className="sr-only">Guion {i + 1}: </span>{guion.titulo}</h3>
                  <details>
                    <summary className="cursor-pointer rounded-lg text-sm text-muted-foreground outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">Ver guion</summary>
                    <p className="max-w-prose pt-2 text-sm leading-relaxed break-words whitespace-pre-wrap">{guion.texto}</p>
                  </details>
                  {guion.pieza || (guion.motivo && !borradores[guion.id]) ? (
                    <Resultado guion={guion} onCambiar={() => cambiar(guion.id, {})} />
                  ) : (
                    <Decidir
                      guion={guion}
                      borrador={borradores[guion.id] ?? EN_BLANCO}
                      crudos={crudos}
                      tipos={tipos}
                      onCambiar={(cambios) => cambiar(guion.id, cambios)}
                      onSoltar={() => soltar(guion.id)}
                    />
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>
        <ErrorDeAccion error={error} />
        {abiertos.length > 0 ? (
          <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 border-t bg-card py-3">
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {decididos.length === 0
                ? "Todavía no marcas ninguno."
                : `${num(grabados)} ${grabados === 1 ? "grabado" : "grabados"} y ${num(decididos.length - grabados)} sin grabar, de ${num(abiertos.length)} por confirmar.`}
            </p>
            <Button type="submit" disabled={pendiente || decididos.length === 0}>
              {grabados === 0 ? "Confirmar" : `Confirmar y crear ${num(grabados)} ${grabados === 1 ? "pieza" : "piezas"}`}
            </Button>
          </div>
        ) : null}
      </form>
    </Bloque>
  );
}

function SelectDeRed({ valor, vacio, onCambiar, required = false }: { valor: Red | ""; vacio: string; onCambiar: (red: Red | "") => void; required?: boolean }) {
  return (
    <select className={campoSelect} value={valor} onChange={(e) => onCambiar(e.target.value as Red | "")} required={required}>
      <option value="">{vacio}</option>
      {REDES_DE_CONTENIDO.map((r) => <option key={r} value={r}>{r}</option>)}
    </select>
  );
}

const opcionesDeCrudo = (crudos: CrudoVista[]) => crudos.map((crudo, i) => <option key={crudo.id} value={crudo.id}>Crudo {i + 1}</option>);

/** «Crudo 1: del guion 1 al 8». Los que ya tienen pieza se saltan. */
function MarcarRango({ crudos, total, onMarcar }: { crudos: CrudoVista[]; total: number; onMarcar: (crudoId: string, desde: number, hasta: number) => void }) {
  const [elegido, setElegido] = useState("");
  const [desde, setDesde] = useState("1");
  const [hasta, setHasta] = useState(String(total));
  const crudoId = crudos.some((crudo) => crudo.id === elegido) ? elegido : crudos[0].id;
  const [a, b] = [Number(desde), Number(hasta)];
  const sirve = Number.isInteger(a) && Number.isInteger(b) && a >= 1 && b >= a && b <= total;
  return (
    <fieldset className="space-y-2 rounded-lg border p-3">
      <legend className="px-1 text-sm font-medium">Marcar varios como grabados</legend>
      <div className="flex flex-wrap items-end gap-3">
        <Etiqueta texto="En">
          <select className={campoSelect} value={crudoId} onChange={(e) => setElegido(e.target.value)}>{opcionesDeCrudo(crudos)}</select>
        </Etiqueta>
        <Etiqueta texto="Del guion">
          <Input type="number" className="cifra w-20" min={1} max={total} value={desde} onChange={(e) => setDesde(e.target.value)} />
        </Etiqueta>
        <Etiqueta texto="Al guion">
          <Input type="number" className="cifra w-20" min={1} max={total} value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </Etiqueta>
        <Button type="button" variant="outline" disabled={!sirve} onClick={() => onMarcar(crudoId, a, b)}>Marcar</Button>
      </div>
    </fieldset>
  );
}

function Resultado({ guion, onCambiar }: { guion: GuionLlevado; onCambiar: () => void }) {
  if (guion.pieza) {
    const tramo = textoDelTramo(guion.pieza.desdeSeg, guion.pieza.hastaSeg);
    return (
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <Badge variant="exito">Se grabó</Badge>
        {guion.pieza.crudo ? <span>Crudo {guion.pieza.crudo}</span> : null}
        {tramo ? <span className="text-muted-foreground">{tramo}</span> : null}
      </p>
    );
  }
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <Badge variant="neutro">No se grabó</Badge>
      {guion.motivo ? <span>{NOMBRE_DE_MOTIVO[guion.motivo]}</span> : null}
      <Button type="button" size="sm" variant="ghost" aria-label={`Cambiar lo que pasó con ${guion.titulo}`} onClick={onCambiar}>Cambiar</Button>
    </p>
  );
}

function Decidir({
  guion,
  borrador,
  crudos,
  tipos,
  onCambiar,
  onSoltar,
}: {
  guion: GuionLlevado;
  borrador: Borrador;
  crudos: CrudoVista[];
  tipos: { id: string; nombre: string }[];
  onCambiar: (cambios: Partial<Borrador>) => void;
  onSoltar: () => void;
}) {
  const elegir = (seGrabo: boolean) => (borrador.seGrabo === seGrabo ? onSoltar() : onCambiar({ seGrabo }));
  return (
    <div className="space-y-3">
      <div role="group" aria-label={`¿Se grabó ${guion.titulo}?`} className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant={borrador.seGrabo === true ? "default" : "outline"} aria-pressed={borrador.seGrabo === true} disabled={crudos.length === 0} onClick={() => elegir(true)}>
          Se grabó
        </Button>
        <Button type="button" size="sm" variant={borrador.seGrabo === false ? "default" : "outline"} aria-pressed={borrador.seGrabo === false} onClick={() => elegir(false)}>
          No se grabó
        </Button>
      </div>
      {borrador.seGrabo === true ? (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Etiqueta texto="Crudo">
              <select className={campoSelect} value={borrador.crudoId} onChange={(e) => onCambiar({ crudoId: e.target.value })} required>
                <option value="">Elige…</option>
                {opcionesDeCrudo(crudos)}
              </select>
            </Etiqueta>
            <CampoDeMinutos texto="Desde el minuto (opcional)" valor={borrador.desde} onCambiar={(desde) => onCambiar({ desde })} />
            <CampoDeMinutos texto="Hasta el minuto (opcional)" valor={borrador.hasta} onCambiar={(hasta) => onCambiar({ hasta })} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Etiqueta texto="Tipo">
              <select className={campoSelect} value={borrador.tipoId} onChange={(e) => onCambiar({ tipoId: e.target.value })}>
                <option value="">El de toda la grabación</option>
                {tipos.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
              </select>
            </Etiqueta>
            <Etiqueta texto="Red">
              <SelectDeRed valor={borrador.red} vacio="La de toda la grabación" onCambiar={(red) => onCambiar({ red })} />
            </Etiqueta>
          </div>
        </>
      ) : null}
      {borrador.seGrabo === false ? (
        <Etiqueta texto="¿Por qué?" ayuda="Si faltó tiempo, va de primero en la próxima grabación. Si no gustó, no se vuelve a ofrecer.">
          <select className={campoSelect} value={borrador.motivo} onChange={(e) => onCambiar({ motivo: e.target.value as MotivoDeNoGrabado | "" })} required>
            <option value="">Elige…</option>
            {MOTIVOS_DE_NO_GRABADO.map((m) => <option key={m} value={m}>{NOMBRE_DE_MOTIVO[m]}</option>)}
          </select>
        </Etiqueta>
      ) : null}
    </div>
  );
}
