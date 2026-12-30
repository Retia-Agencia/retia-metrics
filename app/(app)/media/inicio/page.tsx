import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Pestanas } from "@/app/(app)/media/pestanas";
import { PiezaAbierta } from "@/app/(app)/media/pieza-abierta";
import { FiltroDeCreadores } from "@/components/media/filtro-de-creadores";
import { HoyOTablero } from "@/components/media/hoy-o-tablero";
import { HastaDondeAlcanza, LoMasUrgente, NadaPorHoy, Pendientes } from "@/components/media/inicio-de-media";
import { ParaPublicarHoy } from "@/components/media/para-publicar-hoy";
import { PageShell } from "@/components/page-shell";
import { paginaConRol } from "@/lib/auth/page-guards";
import { esRolValido, trabajaContenido } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { db } from "@/lib/db";
import { hoyEnBogota } from "@/lib/format";
import { cargarInicio } from "@/lib/media/cargar-inicio";
import { hrefDeHoy } from "@/lib/media/pestanas";
import { cargarPorHacer } from "@/lib/media/por-hacer";

/** Media › Hoy (tickets 581 y 588): la misma guarda que /media. */
export default async function HoyDeMediaPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | undefined>>;
}) {
  const session = await paginaConRol("media", "gerente");
  const rol = await rolDeVista(session);
  if (!esRolValido(rol) || !trabajaContenido(rol)) notFound();

  const hoy = hoyEnBogota();
  const actor = { id: session.user.id, rol };
  const pedido = (await searchParams) ?? {};
  const [{ creadores, paraPublicar, filtro }, { porEnviar, porAprobar }] = await Promise.all([
    cargarInicio(db, { userId: actor.id, rol, pedido, hoy }),
    cargarPorHacer(db, actor, hoy),
  ]);

  const vista = { creador: pedido.creador, encargado: pedido.encargado };
  const { atrasadas, hoy: deHoy } = paraPublicar;
  const paneles = Object.fromEntries([...atrasadas, ...deHoy.flatMap(({ pieza }) => pieza ?? [])].map(({ id }) => [id, hrefDeHoy({ ...vista, pieza: id })]));
  const nadaQuePublicar = atrasadas.length === 0 && deHoy.length === 0;

  return (
    <PageShell titulo="Media">
      <div className="space-y-5">
        <Pestanas tab="hoy" actor={actor} />
        <HoyOTablero vista="hoy" hoy={hoy}>{filtro.creadores.length > 1 ? <FiltroDeCreadores {...filtro} /> : null}</HoyOTablero>
        <div className="grid items-start gap-5 lg:grid-rows-[auto_1fr] lg:grid-cols-[minmax(0,1.55fr)_minmax(280px,1fr)]">
          <div className="space-y-5">
            <LoMasUrgente fila={creadores[0]} hoy={hoy} />
            <Pendientes porEnviar={porEnviar} porAprobar={porAprobar} porPublicar={deHoy.filter(({ estado }) => estado === "aprobada").length + atrasadas.length} />
          </div>
          {/* En el celular va antes que las cuentas de cada creador: es lo que se hace con el teléfono en la mano. */}
          <div className="space-y-5 lg:row-span-2">
            {nadaQuePublicar ? <NadaPorHoy /> : <ParaPublicarHoy {...paraPublicar} paneles={paneles} />}
          </div>
          <HastaDondeAlcanza creadores={creadores} hoy={hoy} />
        </div>
        <Suspense>
          <PiezaAbierta piezaId={pedido.pieza} actor={actor} hoy={hoy} hrefAlCerrar={hrefDeHoy(vista)} />
        </Suspense>
      </div>
    </PageShell>
  );
}
