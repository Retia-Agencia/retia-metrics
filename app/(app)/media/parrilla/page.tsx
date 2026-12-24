import { notFound } from "next/navigation";
import { paginaConRol } from "@/lib/auth/page-guards";
import { rolDeVista } from "@/lib/auth/vista";
import { esRolValido, trabajaContenido } from "@/lib/auth/roles";
import { db } from "@/lib/db";
import { hoyEnBogota } from "@/lib/format";
import { cargarNormas } from "@/lib/media/cargar-normas";
import { hrefDeParrilla, vistaDeParrilla } from "@/lib/media/pestanas";
import { Enlace } from "@/components/enlace";
import { NormasDelCreador } from "@/components/media/normas-del-creador";
import { PestanasDeMedia } from "@/components/media/pestanas-de-media";
import { Vacio } from "@/components/media/piezas-para-editar";
import { EncargadoDelCreador, ReglasDeLaParrilla, TiposDeContenido } from "@/components/media/tipos-y-reglas";
import { PageShell } from "@/components/page-shell";
import { cn } from "@/lib/utils";

/** Media › Parrilla (ticket 334): la misma guarda que /media. Cada `vista` trae su cargador; hoy solo está la de espacios y normas. */
export default async function ParrillaPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | undefined>>;
}) {
  const session = await paginaConRol("media", "gerente");
  const rol = await rolDeVista(session);
  if (!esRolValido(rol) || !trabajaContenido(rol)) notFound();

  const pedido = (await searchParams) ?? {};
  const vista = vistaDeParrilla(pedido.vista);
  const hoy = hoyEnBogota();
  const { creadores, elegido, tipos, reglas, personas } = await cargarNormas(db, { userId: session.user.id, rol, pedido, hoy });

  return (
    <PageShell titulo="Media" descripcion="Cuántos espacios tiene cada creador, a qué hora y con qué contenido.">
      <div className="space-y-6">
        <PestanasDeMedia tab="parrilla" />
        {elegido ? (
          <>
            <nav aria-label="Creador" className="-mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
              {creadores.map((creador) => (
                <Enlace
                  key={creador.id}
                  precarga="al-pasar"
                  href={hrefDeParrilla(vista, creador.id)}
                  aria-current={creador.id === elegido.id ? "true" : undefined}
                  className={cn(
                    "inline-flex h-11 shrink-0 items-center rounded-full border px-4 text-sm transition-colors sm:h-9",
                    creador.id === elegido.id ? "border-primary bg-primary/10 text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {creador.nombre}
                </Enlace>
              ))}
            </nav>
            <EncargadoDelCreador creador={elegido} personas={personas} />
            {/* Con la llave, lo que se estaba armando para un creador no pasa a otro. */}
            <NormasDelCreador key={elegido.id} creador={elegido} tipos={tipos} hoy={hoy} />
          </>
        ) : (
          <Vacio>Todavía no hay creadores activos. Agrégalos en la pestaña Creadores.</Vacio>
        )}
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <TiposDeContenido tipos={tipos} />
          <ReglasDeLaParrilla reglas={reglas} />
        </div>
      </div>
    </PageShell>
  );
}
