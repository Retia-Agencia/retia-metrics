import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { Pestanas } from "@/app/(app)/media/pestanas";
import { PiezaAbierta } from "@/app/(app)/media/pieza-abierta";
import { Enlace } from "@/components/enlace";
import { BuscadorUrl } from "@/components/filtros/buscador-url";
import { CrearPieza } from "@/components/media/crear-pieza";
import { ETAPAS } from "@/components/media/estado-de-pieza";
import { ChipsDeCreadores } from "@/components/media/chips-de-creadores";
import { HoyOTablero } from "@/components/media/hoy-o-tablero";
import { Tablero } from "@/components/media/tablero";
import { PantallaFija } from "@/components/layout/pantalla-fija";
import { PageShell } from "@/components/page-shell";
import { paginaConRol } from "@/lib/auth/page-guards";
import { esRolValido, trabajaContenido } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { db } from "@/lib/db";
import { hoyEnBogota } from "@/lib/format";
import { cargarTablero } from "@/lib/media/cargar-tablero";
import { hrefDeAjustes, hrefDeHoy, hrefDeTablero } from "@/lib/media/pestanas";
import { nombreDelMes } from "@/lib/queries/metas";

/** Las pestañas que vivían en `?tab=`: un enlace guardado llega a donde quedó cada una (ticket 588). */
const PESTANAS_VIEJAS: Record<string, string> = { hoy: hrefDeHoy(), links: hrefDeAjustes("creadores"), info: hrefDeAjustes() };

/**
 * Media › Hoy › Tablero (ticket 588): cada video en su columna y, con `?pieza=`, su panel. La guarda deja pasar a media y
 * gerente; el developer pasa por `esAccesoTotal`, y la pregunta de fondo se repite sobre el rol de VISTA.
 */
export default async function MediaPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | undefined>>;
}) {
  const session = await paginaConRol("media", "gerente");
  const rol = await rolDeVista(session);
  if (!esRolValido(rol) || !trabajaContenido(rol)) notFound();

  const pedido = (await searchParams) ?? {};
  if (pedido.tab && Object.hasOwn(PESTANAS_VIEJAS, pedido.tab)) redirect(PESTANAS_VIEJAS[pedido.tab]);
  const hoy = hoyEnBogota();
  const actor = { id: session.user.id, rol };
  const { columnas, creadores, enFiltro, creadorId, filtro, diasDePublicado, tipos } = await cargarTablero(db, { userId: actor.id, rol, pedido, hoy });

  const { pieza, creador, programa, mes, estado, grabacion, tipo, red, alerta, q } = pedido;
  // Lo que se conserva al abrir y cerrar una pieza.
  const vista = { creador, programa, mes, estado, grabacion, tipo, red, alerta, q };
  const viendo = [
    programa ? "un programa" : null,
    filtro.estado ? ETAPAS[filtro.estado] : null,
    filtro.mes ? nombreDelMes(filtro.mes) : null,
    filtro.grabacion ? "una grabación" : null,
    filtro.otros ? "con filtros" : null,
  ].filter((texto) => texto !== null);

  return (
    <PageShell titulo="Media" fija>
      <PantallaFija>
        <Pestanas tab="hoy" actor={actor} />
        <HoyOTablero vista="tablero" hoy={hoy}>
          <BuscadorUrl placeholder="Buscar un video" />
          <CrearPieza creadores={creadores} tipos={tipos} creadorId={creadorId} />
        </HoyOTablero>
        <ChipsDeCreadores creadores={enFiltro} creadorId={creadorId} hrefDe={(id) => hrefDeTablero({ ...vista, grabacion: undefined, creador: id })} />
        {viendo.length > 0 ? (
          <p className="text-sm text-muted-foreground">
            Viendo solo: {viendo.join(", ")}.{" "}
            <Enlace precarga="nunca" href={hrefDeTablero({ creador })} className="text-marca-texto underline underline-offset-4">Ver todo</Enlace>
          </p>
        ) : null}
        <Tablero columnas={columnas} diasDePublicado={diasDePublicado} pedido={vista} />
        <Suspense>
          <PiezaAbierta piezaId={pieza} actor={actor} hoy={hoy} hrefAlCerrar={hrefDeTablero(vista)} />
        </Suspense>
      </PantallaFija>
    </PageShell>
  );
}
