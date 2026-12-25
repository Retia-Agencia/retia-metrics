import { paginaConRol } from "@/lib/auth/page-guards";
import { db } from "@/lib/db";
import { hoyEnBogota } from "@/lib/format";
import { cargarMisGrabaciones } from "@/lib/media/cargar-grabaciones";
import { MisGrabaciones } from "@/components/media/mis-grabaciones";
import { PageShell } from "@/components/page-shell";

/** Las grabaciones de audiovisual: solo las suyas y solo lo que hace falta para entregar la carpeta. */
export default async function GrabacionesPage() {
  const session = await paginaConRol("audiovisual");
  const vista = await cargarMisGrabaciones(db, { userId: session.user.id, hoy: hoyEnBogota() });

  return (
    <PageShell titulo="Mis grabaciones" descripcion="Sube la carpeta a tu Drive como siempre y pega aquí el link.">
      <MisGrabaciones vista={vista} />
    </PageShell>
  );
}
