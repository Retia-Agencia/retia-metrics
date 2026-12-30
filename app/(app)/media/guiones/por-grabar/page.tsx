import { notFound } from "next/navigation";
import { BarraDeLista } from "@/components/filtros/barra-de-lista";
import { GuionAbierto } from "@/components/media/guion-abierto";
import { ListaPorGrabar } from "@/components/media/lista-por-grabar";
import { Pestanas } from "@/app/(app)/media/pestanas";
import { VistasDeGuiones } from "@/components/media/vistas-de-guiones";
import { PageShell } from "@/components/page-shell";
import { paginaConRol } from "@/lib/auth/page-guards";
import { esRolValido, trabajaContenido } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { db } from "@/lib/db";
import { cargarPorGrabar } from "@/lib/media/guiones-por-grabar";
import type { PedidoDePorGrabar } from "@/lib/media/pestanas";

/** Media › Guiones › Por grabar: la misma guarda que /media. */
export default async function PorGrabarPage({ searchParams }: { searchParams?: Promise<Record<string, string | undefined>> }) {
  const session = await paginaConRol("media", "gerente");
  const rol = await rolDeVista(session);
  if (!esRolValido(rol) || !trabajaContenido(rol)) notFound();

  const { creador, guion } = (await searchParams) ?? {};
  const pedido: PedidoDePorGrabar = { creador, guion };
  const vista = await cargarPorGrabar(db, { userId: session.user.id, rol, pedido });

  return (
    <PageShell titulo="Media" descripcion="Los guiones listos para grabar, uno por video.">
      <div className="space-y-6">
        <Pestanas tab="colecciones" actor={{ id: session.user.id, rol }} />
        <VistasDeGuiones vista="por-grabar" />
        <BarraDeLista
          total={vista.total}
          sustantivo={{ singular: "guion", plural: "guiones" }}
          filtros={[{ tipo: "select", nombre: "creador", etiqueta: "Creador", todos: "Todos los creadores", opciones: vista.creadores.map((c) => ({ value: c.id, label: c.nombre })) }]}
        />
        <ListaPorGrabar vista={vista} pedido={pedido} />
        {vista.abierto ? <GuionAbierto key={vista.abierto.id} guion={vista.abierto} pedido={pedido} /> : null}
      </div>
    </PageShell>
  );
}
