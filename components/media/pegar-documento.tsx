"use client";

import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { guardarDocumentoAccion, guionesParaCompararAccion } from "@/app/(app)/media/grabaciones/acciones-documento";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { num } from "@/lib/format";
import type { EntradaDocumento } from "@/lib/media/documento-de-guiones";
import { videoDeReferencia, type GuionExistente, type Repetido } from "@/lib/media/guiones-repetidos";
import { leerLinks } from "@/lib/media/links-de-video";
import { noSeGrabo } from "@/lib/media/notas-de-guion";
import { ORIGENES_DE_GUION, type OrigenDeGuion } from "@/lib/media/origenes-de-guion";
import { aceptoCambiarlas, decisionDe, notasDe, otrasNotas, revisar, seAnota, seLleva, type Bloque, type Decision, type EnRevision } from "@/lib/media/revision-de-documento";
import { pareceVarios, partirBloque, separarDocumento, unirBloques, type BloqueDeDocumento } from "@/lib/media/separar-documento";
import { cn } from "@/lib/utils";
import { EscogerClase } from "./clase-de-guion";
import { campoSelect, campoTexto, ErrorDeAccion, Etiqueta, useAccionDeMedia } from "./dialogo-de-media";
import { NOMBRE_DE_ORIGEN } from "./formularios-de-ficha";
import { VentanaDeFormulario } from "./ventana-de-formulario";

const EN_QUE: Record<Repetido["por"], (titulo: string) => string> = {
  texto: (titulo) => `: «${titulo}»`,
  video: (titulo) => `, con el mismo video de referencia: «${titulo}»`,
  titulo: () => ", con ese título y otro texto",
};

/** Un link corto no dice cuál es el video: se avisa, para que la persona pegue el largo. */
const linkQueNoSirve = (notas: readonly string[]) => (videoDeReferencia(notas) ? undefined : leerLinks(notas.join("\n")).rechazados[0]?.razon);

/** Del que ya está, sin el link que ya tiene en su video. */
const lasNotas = (bloque: EnRevision) => (bloque.suyo ? notasDe(bloque).split("\n") : bloque.notas).join(" · ");

function rotuloDeLasNotas(bloque: EnRevision): string {
  if (bloque.fuera || decisionDe(bloque) !== "el_que_esta" || seLleva(bloque)) return "Notas";
  if (bloque.suyo?.donde !== "aqui") return "Notas (no se guardan)";
  if (otrasNotas(bloque) !== null) return "Notas de este documento";
  return seAnota(bloque) ? "Notas que se le agregan" : "Notas que ya tiene";
}

const conId = (bloque: BloqueDeDocumento): Bloque => ({ ...bloque, id: crypto.randomUUID() });
const cuantos = (n: number) => `${num(n)} ${n === 1 ? "guion" : "guiones"}`;
const TEXTO_MAXIMO = 20_000;
const boton = "min-h-11 sm:min-h-8";

const DONDE: Record<Repetido["donde"], { aviso: string; dejar: string }> = {
  aqui: { aviso: "Ya está en esta grabación", dejar: "No repetirlo" },
  documento: { aviso: "Está dos veces en el documento", dejar: "No repetirlo" },
  libre: { aviso: "Ya está por grabar", dejar: "Llevar el que ya está" },
  otra_grabacion: { aviso: "Ya va en otra grabación", dejar: "No agregarlo" },
};

function problemaDe(bloque: EnRevision): string | null {
  if (decisionDe(bloque) === undefined) return "Elige qué hacer con este.";
  if (decisionDe(bloque) === "el_que_esta") return null;
  if (bloque.texto.trim() === "") return "No tiene texto. Escríbelo o descártalo.";
  if (bloque.titulo.trim() === "") return "Ponle un título.";
  return bloque.texto.trim().length > TEXTO_MAXIMO ? "Pasa de 20.000 caracteres. Sepáralo." : null;
}

type Pegado = { texto: string; origen: OrigenDeGuion };
/** El documento lo escribe el equipo: ninguno de los otros dos orígenes sería cierto sin que la persona lo diga. */
export const DOCUMENTO_VACIO: Pegado = { texto: "", origen: "idea_del_creador" };

/** Pegar el documento de guiones de un día, revisar cómo quedó separado y guardarlos todos en la grabación. */
export function PegarDocumento({ grabacionId, pegado, onCambiar, onEscribir, onCerrar }: {
  grabacionId: string;
  /** Lo guarda quien abre la ventana, para que siga ahí al volver de «Escribir uno». */
  pegado: Pegado;
  onCambiar: (pegado: Pegado) => void;
  onEscribir: () => void;
  onCerrar: () => void;
}) {
  const { texto, origen } = pegado;
  const accion = useAccionDeMedia();
  const [revision, setRevision] = useState<{ bloques: Bloque[]; existentes: GuionExistente[] } | null>(null);

  if (!revision) {
    return (
      <VentanaDeFormulario
        titulo="Pegar documento"
        boton={accion.pendiente ? "Separando…" : "Separar"}
        lista={texto.trim() !== ""}
        accion={accion}
        onCerrar={onCerrar}
        onEnviar={() => accion.correr(() => guionesParaCompararAccion(grabacionId), null, ({ existentes }) => setRevision({ bloques: separarDocumento(texto).map(conId), existentes }))}
      >
        <Etiqueta texto="Guiones, preguntas y anuncios del día">
          <textarea className={`${campoTexto} h-[40dvh] min-h-40`} value={texto} onChange={(e) => onCambiar({ ...pegado, texto: e.target.value })} required autoFocus />
        </Etiqueta>
        <Etiqueta texto="De dónde salieron">
          <select className={`${campoSelect} h-11 sm:h-9`} value={origen} onChange={(e) => onCambiar({ ...pegado, origen: e.target.value as OrigenDeGuion })}>
            {ORIGENES_DE_GUION.map((o) => <option key={o} value={o}>{NOMBRE_DE_ORIGEN[o]}</option>)}
          </select>
        </Etiqueta>
        <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" onClick={onEscribir}><Plus aria-hidden />Escribir uno</Button>
      </VentanaDeFormulario>
    );
  }
  return <Revisar grabacionId={grabacionId} origen={origen} inicial={revision.bloques} contra={revision.existentes} onCerrar={onCerrar} />;
}

function Revisar({ grabacionId, origen, inicial, contra, onCerrar }: { grabacionId: string; origen: OrigenDeGuion; inicial: Bloque[]; contra: GuionExistente[]; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const [bloques, setBloques] = useState(inicial);
  const [existentes, setExistentes] = useState(contra);
  const [abierto, setAbierto] = useState<string | null>(inicial.length === 1 ? inicial[0].id : null);
  const [saliendo, setSaliendo] = useState(false);
  const lista = useRef<HTMLOListElement>(null);

  const revisados = revisar(bloques, existentes);
  const dentro = revisados.filter((bloque) => !bloque.fuera);
  const nuevos = dentro.filter((bloque) => decisionDe(bloque) === "este_tambien");
  const llegan = nuevos.length + dentro.filter(seLleva).length;
  const total = llegan + dentro.filter(seAnota).length;
  const fuera = revisados.length - dentro.length;
  // El texto del día va sin título de sección; lo que sigue (stories, fotos) se puede dejar por fuera de una vez.
  const secciones = [...new Set(revisados.map((bloque) => bloque.seccion))].filter(Boolean).map((nombre) => {
    const suyos = revisados.filter((bloque) => bloque.seccion === nombre);
    return { nombre, cuantos: suyos.length, van: suyos.some((bloque) => !bloque.fuera) };
  });
  const conProblema = dentro.filter((bloque) => problemaDe(bloque) !== null);

  const cambiar = (id: string, cambios: Partial<Bloque>) => setBloques((antes) => antes.map((bloque) => (bloque.id === id ? { ...bloque, ...cambios } : bloque)));
  /** El botón que se usó puede desaparecer: sin esto el teclado vuelve al comienzo de la ventana. */
  const enfocar = (id: string) => requestAnimationFrame(() => lista.current?.querySelector<HTMLElement>(`[data-bloque="${id}"]`)?.focus());

  const unir = (i: number) => {
    const [arriba, abajo] = [bloques[i - 1], bloques[i]];
    setBloques([...bloques.slice(0, i - 1), { ...arriba, ...unirBloques(arriba, abajo), decision: undefined, cambiarNotas: undefined }, ...bloques.slice(i + 1)]);
    enfocar(arriba.id);
  };
  const separar = (i: number, donde: number) => {
    const partes = partirBloque(bloques[i], donde);
    if (!partes) return false;
    const segundo = conId(partes[1]);
    setBloques([...bloques.slice(0, i), { ...bloques[i], ...partes[0], decision: undefined, cambiarNotas: undefined }, segundo, ...bloques.slice(i + 1)]);
    setAbierto(segundo.id);
    enfocar(segundo.id);
    return true;
  };
  const guardar = async () => {
    const resultado = await guardarDocumentoAccion(grabacionId, {
      origen,
      guiones: dentro.flatMap((bloque): EntradaDocumento["guiones"] => {
        if (bloque.suyo && (seLleva(bloque) || seAnota(bloque))) return [{ yaEstaba: true, id: bloque.suyo.id, clase: bloque.clase, notas: notasDe(bloque), notasVistas: bloque.suyo.notas, soloNotas: !seLleva(bloque) }];
        if (decisionDe(bloque) !== "este_tambien") return [];
        const { titulo, texto, clase, repetido } = bloque;
        return [{ yaEstaba: false, titulo, texto, clase, notas: notasDe(bloque), video: videoDeReferencia(bloque.notas)?.url ?? null, aunqueSeRepita: repetido !== null }];
      }),
    });
    if (!resultado.ok) {
      // Otra persona pudo escribir uno igual mientras tanto: así se ve cuál.
      const ahora = await guionesParaCompararAccion(grabacionId);
      if (ahora.ok) setExistentes(ahora.existentes);
    }
    return resultado;
  };

  return (
    <VentanaDeFormulario
      titulo="Revisar guiones"
      boton={total === 0 ? "Guardar" : `Guardar ${num(total)}`}
      lista={total > 0 && conProblema.length === 0}
      accion={accion}
      onCerrar={() => setSaliendo(true)}
      onEnviar={() => accion.correr(guardar, llegan > 0 ? "Guiones agregados" : "Notas guardadas", onCerrar)}
    >
      <div className="flex min-h-8 flex-wrap items-center gap-x-1 text-sm" aria-live="polite">
        <span className="font-medium">{cuantos(dentro.length)}</span>
        {fuera > 0 ? <span className="text-muted-foreground">· {num(fuera)} por fuera</span> : null}
        {conProblema.length > 0 ? <Button type="button" size="sm" variant="link" className="min-h-11 px-1 text-destructive sm:min-h-8" onClick={() => enfocar(conProblema[0].id)}>{num(conProblema.length)} por resolver</Button> : null}
      </div>
      {secciones.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {secciones.map(({ nombre, cuantos: suyos, van }) => (
            <Button key={nombre} type="button" size="sm" variant="outline" className={boton} onClick={() => setBloques((antes) => antes.map((bloque) => (bloque.seccion === nombre ? { ...bloque, fuera: van } : bloque)))}>
              {van ? "Descartar" : "Incluir"} {nombre} ({num(suyos)})
            </Button>
          ))}
        </div>
      ) : null}
      {bloques.length === 1 ? <p className="text-sm text-muted-foreground">No vimos cómo separar este texto. Pon el cursor donde empieza otro guion y dale a «Separar».</p> : null}
      <ol ref={lista} className="max-h-[52dvh] divide-y overflow-y-auto rounded-lg border">
        {revisados.map((bloque, i) => (
          <li key={bloque.id} data-bloque={bloque.id} tabIndex={-1} className={cn("space-y-2 p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset", bloque.fuera && "bg-muted/50")}>
            {bloque.fuera ? (
              <>
                <Badge variant="neutro">Por fuera</Badge>
                <p className="max-h-32 overflow-y-auto text-sm break-words whitespace-pre-wrap text-muted-foreground">{[bloque.encabezado, bloque.texto].filter(Boolean).join("\n")}</p>
              </>
            ) : (
              <GuionEnRevision
                bloque={bloque}
                variosJuntos={pareceVarios(bloque, bloques)}
                abierto={abierto === bloque.id}
                onCambiar={(cambios) => cambiar(bloque.id, cambios)}
                onSeparar={(donde) => separar(i, donde)}
              />
            )}
            {lasNotas(bloque) !== "" ? <p className="text-xs break-all text-muted-foreground">{rotuloDeLasNotas(bloque)}: {lasNotas(bloque)}</p> : null}
            {otrasNotas(bloque) !== null ? (
              <div className="text-sm">
                <p className="break-all text-tono-alerta">Ya tiene otras notas: {otrasNotas(bloque)?.split("\n").join(" · ")}</p>
                <label className="flex min-h-11 items-center gap-2 sm:min-h-8">
                  <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={aceptoCambiarlas(bloque)} onChange={(e) => cambiar(bloque.id, { cambiarNotas: e.target.checked && bloque.suyo ? { id: bloque.suyo.id, notas: bloque.suyo.notas } : undefined })} />
                  Cambiarlas por las de este documento
                </label>
              </div>
            ) : null}
            {linkQueNoSirve(bloque.notas) ? <p className="text-sm text-tono-alerta">Con ese link no sabemos cuál es el video: queda solo como nota. {linkQueNoSirve(bloque.notas)}</p> : null}
            {bloque.saltados.length > 0 ? <p className="text-sm text-tono-alerta">No vimos el {bloque.saltados.join(", ")}. ¿Quedó dentro del de arriba?</p> : null}
            <div className="flex flex-wrap gap-2">
              {bloque.fuera ? (
                <Button type="button" size="sm" variant="outline" className={boton} onClick={() => { cambiar(bloque.id, { fuera: false }); enfocar(bloque.id); }}>Incluir</Button>
              ) : (
                <Button type="button" size="sm" variant="outline" className={boton} aria-expanded={abierto === bloque.id} aria-label={`${abierto === bloque.id ? "Cerrar" : "Abrir"} ${bloque.titulo}`} onClick={() => setAbierto(abierto === bloque.id ? null : bloque.id)}>
                  {abierto === bloque.id ? "Cerrar" : "Abrir"}
                </Button>
              )}
              {i > 0 ? <Button type="button" size="sm" variant="outline" className={boton} aria-label={`Unir ${bloque.titulo} con el de arriba`} onClick={() => unir(i)}>Unir arriba</Button> : null}
              {bloque.fuera ? null : (
                <Button type="button" size="sm" variant="ghost" className={boton} aria-label={`Descartar ${bloque.titulo}`} onClick={() => { cambiar(bloque.id, { fuera: true }); enfocar(bloque.id); }}>Descartar</Button>
              )}
            </div>
          </li>
        ))}
      </ol>
      {saliendo ? (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border p-3 text-sm">
          <span className="flex-1">Se pierde lo que revisaste.</span>
          <Button type="button" size="sm" variant="outline" className={boton} onClick={() => setSaliendo(false)} autoFocus>Seguir</Button>
          <Button type="button" size="sm" variant="destructive" className={boton} onClick={onCerrar}>Salir</Button>
        </div>
      ) : null}
    </VentanaDeFormulario>
  );
}

function GuionEnRevision({ bloque, variosJuntos, abierto, onCambiar, onSeparar }: {
  bloque: EnRevision;
  variosJuntos: boolean;
  abierto: boolean;
  onCambiar: (cambios: Partial<Bloque>) => void;
  /** Falso si por ahí no se puede. */
  onSeparar: (donde: number) => boolean;
}) {
  const campo = useRef<HTMLTextAreaElement>(null);
  const [sinCorte, setSinCorte] = useState(false);
  const { repetido, clase, numero } = bloque;
  const problema = problemaDe(bloque);
  return (
    <>
      <div className="flex items-center gap-2">
        <span className="cifra w-6 shrink-0 text-sm text-muted-foreground">{num(numero)}</span>
        <Input
          className="h-11 min-w-0 flex-1 sm:h-9"
          aria-label={`Título del guion ${num(numero)}`}
          value={bloque.titulo}
          maxLength={80}
          onChange={(e) => onCambiar({ titulo: e.target.value })}
          // Enter guardaría todo el documento a medio revisar.
          onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
        />
        {noSeGrabo(bloque.notas) ? <Badge variant="alerta">No se grabó</Badge> : null}
        {/* Del que no se va a guardar no se escoge nada. */}
        {decisionDe(bloque) === "el_que_esta" && repetido?.donde !== "libre" ? null : <EscogerClase className="w-auto shrink-0" etiqueta={`Qué es ${bloque.titulo}`} valor={clase} onCambiar={(nueva) => onCambiar({ clase: nueva, claseElegida: true })} />}
      </div>
      {abierto ? (
        <div className="space-y-2">
          <textarea
            ref={campo}
            className={`${campoTexto} min-h-48`}
            aria-label={`Texto del guion ${num(numero)}`}
            value={bloque.texto}
            onChange={(e) => { setSinCorte(false); onCambiar({ texto: e.target.value }); }}
          />
          <Button type="button" size="sm" variant="outline" className={boton} onClick={() => setSinCorte(!onSeparar(campo.current?.selectionStart ?? 0))}>Separar</Button>
          <ErrorDeAccion error={sinCorte ? "Pon el cursor donde empieza el otro guion." : null} />
        </div>
      ) : (
        <p className="line-clamp-2 text-sm break-words text-muted-foreground">{bloque.texto.slice(0, 240)}</p>
      )}
      {variosJuntos ? <p className="text-sm text-tono-alerta">Es mucho más largo que los demás. ¿Trae varios?</p> : null}
      {repetido ? (
        <label className="block space-y-1 text-sm">
          <span className="block">{DONDE[repetido.donde].aviso}{EN_QUE[repetido.por](repetido.titulo)}</span>
          <select className={`${campoSelect} h-11 sm:h-9`} value={decisionDe(bloque) ?? ""} onChange={(e) => onCambiar({ decision: (e.target.value || undefined) as Decision | undefined })}>
            {repetido.por === "texto" ? null : <option value="">Elegir</option>}
            <option value="el_que_esta">{DONDE[repetido.donde].dejar}</option>
            <option value="este_tambien">Agregar este también</option>
          </select>
        </label>
      ) : null}
      {problema ? <p className="text-sm text-destructive">{problema}</p> : null}
    </>
  );
}
