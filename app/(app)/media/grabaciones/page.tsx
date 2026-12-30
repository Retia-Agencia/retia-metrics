import { notFound } from "next/navigation";
import { paginaConRol } from "@/lib/auth/page-guards";
import { rolDeVista } from "@/lib/auth/vista";
import { esRolValido, trabajaContenido } from "@/lib/auth/roles";
import { db } from "@/lib/db";
import { hoyEnBogota } from "@/lib/format";
import { cargarGrabaciones } from "@/lib/media/cargar-grabaciones";
import { BarraDeLista } from "@/components/filtros/barra-de-lista";
import { AgendarGrabacion } from "@/components/media/datos-de-grabacion";
import { ListaDeGrabaciones } from "@/components/media/lista-de-grabaciones";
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

  return (
    <PageShell titulo="Media" descripcion="Qué se llevó a cada grabación, qué se grabó y qué crudo le toca a cada video.">
      <div className="space-y-6">
        <Pestanas tab="grabaciones" actor={{ id: session.user.id, rol }} />
        <BarraDeLista
          total={vista.grabaciones.length}
          sustantivo={{ singular: "grabación", plural: "grabaciones" }}
          filtros={[
            { tipo: "select", nombre: "creador", etiqueta: "Creador", todos: "Todos los creadores", opciones: vista.creadores.map((c) => ({ value: c.id, label: c.nombre })) },
          ]}
          acciones={<AgendarGrabacion creadores={vista.creadores} audiovisuales={vista.audiovisuales} creadorId={vista.creadorId} />}
        />
        <ListaDeGrabaciones grabaciones={vista.grabaciones} hayMas={vista.hayMas} />
      </div>
    </PageShell>
  );
}
