"use client";

import { useRef, useState } from "react";
import { guardarDocumentoAccion, guionesParaCompararAccion } from "@/app/(app)/media/grabaciones/acciones-documento";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { num } from "@/lib/format";
import type { EntradaDocumento } from "@/lib/media/documento-de-guiones";
import { buscarRepetido, videoDeReferencia, type GuionExistente, type Repetido } from "@/lib/media/guiones-repetidos";
import { claveDeVideo, leerLinks } from "@/lib/media/links-de-video";
import { noSeGrabo } from "@/lib/media/notas-de-guion";
import { ORIGENES_DE_GUION, type OrigenDeGuion } from "@/lib/media/origenes-de-guion";
import { pareceVarios, partirBloque, separarDocumento, unirBloques, type BloqueDeDocumento } from "@/lib/media/separar-documento";
import { cn } from "@/lib/utils";
import { EscogerClase } from "./clase-de-guion";
import { campoSelect, campoTexto, ErrorDeAccion, Etiqueta, useAccionDeMedia } from "./dialogo-de-media";
import { NOMBRE_DE_ORIGEN } from "./formularios-de-ficha";
import { VentanaDeFormulario } from "./ventana-de-formulario";

/** Qué hacer con uno que ya está escrito: dejar el que está o agregar este también. */
type Decision = "el_que_esta" | "este_tambien";
type Bloque = BloqueDeDocumento & { id: string; decision?: Decision; /** La persona dijo qué es. */ claseElegida?: boolean };
type EnRevision = Bloque & { repetido: Repetido | null; /** Entre los que van. */ numero: number };

const EN_QUE: Record<Repetido["por"], (titulo: string) => string> = {
  texto: (titulo) => `: «${titulo}»`,
  video: (titulo) => `, con el mismo video de referencia: «${titulo}»`,
  titulo: () => ", con ese título y otro texto",
};

/** Un link corto no dice cuál es el video: se avisa, para que la persona pegue el largo. */
const linkQueNoSirve = (notas: readonly string[]) => (videoDeReferencia(notas) ? undefined : leerLinks(notas.join("\n")).rechazados[0]?.razon);

const claveDelVideo = (notas: readonly string[]) => {
  const link = videoDeReferencia(notas);
  return link && claveDeVideo(link);
};
const paraComparar = ({ titulo, texto, notas }: BloqueDeDocumento) => ({ titulo, texto, video: claveDelVideo(notas) });

/** Las notas sin la del link que ya queda en el video del guion. Si hay otro link, ese sí queda. */
const sinSuVideo = (notas: readonly string[]) => notas.filter((nota) => claveDelVideo([nota]) === null || claveDelVideo([nota]) !== claveDelVideo(notas));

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

/** Con el mismo texto no se pierde nada al dejar el que está. Si solo coincide el título, decide la persona. */
const decisionDe = ({ repetido, decision }: EnRevision) => (repetido ? decision ?? (repetido.por === "texto" ? "el_que_esta" : undefined) : "este_tambien");

function problemaDe(bloque: EnRevision): string | null {
  if (decisionDe(bloque) === undefined) return "Elige qué hacer con este.";
  if (decisionDe(bloque) === "el_que_esta") return null;
  if (bloque.texto.trim() === "") return "No tiene texto. Escríbelo o descártalo.";
  if (bloque.titulo.trim() === "") return "Ponle un título.";
  return bloque.texto.trim().length > TEXTO_MAXIMO ? "Pasa de 20.000 caracteres. Sepáralo." : null;
}

/** Pegar el documento de guiones de un día, revisar cómo quedó separado y guardarlos todos en la grabación. */
export function PegarDocumento({ grabacionId, onCerrar }: { grabacionId: string; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const [texto, setTexto] = useState("");
  const [origen, setOrigen] = useState<OrigenDeGuion | "">("");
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
          <textarea className={`${campoTexto} h-[40dvh] min-h-40`} value={texto} onChange={(e) => setTexto(e.target.value)} required autoFocus />
        </Etiqueta>
        <Etiqueta texto="De dónde salieron">
          <select className={`${campoSelect} h-11 sm:h-9`} value={origen} onChange={(e) => setOrigen(e.target.value as OrigenDeGuion | "")} required>
            <option value="">Elegir</option>
            {ORIGENES_DE_GUION.map((o) => <option key={o} value={o}>{NOMBRE_DE_ORIGEN[o]}</option>)}
          </select>
        </Etiqueta>
      </VentanaDeFormulario>
    );
  }
  return <Revisar grabacionId={grabacionId} origen={origen as OrigenDeGuion} inicial={revision.bloques} contra={revision.existentes} onCerrar={onCerrar} />;
}

function Revisar({ grabacionId, origen, inicial, contra, onCerrar }: { grabacionId: string; origen: OrigenDeGuion; inicial: Bloque[]; contra: GuionExistente[]; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const [bloques, setBloques] = useState(inicial);
  const [existentes, setExistentes] = useState(contra);
  const [abierto, setAbierto] = useState<string | null>(inicial.length === 1 ? inicial[0].id : null);
  const [saliendo, setSaliendo] = useState(false);
  const lista = useRef<HTMLOListElement>(null);

  const revisados = bloques.reduce<EnRevision[]>((antes, bloque) => {
    const dentroAntes = antes.filter((otro) => !otro.fuera);
    // Contra uno que no se va a agregar no hay repetido: se perderían los dos.
    const van = dentroAntes.filter((otro) => decisionDe(otro) !== "el_que_esta");
    const este = { ...bloque, repetido: bloque.fuera ? null : buscarRepetido(paraComparar(bloque), existentes, van.map(paraComparar)), numero: dentroAntes.length + 1 };
    // Si el documento no dice qué es, vale lo que ya se sabía del que está.
    const laQueTenia = !este.claseElegida && este.clase === "guion" && decisionDe(este) === "el_que_esta" ? existentes.find((otro) => otro.id === este.repetido?.id)?.clase : undefined;
    return [...antes, { ...este, clase: laQueTenia ?? este.clase }];
  }, []);
  const dentro = revisados.filter((bloque) => !bloque.fuera);
  const nuevos = dentro.filter((bloque) => decisionDe(bloque) === "este_tambien");
  const seLleva = (bloque: EnRevision) => (decisionDe(bloque) === "el_que_esta" && bloque.repetido?.donde === "libre" ? bloque.repetido.id : null);
  const total = nuevos.length + new Set(dentro.map(seLleva).filter(Boolean)).size;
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
    setBloques([...bloques.slice(0, i - 1), { ...arriba, ...unirBloques(arriba, abajo), decision: undefined }, ...bloques.slice(i + 1)]);
    enfocar(arriba.id);
  };
  const separar = (i: number, donde: number) => {
    const partes = partirBloque(bloques[i], donde);
    if (!partes) return false;
    const segundo = conId(partes[1]);
    setBloques([...bloques.slice(0, i), { ...bloques[i], ...partes[0], decision: undefined }, segundo, ...bloques.slice(i + 1)]);
    setAbierto(segundo.id);
    enfocar(segundo.id);
    return true;
  };
  const guardar = async () => {
    const resultado = await guardarDocumentoAccion(grabacionId, {
      origen,
      guiones: dentro.flatMap((bloque): EntradaDocumento["guiones"] => {
        const id = seLleva(bloque);
        if (id) return [{ yaEstaba: true, id, clase: bloque.clase, notas: bloque.notas.join("\n") }];
        if (decisionDe(bloque) !== "este_tambien") return [];
        const { titulo, texto, clase, repetido } = bloque;
        return [{ yaEstaba: false, titulo, texto, clase, notas: sinSuVideo(bloque.notas).join("\n"), video: videoDeReferencia(bloque.notas)?.url ?? null, aunqueSeRepita: repetido !== null }];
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
      onEnviar={() => accion.correr(guardar, "Guiones agregados", onCerrar)}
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
            {bloque.notas.length > 0 ? <p className="text-xs break-all text-muted-foreground">{decisionDe(bloque) === "el_que_esta" && !seLleva(bloque) ? "Notas (no se guardan)" : "Notas"}: {bloque.notas.join(" · ")}</p> : null}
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
