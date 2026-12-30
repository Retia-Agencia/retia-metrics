"use client";

import { useRef, useState } from "react";
import { Enlace } from "@/components/enlace";
import { seguirSinAplicar, useCambiosSinAplicar } from "@/components/cambios-sin-aplicar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { guardarNormaAccion, retomarNormaAccion } from "@/app/(app)/media/parrilla/acciones";
import { sumarDias } from "@/lib/dias-habiles";
import { fecha } from "@/lib/format";
import type { CreadorConParrilla, TipoVista } from "@/lib/media/cargar-normas";
import { loQueVuelveSin, normaVigente } from "@/lib/media/espacios-del-dia";
import { hrefDeAjustes } from "@/lib/media/pestanas";
import { agregarEspacio, pasarAlLunes, porHora, repetirElLunes, type Semana } from "@/lib/media/semana";
import { cn } from "@/lib/utils";
import { CuadriculaDeSemana } from "./cuadricula-de-semana";
import { ErrorDeAccion, Etiqueta, campoSelect, useAccionDeMedia } from "./dialogo-de-media";
import { NormasPuestas } from "./normas-puestas";
import { Bloque, Vacio } from "./piezas-para-editar";
import { PideContraEdita, RepartoDeSemana } from "./reparto-de-semana";
import { tinteDeTipo } from "./tinte-de-tipo";

const comoSeGuarda = (semana: Semana) =>
  JSON.stringify(porHora(semana).map(({ id, nombre, hora, tipoPorDia }) => [id, nombre.trim(), hora, tipoPorDia]));

const deDedo = "min-h-11 sm:min-h-9";

/** La semana de un creador: se arma, dice qué pide y se aplica desde una fecha. Debajo, lo que ya está puesto. */
export function NormasDelCreador({ creador, tipos, hoy }: { creador: CreadorConParrilla; tipos: TipoVista[]; hoy: string }) {
  const { normas } = creador.parrilla;
  const { pendiente, error, correr } = useAccionDeMedia();
  const [desde, setDesde] = useState(hoy);
  // Nulo mientras nadie lo toca: ahí va el fin de la semana de la que se parte, para que corregir una temporada no la vuelva fija.
  const [hastaEscogida, setHastaEscogida] = useState<string | null>(null);
  // La que se abrió con «Cambiar»: se le pueden mover las dos fechas.
  const [abiertaId, setAbiertaId] = useState<string | null>(null);
  // Nulo mientras nadie ha tocado nada: ahí se ve la semana de la que se parte.
  const [borrador, setBorrador] = useState<Semana | null>(null);
  const editor = useRef<HTMLDivElement>(null);
  const activos = tipos.filter((tipo) => tipo.activo);
  // Sin escoger, o si el escogido se desactivó, va el primero. Nulo es «Dejar libre».
  const [elegido, setElegido] = useState<string | null>();
  const escogido = elegido === null || activos.some((tipo) => tipo.id === elegido) ? elegido! : (activos[0]?.id ?? null);

  const abierta = normas.find((norma) => norma.id === abiertaId);
  const base = abierta ?? normaVigente(normas, desde);
  const laDeHoy = normaVigente(normas, hoy);
  // Si empieza ese mismo día se cambia ella; si venía de antes, se pone otra que la releva.
  const seCambia = abierta ?? (base?.desde === desde ? base : undefined);
  const hastaDeBase = base?.hasta ?? "";
  const hasta = hastaEscogida ?? hastaDeBase;
  const rige = base?.espacios ?? [];
  const semana = borrador ?? rige;
  const cambianCasillas = comoSeGuarda(semana) !== comoSeGuarda(rige);
  const cambianFechas = hasta !== hastaDeBase || (seCambia !== undefined && desde !== seCambia.desde);
  // Acortar una que venía de antes no sirve sin tocar casillas: al terminar la nueva, vuelve la misma.
  const vuelveLaMisma = !seCambia && !cambianCasillas && cambianFechas && hasta !== "" && normaVigente(normas, sumarDias(hasta, 1)) === base;
  // Solo se corrió la fecha: la semana que se estaba viendo empieza (o sigue) ese día. Con casillas tocadas, la nueva la releva.
  const soloLaFecha = !cambianCasillas && hasta === hastaDeBase;
  const porMover = soloLaFecha && base && (abierta ? desde !== "" && desde !== abierta.desde : base === laDeHoy && desde > hoy) ? base : undefined;
  const cambio = cambianCasillas || porMover !== undefined || (cambianFechas && !vuelveLaMisma);
  const enMedio = porMover && normas.find((norma) => norma !== porMover && norma.desde > hoy && norma.desde > porMover.desde && norma.desde < desde);
  const mientras = porMover ? loQueVuelveSin(normas, porMover, porMover.desde < hoy ? hoy : porMover.desde, sumarDias(desde, -1)) : [];
  useCambiosSinAplicar(cambio);
  // Dos que empiezan el mismo día: manda la que termina primero (`normaVigente`).
  const siguiente = normas.find((norma) => norma !== seCambia && (norma.desde === desde
    ? norma.hasta !== null && (!hasta || norma.hasta < hasta)
    : norma.desde > desde && (!hasta || norma.desde <= hasta)));

  const esDelCreador = (tipoId: string) => tipos.some((tipo) => tipo.id === tipoId && tipo.clase === "la_sube_el_creador");
  const conLoSuyoElLunes = pasarAlLunes(semana, esDelCreador);

  function moverDesde(dia: string) {
    if (!cambianCasillas) setBorrador(null);
    setDesde(dia);
  }

  function partirDe(norma: { id: string; desde: string } | null) {
    setAbiertaId(norma?.id ?? null);
    setDesde(norma?.desde ?? hoy);
    setHastaEscogida(null);
    setBorrador(null);
  }

  return (
    <>
      <div ref={editor} tabIndex={-1} className="scroll-mt-20 rounded-xl outline-none">
        <Bloque
          titulo={`La semana de ${creador.nombre}`}
          descripcion={semana.length > 0 ? "Escoge un tipo y toca las casillas donde va. Tocarla otra vez la deja libre." : undefined}
        >
          {semana.length === 0 ? (
            <Vacio>
              {creador.nombre} no tiene espacios para publicar en esa fecha. Un espacio es una hora del día en la que sale un contenido. Agrega el primero
              {creador.otrasSemanas.length > 0 ? " o copia la semana de otro creador" : ""}, toca los días en que se publica y aplícalo.
            </Vacio>
          ) : (
            <>
              {activos.length === 0 ? (
                <Vacio>Para llenar las casillas falta un tipo de contenido, como un reel o un carrusel. <Enlace precarga="al-pasar" href={hrefDeAjustes("tipos")} className="underline underline-offset-4">Crea el primero</Enlace>.</Vacio>
              ) : (
                <div role="group" aria-label="Qué poner al tocar una casilla" className="flex flex-wrap gap-2">
                  {[...activos.map((tipo) => ({ id: tipo.id as string | null, nombre: tipo.nombre })), { id: null, nombre: "Dejar libre" }].map(({ id, nombre }) => (
                    <button
                      key={id ?? "libre"}
                      type="button"
                      aria-pressed={escogido === id}
                      onClick={() => setElegido(id)}
                      className={cn(
                        deDedo,
                        "rounded-full px-4 text-sm font-medium ring-inset outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                        id ? tinteDeTipo(tipos, id) : "border border-dashed text-muted-foreground",
                        escogido === id && "ring-2 ring-current",
                      )}
                    >
                      {nombre}
                    </button>
                  ))}
                </div>
              )}
              <CuadriculaDeSemana semana={semana} tipos={tipos} tipoEscogido={escogido} alCambiar={setBorrador} />
            </>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" className={deDedo} onClick={() => setBorrador(agregarEspacio(semana, crypto.randomUUID()))}>Agregar espacio</Button>
            {semana.length > 0 ? (
              <Button type="button" variant="outline" className={deDedo} onClick={() => setBorrador(repetirElLunes(semana))}>Repetir el lunes hasta el viernes</Button>
            ) : null}
            {conLoSuyoElLunes ? (
              <Button type="button" variant="outline" className={deDedo} onClick={() => setBorrador(conLoSuyoElLunes)}>Pasar lo del creador al lunes</Button>
            ) : null}
            {creador.otrasSemanas.length > 0 ? (
              <select
                aria-label="Copiar la semana de otro creador"
                className={cn(campoSelect, deDedo, "w-auto max-w-full")}
                value=""
                onChange={(e) => {
                  const otra = creador.otrasSemanas.find((o) => o.id === e.target.value);
                  if (otra && seguirSinAplicar()) setBorrador(otra.semana.map((espacio) => ({ ...espacio, id: crypto.randomUUID() })));
                }}
              >
                <option value="">Copiar la semana de…</option>
                {creador.otrasSemanas.map((otra) => <option key={otra.id} value={otra.id}>{otra.nombre}</option>)}
              </select>
            ) : null}
          </div>

          <RepartoDeSemana semana={semana} tipos={tipos} alCambiar={setBorrador} />

          <form
            className="space-y-3 border-t pt-4"
            onSubmit={(e) => {
              e.preventDefault();
              correr(
                () => porMover && porMover.desde < hoy
                  ? retomarNormaAccion(porMover.id, desde)
                  : guardarNormaAccion({ creadorId: creador.id, normaId: (porMover ?? seCambia)?.id, desde, hasta: hasta || null, espacios: semana }),
                porMover ? "Semana movida" : "Semana aplicada",
              );
            }}
          >
            <PideContraEdita creador={creador} semana={semana} antes={rige} tipos={tipos} desde={desde} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Etiqueta texto="Rige desde">
                <Input type="date" className="h-11 sm:h-9" min={hoy} value={desde} onChange={(e) => moverDesde(e.target.value)} required />
              </Etiqueta>
              <Etiqueta texto="Hasta (opcional)" ayuda="Al terminar vuelve la semana anterior. Sin fecha, rige hasta que pongas otra.">
                <Input type="date" className="h-11 sm:h-9" min={desde} value={hasta} onChange={(e) => setHastaEscogida(e.target.value)} />
              </Etiqueta>
            </div>
            {porMover ? (
              <p className="text-sm text-muted-foreground">
                {porMover.desde < hoy ? `Esta semana se detiene desde hoy y sigue el ${fecha(desde)}.` : `Esta semana ya no empieza el ${fecha(porMover.desde)}, sino el ${fecha(desde)}.`}
                {mientras.length === 0 ? "" : mientras.some(({ espacios }) => espacios.length > 0) ? " Mientras tanto vuelve la anterior." : enMedio ? ` Mientras tanto solo rige la que empieza el ${fecha(enMedio.desde)}.` : " Mientras tanto no se publica nada."}
              </p>
            ) : null}
            {seCambia && !porMover ? <p className="text-sm text-muted-foreground">Estás cambiando la semana que ya estaba puesta desde el {fecha(seCambia.desde)}.</p> : null}
            {vuelveLaMisma ? <p className="text-sm text-muted-foreground">Esta semana ya venía puesta y sigue después de esa fecha. Para que pare, pon otra desde el día siguiente.</p> : null}
            {cambio && siguiente ? <p className="text-sm text-muted-foreground">El {fecha(siguiente.desde)} empieza otra semana que ya estaba puesta y toma su lugar.</p> : null}
            <ErrorDeAccion error={error} />
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" className={deDedo} disabled={pendiente || !cambio}>
                {!desde ? "Aplicar" : porMover ? `Mover al ${fecha(desde)}` : `Aplicar desde el ${fecha(desde)}`}
              </Button>
              {cambio || abierta ? <Button type="button" variant="ghost" className={deDedo} onClick={() => partirDe(null)}>{cambio ? "Descartar cambios" : "Volver a la de hoy"}</Button> : <span className="text-sm text-muted-foreground">{base && base !== laDeHoy ? `Estás viendo la semana que rige el ${fecha(desde)}.` : "No has cambiado nada."}</span>}
            </div>
          </form>
        </Bloque>
      </div>

      <NormasPuestas
        creador={creador}
        tipos={tipos}
        hoy={hoy}
        alEditar={(norma) => {
          if (!seguirSinAplicar()) return;
          partirDe(norma);
          // El editor está más arriba: sin llevar ahí el foco, parece que el botón no hizo nada.
          editor.current?.focus();
        }}
      />
    </>
  );
}
