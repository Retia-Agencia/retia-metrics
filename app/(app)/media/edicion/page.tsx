import { notFound } from "next/navigation";
import { Suspense } from "react";
import { paginaConRol } from "@/lib/auth/page-guards";
import { rolDeVista } from "@/lib/auth/vista";
import { esRolValido, trabajaContenido } from "@/lib/auth/roles";
import { db } from "@/lib/db";
import { hoyEnBogota } from "@/lib/format";
import { cargarEdicion } from "@/lib/media/cargar-edicion";
import { hrefDeEdicion } from "@/lib/media/pestanas";
import { ColumnasDeEdicion } from "@/components/media/edicion-de-media";
import { ChipsDeCreadores } from "@/components/media/chips-de-creadores";
import { Pestanas } from "@/app/(app)/media/pestanas";
import { PiezaAbierta } from "@/app/(app)/media/pieza-abierta";
import { PageShell } from "@/components/page-shell";

/** Media › Edición (tickets 580 y 588): la misma guarda que /media. `?pieza=` abre el panel de un video. */
export default async function EdicionDeMediaPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | undefined>>;
}) {
  const session = await paginaConRol("media", "gerente");
  const rol = await rolDeVista(session);
  if (!esRolValido(rol) || !trabajaContenido(rol)) notFound();

  const pedido = (await searchParams) ?? {};
  const actor = { id: session.user.id, rol };
  const hoy = hoyEnBogota();
  const { columnas, editores, susEditores, creadores, creadorId } = await cargarEdicion(db, { userId: actor.id, rol, pedido, hoy });

  return (
    <PageShell titulo="Media" fija>
      <div className="flex min-h-0 flex-1 flex-col gap-4">
        <Pestanas tab="edicion" actor={actor} />
        <ChipsDeCreadores creadores={creadores} creadorId={creadorId} hrefDe={hrefDeEdicion} />
        {editores.length === 0 ? (
          <p className="rounded-lg bg-tono-alerta-suave p-3 text-sm text-tono-alerta">Todavía no hay editores. Los crea gerencia, con rol Editor.</p>
        ) : null}
        <ColumnasDeEdicion columnas={columnas} editores={editores} susEditores={susEditores} creadorId={creadorId} />
        <Suspense>
          <PiezaAbierta piezaId={pedido.pieza} actor={actor} hoy={hoy} hrefAlCerrar={hrefDeEdicion(creadorId ?? undefined)} />
        </Suspense>
      </div>
    </PageShell>
  );
}
