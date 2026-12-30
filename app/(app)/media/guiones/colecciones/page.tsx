import { notFound } from "next/navigation";
import { BarraDeLista } from "@/components/filtros/barra-de-lista";
import { BuscadorUrl } from "@/components/filtros/buscador-url";
import { NuevaColeccion } from "@/components/media/datos-de-coleccion";
import { ListaDeColecciones } from "@/components/media/lista-de-colecciones";
import { Pestanas } from "@/app/(app)/media/pestanas";
import { VistasDeGuiones } from "@/components/media/vistas-de-guiones";
import { PageShell } from "@/components/page-shell";
import { paginaConRol } from "@/lib/auth/page-guards";
import { esRolValido, trabajaContenido } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { db } from "@/lib/db";
import { cargarColecciones, SIN_CREADOR } from "@/lib/media/cargar-colecciones";

/** Media › Guiones › Colecciones: la misma guarda que /media. */
export default async function ColeccionesPage({ searchParams }: { searchParams?: Promise<Record<string, string | undefined>> }) {
  const session = await paginaConRol("media", "gerente");
  const rol = await rolDeVista(session);
  if (!esRolValido(rol) || !trabajaContenido(rol)) notFound();

  const pedido = (await searchParams) ?? {};
  const vista = await cargarColecciones(db, { userId: session.user.id, rol, pedido });
  const filtrada = Boolean(pedido.q || pedido.creador || pedido.ver);

  return (
    <PageShell titulo="Media" descripcion="Los videos de otros que se juntan para un creador. De cada uno sale un guion.">
      <div className="space-y-6">
        <Pestanas tab="colecciones" actor={{ id: session.user.id, rol }} />
        <VistasDeGuiones vista="colecciones" />
        <BarraDeLista
          total={vista.colecciones.length}
          sustantivo={{ singular: "colección", plural: "colecciones" }}
          buscador={<BuscadorUrl placeholder="Buscar por nombre" />}
          clavesCompuestas={["q"]}
          filtros={[
            {
              tipo: "select", nombre: "creador", etiqueta: "Creador", todos: "Todos los creadores",
              opciones: [{ value: SIN_CREADOR, label: "Sin creador" }, ...vista.creadores.map((c) => ({ value: c.id, label: c.nombre }))],
            },
            { tipo: "select", nombre: "ver", etiqueta: "Ver", todos: "En uso", opciones: [{ value: "archivadas", label: "Archivadas" }] },
          ]}
          acciones={<NuevaColeccion creadores={vista.creadores} />}
        />
        <ListaDeColecciones colecciones={vista.colecciones} hayMas={vista.hayMas} filtrada={filtrada} />
      </div>
    </PageShell>
  );
}
