import { paginaConRol } from "@/lib/auth/page-guards";
import { db } from "@/lib/db";
import { hoyEnBogota, num } from "@/lib/format";
import { cargarMiCola } from "@/lib/media/cargar-edicion";
import { MiCola } from "@/components/media/mi-cola";
import { PageShell } from "@/components/page-shell";

/** La cola del editor (tickets 580 y 588): solo lo suyo y solo lo que hace falta para editar. `?pieza=` abre otro de sus videos. */
export default async function EdicionPage({ searchParams }: { searchParams?: Promise<Record<string, string | undefined>> }) {
  const session = await paginaConRol("editor");
  const { pieza } = (await searchParams) ?? {};
  const cola = await cargarMiCola(db, { userId: session.user.id, hoy: hoyEnBogota(), piezaId: pieza });

  return (
    <PageShell titulo={tituloDe(cola)}>
      <MiCola cola={cola} />
    </PageShell>
  );
}

function tituloDe({ tocanHoy, enCola }: { tocanHoy: number; enCola: number }): string {
  if (enCola === 0) return "No tienes videos pendientes";
  if (tocanHoy === 0) return enCola === 1 ? "Tienes 1 video en cola" : `Tienes ${num(enCola)} videos en cola`;
  return tocanHoy === 1 ? "Hoy te toca 1 video" : `Hoy te tocan ${num(tocanHoy)} videos`;
}
