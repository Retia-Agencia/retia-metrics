"use client";

import { useState } from "react";
import { Clock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { confirmarGrabacionAccion } from "@/app/(app)/media/grabaciones/acciones";
import { num } from "@/lib/format";
import type { DecisionDeGuion } from "@/lib/media/grabaciones";
import type { RedDeContenido } from "@/lib/media/redes";
import type { CrudoVista, GrabacionVista, GuionLlevado } from "@/lib/media/tipos-de-grabacion";
import { CampoDeRedes } from "./campo-de-redes";
import { crearTipoDeVideo, estaCompleta } from "./campos-de-pieza";
import { DistintivoDeClase } from "./clase-de-guion";
import { ErrorDeAccion, Etiqueta, campoSelect, useAccionDeMedia } from "./dialogo-de-media";
import { CampoDeMinutos } from "./formularios-de-ficha";
import { ListaConCrear } from "./lista-con-crear";
import { aSegundos } from "./minutos";
import { Miniatura } from "./tarjeta-de-video";
import { VentanaDeFormulario } from "./ventana-de-formulario";

type GuionPorMarcar = GuionLlevado & { numero: number; /** El de la pieza del guion de antes, si ya la tiene. */ crudoAnterior: string | null };

interface Marca {
  seGrabo: boolean;
  /** Vacío: el mismo del anterior. */
  crudoId: string;
  conMinutos: boolean;
  desde: string;
  hasta: string;
  motivo: string;
  volverAProponer: boolean;
  /** Todavía no se sabe: por ejemplo, falta un crudo por llegar. No se manda. */
  despues: boolean;
}

/** Sin tocar nada, todo se grabó. El que ya tenía motivo abre como estaba. */
const marcaInicial = (guion: GuionLlevado): Marca => ({
  seGrabo: guion.motivo === null, crudoId: "", conMinutos: false, desde: "", hasta: "", motivo: guion.motivo ?? "", volverAProponer: guion.volverAProponer, despues: false,
});

/** El paso Cruce: qué se grabó y qué no. Nada se guarda hasta confirmar. */
export function CruceDeGrabacion({
  grabacionId,
  guiones,
  crudos,
  tipos,
  editores,
  onLeer,
  onListo,
}: {
  grabacionId: string;
  guiones: GuionPorMarcar[];
  crudos: CrudoVista[];
  onLeer: (guion: GuionLlevado) => void;
  onListo: () => void;
} & Pick<GrabacionVista, "tipos" | "editores">) {
  const accion = useAccionDeMedia();
  const [marcas, setMarcas] = useState<Record<string, Marca>>({});
  const [confirmando, setConfirmando] = useState(false);
  const cambiar = (guion: GuionLlevado, cambios: Partial<Marca>) => setMarcas((antes) => ({ ...antes, [guion.id]: { ...(antes[guion.id] ?? marcaInicial(guion)), ...cambios } }));

  // Se graba en orden: cada video hereda el crudo del anterior hasta que alguien escoge otro.
  const filas: { guion: GuionPorMarcar; marca: Marca }[] = [];
  let crudoId = crudos[0]?.id ?? "";
  for (const guion of guiones) {
    const marca = marcas[guion.id] ?? marcaInicial(guion);
    crudoId = [marca.crudoId, guion.crudoAnterior].find((id) => crudos.some((crudo) => crudo.id === id)) ?? crudoId;
    filas.push({ guion, marca: { ...marca, crudoId, seGrabo: marca.seGrabo && crudos.length > 0 } });
  }
  const grabados = filas.filter(({ marca }) => marca.seGrabo).length;
  const decididos = filas.filter(({ marca }) => marca.seGrabo || !marca.despues).length;

  const confirmar = (piezas?: { tipoId: string; redes: RedDeContenido[]; editorId: string | null }) => {
    const decisiones = filas.flatMap(({ guion, marca }): DecisionDeGuion[] => {
      const deQuien = { guionId: guion.id, motivoVisto: guion.motivo };
      if (!marca.seGrabo) return marca.despues ? [] : [{ ...deQuien, seGrabo: false, motivo: marca.motivo, volverAProponer: marca.volverAProponer }];
      if (!piezas) return [];
      return [{ ...deQuien, seGrabo: true, crudoId: marca.crudoId, desdeSeg: aSegundos(marca.desde), hastaSeg: aSegundos(marca.hasta), tipoId: piezas.tipoId, redes: piezas.redes }];
    });
    accion.correr(() => confirmarGrabacionAccion(grabacionId, decisiones, piezas?.editorId ?? null), null, ({ creadas }) => {
      if (piezas && creadas < grabados) toast.warning("Otra persona ya había confirmado algunos. Revisa cómo quedaron.");
      else toast.success(piezas?.editorId ? "Enviados a edición" : "Grabación confirmada");
      setConfirmando(false);
      setMarcas({});
      onListo();
    });
  };

  return (
    <>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (grabados > 0) setConfirmando(true);
          else confirmar();
        }}
      >
        <p className="text-sm text-muted-foreground">
          Desmarca lo que no se grabó.{crudos.length > 1 ? " Al cambiar el crudo de un video, cambian los que siguen." : ""}
        </p>
        <ol className="divide-y rounded-xl bg-card px-3 shadow-tarjeta">
          {filas.map(({ guion, marca }) => (
            <FilaDelCruce key={guion.id} guion={guion} marca={marca} crudos={crudos} onCambiar={(cambios) => cambiar(guion, cambios)} onLeer={() => onLeer(guion)} />
          ))}
        </ol>
        {confirmando ? null : <ErrorDeAccion error={accion.error} />}
        <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-popover p-3 shadow-flotante ring-1 ring-foreground/10">
          <p className="text-sm text-muted-foreground" aria-live="polite">{num(grabados)} de {num(filas.length)} {filas.length === 1 ? "grabado" : "grabados"}</p>
          <Button type="submit" className="min-h-11 sm:min-h-9" disabled={accion.pendiente || decididos === 0}>{grabados > 0 ? `Enviar ${num(grabados)} a edición` : "Confirmar"}</Button>
        </div>
      </form>
      {confirmando ? <Confirmar cuantos={grabados} tipos={tipos} editores={editores} accion={accion} onEnviar={confirmar} onCerrar={() => setConfirmando(false)} /> : null}
    </>
  );
}

function FilaDelCruce({ guion, marca, crudos, onCambiar, onLeer }: { guion: GuionPorMarcar; marca: Marca; crudos: CrudoVista[]; onCambiar: (cambios: Partial<Marca>) => void; onLeer: () => void }) {
  // Con algo escrito no se esconden: lo que se manda es lo que se ve.
  const conMinutos = marca.conMinutos || marca.desde !== "" || marca.hasta !== "";
  return (
    <li className="space-y-3 py-3">
      <div className="flex items-center gap-2">
        <label className="grid size-11 shrink-0 cursor-pointer place-items-center">
          <span className="sr-only">Se grabó: {guion.titulo}</span>
          <input type="checkbox" className="size-5 accent-primary disabled:opacity-50" checked={marca.seGrabo} disabled={crudos.length === 0} onChange={(e) => onCambiar({ seGrabo: e.target.checked })} />
        </label>
        <button type="button" onClick={onLeer} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
          <Miniatura texto={guion.texto.slice(0, 160)} className="w-10 rounded-md [&>span]:text-[0.5rem]" />
          <span className="min-w-0 flex-1 space-y-1 text-sm break-words">
            <span className="block font-medium">{guion.numero}. {guion.titulo}</span>
            <DistintivoDeClase clase={guion.clase} />
            {guion.notas ? <span className="line-clamp-2 text-xs text-muted-foreground">Notas: {guion.notas}</span> : null}
          </span>
        </button>
        {marca.seGrabo ? (
          <div className="flex shrink-0 items-center gap-1">
            {crudos.length > 1 ? (
              <select aria-label={`Crudo de ${guion.titulo}`} className={`${campoSelect} h-11 w-auto sm:h-9`} value={marca.crudoId} onChange={(e) => onCambiar({ crudoId: e.target.value })}>
                {crudos.map((crudo, i) => <option key={crudo.id} value={crudo.id}>Crudo {i + 1}</option>)}
              </select>
            ) : null}
            <Button type="button" variant="ghost" className="size-11 sm:size-9" aria-label={`Minutos de ${guion.titulo}`} title="Minutos" aria-expanded={conMinutos} onClick={() => onCambiar({ conMinutos: !marca.conMinutos })}>
              <Clock aria-hidden />
            </Button>
          </div>
        ) : null}
      </div>
      {marca.seGrabo && conMinutos ? (
        <div className="grid grid-cols-2 gap-3 sm:max-w-xs sm:pl-13">
          <CampoDeMinutos texto="Desde" valor={marca.desde} onCambiar={(desde) => onCambiar({ desde })} />
          <CampoDeMinutos texto="Hasta" valor={marca.hasta} onCambiar={(hasta) => onCambiar({ hasta })} />
        </div>
      ) : null}
      {marca.seGrabo ? null : (
        <div className="flex flex-wrap items-end gap-x-4 gap-y-2 sm:pl-13">
          {marca.despues ? null : (
            <>
              <div className="min-w-0 flex-1 basis-56">
                <Etiqueta texto="Por qué no se grabó">
                  <Input className="h-11 sm:h-9" value={marca.motivo} onChange={(e) => onCambiar({ motivo: e.target.value })} maxLength={300} required />
                </Etiqueta>
              </div>
              <label className="flex min-h-11 items-center gap-2 text-sm sm:min-h-9">
                <input type="checkbox" className="size-4 accent-primary" checked={marca.volverAProponer} onChange={(e) => onCambiar({ volverAProponer: e.target.checked })} />
                Volver a proponer
              </label>
            </>
          )}
          <label className="flex min-h-11 items-center gap-2 text-sm sm:min-h-9">
            <input type="checkbox" className="size-4 accent-primary" checked={marca.despues} onChange={(e) => onCambiar({ despues: e.target.checked })} />
            Decidir después
          </label>
        </div>
      )}
    </li>
  );
}

/** Tipo, redes y editor de lo que se grabó: uno para todos. Lo distinto se cambia después en el panel de cada video. */
function Confirmar({
  cuantos,
  tipos,
  editores,
  accion,
  onEnviar,
  onCerrar,
}: {
  cuantos: number;
  accion: Pick<ReturnType<typeof useAccionDeMedia>, "pendiente" | "error">;
  onEnviar: (piezas: { tipoId: string; redes: RedDeContenido[]; editorId: string | null }) => void;
  onCerrar: () => void;
} & Pick<GrabacionVista, "tipos" | "editores">) {
  const [tipoId, setTipoId] = useState(tipos.length === 1 ? tipos[0].id : "");
  const [redes, setRedes] = useState<RedDeContenido[]>([]);
  const [editorId, setEditorId] = useState(editores.length === 1 ? editores[0].id : null);
  const [enviar, setEnviar] = useState(editores.length > 0);
  return (
    <VentanaDeFormulario
      titulo={`${num(cuantos)} ${cuantos === 1 ? "video grabado" : "videos grabados"}`}
      boton={enviar ? "Enviar" : "Confirmar"}
      lista={estaCompleta({ tipoId, redes }) && (!enviar || editorId !== null)}
      accion={accion}
      onCerrar={onCerrar}
      onEnviar={() => onEnviar({ tipoId, redes, editorId: enviar ? editorId : null })}
    >
      <ListaConCrear etiqueta="Tipo" valor={tipoId || null} opciones={tipos} onCambiar={setTipoId} alCrear={crearTipoDeVideo} />
      <CampoDeRedes valor={redes} onCambiar={setRedes} />
      {editores.length > 0 ? (
        <>
          {enviar ? <ListaConCrear etiqueta="Editor" valor={editorId} opciones={editores} onCambiar={setEditorId} /> : null}
          <label className="flex min-h-11 items-center gap-2 text-sm sm:min-h-9">
            <input type="checkbox" className="size-4 accent-primary" checked={!enviar} onChange={(e) => setEnviar(!e.target.checked)} />
            Confirmar sin enviar
          </label>
        </>
      ) : <p className="text-sm text-muted-foreground">No hay editores para enviarlos. Los crea gerencia, con rol Editor.</p>}
    </VentanaDeFormulario>
  );
}
