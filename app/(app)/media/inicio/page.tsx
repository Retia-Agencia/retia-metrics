import { notFound } from "next/navigation";
import { paginaConRol } from "@/lib/auth/page-guards";
import { rolDeVista } from "@/lib/auth/vista";
import { esRolValido, trabajaContenido } from "@/lib/auth/roles";
import { db } from "@/lib/db";
import { hoyEnBogota } from "@/lib/format";
import { cargarInicio } from "@/lib/media/cargar-inicio";
import { FiltroDeCreadores } from "@/components/media/filtro-de-creadores";
import { QueHacerConCadaCreador } from "@/components/media/inicio-de-media";
import { ParaPublicarHoy } from "@/components/media/para-publicar-hoy";
import { Pestanas } from "@/app/(app)/media/pestanas";
import { PageShell } from "@/components/page-shell";

/** Media › Inicio: la misma guarda que /media. */
export default async function InicioDeMediaPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | undefined>>;
}) {
  const session = await paginaConRol("media", "gerente");
  const rol = await rolDeVista(session);
  if (!esRolValido(rol) || !trabajaContenido(rol)) notFound();

  const hoy = hoyEnBogota();
  const { creadores, paraPublicar, diasParaElCrudo, filtro } = await cargarInicio(db, { userId: session.user.id, rol, pedido: (await searchParams) ?? {}, hoy });

  return (
    <PageShell titulo="Media" descripcion="Qué se publica hoy y qué hay que hacer con cada creador.">
      <div className="space-y-6">
        <Pestanas tab="hoy" actor={{ id: session.user.id, rol }} />
        <FiltroDeCreadores {...filtro} />
        <ParaPublicarHoy {...paraPublicar} />
        <QueHacerConCadaCreador creadores={creadores} diasParaElCrudo={diasParaElCrudo} hoy={hoy} />
      </div>
    </PageShell>
  );
}
