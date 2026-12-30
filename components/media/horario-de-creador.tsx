"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Enlace } from "@/components/enlace";
import { seguirSinAplicar, useCambiosSinAplicar } from "@/components/cambios-sin-aplicar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { guardarNormaAccion, retomarNormaAccion } from "@/app/(app)/media/parrilla/acciones";
import { sumarDias } from "@/lib/dias-habiles";
import { fecha, num } from "@/lib/format";
import { capacidadesVigentes } from "@/lib/media/capacidad-de-edicion";
import type { CreadorConParrilla, NormasVista, TipoVista } from "@/lib/media/cargar-normas";
import { loQueVuelveSin, normaVigente } from "@/lib/media/espacios-del-dia";
import { hrefDeAjustes, hrefDeParrilla, type PedidoDeParrilla } from "@/lib/media/pestanas";
import { agregarEspacio, cuantosPorTipo, pasarAlLunes, porHora, repetirElLunes, type Semana } from "@/lib/media/semana";
import { useCerrarFicha } from "@/lib/navegacion/historial";
import { cn } from "@/lib/utils";
import { CuadriculaDeSemana } from "./cuadricula-de-semana";
import { DialogoDeMedia, ErrorDeAccion, Etiqueta, campoSelect, useAccionDeMedia } from "./dialogo-de-media";
import { DialogoDeUnDia } from "./dialogo-de-un-dia";
import { MenuDeMas } from "./menu-de-mas";
import { NormasPuestas } from "./normas-puestas";
import { EncargadoDelCreador } from "./tipos-y-reglas";

const comoSeGuarda = (semana: Semana) =>
  JSON.stringify(porHora(semana).map(({ id, nombre, hora, tipoPorDia }) => [id, nombre.trim(), hora, tipoPorDia]));

const deDedo = "min-h-11 sm:min-h-9";
const ENLACE = "rounded-lg underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

/**
 * La ventana «Horario de X» (`?horario=`): a qué horas publica cada día y con qué contenido, desde una fecha. Lo de vez en
 * cuando va detrás de «⋯». `pedido` es la semana que queda debajo al cerrar.
 */
export function HorarioDeCreador({ creador, creadores, tipos, personas, hoy, pedido }: { creador: CreadorConParrilla; hoy: string; pedido: PedidoDeParrilla } & Pick<NormasVista, "creadores" | "tipos" | "personas">) {
  const { normas } = creador.parrilla;
  const router = useRouter();
  const cerrarFicha = useCerrarFicha();
  const { pendiente, error, correr } = useAccionDeMedia();
  const [unDia, setUnDia] = useState(false);
  const [conFin, setConFin] = useState(false);
  const [desde, setDesde] = useState(hoy);
  // Nulo mientras nadie lo toca: ahí va el fin de la semana de la que se parte, para que corregir una temporada no la vuelva fija.
  const [hastaEscogida, setHastaEscogida] = useState<string | null>(null);
  // La que se abrió con «Cambiar»: se le pueden mover las dos fechas.
  const [abiertaId, setAbiertaId] = useState<string | null>(null);
  // Nulo mientras nadie ha tocado nada: ahí se ve la semana de la que se parte.
  const [borrador, setBorrador] = useState<Semana | null>(null);
  const editor = useRef<HTMLDivElement>(null);
  const activos = tipos.filter((tipo) => tipo.activo);

  const abierta = normas.find((norma) => norma.id === abiertaId);
  const base = abierta ?? normaVigente(normas, desde);
  const laDeHoy = normaVigente(normas, hoy);
  // Si empieza ese mismo día se cambia ella; si venía de antes, se pone otra que la releva.
  const seCambia = abierta ?? (base?.desde === desde ? base : undefined);
  const hastaDeBase = base?.hasta ?? "";
  const hasta = hastaEscogida ?? hastaDeBase;
  const rige = base?.espacios ?? [];
  const semana = borrador ?? rige;
  // Una hora nueva sin ningún día no publica nada: todavía no es un cambio que aplicar.
  const porGuardar = semana.filter(({ id, tipoPorDia }) => Object.keys(tipoPorDia).length > 0 || rige.some((espacio) => espacio.id === id));
  const cambianCasillas = comoSeGuarda(porGuardar) !== comoSeGuarda(rige);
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
  const verFin = conFin || hasta !== "";

  const otroPunto = borrador !== null || abierta !== undefined || desde !== hoy || hastaEscogida !== null;

  const cerrar = () => cerrarFicha(hrefDeParrilla("semana", pedido));

  function moverDesde(dia: string) {
    if (comoSeGuarda(semana) === comoSeGuarda(rige)) setBorrador(null);
    setDesde(dia);
  }

  function partirDe(norma: { id: string; desde: string } | null) {
    setAbiertaId(norma?.id ?? null);
    setDesde(norma?.desde ?? hoy);
    setHastaEscogida(null);
    setBorrador(null);
  }

  return (
    <DialogoDeMedia titulo={`Horario de ${creador.nombre}`} ancha onCerrar={() => { if (seguirSinAplicar()) cerrar(); }}>
      {creadores.length > 1 ? (
        <select
          aria-label="Creador"
          className={cn(campoSelect, "h-11 sm:h-9 sm:w-60")}
          value={creador.id}
          onChange={(e) => { if (seguirSinAplicar()) router.replace(hrefDeParrilla("semana", { ...pedido, horario: e.target.value }), { scroll: false }); }}
        >
          {creadores.map(({ id, nombre }) => <option key={id} value={id}>{nombre}</option>)}
        </select>
      ) : null}

      <div ref={editor} tabIndex={-1} className="space-y-2 outline-none">
        {activos.length === 0 ? (
          <p className="text-sm">Falta un tipo de contenido, como un reel. <Enlace precarga="al-pasar" href={hrefDeAjustes("tipos")} className={ENLACE}>Crear el primero</Enlace></p>
        ) : null}
        {semana.length > 0 ? <CuadriculaDeSemana semana={semana} tipos={tipos} alCambiar={setBorrador} /> : null}
        <div className="flex items-center justify-between gap-2">
          <Button type="button" variant="outline" className={deDedo} onClick={() => setBorrador(agregarEspacio(semana, crypto.randomUUID()))}>Agregar una hora</Button>
          <MenuDeMas
            nombre={`horario de ${creador.nombre}`}
            acciones={[
              ...(semana.length > 0 ? [{ texto: "Repetir el lunes hasta el viernes", alPulsar: () => setBorrador(repetirElLunes(semana)) }] : []),
              ...(conLoSuyoElLunes ? [{ texto: "Pasar lo del creador al lunes", alPulsar: () => setBorrador(conLoSuyoElLunes) }] : []),
              ...(activos.length > 0 ? [{ texto: "Cambiar un solo día", alPulsar: () => setUnDia(true) }] : []),
              ...(verFin ? [] : [{ texto: "Ponerle fecha de fin", alPulsar: () => setConFin(true) }]),
              ...creador.otrasSemanas.map((otra) => ({
                texto: `Copiar el de ${otra.nombre}`,
                alPulsar: () => { if (seguirSinAplicar()) setBorrador(otra.semana.map((espacio) => ({ ...espacio, id: crypto.randomUUID() }))); },
              })),
            ]}
          />
        </div>
      </div>

      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          correr(
            () => porMover && porMover.desde < hoy
              ? retomarNormaAccion(porMover.id, desde)
              : guardarNormaAccion({ creadorId: creador.id, normaId: (porMover ?? seCambia)?.id, desde, hasta: hasta || null, espacios: semana }),
            "Horario aplicado",
            cerrar,
          );
        }}
      >
        <PideContraEdita creador={creador} semana={semana} tipos={tipos} desde={desde} />
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-40 flex-1">
            <Etiqueta texto="Desde">
              <Input type="date" className="h-11 sm:h-9" min={hoy} value={desde} onChange={(e) => moverDesde(e.target.value)} required />
            </Etiqueta>
          </div>
          {verFin ? (
            <div className="min-w-40 flex-1">
              <Etiqueta texto="Hasta">
                <Input type="date" className="h-11 sm:h-9" min={desde} value={hasta} onChange={(e) => setHastaEscogida(e.target.value)} />
              </Etiqueta>
            </div>
          ) : null}
          <Button type="submit" className={cn(deDedo, "flex-1")} disabled={pendiente || !cambio}>Aplicar</Button>
        </div>
        {porMover ? (
          <p className="text-sm text-muted-foreground">
            {porMover.desde < hoy ? `Este horario se detiene hoy y sigue el ${fecha(desde)}.` : `Este horario ya no empieza el ${fecha(porMover.desde)}, sino el ${fecha(desde)}.`}
            {mientras.length === 0 ? "" : mientras.some(({ espacios }) => espacios.length > 0) ? " Mientras tanto vuelve el anterior." : enMedio ? ` Mientras tanto solo rige el que empieza el ${fecha(enMedio.desde)}.` : " Mientras tanto no se publica nada."}
          </p>
        ) : null}
        {!cambio && base && base !== laDeHoy ? <p className="text-sm text-muted-foreground">Este es el horario que empieza el {fecha(base.desde)}. Cambia algo para aplicarlo.</p> : null}
        {vuelveLaMisma ? <p className="text-sm text-muted-foreground">Este horario ya venía puesto y sigue después de esa fecha. Para que pare, pon otro desde el día siguiente.</p> : null}
        {cambio && siguiente ? <p className="text-sm text-muted-foreground">El {fecha(siguiente.desde)} empieza otro que ya estaba puesto y toma su lugar.</p> : null}
        <ErrorDeAccion error={error} />
        {otroPunto ? <Button type="button" variant="ghost" className={deDedo} disabled={pendiente} onClick={() => { partirDe(null); setConFin(false); }}>{cambio ? "Descartar cambios" : "Volver al de hoy"}</Button> : null}
      </form>

      <NormasPuestas
        creador={creador}
        tipos={tipos}
        hoy={hoy}
        alEditar={(norma) => {
          if (!seguirSinAplicar()) return;
          partirDe(norma);
          // La rejilla está más arriba: sin llevar ahí el foco, parece que el botón no hizo nada.
          editor.current?.focus();
        }}
      />
      <EncargadoDelCreador creador={creador} personas={personas} />

      {unDia ? <DialogoDeUnDia creador={creador} tipos={tipos} hoy={hoy} onCerrar={() => setUnDia(false)} /> : null}
    </DialogoDeMedia>
  );
}

/** Lo que el horario pide contra lo que sus editores entregan. Lo que se diseña o sube el creador no les pide nada. */
function PideContraEdita({ creador, semana, tipos, desde }: { creador: CreadorConParrilla; semana: Semana; tipos: TipoVista[]; desde: string }) {
  const cuenta = cuantosPorTipo(semana);
  const suma = (suyos: readonly TipoVista[]) => suyos.reduce((total, tipo) => total + (cuenta.get(tipo.id) ?? 0), 0);
  const [salen, porEditar] = [suma(tipos), suma(tipos.filter((tipo) => tipo.clase === "se_edita"))];
  const editan = capacidadesVigentes(creador.capacidades, desde).reduce((total, fila) => total + fila.videosPorDia * fila.diasQueEdita.length, 0);
  const noAlcanza = porEditar > editan;
  return (
    <p className={cn("text-sm", noAlcanza ? "font-medium text-tono-alerta" : "text-muted-foreground")}>
      {num(salen)} por semana{porEditar === 0 || salen === porEditar ? "" : `, ${num(porEditar)} por editar`}{porEditar === 0 ? "" : ` · se editan ${num(editan)}`}
      {noAlcanza ? <>. <Enlace precarga="al-pasar" href={hrefDeAjustes("editores")} className={ENLACE}>Cambiar cuánto se edita</Enlace></> : null}
    </p>
  );
}
