import type { ReactNode } from "react";
import { ComisionPorCloser } from "@/components/dashboard/comision-por-closer";
import { ConfiguracionHoy } from "@/components/dashboard/configuracion-hoy";
import { Enlace } from "@/components/enlace";
import { Button } from "@/components/ui/button";
import { Objetivos } from "@/components/dashboard/objetivos";
import { canalesConEnlaces, hrefDePiezasDesconocidas } from "@/components/dashboard/origen";
import { DashboardPrograma } from "@/components/dashboard-programa";
import { GraficasDelHub } from "@/components/hub/graficas-del-hub";
import { PautaProyeccion } from "@/components/pauta-proyeccion";
import { SemaforoDelPrograma } from "@/components/semaforo/semaforo-del-programa";
import { LISTAS_DE_LA_TABLA_SEMANAL, TablaSemanalDePauta } from "@/components/pauta/tabla-semanal";
import { MovimientoDiario } from "@/components/pauta/movimiento-diario";
import { QueTraeVentas } from "@/components/pauta/que-trae-ventas";
import { SinOrigen } from "@/components/pauta/sin-origen";
import { DondeSeVaLaGente } from "@/components/pauta/embudo-del-formulario";
import { fecha } from "@/lib/format";
import { cifrasComercialesDelPrograma, cifrasDeDineroDelPrograma, cifrasDeObjetivosDelPrograma } from "@/lib/hub-programa/cifras-del-programa";
import type { DatosDeLaPantallaDelHub } from "@/lib/hub-programa/cargar-datos-de-pauta";
import { capacidadParaMetrica, type Metrica } from "@/lib/queries/metricas-con-filas";
import { rangoDeLaSemana, type DatosDeObjetivos } from "@/lib/queries/objetivos";
import { urlDeLista } from "@/lib/queries/vista-metrica";
import { cohorteDeLaPauta, type ContextoDeVista } from "@/lib/queries/vista-dashboard";
import type { PeriodoResuelto } from "@/lib/periodo";
import { veEquipoComercial } from "@/lib/auth/roles";
import { rutaDePrograma } from "@/lib/nav";
import { rolDeVista } from "@/lib/auth/vista";
import { fraseSinActividad } from "@/lib/hub/linea-de-cohorte";
import { detalleDePuntoAccion } from "@/app/(app)/p/[programa]/hub/acciones-graficas";
import { evidenciaDeCeldaSemanalAccion } from "@/app/(app)/p/[programa]/hub/acciones-tabla-semanal";
import { type NivelPauta, type PasoPauta } from "@/lib/queries/roas-de-pauta";
import { pasoDeTablaDePauta } from "@/lib/queries/hechos/pauta-semanal";
import type { NivelDeEmbudoComercial } from "@/lib/queries/embudo-comercial-por-pauta";
import { filasDeLaTablaDelEmbudo, type EnlaceDeCelda } from "@/lib/pauta/cifras-del-embudo-comercial";
import { VER_POR_ORIGEN, verPorOrigen, type VerPorOrigen } from "@/lib/pauta/cifras-de-origen";
import { urlConSeccion } from "@/components/layout/pestanas";
import { ROTULO_DIAGNOSTICO_SIN_CORTE, type CorteResuelto } from "@/lib/pauta/corte-de-pauta";
import { ventanaRitmoDeUrl } from "@/lib/queries/proyeccion";
import { cohortesDelFiltro, type FiltroDeCohorte } from "@/lib/queries/deal-en-ciclo";

type ConfiguracionCrudaDeHoy = NonNullable<Awaited<ReturnType<typeof import("@/lib/queries/configuracion-de-hoy").leerConfiguracionDeHoy>>>;

/** La configuración de Objetivos con los números vivos de su proyección. */
function datosParaConfiguracionHoy(configuracion: ConfiguracionCrudaDeHoy, objetivos: DatosDeObjetivos, slug: string, ritmo: ReturnType<typeof ventanaRitmoDeUrl>) {
  return {
    ...configuracion,
    slug,
    ritmo,
    vivo: {
      faltan: objetivos.proyeccion.faltan,
      diasHabilesRestantes: objetivos.proyeccion.diasHabilesRestantes,
      ventasPorDia: objetivos.proyeccion.ventasRequeridasDia.valor,
      leadsPorDia: objetivos.proyeccion.leadsRequeridosDia.valor,
      razonCierre: objetivos.proyeccion.supuestos.conversion.razonCierre,
      razonShow: objetivos.proyeccion.supuestos.conversion.razonShow,
      objetivoAgendaAVenta: objetivos.proyeccion.supuestos.conversion.objetivoAgendaAVenta,
      citasPorLead: objetivos.proyeccion.supuestos.agendasPorRegistro,
      origenDeLaTasa: objetivos.proyeccion.supuestos.conversion.origen === "cohorte_anterior" ? "cohorte anterior" : objetivos.proyeccion.supuestos.conversion.origen === "cohorte_en_curso" ? "cohorte en curso" : "sin medición suficiente",
      personasConCita: objetivos.proyeccion.supuestos.conversion.muestra?.personas ?? null,
      asistentes: objetivos.proyeccion.supuestos.conversion.muestra?.shows ?? null,
    },
  };
}


/**
 * El cuerpo de una pestaña: lo pesado. Llega por streaming detrás de `<Suspense>` mientras la cabecera
 * ya está pintada. No consulta la base: la página arranca la carga (`cargarDatosDeLaPantallaDelHub`) sin esperarla y
 * aquí solo se espera. Pauta y Origen no necesitan `armarVistaDelDashboard` (sus consultas son propias y solo
 * leen el periodo del contexto), así que no esperan las ~40 consultas de cifras.
 */
export async function CuerpoDelHub({
  rol, programa, busqueda, hoy, ventanaRitmo,
  contexto, datosPendientes, origen, norte, corte, base,
}: {
  rol: Awaited<ReturnType<typeof rolDeVista>>;
  programa: { id: string; slug: string; nombre: string };
  busqueda: Record<string, string | string[] | undefined>;
  corte: CorteResuelto | null;
  hoy: string;
  ventanaRitmo: ReturnType<typeof ventanaRitmoDeUrl>;
  contexto: ContextoDeVista;
  datosPendientes: Promise<DatosDeLaPantallaDelHub>;
  origen: string;
  norte: ReactNode;
  base: string;
}) {
  const slug = programa.slug;
  const veEquipo = veEquipoComercial(rol);
  const datos = await datosPendientes;
  if (datos.seccion === "pauta") {
    return (
      <SeccionPauta
        programaNombre={programa.nombre}
        slug={slug}
        rango={contexto.seleccion.rango}
        periodo={contexto.periodo}
        origen={origen}
        hoy={hoy}
        corte={corte}
        busqueda={busqueda}
        cohorteId={cohorteDeLaPauta(contexto)}
        cohorteCodigo={contexto.filtroDeCohorte.codigo}
        puedeAbrirLista={veEquipo}
        listasQueAbre={LISTAS_DE_LA_TABLA_SEMANAL.filter((metrica) => capacidadParaMetrica({ metrica, tieneOrigen: true })(rol))}
        base={base}
        datos={datos}
      />
    );
  }

  if (datos.seccion === "objetivos") {
    const semana = rangoDeLaSemana(hoy);
    const periodoDeLaSemana = { preset: "custom" as const, a: semana, b: null };
    const enlacesDeLaSemana = veEquipo ? {
      cupos: urlDeLista({ slug, metrica: "skus_vendidos", soloCupo: true, periodo: periodoDeLaSemana, origen }),
      leads: urlDeLista({ slug, metrica: "registros", periodo: periodoDeLaSemana, origen }),
    } : undefined;
    const cifras = cifrasDeObjetivosDelPrograma({
      objetivos: datos.objetivos,
      programa: programa.nombre,
      lunes: semana.desde,
      detalles: datos.detalles,
      evidencia: datos.evidencia,
      enlacesDeLaSemana,
    });
    const configuracion = datos.configuracionCruda
      ? datosParaConfiguracionHoy(datos.configuracionCruda, datos.objetivos, slug, ventanaRitmo)
      : null;
    const definirObjetivo = configuracion ? <ConfiguracionHoy datos={configuracion} enlace /> : undefined;
    // La meta de leads es del programa (ADR 0151 punto 5): se edita en la pestaña Programa; Configuración solo la muestra.
    const definirObjetivoDeLeads = configuracion ? (
      <Button size="sm" variant="link" className="h-auto p-0" nativeButton={false}
        render={<Enlace precarga="nunca" href={`${rutaDePrograma(slug, "programa")}?seccion=programa`} />}>
        Definir objetivo
      </Button>
    ) : undefined;
    return <Objetivos
      cifras={cifras}
      objetivos={datos.objetivos}
      norte={norte}
      configuracion={configuracion ? <ConfiguracionHoy datos={configuracion} /> : undefined}
      definirObjetivo={definirObjetivo}
      definirObjetivoDeLeads={definirObjetivoDeLeads}
    />;
  }
  if (datos.seccion === "graficas") {
    const { dinero, ritmo, citas, agendas, dealsPorCanal, dealsPorEtapa, ventasPorGrupo, noCompraron, compromisos, porCobrar, porCloser } = datos;
    return <GraficasDelHub dinero={dinero} ritmo={ritmo} citas={citas} agendas={agendas} dealsPorCanal={dealsPorCanal} dealsPorEtapa={dealsPorEtapa}
      ventasPorGrupo={ventasPorGrupo} noCompraron={noCompraron} compromisos={compromisos} porCobrar={porCobrar} porCloser={porCloser}
      filtros={{ ...contexto, slug, origen, hoy, conListas: veEquipo }} cargarResumenDePunto={detalleDePuntoAccion} />;
  }
  const { vista, sinActividad, detalles } = datos;
  const conOtrosFiltros = Boolean(vista.claveCloser || vista.filtrosDeSku.nombreDeSku || vista.filtrosDeSku.skuId);

  if (sinActividad) {
    return (
      <p role="status" className="rounded-lg border border-border p-6 text-sm text-muted-foreground">
        {fraseSinActividad(vista.filtroDeCohorte.codigo, vista.periodo, conOtrosFiltros)}
      </p>
    );
  }
  if (datos.seccion === "comercial") {
    const comercial = datos.vistaComercial!;
    const cifrasComercial = cifrasComercialesDelPrograma({
      datos,
      programa,
      hoy,
      origen,
      veEquipo,
    });
    return (
      <div className="space-y-4">
        <DashboardPrograma
          seccion="operacion"
          cifrasComercial={cifrasComercial}
          vista={vista}
          detalles={detalles}
          detallesOperacion={datos.detallesOperacion}
          veEquipo={veEquipo}
          citasSinResultado={datos.detalleCitasSinMarcarComercial}
          embudoComercial={comercial.embudo}
          origenEmbudo={comercial.origenEmbudo}
          enlacesDeOrigen={comercial.enlacesDeOrigen}
          areaEmbudo={comercial.areaEmbudo}
          enlacesDeArea={comercial.enlacesDeArea}
          vistaEscalera={comercial.escalera}
        />
      </div>
    );
  }
  if (datos.seccion === "dinero") {
    const { cifras, cohortes, comisionPorCloser } = cifrasDeDineroDelPrograma({ datos, programa, hoy });
    return (
      <DashboardPrograma
        seccion="dinero"
        cifrasDinero={{
          cifras,
          cohortes,
          fraccionRecaudada: vista.dinero.vendido > 0
            ? Math.min(1, vista.dinero.recaudado / vista.dinero.vendido)
            : null,
        }}
        // «Todos los programas» no tiene Gráficas: ahí ya está el enlace al Hub del programa.
        hrefDeGraficas={base === rutaDePrograma(slug, "hub") ? urlConSeccion(base, busqueda, "graficas") : undefined}
        vista={vista}
        detalles={detalles}
        comisionPorCloser={comisionPorCloser ? <ComisionPorCloser filas={comisionPorCloser} slug={slug} /> : undefined}
      />
    );
  }
  throw new Error(`Sección del Hub no soportada: ${datos satisfies never}`);
}

/**
 * La pestaña "Pauta" (355): de dónde vienen los registros, el embudo y el ROAS, en una sola tabla.
 * Sus consultas son exclusivas de esta pestaña, así que solo corren cuando está
 * activa (ticket 197 §5). Una sola tabla con "Ver por: Campaña de Meta | Canal" (ticket 355):
 * el selector vive en la URL (`ver_por`) y reemplaza solo ese parámetro.
 */
function SeccionPauta({
  programaNombre,
  slug,
  rango,
  periodo,
  origen,
  hoy,
  busqueda,
  cohorteId,
  cohorteCodigo,
  puedeAbrirLista,
  listasQueAbre,
  corte,
  base,
  datos,
}: {
  programaNombre: string;
  slug: string;
  rango: { desde: string; hasta: string };
  periodo: PeriodoResuelto;
  origen: string;
  hoy: string;
  busqueda: Record<string, string | string[] | undefined>;
  corte: CorteResuelto | null;
  cohorteId: FiltroDeCohorte;
  cohorteCodigo: string | null;
  puedeAbrirLista: boolean;
  /** Las listas de la tabla semanal que la sesión abre: la evidencia de sus celdas. */
  listasQueAbre: readonly Metrica[];
  base: string;
  datos: Extract<DatosDeLaPantallaDelHub, { seccion: "pauta" }>;
}) {
  // La vista de Pauta (420): Resultados o Origen y calidad, con los mismos filtros. Solo corren las consultas de
  // la vista que se ve (197 §5); la proyección del ROAS necesita la vista del ROAS, así que la carga Resultados.
  const enlaceDePauta = (nivel: NivelPauta, id: string | undefined, paso: PasoPauta, cohorte: FiltroDeCohorte) => urlDeLista({
    slug, metrica: "pauta_meta", periodo: { ...periodo, b: null }, origen, cohorteId: cohorte, pauta: { nivel, id, paso },
  });
  // El diagnóstico «sin origen» es del programa entero: sus listas no llevan ni el corte ni la cohorte.
  const enlaceSinCorte = (nivel: NivelPauta, id: string | undefined, paso: PasoPauta) => enlaceDePauta(nivel, id, paso, null);
  const enlaceRoas = (nivel: NivelPauta, id: string | undefined, paso: PasoPauta) => {
    const href = enlaceDePauta(nivel, id, paso, cohorteId);
    return corte ? `${href}&${new URLSearchParams({ corte: corte.nivel, corte_id: corte.uuid })}` : href;
  };

  if (datos.vista === "resultados") {
    return (
      <section className="space-y-4" data-vista-de-pauta="resultados">
        <SemaforoDelPrograma datos={datos.pantalla.semaforo} programa={programaNombre} comparar={periodo.b !== null} corte={corte} />
        <TablaSemanalDePauta datos={datos.pantalla.tabla} programa={programaNombre} cohorte={cohorteCodigo ?? undefined} slug={slug} rango={rango} origen={origen} hoy={hoy} cohorteId={cohorteId} listasQueAbre={listasQueAbre} corte={corte} cargarEvidencia={evidenciaDeCeldaSemanalAccion}
          paso={pasoDeTablaDePauta(busqueda.tabla)}
          hrefDePaso={{
            semana: urlConSeccion(base, busqueda, null, { parametro: "tabla" }),
            dia: urlConSeccion(base, busqueda, "dia", { parametro: "tabla" }),
          }}
          porCuenta={busqueda.por_cuenta === "1"}
          hrefDeCuenta={{
            total: urlConSeccion(base, busqueda, null, { parametro: "por_cuenta" }),
            cuenta: urlConSeccion(base, busqueda, "1", { parametro: "por_cuenta" }),
          }}
          mostrarFilasVacias={busqueda.filas_vacias === "1"}
          hrefDeFilasVacias={{
            mostrar: urlConSeccion(base, busqueda, "1", { parametro: "filas_vacias" }),
            esconder: urlConSeccion(base, busqueda, null, { parametro: "filas_vacias" }),
          }} />
        <MovimientoDiario datos={datos.pantalla.grafica} programa={programaNombre} cohorte={cohorteCodigo ?? undefined} rango={rango} periodo={periodo}
          origen={origen} hoy={hoy} corte={corte} dias={datos.pantalla.tabla.vista.dias} />
        <PautaProyeccion proyeccion={datos.proyeccion} objetivos={datos.objetivosDeLaCohorte} hoy={hoy}
          programa={programaNombre} cohorte={cohorteCodigo ?? undefined} corte={corte}
          hrefPendientes={datos.proyeccion.citasPendientes > 0 ? enlaceRoas("total", undefined, "pendiente") : null} />
      </section>
    );
  }

  // "Ver por" vive en la URL (`ver_por`) y reemplaza solo ese parámetro; Campaña es el valor por defecto.
  const verPor = verPorOrigen(busqueda.ver_por);
  const hrefDeVerPor = Object.fromEntries(VER_POR_ORIGEN.map((v) => [v.id,
    urlConSeccion(base, busqueda, v.id === "campana" ? null : v.id, { parametro: "ver_por" })])) as Record<VerPorOrigen, string>;
  const periodoEnPalabras = rango.desde === rango.hasta ? `el ${fecha(rango.desde)}` : `del ${fecha(rango.desde)} al ${fecha(rango.hasta)}`;
  const contexto = { vista: datos.roas, enlace: puedeAbrirLista ? enlaceRoas : undefined, programa: programaNombre, periodo: periodoEnPalabras, corte };

  // «Ver el embudo de pauta» (458): la pestaña Comercial con area=paid, el periodo y la cohorte activos; sin los
  // parámetros propios de Pauta.
  const hrefEmbudoBase = urlConSeccion(base, busqueda, "comercial", { limpiar: ["vista", "ver_por", "corte", "corte_id", "nivel", "tabla", "por_cuenta", "filas_vacias"] });
  const hrefEmbudo = `${hrefEmbudoBase}${hrefEmbudoBase.includes("?") ? "&" : "?"}area=paid`;

  // La tabla por campaña y anuncio (458): el universo de Comercial, no el del ROAS. Solo en Campaña o Anuncio.
  const embudoPorPauta = datos.pantalla.embudoPorPauta;
  let tablaDelEmbudo: { nivel: NivelDeEmbudoComercial; filas: ReturnType<typeof filasDeLaTablaDelEmbudo> } | undefined;
  if (embudoPorPauta) {
    const { nivel, grupos, opcionesDeCorte } = embudoPorPauta;
    const corteIdPorMeta = new Map(opcionesDeCorte.filter((o) => o.nivel === nivel).map((o) => [o.idMeta, o.id]));
    const enlaceDeCelda: EnlaceDeCelda = (corteDeCelda, metrica) => {
      const href = urlDeLista({ slug, metrica, periodo: { ...periodo, b: null }, origen, cohorteId });
      return corteDeCelda ? `${href}&${new URLSearchParams({ corte: corteDeCelda.nivel, corte_id: corteDeCelda.corteId })}` : href;
    };
    tablaDelEmbudo = {
      nivel,
      filas: filasDeLaTablaDelEmbudo(grupos, {
        nivel, programa: programaNombre, periodo: periodoEnPalabras,
        corteId: (idMeta) => corteIdPorMeta.get(idMeta),
        enlace: puedeAbrirLista ? enlaceDeCelda : undefined,
      }),
    };
  }

  return (
    <section className="space-y-4" data-vista-de-pauta="calidad">
      <QueTraeVentas contexto={contexto} verPor={verPor} hrefDeVerPor={hrefDeVerPor} enlace={enlaceRoas} hrefEmbudo={hrefEmbudo} tablaDelEmbudo={tablaDelEmbudo}
        hrefCsv={`/p/${encodeURIComponent(slug)}/hub/pauta-citas.csv?${new URLSearchParams({ periodo: "custom", a_desde: rango.desde, a_hasta: rango.hasta, sin_b: "1", ...(cohorteId ? { cohorte: cohortesDelFiltro(cohorteId).join(",") } : {}), ...(corte ? { corte: corte.nivel, corte_id: corte.uuid } : {}) })}`}
        canalesDeOrigen={verPor === "canal" ? { canales: canalesConEnlaces(datos.vistaOrigen, slug, periodo, origen), totalEnvios: datos.vistaOrigen.totalEnvios } : undefined} />
      <div className="grid gap-4 xl:grid-cols-2">
        <SinOrigen aviso={corte ? ROTULO_DIAGNOSTICO_SIN_CORTE : undefined} contexto={{ ...contexto, vista: datos.roasDelDiagnostico, corte: null, enlace: puedeAbrirLista ? enlaceSinCorte : undefined }} traza={datos.pantalla.traza} vistaOrigen={datos.vistaOrigen}
          hrefPiezasDesconocidas={hrefDePiezasDesconocidas(slug, periodo, origen)} />
        <DondeSeVaLaGente embudo={datos.formulario} porPregunta={datos.porPregunta} programa={programaNombre} periodo={periodoEnPalabras}
          hrefNoAgendaron={puedeAbrirLista ? urlDeLista({ slug, metrica: "no_agendaron", periodo, origen }) : undefined} />
      </div>
    </section>
  );
}
