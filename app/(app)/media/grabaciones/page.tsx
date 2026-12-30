import { notFound } from "next/navigation";
import { paginaConRol } from "@/lib/auth/page-guards";
import { rolDeVista } from "@/lib/auth/vista";
import { esRolValido, trabajaContenido } from "@/lib/auth/roles";
import { db } from "@/lib/db";
import { hoyEnBogota } from "@/lib/format";
import { cargarGrabaciones } from "@/lib/media/cargar-grabaciones";
import { hrefDeGrabaciones } from "@/lib/media/pestanas";
import { PantallaFija } from "@/components/layout/pantalla-fija";
import { ColumnasDeGrabaciones } from "@/components/media/columnas-de-grabaciones";
import { AgendarGrabacion, GuionesSinFecha } from "@/components/media/datos-de-grabacion";
import { Vacio } from "@/components/media/piezas-para-editar";
import { ChipsDeCreadores } from "@/components/media/chips-de-creadores";
import { Pestanas } from "@/app/(app)/media/pestanas";
import { PageShell } from "@/components/page-shell";

/** Media › Grabaciones: la misma guarda que /media. */
export default async function GrabacionesDeMediaPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | undefined>>;
}) {
  const session = await paginaConRol("media", "gerente");
  const rol = await rolDeVista(session);
  if (!esRolValido(rol) || !trabajaContenido(rol)) notFound();

  const pedido = (await searchParams) ?? {};
  const vista = await cargarGrabaciones(db, { userId: session.user.id, rol, pedido, hoy: hoyEnBogota() });
  const { creadores, enFiltro, audiovisuales, creadorId, sinFecha, columnas } = vista;

  return (
    <PageShell titulo="Media" fija>
      <PantallaFija>
        <div className="shrink-0 space-y-4">
          <Pestanas tab="grabaciones" actor={{ id: session.user.id, rol }} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <ChipsDeCreadores creadores={enFiltro} creadorId={creadorId} hrefDe={hrefDeGrabaciones} />
            <AgendarGrabacion creadores={creadores} audiovisuales={audiovisuales} creadorId={creadorId} />
          </div>
          <GuionesSinFecha sinFecha={sinFecha} creadores={creadores} audiovisuales={audiovisuales} />
        </div>
        {vista.hayMasAbiertas ? <p className="text-sm text-muted-foreground">Hay más grabaciones sin confirmar de las que caben aquí. Escoge un creador para ver las suyas.</p> : null}
        {columnas.every(({ cantidad }) => cantidad === 0) ? <Vacio>Todavía no hay grabaciones.</Vacio> : <ColumnasDeGrabaciones columnas={columnas} creadorId={creadorId} />}
      </PantallaFija>
    </PageShell>
  );
}
