import { Suspense } from "react";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { CuerpoDelHub } from "@/components/hub/cuerpo-del-hub";
import { EsqueletoDelHub, EsqueletoDelNorte } from "@/components/hub/esqueleto-del-hub";
import { FiltrosDelHub } from "@/components/hub/filtros-del-hub";
import { Pestanas, pestanaActiva, urlConSeccion, type Pestana } from "@/components/layout/pestanas";
import { PantallaFija, clasesDeZonaConScroll } from "@/components/layout/pantalla-fija";
import { VamosALlegar } from "@/components/metas/vamos-a-llegar";
import { PageShell } from "@/components/page-shell";
import { esAdministrador, esDeSoloLectura, veEquipoComercial, veTableroDelPrograma } from "@/lib/auth/roles";
import { paginaConCapacidad, programaDeTabOConfigurar } from "@/lib/auth/page-guards";
import { rolDeVista } from "@/lib/auth/vista";
import { db } from "@/lib/db";
import { ErrorDeApp } from "@/lib/errors";
import { hoyEnBogota } from "@/lib/format";
import { cargarDatosDeLaPantallaDelHub } from "@/lib/hub-programa/cargar-datos-de-pauta";
import { origenDeLaPagina } from "@/lib/navegacion/volver";
import { queryDeComercialDesdeHoy, queryDePautaDesdeOrigen, rutaDePrograma, type SeccionDelHubDelPrograma } from "@/lib/nav";
import { resolverCorteDePauta } from "@/lib/pauta/corte-de-pauta";
import { sincronizarPautaDesdeElHub } from "@/lib/pauta/dia-en-curso";
import { opcionesDeCorteDePauta } from "@/lib/pauta/opciones-de-corte";
import { VISTAS_DE_PAUTA, vistaDePauta } from "@/lib/pauta/vista-de-pauta";
import { atajosDelHub, parsearPeriodoUrl, periodoPorDefectoDelHub } from "@/lib/periodo";
import { cohorteDeLaUrl } from "@/lib/queries/cohorte-del-hub";
import { filtrosDeSkuDeLaUrl, opcionesDeFiltrosDeSku } from "@/lib/queries/filtros-de-sku";
import { armarDatosDeObjetivos } from "@/lib/queries/objetivos";
import { ventanaRitmoDeUrl } from "@/lib/queries/proyeccion";
import { resolverContextoDeVista, type EntradaDeVista } from "@/lib/queries/vista-dashboard";
import { CANAL_SIN_UTM, opcionesDeCanalDelHub, resolverCanalDelHub } from "@/lib/queries/resolver-filtros";
import { cohortesDelFiltro } from "@/lib/queries/deal-en-ciclo";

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

const SIN_CANAL = { limpiar: ["canal"] };

/** Un parametro de la URL solo sirve si vino una vez y como texto. */
function texto(valor: string | string[] | undefined): string | undefined {
  return typeof valor === "string" && valor !== "" ? valor : undefined;
}

/**
 * El canal de `?canal=` contra los del programa: `undefined` sin filtro, `null` es «Sin UTM». Uno que no existe (o que
 * nombra a varios) no filtra a cero en silencio: no filtra y lo avisa; las opciones ya están en la barra.
 */
async function canalDeLaUrl(programa: { id: string; nombre: string }, valor: string | undefined): Promise<{ canal: string | null | undefined; aviso?: string }> {
  if (!valor) return { canal: undefined };
  try {
    const { id } = await resolverCanalDelHub(db, programa.id, programa.nombre, valor);
    return { canal: id === CANAL_SIN_UTM ? null : id };
  } catch (error) {
    if (error instanceof ErrorDeApp) return { canal: undefined, aviso: "Ese canal no existe en este programa; se muestra sin filtrar por canal." };
    throw error;
  }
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

  // Una pantalla fija con cinco pestañas en `?seccion=`, en este orden (ADR 0146). `?seccion=hoy` abre Comercial en Hoy.
  // El canal es solo de Gráficas: las demás lo quitan de la URL, para que nadie crea que Comercial está filtrado.
  const base = rutaDePrograma(programa.slug, "hub");
  const pestanas: Pestana[] = [
    {
      id: "comercial",
      etiqueta: "Comercial",
      descripcion: "El embudo, las llamadas y el trabajo de cada closer.",
      href: urlConSeccion(base, busqueda, "comercial", SIN_CANAL),
    },
    {
      id: "dinero",
      etiqueta: "Dinero",
      descripcion: "Lo vendido, lo recaudado y lo que falta por cobrar.",
      href: urlConSeccion(base, busqueda, "dinero", SIN_CANAL),
    },
    {
      id: "pauta",
      etiqueta: "Pauta",
      descripcion: "De dónde vienen los registros, qué rindió la plata y cómo va la cohorte.",
      href: urlConSeccion(base, busqueda, "pauta", SIN_CANAL),
    },
    {
      id: "objetivos",
      etiqueta: "Objetivos",
      descripcion: "¿Vamos a llegar? El mes, la cohorte, la semana y hoy contra su objetivo.",
      href: urlConSeccion(base, busqueda, "objetivos", SIN_CANAL),
    },
    {
      id: "graficas",
      etiqueta: "Gráficas",
      descripcion: "Cómo se mueve la operación día a día. Cada punto abre sus registros.",
      href: urlConSeccion(base, busqueda, "graficas"),
    },
  ] satisfies (Pestana & { id: SeccionDelHubDelPrograma })[];
  const seccion = pestanaActiva(texto(busqueda.seccion), pestanas, "comercial") as SeccionDelHubDelPrograma;
  const opcionesDeCorte = seccion === "pauta" ? await opcionesDeCorteDePauta(db, programa.id) : [];
  // El canal solo existe en Gráficas. Se lee a la par del contexto, que no lo usa para leer: solo lo lleva.
  const conCanal = seccion === "graficas";
  const opcionesDeCanalPendientes = conCanal ? opcionesDeCanalDelHub(db, programa.id) : Promise.resolve([]);
  const canalPendiente = conCanal ? canalDeLaUrl(programa, texto(busqueda.canal)) : Promise.resolve({ canal: undefined, aviso: undefined });
  opcionesDeCanalPendientes.catch(() => undefined);
  canalPendiente.catch(() => undefined);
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
  const entradaSinCanal: EntradaDeVista = esObjetivos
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
  const contextoPendiente = resolverContextoDeVista(entradaSinCanal);
  contextoPendiente.catch(() => undefined);
  const datosDeObjetivos = esObjetivos ? armarDatosDeObjetivos({ programId: programa.id, hoy, ventanaRitmo, contexto: contextoPendiente }) : null;
  datosDeObjetivos?.catch(() => undefined);
  const [contextoSinCanal, opcionesDeCanal, canalPedido] = await Promise.all([contextoPendiente, opcionesDeCanalPendientes, canalPendiente]);
  const entradaDeVista: EntradaDeVista = { ...entradaSinCanal, canal: canalPedido.canal };
  const contexto = { ...contextoSinCanal, canal: canalPedido.canal };
  const [closersDelFiltro, opcionesDeSku] = await Promise.all([
    !esObjetivos && veEquipo ? contexto.closers() : [],
    !esObjetivos ? opcionesDeFiltrosDeSku(db, programa.id) : Promise.resolve({ nombres: [], skus: [] }),
  ]);

  const { cohorteId, elegida, opciones } = contexto.filtroDeCohorte;
  const origen = origenDeLaPagina(base, busqueda);
  const configurar = esAdministrador(rol) && !esDeSoloLectura({ rol, soloLectura: session.user.soloLectura })
    ? { hrefBase: `/p/${encodeURIComponent(programa.slug)}/programa?seccion=ventas`, origen }
    : null;
  const datosDelPrograma = { id: programa.id, slug: programa.slug, nombre: programa.nombre };
  const norte = <VamosALlegar programa={datosDelPrograma} hoy={hoy} origen={origen} conListas={veEquipo} configurar={configurar} />;
  // El cuerpo carga todo lo suyo aquí, no en el render de sus componentes: la promesa arranca sin esperarse (la cabecera
  // sale antes) y `CuerpoDelHub` la espera dentro de su <Suspense>. El `catch` vacío solo evita el aviso de rechazo sin
  // manejar; quien espera la promesa sigue viendo el error.
  const datosPendientes = cargarDatosDeLaPantallaDelHub(db, {
    programa: datosDelPrograma, rol, busqueda, seccion, hoy, ventanaRitmo, entradaDeVista, contexto, datosDeObjetivos, origen, configurar, corte,
  });
  datosPendientes.catch(() => undefined);
  // Abrir Pauta refresca el día en curso de Meta si la última sincronización ya envejeció. Corre después de la respuesta;
  // si la carga falló, no hay con qué decidir y no sincroniza.
  if (seccion === "pauta") {
    after(async () => {
      const datos = await datosPendientes.catch(() => null);
      if (datos?.seccion !== "pauta") return;
      await sincronizarPautaDesdeElHub(db, { ultimaSincronizacion: datos.ultimaSincronizacion?.inicio ?? null, ahora: datos.ahora });
    });
  }

  return (
    <PageShell titulo={programa.nombre} fija>
      <PantallaFija>
        <div className="flex min-w-0 flex-wrap items-start gap-x-4 gap-y-2">
          <Pestanas grupos={[{ pestanas }]} activa={seccion} etiqueta="Sección del Hub" />
          {esObjetivos ? null : (
            <div className="min-w-0 flex-auto">
              <FiltrosDelHub
                periodo={contexto.periodo}
                anteriorDisponible={contexto.anteriorDisponible}
                atajos={atajosDelHub({ conMeses: seccion === "graficas", conDesdeElInicio: seccion === "pauta" || seccion === "graficas" })}
                claveCloser={contexto.claveCloser}
                closers={closersDelFiltro}
                filtraCloser={veEquipo}
                cohorte={{ valor: cohortesDelFiltro(cohorteId), opciones }}
                nombreDelInicio={cohorteId === null && elegida ? `Desde el inicio de ${elegida.codigo}` : undefined}
                sku={{ valor: contexto.filtrosDeSku, opciones: opcionesDeSku }}
                corte={seccion === "pauta" ? { opciones: opcionesDeCorte, elegido: corte } : undefined}
                canal={conCanal ? {
                  valor: canalPedido.canal === undefined ? null : canalPedido.canal ?? CANAL_SIN_UTM,
                  opciones: opcionesDeCanal,
                  aviso: canalPedido.aviso,
                } : undefined}
                vistas={seccion === "pauta" ? (
                  <Pestanas
                    grupos={[{ pestanas: VISTAS_DE_PAUTA.map((v) => ({ ...v, href: urlConSeccion(base, busqueda, v.id === "resultados" ? null : v.id, { parametro: "vista" }) })) }]}
                    activa={vistaDePauta(busqueda.vista)}
                    etiqueta="Vista de Pauta"
                  />
                ) : undefined}
              />
            </div>
          )}
        </div>

        <div className={clasesDeZonaConScroll()}>
          <Suspense key={`${slug}?${JSON.stringify(busqueda)}`} fallback={<EsqueletoDelHub />}>
            <CuerpoDelHub
              rol={rol}
              programa={datosDelPrograma}
              busqueda={busqueda}
              corte={corte}
              hoy={hoy}
              ventanaRitmo={ventanaRitmo}
              contexto={contexto}
              datosPendientes={datosPendientes}
              origen={origen}
              norte={<Suspense fallback={<EsqueletoDelNorte />}>{norte}</Suspense>}
              base={base}
            />
          </Suspense>
        </div>
      </PantallaFija>
    </PageShell>
  );
}
