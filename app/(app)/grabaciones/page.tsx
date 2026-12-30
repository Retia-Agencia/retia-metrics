import { paginaConRol } from "@/lib/auth/page-guards";
import { db } from "@/lib/db";
import { hoyEnBogota } from "@/lib/format";
import { cargarMisGrabaciones } from "@/lib/media/cargar-grabaciones";
import { MisGrabaciones } from "@/components/media/mis-grabaciones";
import { PageShell } from "@/components/page-shell";

/** Las grabaciones de audiovisual: solo las suyas y solo lo que hace falta para entregar el crudo. */
export default async function GrabacionesPage() {
  const session = await paginaConRol("audiovisual");
  const hoy = hoyEnBogota();
  const vista = await cargarMisGrabaciones(db, { userId: session.user.id, hoy });

  return (
    <PageShell titulo="Mis grabaciones" descripcion="Sube la carpeta a tu Drive y pega aquí el link.">
      <MisGrabaciones vista={vista} hoy={hoy} />
    </PageShell>
  );
}
