import { Suspense } from "react";
import { redirect } from "next/navigation";
import { z } from "zod";
import { CuerpoDelHub } from "@/components/hub/cuerpo-del-hub";
import { EsqueletoDelHub, EsqueletoDelNorte } from "@/components/hub/esqueleto-del-hub";
import { FiltrosDelHub } from "@/components/hub/filtros-del-hub";
import { Pestanas, pestanaActiva, urlConSeccion, type Pestana } from "@/components/layout/pestanas";
import { PantallaFija, clasesDeZonaConScroll } from "@/components/layout/pantalla-fija";
import { VamosALlegar } from "@/components/metas/vamos-a-llegar";
import { PageShell } from "@/components/page-shell";
import { esAdministrador, veEquipoComercial, veTableroDelPrograma } from "@/lib/auth/roles";
import { paginaConCapacidad, programaDeTabOConfigurar } from "@/lib/auth/page-guards";
import { rolDeVista } from "@/lib/auth/vista";
import { db } from "@/lib/db";
import { fecha, hoyEnBogota } from "@/lib/format";
import { lineaDeLaCohorte } from "@/lib/hub/linea-de-cohorte";
import { origenDeLaPagina } from "@/lib/navegacion/volver";
import { queryDeComercialDesdeHoy, queryDePautaDesdeOrigen, rutaDePrograma, type SeccionDelHub } from "@/lib/nav";
import { resolverCorteDePauta } from "@/lib/pauta/corte-de-pauta";
import { opcionesDeCorteDePauta } from "@/lib/pauta/opciones-de-corte";
import { resumenDeFiltrosDePauta, VISTAS_DE_PAUTA, vistaDePauta } from "@/lib/pauta/vista-de-pauta";
import { parsearPeriodoUrl, periodoPorDefectoDelHub } from "@/lib/periodo";
import { cohorteDeLaUrl, TODAS_LAS_COHORTES } from "@/lib/queries/cohorte-del-hub";
import { filtrosDeSkuDeLaUrl, opcionesDeFiltrosDeSku } from "@/lib/queries/filtros-de-sku";
import { armarDatosDeObjetivos } from "@/lib/queries/objetivos";
import { ventanaRitmoDeUrl } from "@/lib/queries/proyeccion";
import { resolverContextoDeVista, type EntradaDeVista } from "@/lib/queries/vista-dashboard";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ programa: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * El filtro de closer de la URL es un `users.id` (ticket 167, Decision 5): un valor
 * que no es uuid se ignora (no filtra), igual que el filtro de area.
 */
const esquemaFiltroCloser = z.string().uuid().optional().catch(undefined);

/** Un parametro de la URL solo sirve si vino una vez y como texto. */
function texto(valor: string | string[] | undefined): string | undefined {
  return typeof valor === "string" && valor !== "" ? valor : undefined;
}

export default async function HubDelProgramaPage({ params, searchParams }: Props) {
  // La guarda corre PRIMERO, antes de mirar el slug: sin sesion redirige a login
  // aunque el programa no exista. El tablero lo ven gerente, developer y el paid trafficker
  // (ADR 0052, ticket 102); el closer ya NO (ticket 224, ADR 0082) y la ruta le responde 404
  // —`paginaConCapacidad` con `veTableroDelPrograma`, por capacidad, nunca `rol === "..."`—.
  // Cada rol solo en SUS programas (ADR 0048): el alcance decide cuales.
  const session = await paginaConCapacidad(veTableroDelPrograma);

  const { programa: slug } = await params;
  // El rol de vista, no `session.user.rol` crudo (ADR 0028). El programa se resuelve
  // DENTRO del alcance de la sesion: un slug de un programa que esta sesion no ve
  // vuelve `null`, igual que uno inexistente o inactivo (ADR 0048, ticket 094).
  const rol = await rolDeVista(session);
  const programa = await programaDeTabOConfigurar(session.user.id, rol, slug);
  // Sin equipo (paid trafficker): ni comparativo, ni comisión, ni filtro de closer, ni la
  // lista detrás de una cifra. Se decide aquí, en el servidor, y se proyecta antes de pintar.
  const veEquipo = veEquipoComercial(rol);

  const busqueda = await searchParams;
  // `?seccion=origen` ya no existe (412): Origen es la vista Canal de Pauta.
  const haciaPauta = queryDePautaDesdeOrigen(busqueda);
  if (haciaPauta) redirect(`${rutaDePrograma(programa.slug, "hub")}${haciaPauta}`);
  const haciaComercial = queryDeComercialDesdeHoy(busqueda);
  if (haciaComercial) redirect(`${rutaDePrograma(programa.slug, "hub")}${haciaComercial}`);
  const hoy = hoyEnBogota();

  // El Hub (ADR 0086, ticket 250): una pantalla fija con cuatro pestañas en `?seccion=`, en
  // este orden. Comercial es la Operación de antes; Pauta junta origen, cohorte, embudo y ROAS
  // (355, 412); Objetivos junta las metas (505). Hoy se retiró (506): `?seccion=hoy` abre Comercial en Hoy.
  const base = rutaDePrograma(programa.slug, "hub");
  const pestanas: Pestana[] = [
    {
      id: "comercial",
      etiqueta: "Comercial",
      descripcion: "El embudo, las llamadas y el trabajo de cada closer.",
      href: urlConSeccion(base, busqueda, "comercial"),
    },
    {
      id: "dinero",
      etiqueta: "Dinero",
      descripcion: "Lo vendido, lo recaudado y lo que falta por cobrar.",
      href: urlConSeccion(base, busqueda, "dinero"),
    },
    {
      id: "pauta",
      etiqueta: "Pauta",
      descripcion: "De dónde vienen los registros, qué rindió la plata y cómo va la cohorte.",
      href: urlConSeccion(base, busqueda, "pauta"),
    },
    {
      id: "objetivos",
      etiqueta: "Objetivos",
      descripcion: "¿Vamos a llegar? El mes, la cohorte, la semana y hoy contra su objetivo.",
      href: urlConSeccion(base, busqueda, "objetivos"),
    },
  ] satisfies (Pestana & { id: SeccionDelHub })[];
  const seccion = pestanaActiva(texto(busqueda.seccion), pestanas, "comercial") as SeccionDelHub;
  const opcionesDeCorte = seccion === "pauta" ? await opcionesDeCorteDePauta(db, programa.id) : [];
  const corte = resolverCorteDePauta(opcionesDeCorte, busqueda.corte, busqueda.corte_id);

  // El filtro sale de la URL, nunca de la sesion: un closer que entra sin filtro ve
  // el programa completo, igual que un gerente (ADR 0048: dentro de su programa, ve
  // todo). Si la sesion decidiera el filtro, "todos ven todo" duraria hasta el primer
  // descuido.
  //
  // Objetivos es una vista fija del programa entero, sin filtros ni selector.
  const esObjetivos = seccion === "objetivos";
  // La ventana del ritmo de la Proyección sale de `?ritmo=`, validada: un valor raro vuelve a 10. No es un filtro
  // del Hub sino un campo de Configurar (vive en el enlace), así que Objetivos también lo respeta.
  const ventanaRitmo = ventanaRitmoDeUrl(busqueda.ritmo);
  // Streaming: la cabecera (pestañas, periodo, cohorte) sale con lo BARATO (`resolverContextoDeVista`) y
  // cada cuerpo llega después dentro de su <Suspense>. Objetivos arranca ya con la MISMA promesa de
  // contexto (no se resuelve dos veces) y se espera en el cuerpo; los `catch` vacíos
  // solo evitan el aviso de "rechazo sin manejar" si algo falla antes: quien espera la promesa sigue viendo el error.
  // Objetivos usa el programa entero con el periodo "hoy".
  const entradaDeVista: EntradaDeVista = esObjetivos
    ? { programId: programa.id, hoy, periodo: { preset: "hoy" }, preset: "hoy", claveCloser: null }
    : {
        programId: programa.id,
        hoy,
        periodo: parsearPeriodoUrl(busqueda, { porDefecto: periodoPorDefectoDelHub(seccion, { todos: false }) }),
        // El filtro de cohorte es del Hub y va a la consulta (377); Objetivos no lo usa.
        filtroDeCohorte: { parametro: cohorteDeLaUrl(busqueda.cohorte) },
        filtrosDeSku: filtrosDeSkuDeLaUrl(busqueda),
        preset: texto(busqueda.rango) ?? "hoy",
        desde: texto(busqueda.desde),
        hasta: texto(busqueda.hasta),
        claveCloser: veEquipo ? esquemaFiltroCloser.parse(texto(busqueda.closer)) ?? null : null,
      };
  // Una sola resolución del contexto: la cabecera la espera y Objetivos la reutiliza.
  const contextoPendiente = resolverContextoDeVista(entradaDeVista);
  contextoPendiente.catch(() => undefined);
  const datosDeObjetivos = esObjetivos ? armarDatosDeObjetivos({ programId: programa.id, hoy, ventanaRitmo, contexto: contextoPendiente }) : null;
  datosDeObjetivos?.catch(() => undefined);
  const contexto = await contextoPendiente;
  const [closersDelFiltro, opcionesDeSku] = await Promise.all([
    !esObjetivos && veEquipo ? contexto.closers() : [],
    !esObjetivos ? opcionesDeFiltrosDeSku(db, programa.id) : Promise.resolve({ nombres: [], skus: [] }),
  ]);

  const { elegida, opciones, ventas } = contexto.filtroDeCohorte;
  const conFiltroDeCohorte = seccion === "comercial" || seccion === "dinero" || seccion === "pauta";
  const lineaDeCohorte = conFiltroDeCohorte
    ? lineaDeLaCohorte({
        cohorte: elegida ? { codigo: elegida.codigo, metaCupos: elegida.metaCupos, inicioVentas: elegida.inicioVentas, cierreVentas: elegida.cierreVentas } : null,
        ventas,
      })
    : undefined;

  const { desde, hasta } = contexto.seleccion.rango;
  // Un solo dia se escribe una sola vez: "15 sep 2026", no "15 sep 2026 a 15 sep 2026".
  const rangoLegible = desde === hasta ? fecha(desde) : `${fecha(desde)} a ${fecha(hasta)}`;
  const origen = origenDeLaPagina(base, busqueda);
  const configurar = esAdministrador(rol)
    ? { hrefBase: `/p/${encodeURIComponent(programa.slug)}/programa?seccion=ventas`, origen }
    : null;
  const datosDelPrograma = { id: programa.id, slug: programa.slug, nombre: programa.nombre };
  const norte = <VamosALlegar programa={datosDelPrograma} hoy={hoy} origen={origen} conListas={veEquipo} configurar={configurar} />;

  return (
    <PageShell
      titulo={programa.nombre}
      // La descripcion sale de la cohorte que esta en la base, no de un texto fijo:
      // un programa nuevo creado desde Ajustes describe su propia cohorte sin tocar
      // codigo (ADR 0012).
      descripcion={
        conFiltroDeCohorte
          ? `${elegida ? `Cohorte ${elegida.codigo}` : "Todas las cohortes"} · ${rangoLegible}`
          : contexto.cohorte
            ? `Cohorte ${contexto.cohorte.codigo} · ${rangoLegible}`
            : `Sin cohorte activa · ${rangoLegible}`
      }
      fija
    >
      <PantallaFija>
        <div className="flex min-w-0 items-center gap-2">
          <div className="min-w-0 flex-1 overflow-hidden">
            <Pestanas grupos={[{ pestanas }]} activa={seccion} etiqueta="Sección del Hub" />
          </div>
        </div>
        {esObjetivos ? null : (
          <div className="flex min-w-0 max-w-full flex-wrap items-start justify-between gap-2">
            {seccion === "pauta" ? (
              <div className="order-first w-full sm:order-last sm:w-auto">
                <Pestanas
                  grupos={[{ pestanas: VISTAS_DE_PAUTA.map((v) => ({ ...v, href: urlConSeccion(base, busqueda, v.id === "resultados" ? null : v.id, { parametro: "vista" }) })) }]}
                  activa={vistaDePauta(busqueda.vista)}
                  etiqueta="Vista de Pauta"
                />
              </div>
            ) : null}
            <div className="min-w-0 flex-1">
            <FiltrosDelHub
              periodo={contexto.periodo}
              anteriorDisponible={contexto.anteriorDisponible}
              conDesdeElInicio={seccion === "pauta"}
              claveCloser={contexto.claveCloser}
              closers={closersDelFiltro}
              filtraCloser={veEquipo}
              cohorte={conFiltroDeCohorte ? { valor: elegida?.id ?? TODAS_LAS_COHORTES, opciones } : undefined}
              sku={conFiltroDeCohorte ? { valor: contexto.filtrosDeSku, opciones: opcionesDeSku } : undefined}
              lineaDeCohorte={lineaDeCohorte}
              corte={seccion === "pauta" ? { opciones: opcionesDeCorte, elegido: corte } : undefined}
            />
            {seccion === "pauta" ? (
              <p className="mt-1 text-xs text-muted-foreground" data-testid="resumen-de-filtros">
                {resumenDeFiltrosDePauta({
                  programa: programa.nombre,
                  cohorte: elegida?.codigo ?? null,
                  rango: contexto.seleccion.rango,
                  comparacion: contexto.periodo.b,
                  closer: closersDelFiltro.find((c) => c.id === contexto.claveCloser)?.label ?? null,
                  escribirFecha: fecha,
                  corte,
                })}
              </p>
            ) : null}
            </div>
          </div>
        )}

        <div className={clasesDeZonaConScroll()}>
          <Suspense key={`${slug}?${JSON.stringify(busqueda)}`} fallback={<EsqueletoDelHub />}>
            <CuerpoDelHub
              rol={rol}
              programa={datosDelPrograma}
              busqueda={busqueda}
              corte={corte}
              seccion={seccion}
              hoy={hoy}
              ventanaRitmo={ventanaRitmo}
              entradaDeVista={entradaDeVista}
              contexto={contexto}
              datosDeObjetivos={datosDeObjetivos}
              origen={origen}
              configurar={configurar}
              norte={<Suspense fallback={<EsqueletoDelNorte />}>{norte}</Suspense>}
              base={base}
            />
          </Suspense>
        </div>
      </PantallaFija>
    </PageShell>
  );
}
