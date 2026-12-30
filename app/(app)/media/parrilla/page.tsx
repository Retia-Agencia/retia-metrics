import { Suspense, type ReactNode } from "react";
import { notFound } from "next/navigation";
import { CalendarDays } from "lucide-react";
import { paginaConRol } from "@/lib/auth/page-guards";
import { rolDeVista } from "@/lib/auth/vista";
import { esRolValido, trabajaContenido, type Rol } from "@/lib/auth/roles";
import { db } from "@/lib/db";
import { lunesDe, sumarDias, ultimoDiaDelMes } from "@/lib/dias-habiles";
import { hoyEnBogota, rangoLegible } from "@/lib/format";
import { cargarNormas } from "@/lib/media/cargar-normas";
import { cargarMes, cargarSemana } from "@/lib/media/cargar-parrilla";
import { horarioAbierto, hrefDeAjustes, hrefDeParrilla, vistaDeParrilla, type PedidoDeParrilla, type VistaDeParrilla } from "@/lib/media/pestanas";
import type { QuienesSeVen } from "@/lib/media/tipos-de-parrilla";
import { nombreDelMes } from "@/lib/queries/metas";
import { Enlace } from "@/components/enlace";
import { ChipsDeCreadores } from "@/components/media/chips-de-creadores";
import { LeyendaDeEspacios } from "@/components/media/estado-de-espacio";
import { HorarioDeCreador } from "@/components/media/horario-de-creador";
import { CierreDelMes, MesDeParrilla } from "@/components/media/mes-de-parrilla";
import { FlechasDePeriodo, VistasDeParrilla } from "@/components/media/navegacion-de-parrilla";
import { Pestanas } from "@/app/(app)/media/pestanas";
import { PiezaAbierta } from "@/app/(app)/media/pieza-abierta";
import { Vacio } from "@/components/media/piezas-para-editar";
import { MoviendoVideo, SemanaDeParrilla } from "@/components/media/semana-de-parrilla";
import { PageShell } from "@/components/page-shell";
import { Button } from "@/components/ui/button";

type Entrada = { userId: string; rol: Rol; pedido: Record<string, string | undefined>; hoy: string };

const VISTAS: Record<VistaDeParrilla, (entrada: Entrada) => Promise<ReactNode>> = { semana: Semana, mes: Mes };

const SIN_CREADORES = <Vacio>Todavía no hay creadores activos. <Enlace precarga="al-pasar" href={hrefDeAjustes("creadores")} className="text-marca-texto underline underline-offset-4">Agrégalos en Ajustes</Enlace>.</Vacio>;

/** Media › Parrilla (tickets 326, 334 y 588): la misma guarda que /media. Cada `vista` trae su cargador. */
export default async function ParrillaPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | undefined>>;
}) {
  const session = await paginaConRol("media", "gerente");
  const rol = await rolDeVista(session);
  if (!esRolValido(rol) || !trabajaContenido(rol)) notFound();

  const pedido = (await searchParams) ?? {};

  return (
    <PageShell titulo="Media">
      <div className="space-y-4">
        <Pestanas tab="parrilla" actor={{ id: session.user.id, rol }} />
        {await VISTAS[vistaDeParrilla(pedido.vista)]({ userId: session.user.id, rol, pedido, hoy: hoyEnBogota() })}
      </div>
    </PageShell>
  );
}

const filtroDe = ({ creador, encargado }: Entrada["pedido"]): PedidoDeParrilla => ({ creador, encargado });

/** De quién, qué periodo y el horario: lo único que va arriba. */
function Cabecera({ vista, periodo, quienes: { creadores, viendo, hayMios }, filtro, flechas }: { vista: VistaDeParrilla; periodo: PedidoDeParrilla; quienes: QuienesSeVen; filtro: PedidoDeParrilla; flechas: ReactNode }) {
  const horario = creadores.find(({ id }) => id === viendo) ?? creadores[0];
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <ChipsDeCreadores
        creadores={creadores}
        creadorId={viendo === "todos" ? null : viendo}
        hrefDe={(creador) => hrefDeParrilla(vista, { ...periodo, creador, encargado: creador ? undefined : "todos" })}
        mios={hayMios ? { href: hrefDeParrilla(vista, periodo), activo: viendo === "mios" } : undefined}
      />
      <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
        {flechas}
        <VistasDeParrilla vista={vista} filtro={filtro} />
        {horario ? (
          <Button variant="outline" className="min-h-11 sm:min-h-9" nativeButton={false} render={<Enlace precarga="nunca" scroll={false} href={hrefDeParrilla("semana", { ...filtro, semana: periodo.semana, horario: horario.id })} />}>
            <CalendarDays aria-hidden /> Horario
          </Button>
        ) : null}
      </div>
    </div>
  );
}

async function Semana(entrada: Entrada) {
  const { hoy, pedido, userId, rol } = entrada;
  const { lunes, quienes, filas, moviendo } = await cargarSemana(db, entrada);
  const filtro = filtroDe(pedido);
  const deHoy = lunes === lunesDe(hoy);
  const semana = deHoy ? undefined : lunes;
  const irA = (dia?: string) => hrefDeParrilla("semana", { ...filtro, semana: dia, mover: moviendo?.id });
  const domingo = sumarDias(lunes, 6);
  const otroAnio = domingo.slice(0, 4) === hoy.slice(0, 4) || deHoy ? "" : ` de ${domingo.slice(0, 4)}`;
  const flechas = (
    <FlechasDePeriodo
      que="Semana"
      titulo={`${rangoLegible(lunes, domingo)}${otroAnio}`}
      anterior={irA(sumarDias(lunes, -7))}
      siguiente={irA(sumarDias(lunes, 7))}
      volver={deHoy ? undefined : { texto: "Hoy", href: irA() }}
    />
  );
  const horario = horarioAbierto(pedido);
  const sinNadaEncima = hrefDeParrilla("semana", { ...filtro, semana });
  return (
    <>
      {moviendo ? (
        <div className="flex flex-wrap items-start justify-between gap-2">
          <MoviendoVideo video={moviendo} hrefAlTerminar={sinNadaEncima} />
          {flechas}
        </div>
      ) : <Cabecera vista="semana" periodo={{ semana }} quienes={quienes} filtro={filtro} flechas={flechas} />}
      {filas.length > 0 ? <SemanaDeParrilla filas={filas} moviendo={moviendo} hoy={hoy} pedido={{ ...filtro, semana }} /> : SIN_CREADORES}
      <Suspense>
        <PiezaAbierta piezaId={pedido.pieza} actor={{ id: userId, rol }} hoy={hoy} hrefAlCerrar={sinNadaEncima} />
      </Suspense>
      {horario === undefined ? null : <Suspense><Horario entrada={{ ...entrada, pedido: { creador: horario } }} pedido={{ ...filtro, semana }} /></Suspense>}
    </>
  );
}

/** La ventana de `?horario=`. */
async function Horario({ entrada, pedido }: { entrada: Entrada; pedido: PedidoDeParrilla }) {
  const { creadores, elegido, tipos, personas } = await cargarNormas(db, entrada);
  // Con la llave, lo que se estaba armando para un creador no pasa a otro.
  return elegido ? <HorarioDeCreador key={elegido.id} creadores={creadores} creador={elegido} tipos={tipos} personas={personas} hoy={entrada.hoy} pedido={pedido} /> : null;
}

async function Mes(entrada: Entrada) {
  const { hoy, pedido } = entrada;
  const { mes, quienes, creadores, dias, cierre } = await cargarMes(db, entrada);
  const filtro = filtroDe(pedido);
  const esteMes = mes === hoy.slice(0, 7);
  const irA = (dia?: string) => hrefDeParrilla("mes", { ...filtro, mes: dia?.slice(0, 7) });
  return (
    <>
      <Cabecera
        vista="mes"
        periodo={{ mes: esteMes ? undefined : mes }}
        quienes={quienes}
        filtro={filtro}
        flechas={(
          <FlechasDePeriodo
            que="Mes"
            titulo={nombreDelMes(mes)}
            anterior={irA(sumarDias(`${mes}-01`, -1))}
            siguiente={irA(sumarDias(ultimoDiaDelMes(mes), 1))}
            volver={esteMes ? undefined : { texto: "Este mes", href: irA() }}
          />
        )}
      />
      {creadores.length > 0 ? (
        <>
          <MesDeParrilla dias={dias} creadores={creadores} hoy={hoy} filtro={filtro} />
          <LeyendaDeEspacios />
          <CierreDelMes cierre={cierre} mes={mes} />
        </>
      ) : SIN_CREADORES}
    </>
  );
}
