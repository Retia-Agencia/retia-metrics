import { notFound } from "next/navigation";
import { paginaConRol } from "@/lib/auth/page-guards";
import { rolDeVista } from "@/lib/auth/vista";
import { esRolValido, trabajaContenido } from "@/lib/auth/roles";
import { db } from "@/lib/db";
import { sumarDias, ultimoDiaDelMes } from "@/lib/dias-habiles";
import { hoyEnBogota } from "@/lib/format";
import { ORDENES_DE_RESULTADOS, cargarResultados } from "@/lib/media/cargar-resultados";
import { hrefDeResultados } from "@/lib/media/pestanas";
import { nombreDelMes } from "@/lib/queries/metas";
import { ControlDeOrden } from "@/components/filtros/barra-de-lista";
import { FiltroDeCreadores } from "@/components/media/filtro-de-creadores";
import { PasarPeriodo } from "@/components/media/navegacion-de-parrilla";
import { Pestanas } from "@/app/(app)/media/pestanas";
import { ResultadosDeMedia } from "@/components/media/resultados-de-media";
import { PageShell } from "@/components/page-shell";

/** Media › Resultados (ticket 333): la misma guarda que /media. */
export default async function ResultadosPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | undefined>>;
}) {
  const session = await paginaConRol("media", "gerente");
  const rol = await rolDeVista(session);
  if (!esRolValido(rol) || !trabajaContenido(rol)) notFound();

  const pedido = (await searchParams) ?? {};
  const { mes, orden, piezas, ultimoMes, filtro } = await cargarResultados(db, { userId: session.user.id, rol, pedido, hoy: hoyEnBogota() });
  const irA = (otro?: string) => hrefDeResultados({ creador: pedido.creador, encargado: pedido.encargado, orden: pedido.orden, mes: otro?.slice(0, 7) });

  return (
    <PageShell titulo="Media" descripcion="Qué trajo cada pieza publicada: leads, citas y ventas.">
      <div className="space-y-6">
        <Pestanas tab="resultados" actor={{ id: session.user.id, rol }} />
        <FiltroDeCreadores {...filtro} orden={<ControlDeOrden nombre="orden" valor={orden} opciones={[...ORDENES_DE_RESULTADOS]} />} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold first-letter:uppercase">{nombreDelMes(mes)}</h2>
          <PasarPeriodo actual="Este mes" anterior={irA(sumarDias(`${mes}-01`, -1))} siguiente={irA(sumarDias(ultimoDiaDelMes(mes), 1))} deHoy={irA()} />
        </div>
        <ResultadosDeMedia piezas={piezas} mes={mes} ultimoMes={ultimoMes === null ? null : { nombre: nombreDelMes(ultimoMes), href: irA(ultimoMes) }} />
      </div>
    </PageShell>
  );
}
