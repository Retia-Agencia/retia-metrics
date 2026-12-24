import { paginaConRol } from "@/lib/auth/page-guards";
import { db } from "@/lib/db";
import { hoyEnBogota, num } from "@/lib/format";
import { cargarMiCola } from "@/lib/media/cargar-edicion";
import { MiCola } from "@/components/media/mi-cola";
import { PageShell } from "@/components/page-shell";

/** La cola del editor (ticket 580): solo lo suyo y solo lo que hace falta para editar. */
export default async function EdicionPage() {
  const session = await paginaConRol("editor");
  const cola = await cargarMiCola(db, { userId: session.user.id, hoy: hoyEnBogota() });
  const hoy = cola.tocanHoy.length;

  return (
    <PageShell titulo={hoy === 0 ? "No te quedan videos para hoy" : hoy === 1 ? "Hoy te toca 1 video" : `Hoy te tocan ${num(hoy)} videos`}>
      <MiCola cola={cola} />
    </PageShell>
  );
}
