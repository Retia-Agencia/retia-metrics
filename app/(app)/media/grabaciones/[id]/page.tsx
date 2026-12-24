import { notFound } from "next/navigation";
import { paginaConRol } from "@/lib/auth/page-guards";
import { rolDeVista } from "@/lib/auth/vista";
import { esRolValido, trabajaContenido } from "@/lib/auth/roles";
import { db } from "@/lib/db";
import { fecha, hoyEnBogota } from "@/lib/format";
import { cargarGrabacion } from "@/lib/media/cargar-grabaciones";
import { Enlace } from "@/components/enlace";
import { AlcanceDeLaGrabacion } from "@/components/media/alcance-de-grabacion";
import { ConfirmarGrabacion } from "@/components/media/confirmar-grabacion";
import { CrudosDeGrabacion } from "@/components/media/crudos-de-grabacion";
import { AccionesDeGrabacion } from "@/components/media/datos-de-grabacion";
import { BadgeDeGrabacion } from "@/components/media/estado-de-grabacion";
import { GuionesPorLlevar } from "@/components/media/guiones-por-llevar";
import { Bloque } from "@/components/media/piezas-para-editar";
import { PageShell } from "@/components/page-shell";
import { Button } from "@/components/ui/button";

/** Una grabación: sus crudos, sus guiones y la confirmación de qué se grabó. */
export default async function GrabacionPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await paginaConRol("media", "gerente");
  const rol = await rolDeVista(session);
  if (!esRolValido(rol) || !trabajaContenido(rol)) notFound();

  const { id } = await params;
  const hoy = hoyEnBogota();
  const grabacion = await cargarGrabacion(db, { userId: session.user.id, rol, grabacionId: id, hoy });
  if (!grabacion) notFound();

  return (
    <PageShell
      titulo={`${grabacion.creador}, ${fecha(grabacion.fecha)}`}
      descripcion={grabacion.audiovisual ? `Graba ${grabacion.audiovisual.nombre}` : "Sin audiovisual asignado"}
      volver={{ porDefecto: { href: "/media/grabaciones", etiqueta: "Grabaciones" } }}
      acciones={<AccionesDeGrabacion grabacion={grabacion} />}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-3">
          <BadgeDeGrabacion estado={grabacion.estado} />
          {grabacion.guiones.some((guion) => guion.pieza) ? (
            <Button variant="outline" size="sm" nativeButton={false} render={<Enlace precarga="al-pasar" href={`/media?creador=${grabacion.creadorId}&grabacion=${grabacion.id}`} />}>Ver las piezas</Button>
          ) : null}
        </div>
        {grabacion.alcance ? <AlcanceDeLaGrabacion alcance={grabacion.alcance} creador={grabacion.creador} creadorId={grabacion.creadorId} hoy={hoy} /> : null}
        <Bloque titulo="Crudos" descripcion={grabacion.crudos.length === 0 ? "La carpeta con las cámaras y el audio. La pega audiovisual o tú." : undefined}>
          <CrudosDeGrabacion grabacionId={grabacion.id} crudos={grabacion.crudos} />
        </Bloque>
        <ConfirmarGrabacion grabacion={grabacion} />
        <GuionesPorLlevar grabacionId={grabacion.id} creador={grabacion.creador} libres={grabacion.libres} />
      </div>
    </PageShell>
  );
}
