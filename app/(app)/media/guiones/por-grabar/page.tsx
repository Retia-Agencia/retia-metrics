import { notFound } from "next/navigation";
import { BarraDeLista } from "@/components/filtros/barra-de-lista";
import { ListaPorGrabar } from "@/components/media/lista-por-grabar";
import { Pestanas } from "@/app/(app)/media/pestanas";
import { VistasDeGuiones } from "@/components/media/vistas-de-guiones";
import { PageShell } from "@/components/page-shell";
import { paginaConRol } from "@/lib/auth/page-guards";
import { esRolValido, trabajaContenido } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { db } from "@/lib/db";
import { hoyEnBogota } from "@/lib/format";
import { cargarPorGrabar } from "@/lib/media/guiones-por-grabar";
import type { PedidoDePorGrabar } from "@/lib/media/pestanas";

/** Media › Colecciones › Por grabar: la misma guarda que /media. */
export default async function PorGrabarPage({ searchParams }: { searchParams?: Promise<Record<string, string | undefined>> }) {
  const session = await paginaConRol("media", "gerente");
  const rol = await rolDeVista(session);
  if (!esRolValido(rol) || !trabajaContenido(rol)) notFound();

  const { creador, guion, pagina } = (await searchParams) ?? {};
  const pedido: PedidoDePorGrabar = { creador, guion, pagina };
  const vista = await cargarPorGrabar(db, { userId: session.user.id, rol, pedido, hoy: hoyEnBogota() });

  return (
    <PageShell titulo="Media">
      <div className="space-y-6">
        <Pestanas tab="colecciones" actor={{ id: session.user.id, rol }} />
        <VistasDeGuiones vista="por-grabar" />
        <BarraDeLista
          total={vista.total}
          sustantivo={{ singular: "guion", plural: "guiones" }}
          filtros={[{ tipo: "select", nombre: "creador", etiqueta: "Creador", todos: "Todos los creadores", opciones: vista.creadores.map((c) => ({ value: c.id, label: c.nombre })) }]}
        />
        <ListaPorGrabar key={creador ?? "todos"} vista={vista} pedido={pedido} />
      </div>
    </PageShell>
  );
}
