import { notFound, redirect } from "next/navigation";
import { paginaConRol } from "@/lib/auth/page-guards";
import { rolDeVista } from "@/lib/auth/vista";
import { esRolValido, trabajaContenido } from "@/lib/auth/roles";
import { db } from "@/lib/db";
import { UTM_MEDIUM_CONTENIDO } from "@/lib/atribucion/canal";
import { hoyEnBogota } from "@/lib/format";
import { REDES_DE_CONTENIDO } from "@/lib/media/redes";
import { ORDENES_DE_PIEZAS, hayFiltroActivo } from "@/lib/media/lista-de-piezas";
import { ESTADOS_DE_PIEZA } from "@/lib/media/estado-de-pieza";
import { BarraDeLista, ControlDeOrden } from "@/components/filtros/barra-de-lista";
import { siguienteQuery } from "@/components/filtros/query";
import { BuscadorUrl } from "@/components/filtros/buscador-url";
import { cambiosParaQuitar, type FiltroDeclarado } from "@/components/filtros/declaracion";
import { CarpetasDePiezas, MigasDePiezas, nombreDeGrabacion } from "@/components/media/carpetas-de-piezas";
import { ESTADOS } from "@/components/media/estado-de-pieza";
import { PageShell } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import { Enlace } from "@/components/enlace";
import { PestanasDeMedia } from "@/components/media/pestanas-de-media";
import { PESTANAS_DE_MEDIA } from "@/lib/media/pestanas";
import { PanelDeMedia } from "@/components/media/panel-de-media";
import { PanelDeCreadores } from "@/components/media/panel-de-creadores";
import { InfoUtmDeMedia } from "@/components/media/info-utm";
import { cargarDatosDeMedia } from "@/lib/media/cargar-datos";
import { nombreDelMes } from "@/lib/queries/metas";

/**
 * Media › Piezas y las pestañas sin ruta propia (ADR 0107). La guarda deja pasar a media y
 * gerente; el developer pasa por `esAccesoTotal`, y la pregunta de fondo se repite sobre el rol
 * de VISTA. Los creadores salen filtrados por el alcance; los links se arman aqui, nunca se guardan.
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
  // «Hoy» fue una pestaña vacía: lo de hoy vive en Inicio, y un enlace guardado llega allá.
  if (pedido.tab === "hoy") redirect("/media/inicio");
  const hoy = hoyEnBogota();
  const { tab, visibles, conSinPrograma, programa, lista, tipos, filtro, total, paginas, pagina, vistas, carpetas, meses, grabacionElegida, creadoresConLinks, opciones } = await cargarDatosDeMedia(db, {
    userId: session.user.id, rol, pedido, hoy, carpetas: true,
  });

  const elCreador = lista.find((c) => c.id === filtro.creadorId);
  const filtros: FiltroDeclarado[] = [
    { tipo: "select", nombre: "estado", etiqueta: "Estado", opciones: ESTADOS_DE_PIEZA.map((e) => ({ value: e, label: ESTADOS[e].texto })) },
    { tipo: "select", nombre: "alerta", etiqueta: "Alerta", todos: "Todas", opciones: [{ value: "atrasada", label: "Atrasada" }] },
    { tipo: "select", nombre: "mes", etiqueta: "Mes de publicación", opciones: meses.map((m) => ({ value: m, label: nombreDelMes(m) })) },
    {
      tipo: "select", nombre: "creador", etiqueta: "Creador", todos: "Todos los creadores", clavesExtra: ["grabacion"],
      // Una grabación es de un solo creador: adentro de ella se cambia de creador por las migas.
      opciones: (elCreador && filtro.grabacion ? [elCreador] : lista).map((c) => ({ value: c.id, label: c.nombre })),
    },
    { tipo: "select", nombre: "tipo", etiqueta: "Tipo", todos: "Todos los tipos", opciones: tipos.map((t) => ({ value: t.id, label: t.nombre })) },
    { tipo: "select", nombre: "red", etiqueta: "Red", todos: "Todas las redes", opciones: REDES_DE_CONTENIDO.map((r) => ({ value: r, label: r })) },
  ];
  const actual = new URLSearchParams(Object.entries(pedido).filter((e): e is [string, string] => typeof e[1] === "string"));
  // Todo cambio vuelve a la primera pagina (lo hace `siguienteQuery`).
  const hrefCon = (cambios: Record<string, string | null>) => {
    const q = siguienteQuery(actual, cambios);
    return q ? `/media?${q}` : "/media";
  };
  const hrefDePagina = (n: number) => {
    const base = hrefCon({});
    return n > 1 ? `${base}${base.includes("?") ? "&" : "?"}pagina=${n}` : base;
  };
  // La ficha que se buscaba ya no está (la anularon): queda la lista.
  if (filtro.piezaId && total === 0) redirect(hrefCon({ pieza: null }));
  const sinFiltros = { ...cambiosParaQuitar(filtros), q: null };
  const laGrabacion = filtro.grabacion === "sin" ? nombreDeGrabacion(null) : grabacionElegida ? nombreDeGrabacion(grabacionElegida.fecha) : null;
  const migas = [
    { texto: "Piezas", href: hrefCon(sinFiltros) },
    ...(elCreador ? [{ texto: elCreador.nombre, href: hrefCon({ ...sinFiltros, creador: elCreador.id }) }] : []),
    ...(laGrabacion ? [{ texto: laGrabacion, href: hrefCon({}) }] : []),
  ];

  return (
    <PageShell titulo="Media" descripcion="Los creadores y su contenido: cada pieza tiene su link.">
      <div className="space-y-6">
        <PestanasDeMedia
          tab={tab}
          programa={programa}
          programas={visibles.map((p) => ({ id: p.id, nombre: p.nombre }))}
          conSinPrograma={conSinPrograma}
        />
        {tab === "creadores" ? (
          <>
            <PanelDeMedia
              piezas={vistas}
              filtrado={hayFiltroActivo(filtro)}
              fichaInicial={filtro.piezaId ? { id: filtro.piezaId, alCerrar: hrefCon({ pieza: null }) } : null}
              barra={
                <BarraDeLista
                  total={total}
                  sustantivo={{ singular: "pieza", plural: "piezas" }}
                  filtros={filtros}
                  buscador={<BuscadorUrl placeholder="Buscar por nombre de pieza, creador o tipo" />}
                  clavesCompuestas={["q"]}
                  compuestoActivo={filtro.q !== ""}
                  orden={carpetas ? null : <ControlDeOrden nombre="orden" valor={filtro.orden} opciones={ORDENES_DE_PIEZAS.map((o) => ({ value: o.value, label: o.label }))} />}
                />
              }
              migas={migas.length > 1 ? <MigasDePiezas migas={migas} /> : null}
              carpetas={
                carpetas ? (
                  <CarpetasDePiezas carpetas={carpetas} hrefDe={(c) => hrefCon(c.creador === null ? { grabacion: c.id } : { creador: c.id })} />
                ) : null
              }
              opciones={opciones}
            />
            {paginas > 1 ? (
              <nav aria-label="Páginas" className="flex items-center justify-between text-sm text-muted-foreground">
                <span>Página {pagina} de {paginas}</span>
                <span className="flex gap-2">
                  {pagina > 1 ? <Button variant="outline" size="sm" render={<Enlace precarga="nunca" href={hrefDePagina(pagina - 1)} />}>Anterior</Button> : null}
                  {pagina < paginas ? <Button variant="outline" size="sm" render={<Enlace precarga="nunca" href={hrefDePagina(pagina + 1)} />}>Siguiente</Button> : null}
                </span>
              </nav>
            ) : null}
          </>
        ) : tab === "links" ? (
          <PanelDeCreadores creadores={creadoresConLinks} opciones={opciones} />
        ) : tab === "info" ? (
          <InfoUtmDeMedia medio={UTM_MEDIUM_CONTENIDO} redes={REDES_DE_CONTENIDO} />
        ) : (
          <p className="max-w-prose rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
            {PESTANAS_DE_MEDIA.find((p) => p.id === tab)?.vacia}
          </p>
        )}
      </div>
    </PageShell>
  );
}
