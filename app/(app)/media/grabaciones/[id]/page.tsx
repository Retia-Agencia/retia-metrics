import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PiezaAbierta } from "@/app/(app)/media/pieza-abierta";
import { paginaConRol } from "@/lib/auth/page-guards";
import { rolDeVista } from "@/lib/auth/vista";
import { esRolValido, trabajaContenido } from "@/lib/auth/roles";
import { db } from "@/lib/db";
import { fecha, hoyEnBogota } from "@/lib/format";
import { cargarGrabacion } from "@/lib/media/cargar-grabaciones";
import { hrefDeGrabacion, hrefDeGrabaciones } from "@/lib/media/pestanas";
import { AlcanceDeLaGrabacion } from "@/components/media/alcance-de-grabacion";
import { BotonDeCrudo, ListaDeCrudos } from "@/components/media/crudos-de-grabacion";
import { AccionesDeGrabacion } from "@/components/media/datos-de-grabacion";
import { GuionesDeGrabacion } from "@/components/media/guiones-de-grabacion";
import { PasosDeGrabacion } from "@/components/media/pasos-de-grabacion";
import { PageShell } from "@/components/page-shell";

/** La búsqueda en el audio avanza después de responder, dentro del tiempo de esta página. */
export const maxDuration = 300;

/** Una grabación en sus cuatro pasos (ticket 588): Guiones, Crudo, Qué se grabó y Edición. Una acción principal: la del paso que toca. */
export default async function GrabacionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams?: Promise<Record<string, string | undefined>> }) {
  const session = await paginaConRol("media", "gerente");
  const rol = await rolDeVista(session);
  if (!esRolValido(rol) || !trabajaContenido(rol)) notFound();

  const [{ id }, pedido] = await Promise.all([params, searchParams]);
  const hoy = hoyEnBogota();
  const actor = { id: session.user.id, rol };
  const grabacion = await cargarGrabacion(db, { userId: actor.id, rol, grabacionId: id, hoy });
  if (!grabacion) notFound();
  const { paso, crudos, creador } = grabacion;
  const dia = fecha(grabacion.fecha);

  return (
    <PageShell
      titulo={`${creador}, ${dia}`}
      descripcion={grabacion.audiovisual ? `Graba ${grabacion.audiovisual.nombre}` : "Sin nadie asignado para grabar"}
      volver={{ porDefecto: { href: hrefDeGrabaciones(), etiqueta: "Grabaciones" } }}
      acciones={<AccionesDeGrabacion grabacion={grabacion} />}
    >
      <div className="space-y-5">
        <PasosDeGrabacion paso={paso} />
        {grabacion.alcance ? <AlcanceDeLaGrabacion alcance={grabacion.alcance} creador={creador} hoy={hoy} /> : null}
        {/* Sin guiones todavía, lo que toca es escogerlos: el crudo espera. */}
        {crudos.length > 0 || paso === "crudo" ? (
          <div className="flex flex-wrap items-center gap-2">
            <ListaDeCrudos grabacionId={grabacion.id} crudos={crudos} />
            <BotonDeCrudo grabacionId={grabacion.id} de={`${creador}, ${dia}`} principal={paso === "crudo"} />
          </div>
        ) : null}
        <GuionesDeGrabacion grabacion={grabacion} />
        <Suspense>
          <PiezaAbierta piezaId={pedido?.pieza} actor={actor} hoy={hoy} hrefAlCerrar={hrefDeGrabacion(grabacion.id)} />
        </Suspense>
      </div>
    </PageShell>
  );
}
