import { notFound } from "next/navigation";
import { Pestanas } from "@/app/(app)/media/pestanas";
import { PanelDeCreadores } from "@/components/media/panel-de-creadores";
import { ReglasDeLaParrilla, TiposDeContenido } from "@/components/media/tipos-y-reglas";
import { PageShell } from "@/components/page-shell";
import { paginaConRol } from "@/lib/auth/page-guards";
import { esRolValido, trabajaContenido } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { db } from "@/lib/db";
import { hoyEnBogota } from "@/lib/format";
import { cargarAjustes } from "@/lib/media/cargar-ajustes";

/** Media › Ajustes: lo que se configura una vez. `creador` es el de la ventana abierta. La misma guarda que /media. */
export default async function AjustesDeMediaPage({ searchParams }: { searchParams?: Promise<Record<string, string | undefined>> }) {
  const session = await paginaConRol("media", "gerente");
  const rol = await rolDeVista(session);
  if (!esRolValido(rol) || !trabajaContenido(rol)) notFound();

  const { creador } = (await searchParams) ?? {};
  const hoy = hoyEnBogota();
  const { creadores, capacidades, editores, tipos, reglas, opciones } = await cargarAjustes(db, { userId: session.user.id, rol, hoy });

  return (
    <PageShell titulo="Media">
      <div className="space-y-6">
        <Pestanas tab="ajustes" actor={{ id: session.user.id, rol }} />
        <h2 className="text-lg font-semibold">Ajustes de Media</h2>
        <div className="grid items-start gap-6 *:min-w-0 lg:grid-cols-2">
          <PanelDeCreadores pedido={creador} creadores={creadores} capacidades={capacidades} editores={editores} opciones={opciones} hoy={hoy} />
          <div className="space-y-6">
            <TiposDeContenido tipos={tipos} />
            <ReglasDeLaParrilla reglas={reglas} />
          </div>
        </div>
      </div>
    </PageShell>
  );
}
