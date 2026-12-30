import { notFound } from "next/navigation";
import { paginaConRol } from "@/lib/auth/page-guards";
import { rolDeVista } from "@/lib/auth/vista";
import { esRolValido, trabajaContenido } from "@/lib/auth/roles";
import { db } from "@/lib/db";
import { hoyEnBogota } from "@/lib/format";
import { cargarEdicion } from "@/lib/media/cargar-edicion";
import { BarraDeLista } from "@/components/filtros/barra-de-lista";
import { CuantoEditaCadaQuien } from "@/components/media/capacidad-de-edicion";
import { Colas, PorAprobar, PorEnviar } from "@/components/media/edicion-de-media";
import { Pestanas } from "@/app/(app)/media/pestanas";
import { PageShell } from "@/components/page-shell";

/** Media › Edición (ticket 580): la misma guarda que /media. */
export default async function EdicionDeMediaPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | undefined>>;
}) {
  const session = await paginaConRol("media", "gerente");
  const rol = await rolDeVista(session);
  if (!esRolValido(rol) || !trabajaContenido(rol)) notFound();

  const pedido = (await searchParams) ?? {};
  const hoy = hoyEnBogota();
  const vista = await cargarEdicion(db, { userId: session.user.id, rol, pedido, hoy });
  const total = vista.porAprobar.length + vista.porEnviar.length + vista.colas.reduce((suma, cola) => suma + cola.piezas.length, 0);

  return (
    <PageShell titulo="Media" descripcion="Quién edita qué y qué espera tu revisión.">
      <div className="space-y-6">
        <Pestanas tab="edicion" actor={{ id: session.user.id, rol }} />
        <BarraDeLista
          total={total}
          sustantivo={{ singular: "pieza en edición", plural: "piezas en edición" }}
          filtros={[
            { tipo: "select", nombre: "creador", etiqueta: "Creador", todos: "Todos los creadores", opciones: vista.creadores.map((c) => ({ value: c.id, label: c.nombre })) },
          ]}
        />
        {vista.editores.length === 0 ? (
          <p className="rounded-lg bg-tono-alerta-suave p-3 text-sm text-tono-alerta">
            Todavía no hay editores. Crea su usuario con rol Editor: lo hace gerencia.
          </p>
        ) : null}
        <PorAprobar piezas={vista.porAprobar} />
        <PorEnviar piezas={vista.porEnviar} editores={vista.editores} />
        <Colas colas={vista.colas} editores={vista.editores} />
        <CuantoEditaCadaQuien capacidades={vista.capacidades} editores={vista.editores} creadores={vista.creadores} creadorId={vista.creadorId} hoy={hoy} />
      </div>
    </PageShell>
  );
}
