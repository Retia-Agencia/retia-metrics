import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { paginaConRol } from "@/lib/auth/page-guards";
import { rolDeVista } from "@/lib/auth/vista";
import { esRolValido, trabajaContenido, type Rol } from "@/lib/auth/roles";
import { db } from "@/lib/db";
import { sumarDias, ultimoDiaDelMes } from "@/lib/dias-habiles";
import { hoyEnBogota, num, rangoLegible } from "@/lib/format";
import { cargarNormas } from "@/lib/media/cargar-normas";
import { cargarMes, cargarSemana } from "@/lib/media/cargar-parrilla";
import { hrefDeInicio, hrefDeParrilla, vistaDeParrilla, type PedidoDeParrilla, type VistaDeParrilla } from "@/lib/media/pestanas";
import { nombreDelMes } from "@/lib/queries/metas";
import { Enlace } from "@/components/enlace";
import { LeyendaDeEspacios } from "@/components/media/estado-de-espacio";
import { FiltroDeCreadores } from "@/components/media/filtro-de-creadores";
import { CierreDelMes, MesDeParrilla } from "@/components/media/mes-de-parrilla";
import { PasarPeriodo, VistasDeParrilla } from "@/components/media/navegacion-de-parrilla";
import { NormasDelCreador } from "@/components/media/normas-del-creador";
import { Pestanas } from "@/app/(app)/media/pestanas";
import { Vacio } from "@/components/media/piezas-para-editar";
import { SemanaDeParrilla } from "@/components/media/semana-de-parrilla";
import { EncargadoDelCreador, ReglasDeLaParrilla, TiposDeContenido } from "@/components/media/tipos-y-reglas";
import { PageShell } from "@/components/page-shell";
import { cn } from "@/lib/utils";

type Entrada = { userId: string; rol: Rol; pedido: Record<string, string | undefined>; hoy: string };

const VISTAS: Record<VistaDeParrilla, { descripcion: string; Vista: (entrada: Entrada) => Promise<ReactNode> }> = {
  semana: { descripcion: "Qué sale cada día de la semana y qué falta para llenarla.", Vista: Semana },
  mes: { descripcion: "Cómo va el mes y cuánto se publicó.", Vista: Mes },
  normas: { descripcion: "Cuántos espacios tiene cada creador, a qué hora y con qué contenido.", Vista: Normas },
};

const SIN_CREADORES = <Vacio>Todavía no hay creadores activos. Agrégalos en la pestaña Creadores.</Vacio>;

/** Media › Parrilla (tickets 326 y 334): la misma guarda que /media. Cada `vista` trae su cargador. */
export default async function ParrillaPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | undefined>>;
}) {
  const session = await paginaConRol("media", "gerente");
  const rol = await rolDeVista(session);
  if (!esRolValido(rol) || !trabajaContenido(rol)) notFound();

  const pedido = (await searchParams) ?? {};
  const vista = vistaDeParrilla(pedido.vista);
  const { descripcion, Vista } = VISTAS[vista];

  return (
    <PageShell titulo="Media" descripcion={descripcion}>
      <div className="space-y-6">
        <Pestanas tab="parrilla" actor={{ id: session.user.id, rol }} />
        <VistasDeParrilla vista={vista} filtro={filtroDe(pedido)} />
        {await Vista({ userId: session.user.id, rol, pedido, hoy: hoyEnBogota() })}
      </div>
    </PageShell>
  );
}

const filtroDe = ({ creador, encargado }: Entrada["pedido"]): PedidoDeParrilla => ({ creador, encargado });

async function Semana(entrada: Entrada) {
  const { hoy, pedido } = entrada;
  const { lunes, filas, tipos, atrasadas, filtro } = await cargarSemana(db, entrada);
  const domingo = sumarDias(lunes, 6);
  const irA = (semana?: string) => hrefDeParrilla("semana", { ...filtroDe(pedido), semana });
  const porVenir = filas.flatMap(({ dias }) => dias.filter(({ dia }) => dia >= hoy).flatMap(({ espacios }) => espacios));
  const cuantos = (estado: (typeof porVenir)[number]["estado"]) => num(porVenir.filter((espacio) => espacio.estado === estado).length);
  return (
    <>
      <FiltroDeCreadores {...filtro} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">Semana del {rangoLegible(lunes, domingo)}</h2>
          {domingo >= hoy ? <p className="text-sm text-muted-foreground">{cuantos("aprobada")} por salir, {cuantos("en_camino")} todavía en camino, {cuantos("vacio")} sin video.</p> : null}
        </div>
        <PasarPeriodo actual="Hoy" anterior={irA(sumarDias(lunes, -7))} siguiente={irA(sumarDias(lunes, 7))} deHoy={irA()} />
      </div>
      {atrasadas > 0 ? (
        <p className="rounded-lg bg-tono-peligro-suave p-3 text-sm text-tono-peligro">
          {atrasadas === 1 ? "Una pieza no salió el día que le tocaba." : `${num(atrasadas)} piezas no salieron el día que les tocaba.`}{" "}
          <Enlace precarga="al-pasar" href={hrefDeInicio(filtroDe(pedido))} className="underline underline-offset-4">Resolverlo en Inicio</Enlace>
        </p>
      ) : null}
      {filas.length > 0 ? <SemanaDeParrilla filas={filas} tipos={tipos} hoy={hoy} /> : SIN_CREADORES}
      <LeyendaDeEspacios />
    </>
  );
}

async function Mes(entrada: Entrada) {
  const { hoy, pedido } = entrada;
  const { mes, creadores, dias, cierre, filtro } = await cargarMes(db, entrada);
  const irA = (dia?: string) => hrefDeParrilla("mes", { ...filtroDe(pedido), mes: dia?.slice(0, 7) });
  return (
    <>
      <FiltroDeCreadores {...filtro} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold first-letter:uppercase">{nombreDelMes(mes)}</h2>
        <PasarPeriodo actual="Este mes" anterior={irA(sumarDias(`${mes}-01`, -1))} siguiente={irA(sumarDias(ultimoDiaDelMes(mes), 1))} deHoy={irA()} />
      </div>
      {creadores.length > 0 ? (
        <>
          <MesDeParrilla dias={dias} creadores={creadores} hoy={hoy} filtro={filtroDe(pedido)} />
          <LeyendaDeEspacios />
          <CierreDelMes cierre={cierre} mes={mes} />
        </>
      ) : SIN_CREADORES}
    </>
  );
}

async function Normas(entrada: Entrada) {
  const { creadores, elegido, tipos, reglas, personas } = await cargarNormas(db, entrada);
  return (
    <>
      {elegido ? (
        <>
          <nav aria-label="Creador" className="-mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
            {creadores.map((creador) => (
              <Enlace
                key={creador.id}
                precarga="al-pasar"
                href={hrefDeParrilla("normas", { creador: creador.id })}
                aria-current={creador.id === elegido.id ? "true" : undefined}
                className={cn(
                  "inline-flex h-11 shrink-0 items-center rounded-full border px-4 text-sm transition-colors sm:h-9",
                  creador.id === elegido.id ? "border-primary bg-primary/10 text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {creador.nombre}
              </Enlace>
            ))}
          </nav>
          <EncargadoDelCreador creador={elegido} personas={personas} />
          {/* Con la llave, lo que se estaba armando para un creador no pasa a otro. */}
          <NormasDelCreador key={elegido.id} creador={elegido} tipos={tipos} hoy={entrada.hoy} />
        </>
      ) : SIN_CREADORES}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <TiposDeContenido tipos={tipos} />
        <ReglasDeLaParrilla reglas={reglas} />
      </div>
    </>
  );
}
