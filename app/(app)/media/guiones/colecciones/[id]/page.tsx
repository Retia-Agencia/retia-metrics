import { notFound } from "next/navigation";
import { AccionesDeColeccion } from "@/components/media/datos-de-coleccion";
import { RefrescarLaCola } from "@/components/media/refrescar-la-cola";
import { VideoDeLaColeccion } from "@/components/media/video-de-coleccion";
import { VideosDeColeccion } from "@/components/media/videos-de-coleccion";
import { PageShell } from "@/components/page-shell";
import { paginaConRol } from "@/lib/auth/page-guards";
import { esRolValido, trabajaContenido } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { db } from "@/lib/db";
import { cargarColeccion } from "@/lib/media/cargar-colecciones";

/** La cola avanza después de responder, dentro del tiempo de esta página. */
export const maxDuration = 300;

/** Una colección: sus videos y cuáles ya son guiones. */
export default async function ColeccionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams?: Promise<Record<string, string | undefined>> }) {
  const session = await paginaConRol("media", "gerente");
  const rol = await rolDeVista(session);
  if (!esRolValido(rol) || !trabajaContenido(rol)) notFound();

  const [{ id }, pedido] = await Promise.all([params, searchParams]);
  const coleccion = await cargarColeccion(db, { userId: session.user.id, rol, coleccionId: id, video: pedido?.video });
  if (!coleccion) notFound();
  const { videos, abierto, ...datos } = coleccion;

  return (
    <PageShell
      titulo={datos.nombre}
      descripcion={`${datos.creador ? `Para ${datos.creador.nombre}` : "Todavía no es de ningún creador"}${datos.activo ? "" : ". Archivada"}`}
      volver={{ porDefecto: { href: "/media/guiones/colecciones", etiqueta: "Colecciones" } }}
      acciones={<AccionesDeColeccion coleccion={datos} />}
    >
      <VideosDeColeccion coleccion={datos} videos={videos} />
      {abierto ? <VideoDeLaColeccion key={abierto.clave} coleccionId={datos.id} video={abierto} /> : null}
      {videos.some((video) => video.estado === "en_cola") ? <RefrescarLaCola cadaSegundos={8} /> : null}
    </PageShell>
  );
}
