import { notFound } from "next/navigation";
import { Suspense } from "react";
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
import { Pestanas } from "@/app/(app)/media/pestanas";
import { PiezaAbierta } from "@/app/(app)/media/pieza-abierta";
import { Paginas } from "@/components/media/paginas";
import { MesDeResultados, ResultadosDeMedia } from "@/components/media/resultados-de-media";
import { PageShell } from "@/components/page-shell";

/** Media › Resultados (tickets 333 y 588): la misma guarda que /media. */
export default async function ResultadosPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | undefined>>;
}) {
  const session = await paginaConRol("media", "gerente");
  const rol = await rolDeVista(session);
  if (!esRolValido(rol) || !trabajaContenido(rol)) notFound();

  const pedido = (await searchParams) ?? {};
  const hoy = hoyEnBogota();
  const actor = { id: session.user.id, rol };
  const { mes, orden, piezas, pagina, paginas, ultimoMes, filtro } = await cargarResultados(db, { userId: actor.id, rol, pedido, hoy });
  // Lo que se conserva al cambiar de mes y al abrir y cerrar una pieza.
  const vista = { creador: pedido.creador, encargado: pedido.encargado, orden: pedido.orden, mes: pedido.mes };
  const enPagina = { ...vista, pagina: pedido.pagina };
  const irA = (dia: string) => hrefDeResultados({ ...vista, mes: dia.slice(0, 7) });

  return (
    <PageShell titulo="Media">
      <div className="space-y-5">
        <Pestanas tab="resultados" actor={actor} />
        <MesDeResultados nombre={nombreDelMes(mes)} anterior={irA(sumarDias(`${mes}-01`, -1))} siguiente={irA(sumarDias(ultimoDiaDelMes(mes), 1))} />
        <FiltroDeCreadores {...filtro} orden={<ControlDeOrden nombre="orden" valor={orden} opciones={[...ORDENES_DE_RESULTADOS]} />} />
        <ResultadosDeMedia
          piezas={piezas.map((pieza) => ({ ...pieza, href: hrefDeResultados({ ...enPagina, pieza: pieza.id }) }))}
          ultimoMes={ultimoMes === null ? null : { nombre: nombreDelMes(ultimoMes), href: irA(ultimoMes) }}
        />
        <Paginas pagina={pagina} paginas={paginas} hrefDe={(n) => hrefDeResultados({ ...vista, pagina: String(n) })} />
        <Suspense>
          <PiezaAbierta piezaId={pedido.pieza} actor={actor} hoy={hoy} hrefAlCerrar={hrefDeResultados(enPagina)} />
        </Suspense>
      </div>
    </PageShell>
  );
}
