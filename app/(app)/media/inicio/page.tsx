import { notFound } from "next/navigation";
import { paginaConRol } from "@/lib/auth/page-guards";
import { rolDeVista } from "@/lib/auth/vista";
import { esRolValido, trabajaContenido } from "@/lib/auth/roles";
import { db } from "@/lib/db";
import { hoyEnBogota } from "@/lib/format";
import { cargarInicio } from "@/lib/media/cargar-inicio";
import { ConQuienGrabar } from "@/components/media/inicio-de-media";
import { PestanasDeMedia } from "@/components/media/pestanas-de-media";
import { PageShell } from "@/components/page-shell";

/** Media › Inicio: la misma guarda que /media. */
export default async function InicioDeMediaPage() {
  const session = await paginaConRol("media", "gerente");
  const rol = await rolDeVista(session);
  if (!esRolValido(rol) || !trabajaContenido(rol)) notFound();

  const hoy = hoyEnBogota();
  const creadores = await cargarInicio(db, { userId: session.user.id, rol, hoy });

  return (
    <PageShell titulo="Media" descripcion="Con quién hay que grabar y a más tardar cuándo.">
      <div className="space-y-6">
        <PestanasDeMedia tab="inicio" />
        <ConQuienGrabar creadores={creadores} hoy={hoy} />
      </div>
    </PageShell>
  );
}
