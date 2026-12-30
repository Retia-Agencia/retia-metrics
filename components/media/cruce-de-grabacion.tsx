"use client";

import { useRef, useState } from "react";
import { Clock } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { confirmarGrabacionAccion } from "@/app/(app)/media/grabaciones/acciones";
import { num } from "@/lib/format";
import type { DecisionDeGuion } from "@/lib/media/grabaciones";
import { alCambiarDeCrudo, alMarcar, conToma, filasDelCruce, type FilaDelCruce, type Hallazgo, type Marca } from "@/lib/media/hallazgos-del-cruce";
import { aMinutos, aSegundos } from "@/lib/media/minutos";
import type { RedDeContenido } from "@/lib/media/redes";
import type { CrudoVista, GrabacionVista, GuionLlevado } from "@/lib/media/tipos-de-grabacion";
import { cn } from "@/lib/utils";
import { BuscarEnElAudio } from "./buscar-en-el-audio";
import { CampoDeRedes } from "./campo-de-redes";
import { crearTipoDeVideo, estaCompleta } from "./campos-de-pieza";
import { DistintivoDeClase } from "./clase-de-guion";
import { ErrorDeAccion, Etiqueta, campoSelect, useAccionDeMedia } from "./dialogo-de-media";
import { CampoDeMinutos } from "./formularios-de-ficha";
import { ListaConCrear } from "./lista-con-crear";
import { PanelDeGuion } from "./panel-de-guion";
import { Miniatura } from "./tarjeta-de-video";
import { TomasDelGuion } from "./tomas-del-guion";
import { VentanaDeFormulario } from "./ventana-de-formulario";
import { CampoDeEditor, editorPropuesto, type CreadorDelEnvio } from "./ventanas-de-edicion";

type GuionPorMarcar = GuionLlevado & { numero: number; /** El de la pieza del guion de antes, si ya la tiene. */ crudoAnterior: string | null };

type Fila = FilaDelCruce<GuionPorMarcar>;

const DISTINTIVOS = {
  encontrado: ["exito", "Encontrado"],
  por_revisar: ["alerta", "Revisar"],
  no_aparecio: ["neutro", "No apareció"],
  corto: ["neutro", "Corto"],
  sin_buscar: ["info", "Sin buscar"],
} as const satisfies Record<Hallazgo["estado"], readonly [string, string]>;

/** Escribir los minutos a mano los deja a la vista: lo que se manda es lo que se ve. */
function escribioMinutos({ toma, desde, hasta }: Marca) {
  return toma ? desde !== aMinutos(toma.desdeSeg) || hasta !== aMinutos(toma.hastaSeg) : desde !== "" || hasta !== "";
}

/** El paso «Qué se grabó». Nada se guarda hasta confirmar. */
export function CruceDeGrabacion({
  grabacionId,
  guiones,
  crudos,
  tipos,
  creador,
  editores,
  susEditores,
  busqueda,
  hallazgos,
  onListo,
}: {
  grabacionId: string;
  guiones: GuionPorMarcar[];
  crudos: CrudoVista[];
  /** Nulo mientras no haya una propuesta. */
  hallazgos: ReadonlyMap<string, Hallazgo> | null;
  onListo: () => void;
} & Pick<GrabacionVista, "tipos" | "creador" | "editores" | "susEditores" | "busqueda">) {
  const accion = useAccionDeMedia();
  const [marcas, setMarcas] = useState<Record<string, Marca>>({});
  // Lo que se va a mandar, como estaba al abrir la ventana: un refresco no lo cambia por debajo.
  const [porConfirmar, setPorConfirmar] = useState<Fila[] | null>(null);
  const [leyendoId, setLeyendoId] = useState<string | null>(null);

  const filas = filasDelCruce(guiones, crudos, marcas, hallazgos);
  const lista = useRef<HTMLOListElement>(null);
  const cambiar = (fila: Fila, marca: Marca) => {
    const { id } = fila.guion;
    setMarcas((antes) => ({ ...antes, [id]: marca }));
    // Al desmarcar o abrir los minutos salen campos debajo de la fila: sin esto quedan tapados por la barra de abajo.
    const salenCampos = (marca.que !== "se_grabo" && marca.que !== fila.marca.que) || (marca.conMinutos && !fila.marca.conMinutos);
    if (salenCampos) requestAnimationFrame(() => lista.current?.querySelector(`[data-guion="${id}"]`)?.scrollIntoView({ block: "nearest" }));
  };
  const cuantas = (que: Marca["que"], lista: readonly Fila[] = filas) => lista.filter(({ marca }) => marca.que === que).length;
  const grabados = cuantas("se_grabo");
  const sinDecidir = cuantas("sin_decidir");
  const cortos = filas.filter(({ hallazgo, marca }) => hallazgo?.estado === "corto" && marca.que === "sin_decidir");
  const leyendo = filas.find(({ guion }) => guion.id === leyendoId);
  const decidir = (marca: Marca) => {
    if (leyendo) cambiar(leyendo, marca);
    setLeyendoId(null);
  };
  const suToma = leyendo?.marca.toma ?? leyendo?.hallazgo?.tomas[0];

  const confirmar = (lista: readonly Fila[], piezas?: { tipoId: string; redes: RedDeContenido[]; editorId: string | null }) => {
    const decisiones = lista.flatMap(({ guion, marca }): DecisionDeGuion[] => {
      const deQuien = { guionId: guion.id, motivoVisto: guion.motivo };
      if (marca.que === "no_se_grabo") return [{ ...deQuien, seGrabo: false, motivo: marca.motivo, volverAProponer: marca.volverAProponer }];
      if (marca.que !== "se_grabo" || !piezas) return [];
      const video = marca.toma && { id: marca.toma.videoId, nombre: marca.toma.nombre, carpeta: marca.toma.carpeta };
      return [{ ...deQuien, seGrabo: true, crudoId: marca.crudoId, video, desdeSeg: aSegundos(marca.desde), hastaSeg: aSegundos(marca.hasta), tipoId: piezas.tipoId, redes: piezas.redes }];
    });
    accion.correr(() => confirmarGrabacionAccion(grabacionId, decisiones, piezas?.editorId ?? null), null, ({ creadas }) => {
      if (piezas && creadas < cuantas("se_grabo", lista)) toast.warning("Otra persona ya había confirmado algunos. Revisa cómo quedaron.");
      else toast.success(piezas?.editorId ? "Enviados a edición" : "Grabación confirmada");
      setPorConfirmar(null);
      setMarcas((antes) => Object.fromEntries(Object.entries(antes).filter(([, marca]) => marca.que === "despues")));
      onListo();
    });
  };

  return (
    <>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (grabados > 0) setPorConfirmar(filas);
          else confirmar(filas);
        }}
      >
        <BuscarEnElAudio crudos={crudos} busqueda={busqueda} />
        <p className="text-sm text-muted-foreground">
          {hallazgos ? "Revisa lo que quedó sin marcar." : "Desmarca lo que no se grabó."}{crudos.length > 1 ? " Al cambiar el crudo de un video, cambian los que siguen." : ""}
        </p>
        {cortos.length > 0 ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11 sm:min-h-9"
            onClick={() => setMarcas((antes) => ({ ...antes, ...Object.fromEntries(cortos.map(({ guion, propia, hallazgo }) => [guion.id, alMarcar(propia, hallazgo)])) }))}
          >
            {cortos.length === 1 ? "Marcar el corto" : `Marcar los ${num(cortos.length)} cortos`}
          </Button>
        ) : null}
        <ol ref={lista} className="divide-y rounded-xl bg-card px-3 shadow-tarjeta">
          {filas.map((fila) => (
            <FilaDeGuion key={fila.guion.id} fila={fila} crudos={crudos} onMarcar={(marca) => cambiar(fila, marca)} onLeer={() => setLeyendoId(fila.guion.id)} />
          ))}
        </ol>
        {porConfirmar ? null : <ErrorDeAccion error={accion.error} />}
        <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-popover p-3 shadow-flotante ring-1 ring-foreground/10">
          <p className="text-sm text-muted-foreground" aria-live="polite">{num(grabados)} de {num(filas.length)} {filas.length === 1 ? "grabado" : "grabados"}{sinDecidir > 0 ? `, ${num(sinDecidir)} sin decidir` : ""}</p>
          <Button type="submit" className="min-h-11 sm:min-h-9" disabled={accion.pendiente || grabados + cuantas("no_se_grabo") === 0}>{grabados > 0 ? `Enviar ${num(grabados)} a edición` : "Confirmar"}</Button>
        </div>
      </form>
      {porConfirmar ? (
        <Confirmar cuantos={cuantas("se_grabo", porConfirmar)} tipos={tipos} creador={{ nombre: creador, susEditores }} editores={editores} accion={accion} onEnviar={(piezas) => confirmar(porConfirmar, piezas)} onCerrar={() => setPorConfirmar(null)} />
      ) : null}
      {leyendo ? (
        <PanelDeGuion
          guion={leyendo.guion}
          onCerrar={() => setLeyendoId(null)}
          acciones={suToma && (leyendo.marca.que === "sin_decidir" || !leyendo.marca.toma) ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" className="min-h-11 sm:min-h-9" onClick={() => decidir(alMarcar(conToma(leyendo.propia, suToma)))}>Es este</Button>
              {leyendo.marca.que === "sin_decidir" ? (
                <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" onClick={() => decidir({ ...leyendo.propia, que: "no_se_grabo" })}>No se grabó</Button>
              ) : null}
            </div>
          ) : undefined}
        >
          {leyendo.hallazgo && suToma ? (
            <TomasDelGuion guionId={leyendo.guion.id} hallazgo={leyendo.hallazgo} toma={suToma} escogida={leyendo.marca.toma} crudos={crudos} onEscoger={(toma) => cambiar(leyendo, conToma(leyendo.propia, toma))} />
          ) : null}
        </PanelDeGuion>
      ) : null}
    </>
  );
}

function FilaDeGuion({ fila: { guion, hallazgo, propia, marca }, crudos, onMarcar, onLeer }: { fila: Fila; crudos: CrudoVista[]; onMarcar: (marca: Marca) => void; onLeer: () => void }) {
  const cambiar = (cambios: Partial<Marca>) => onMarcar({ ...propia, ...cambios });
  const seGrabo = marca.que === "se_grabo";
  const sinDecidir = marca.que === "sin_decidir";
  const conMinutos = marca.conMinutos || escribioMinutos(marca);
  const { toma } = marca;
  const donde = toma && (seGrabo || sinDecidir) ? [
    // Marcada, el crudo ya se ve en su lista.
    sinDecidir && crudos.length > 1 ? `Crudo ${crudos.findIndex((crudo) => crudo.id === marca.crudoId) + 1}` : null,
    toma.nombre,
    seGrabo && conMinutos ? null : `${marca.desde} a ${marca.hasta}`,
  ].filter(Boolean).join(" · ") : null;
  return (
    <li data-guion={guion.id} className="scroll-mt-16 scroll-mb-28 space-y-3 py-3">
      <div className={cn("flex items-center gap-2", crudos.length > 1 && "flex-wrap sm:flex-nowrap")}>
        <label className="grid size-11 shrink-0 cursor-pointer place-items-center">
          <span className="sr-only">Se grabó: {guion.titulo}</span>
          <input type="checkbox" className="size-5 accent-primary disabled:opacity-50" checked={seGrabo} disabled={crudos.length === 0} onChange={(e) => (e.target.checked ? onMarcar(alMarcar(propia, hallazgo)) : cambiar({ que: propia.alDesmarcar }))} />
        </label>
        <button type="button" onClick={onLeer} className="flex min-w-0 flex-1 basis-56 items-center gap-3 rounded-lg text-left outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
          <Miniatura texto={guion.comienzo} className="w-10 rounded-md [&>span]:text-[0.5rem]" />
          <span className="min-w-0 flex-1 space-y-1 text-sm break-words">
            <span className="block font-medium">{guion.numero}. {guion.titulo}</span>
            <span className="flex flex-wrap items-center gap-1 empty:hidden">
              {hallazgo ? <Badge variant={DISTINTIVOS[hallazgo.estado][0]}>{DISTINTIVOS[hallazgo.estado][1]}</Badge> : null}
              <DistintivoDeClase clase={guion.clase} />
            </span>
            {donde ? <span className="block text-xs text-muted-foreground tabular-nums">{donde}</span> : null}
            {guion.notas ? <span className="line-clamp-2 text-xs text-muted-foreground">Notas: {guion.notas}</span> : null}
          </span>
        </button>
        {seGrabo ? (
          <div className={cn("flex shrink-0 items-center gap-1", crudos.length > 1 && "basis-full pl-13 sm:basis-auto sm:pl-0")}>
            {crudos.length > 1 ? (
              <select aria-label={`Crudo de ${guion.titulo}`} className={`${campoSelect} h-11 w-auto sm:h-9`} value={marca.crudoId} onChange={(e) => onMarcar(alCambiarDeCrudo(propia, e.target.value, hallazgo))}>
                {crudos.map((crudo, i) => <option key={crudo.id} value={crudo.id}>Crudo {i + 1}</option>)}
              </select>
            ) : null}
            <Button type="button" variant="ghost" className="size-11 sm:size-9" aria-label={`Minutos de ${guion.titulo}`} title="Minutos" aria-expanded={conMinutos} onClick={() => cambiar({ conMinutos: !marca.conMinutos })}>
              <Clock aria-hidden />
            </Button>
          </div>
        ) : null}
      </div>
      {seGrabo && conMinutos ? (
        <div className="grid grid-cols-2 gap-3 sm:max-w-xs sm:pl-13">
          <CampoDeMinutos texto="Desde" valor={marca.desde} onCambiar={(desde) => cambiar({ desde })} />
          <CampoDeMinutos texto="Hasta" valor={marca.hasta} onCambiar={(hasta) => cambiar({ hasta })} />
        </div>
      ) : null}
      {sinDecidir ? (
        <div className="sm:pl-13">
          <Button type="button" variant="outline" size="sm" className="min-h-11 sm:min-h-8" onClick={() => cambiar({ que: "no_se_grabo" })}>No se grabó<span className="sr-only">: {guion.titulo}</span></Button>
        </div>
      ) : null}
      {seGrabo || sinDecidir ? null : (
        <div className="flex flex-wrap items-end gap-x-4 gap-y-2 sm:pl-13">
          {marca.que === "despues" ? null : (
            <>
              <div className="min-w-0 flex-1 basis-56">
                <Etiqueta texto="Por qué no se grabó">
                  <Input className="h-11 scroll-my-40 sm:h-9" value={marca.motivo} onChange={(e) => cambiar({ motivo: e.target.value })} maxLength={300} required />
                </Etiqueta>
              </div>
              <label className="flex min-h-11 items-center gap-2 text-sm sm:min-h-9">
                <input type="checkbox" className="size-4 accent-primary" checked={marca.volverAProponer} onChange={(e) => cambiar({ volverAProponer: e.target.checked })} />
                Volver a proponer
              </label>
            </>
          )}
          <label className="flex min-h-11 items-center gap-2 text-sm sm:min-h-9">
            <input type="checkbox" className="size-4 accent-primary" checked={marca.que === "despues"} onChange={(e) => cambiar({ que: e.target.checked ? "despues" : "no_se_grabo" })} />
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
  creador,
  editores,
  accion,
  onEnviar,
  onCerrar,
}: {
  cuantos: number;
  creador: CreadorDelEnvio;
  accion: Pick<ReturnType<typeof useAccionDeMedia>, "pendiente" | "error">;
  onEnviar: (piezas: { tipoId: string; redes: RedDeContenido[]; editorId: string | null }) => void;
  onCerrar: () => void;
} & Pick<GrabacionVista, "tipos" | "editores">) {
  const [tipoId, setTipoId] = useState(tipos.length === 1 ? tipos[0].id : "");
  const [redes, setRedes] = useState<RedDeContenido[]>([]);
  const [editorId, setEditorId] = useState(() => editorPropuesto(editores, creador));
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
          {enviar ? <CampoDeEditor editores={editores} creador={creador} valor={editorId} onCambiar={setEditorId} /> : null}
          <label className="flex min-h-11 items-center gap-2 text-sm sm:min-h-9">
            <input type="checkbox" className="size-4 accent-primary" checked={!enviar} onChange={(e) => setEnviar(!e.target.checked)} />
            Confirmar sin enviar
          </label>
        </>
      ) : <p className="text-sm text-muted-foreground">No hay editores para enviarlos. Los crea gerencia, con rol Editor.</p>}
    </VentanaDeFormulario>
  );
}
