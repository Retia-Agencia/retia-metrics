import { notFound } from "next/navigation";
import { BarraDeLista } from "@/components/filtros/barra-de-lista";
import { GuionTranscrito } from "@/components/media/guion-transcrito";
import { Paginas } from "@/components/media/paginas";
import { PegarLinks } from "@/components/media/pegar-links";
import { Pestanas } from "@/app/(app)/media/pestanas";
import { RefrescarLaCola } from "@/components/media/refrescar-la-cola";
import { TandasDeLinks } from "@/components/media/tandas-de-links";
import { VistasDeGuiones } from "@/components/media/vistas-de-guiones";
import { PageShell } from "@/components/page-shell";
import { paginaConRol } from "@/lib/auth/page-guards";
import { esRolValido, trabajaContenido } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { db } from "@/lib/db";
import { cargarTranscripciones } from "@/lib/media/cargar-transcripciones";
import { hrefDeTranscribir, type PedidoDeTranscribir } from "@/lib/media/pestanas";

/** La cola avanza después de responder, dentro del tiempo de esta página. */
export const maxDuration = 300;

/** Media › Guiones › Transcribir: la misma guarda que /media. */
export default async function TranscribirPage({ searchParams }: { searchParams?: Promise<Record<string, string | undefined>> }) {
  const session = await paginaConRol("media", "gerente");
  const rol = await rolDeVista(session);
  if (!esRolValido(rol) || !trabajaContenido(rol)) notFound();

  const { tanda, guion, ver, pagina } = (await searchParams) ?? {};
  const pedido: PedidoDeTranscribir = { tanda, guion, ver, pagina };
  const vista = await cargarTranscripciones(db, pedido);

  return (
    <PageShell titulo="Media" descripcion="Pega el link de un video y recibe su guion en español.">
      <div className="space-y-6">
        <Pestanas tab="colecciones" actor={{ id: session.user.id, rol }} />
        <VistasDeGuiones vista="transcribir" />
        <PegarLinks pedido={pedido} />
        {vista.avisoDeLaCola ? (
          <p role="status" className="rounded-lg bg-tono-alerta-suave p-3 text-sm">
            {vista.avisoDeLaCola} Los videos en cola no se pierden: siguen solos cuando se resuelva.
          </p>
        ) : null}
        <BarraDeLista
          total={vista.total}
          sustantivo={{ singular: "tanda", plural: "tandas" }}
          filtros={[{ tipo: "select", nombre: "ver", etiqueta: "Ver", todos: "Todas las tandas", opciones: [{ value: "fallos", label: "Solo lo que falló" }] }]}
        />
        <TandasDeLinks vista={vista} pedido={pedido} />
        <Paginas pagina={vista.pagina} paginas={vista.paginas} hrefDe={(n) => hrefDeTranscribir({ ver, pagina: String(n) })} />
        {vista.guion ? <GuionTranscrito key={vista.guion.id} video={vista.guion} pedido={pedido} /> : null}
        {vista.enCola > 0 ? <RefrescarLaCola cadaSegundos={vista.avisoDeLaCola ? 60 : 8} /> : null}
      </div>
    </PageShell>
  );
}
