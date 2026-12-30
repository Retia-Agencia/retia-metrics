import { notFound } from "next/navigation";
import { AccionesDeColeccion } from "@/components/media/datos-de-coleccion";
import { RefrescarLaCola } from "@/components/media/refrescar-la-cola";
import { VideosDeColeccion } from "@/components/media/videos-de-coleccion";
import { PageShell } from "@/components/page-shell";
import { paginaConRol } from "@/lib/auth/page-guards";
import { esRolValido, trabajaContenido } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { db } from "@/lib/db";
import { cargarColeccion } from "@/lib/media/cargar-colecciones";
import { hrefDeColecciones } from "@/lib/media/pestanas";

/** La cola avanza después de responder, dentro del tiempo de esta página. */
export const maxDuration = 300;

/** Una colección: sus videos y cuáles ya son guiones. */
export default async function ColeccionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams?: Promise<Record<string, string | undefined>> }) {
  const session = await paginaConRol("media", "gerente");
  const rol = await rolDeVista(session);
  if (!esRolValido(rol) || !trabajaContenido(rol)) notFound();

  const [{ id }, { video, pagina } = {}] = await Promise.all([params, searchParams]);
  const coleccion = await cargarColeccion(db, { userId: session.user.id, rol, coleccionId: id, pedido: { video, pagina } });
  if (!coleccion) notFound();

  return (
    <PageShell
      titulo={coleccion.nombre}
      descripcion={`${coleccion.creador?.nombre ?? "Sin creador"}${coleccion.activo ? "" : ". Archivada"}`}
      volver={{ porDefecto: { href: hrefDeColecciones(), etiqueta: "Colecciones" } }}
      acciones={<AccionesDeColeccion coleccion={coleccion} vacia={coleccion.total === 0} />}
    >
      <VideosDeColeccion coleccion={coleccion} />
      {coleccion.enCola > 0 ? <RefrescarLaCola cadaSegundos={8} /> : null}
    </PageShell>
  );
}
