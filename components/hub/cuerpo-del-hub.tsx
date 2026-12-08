import { after } from "next/server";
import type { ReactNode } from "react";
import { ComisionPorCloser } from "@/components/dashboard/comision-por-closer";
import { ConfiguracionHoy } from "@/components/dashboard/configuracion-hoy";
import { Enlace } from "@/components/enlace";
import { Button } from "@/components/ui/button";
import { Objetivos } from "@/components/dashboard/objetivos";
import { canalesConEnlaces, hrefDePiezasDesconocidas } from "@/components/dashboard/origen";
import { DashboardPrograma } from "@/components/dashboard-programa";
import { PautaProyeccion } from "@/components/pauta-proyeccion";
import { SemaforoDelPrograma } from "@/components/semaforo/semaforo-del-programa";
import { LISTAS_DE_LA_TABLA_SEMANAL, TablaSemanalDePauta } from "@/components/pauta/tabla-semanal";
import { QueTraeVentas } from "@/components/pauta/que-trae-ventas";
import { SinOrigen } from "@/components/pauta/sin-origen";
import { DondeSeVaLaGente } from "@/components/pauta/embudo-del-formulario";
import { db } from "@/lib/db";
import { fecha } from "@/lib/format";
import { cifrasComercialesDelPrograma, cifrasDeDineroDelPrograma, cifrasDeObjetivosDelPrograma } from "@/lib/hub-programa/cifras-del-programa";
import { cargarDatosDelHubDelPrograma, type DatosDelHubDelPrograma, type EntradaDeDatosDelHubDelPrograma, type SeccionDelHubDelPrograma } from "@/lib/hub-programa/cargar-datos";
import { capacidadParaMetrica, type Metrica } from "@/lib/queries/metricas-con-filas";
import { rangoDeLaSemana, type DatosDeObjetivos } from "@/lib/queries/objetivos";
import { urlDeLista } from "@/lib/queries/vista-metrica";
import { cohorteDeLaPauta, type ContextoDeVista, type EntradaDeVista } from "@/lib/queries/vista-dashboard";
import type { PeriodoResuelto } from "@/lib/periodo";
import { veEquipoComercial } from "@/lib/auth/roles";
import { rutaDePrograma } from "@/lib/nav";
import { rolDeVista } from "@/lib/auth/vista";
import { fraseSinActividad } from "@/lib/hub/linea-de-cohorte";
import { detalleDePuntoAccion } from "@/app/(app)/p/[programa]/hub/acciones-graficas";
import { evidenciaDeCeldaSemanalAccion } from "@/app/(app)/p/[programa]/hub/acciones-tabla-semanal";
import { type NivelPauta, type PasoPauta } from "@/lib/queries/roas-de-pauta";
import { pasoDeTablaDePauta } from "@/lib/queries/hechos/pauta-semanal";
import { cargarEmbudoComercialPorPauta, type NivelDeEmbudoComercial } from "@/lib/queries/embudo-comercial-por-pauta";
import { filasDeLaTablaDelEmbudo, type EnlaceDeCelda } from "@/lib/pauta/cifras-del-embudo-comercial";
import { VER_POR_ORIGEN, verPorOrigen, type VerPorOrigen } from "@/lib/pauta/cifras-de-origen";
import { debeSincronizarDesdeElHub, sincronizarDiaEnCurso } from "@/lib/pauta/dia-en-curso";
import { tokensMeta } from "@/lib/integraciones";
import { urlConSeccion } from "@/components/layout/pestanas";
import { ROTULO_DIAGNOSTICO_SIN_CORTE, type CorteResuelto } from "@/lib/pauta/corte-de-pauta";
import { opcionesDeCorteDePauta } from "@/lib/pauta/opciones-de-corte";
import { ventanaRitmoDeUrl } from "@/lib/queries/proyeccion";

type ConfiguracionCrudaDeHoy = NonNullable<Awaited<ReturnType<typeof import("@/lib/queries/configuracion-de-hoy").leerConfiguracionDeHoy>>>;

/** La configuración de Objetivos con los números vivos de su proyección. */
export function datosParaConfiguracionHoy(configuracion: ConfiguracionCrudaDeHoy, objetivos: DatosDeObjetivos, slug: string, ritmo: ReturnType<typeof ventanaRitmoDeUrl>) {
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
 * ya está pintada. Pauta y Origen no necesitan `armarVistaDelDashboard` (sus consultas son propias y solo
 * leen el periodo del contexto), así que no esperan las ~40 consultas de cifras.
 */
export async function CuerpoDelHub({
  rol, programa, busqueda, seccion, hoy, ventanaRitmo,
  entradaDeVista, contexto, datosDeObjetivos, origen, configurar, norte, corte, base, datosCargados,
}: {
  rol: Awaited<ReturnType<typeof rolDeVista>>;
  programa: { id: string; slug: string; nombre: string };
  busqueda: Record<string, string | string[] | undefined>;
  corte: CorteResuelto | null;
  seccion: SeccionDelHubDelPrograma;
  hoy: string;
  ventanaRitmo: ReturnType<typeof ventanaRitmoDeUrl>;
  entradaDeVista: EntradaDeVista;
  contexto: ContextoDeVista;
  datosDeObjetivos: Promise<DatosDeObjetivos> | null;
  origen: string;
  configurar: { hrefBase: string; origen: string } | null;
  norte: ReactNode;
  base: string;
  datosCargados?: DatosDelHubDelPrograma;
}) {
  const slug = programa.slug;
  const veEquipo = veEquipoComercial(rol);
  const entradaDelCargador = {
    programa, rol, busqueda, seccion, hoy, ventanaRitmo,
    entradaDeVista, contexto, datosDeObjetivos, origen, configurar, corte,
  };
  if (seccion === "pauta") {
    return (
      <SeccionPauta
        programId={programa.id}
        programaNombre={programa.nombre}
        slug={slug}
        rango={contexto.seleccion.rango}
        periodo={contexto.periodo}
        origen={origen}
        hoy={hoy}
        corte={corte}
        busqueda={busqueda}
        cohorteId={cohorteDeLaPauta(contexto)}
        cohorteCodigo={contexto.filtroDeCohorte.elegida?.codigo ?? null}
        puedeAbrirLista={veEquipo}
        listasQueAbre={LISTAS_DE_LA_TABLA_SEMANAL.filter((metrica) => capacidadParaMetrica({ metrica, tieneOrigen: true })(rol))}
        entradaDelCargador={entradaDelCargador}
        base={base}
        datosCargados={datosCargados}
      />
    );
  }

  const datos = datosCargados ?? await cargarDatosDelHubDelPrograma(db, entradaDelCargador);
  if (datos.seccion === "pauta") throw new Error("La sección de Pauta se arma en SeccionPauta");

  if (datos.seccion === "objetivos") {
    const semana = rangoDeLaSemana(hoy);
    const periodoDeLaSemana = { preset: "custom" as const, a: semana, b: null };
    const enlacesDeLaSemana = veEquipo ? {
      cupos: urlDeLista({ slug, metrica: "cierres", periodo: periodoDeLaSemana, origen }),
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
  const { vista, sinActividad, detalles } = datos;
  const { elegida } = vista.filtroDeCohorte;

  if (sinActividad) {
    return (
      <p role="status" className="rounded-lg border border-border p-6 text-sm text-muted-foreground">
        {fraseSinActividad(elegida?.codigo ?? null, vista.periodo)}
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
          slug={slug}
          origen={origen}
          veEquipo={veEquipo}
          hoy={hoy}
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
        cargarResumenDePunto={detalleDePuntoAccion}
        vista={vista}
        detalles={detalles}
        slug={slug}
        hoy={hoy}
        origen={origen}
        veEquipo={veEquipo}
        seriesDinero={datos.seriesDeDinero}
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
export async function SeccionPauta({
  programId,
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
  entradaDelCargador,
  corte,
  base,
  datosCargados,
}: {
  programId: string;
  programaNombre: string;
  slug: string;
  rango: { desde: string; hasta: string };
  periodo: PeriodoResuelto;
  origen: string;
  hoy: string;
  busqueda: Record<string, string | string[] | undefined>;
  corte: CorteResuelto | null;
  cohorteId: string | null;
  cohorteCodigo: string | null;
  puedeAbrirLista: boolean;
  /** Las listas de la tabla semanal que la sesión abre: la evidencia de sus celdas. */
  listasQueAbre: readonly Metrica[];
  entradaDelCargador: EntradaDeDatosDelHubDelPrograma;
  base: string;
  datosCargados?: DatosDelHubDelPrograma;
}) {
  const datos = datosCargados ?? await cargarDatosDelHubDelPrograma(db, entradaDelCargador);
  if (datos.seccion !== "pauta") throw new Error("SeccionPauta solo se arma con la sección de Pauta");
  if (debeSincronizarDesdeElHub(datos.ultimaSincronizacion?.inicio ?? null, datos.ahora)) {
    after(async () => {
      try {
        const resultado = await sincronizarDiaEnCurso(db, {
          tokens: await tokensMeta(db),
          ahora: datos.ahora,
          disparadaPor: "hub",
        });
        if (resultado.estado === "error") {
          console.error("hub pauta: no se pudo sincronizar el dia en curso", resultado.error);
        }
      } catch (error) {
        console.error("hub pauta: no se pudo sincronizar el dia en curso", error);
      }
    });
  }
  // La vista de Pauta (420): Resultados o Origen y calidad, con los mismos filtros. Solo corren las consultas de
  // la vista que se ve (197 §5); la proyección del ROAS necesita la vista del ROAS, así que la carga Resultados.
  const enlaceSinCorte = (nivel: NivelPauta, id: string | undefined, paso: PasoPauta) => urlDeLista({
    slug, metrica: "pauta_meta", periodo: { ...periodo, b: null }, origen, pauta: { nivel, id, paso },
  });
  const enlaceRoas = (nivel: NivelPauta, id: string | undefined, paso: PasoPauta) => {
    const href = enlaceSinCorte(nivel, id, paso);
    return corte ? `${href}&${new URLSearchParams({ corte: corte.nivel, corte_id: corte.uuid })}` : href;
  };

  if (datos.vista === "resultados") {
    return (
      <section className="space-y-4" data-vista-de-pauta="resultados">
        <SemaforoDelPrograma programId={programId} programa={programaNombre} comparar={periodo.b !== null} corte={corte} />
        <TablaSemanalDePauta programId={programId} programa={programaNombre} cohorte={cohorteCodigo ?? undefined} slug={slug} rango={rango} periodo={periodo} origen={origen} hoy={hoy} cohorteId={cohorteId} listasQueAbre={listasQueAbre} corte={corte} cargarEvidencia={evidenciaDeCeldaSemanalAccion}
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
        <PautaProyeccion proyeccion={datos.proyeccion} historial={corte ? [] : datos.historial} objetivos={datos.objetivosDeLaCohorte} hoy={hoy}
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
  const nivelDelEmbudo: NivelDeEmbudoComercial | null = verPor === "campana" ? "campana" : verPor === "anuncio" ? "anuncio" : null;
  let tablaDelEmbudo: { nivel: NivelDeEmbudoComercial; filas: ReturnType<typeof filasDeLaTablaDelEmbudo> } | undefined;
  if (nivelDelEmbudo) {
    const [grupos, opcionesDeCorte] = await Promise.all([
      cargarEmbudoComercialPorPauta(db, { programId, rango, cohorteId }, nivelDelEmbudo),
      opcionesDeCorteDePauta(db, programId),
    ]);
    const corteIdPorMeta = new Map(opcionesDeCorte.filter((o) => o.nivel === nivelDelEmbudo).map((o) => [o.idMeta, o.id]));
    const enlaceDeCelda: EnlaceDeCelda = (corteDeCelda, metrica) => {
      const href = urlDeLista({ slug, metrica, periodo: { ...periodo, b: null }, origen, cohorteId });
      return corteDeCelda ? `${href}&${new URLSearchParams({ corte: corteDeCelda.nivel, corte_id: corteDeCelda.corteId })}` : href;
    };
    tablaDelEmbudo = {
      nivel: nivelDelEmbudo,
      filas: filasDeLaTablaDelEmbudo(grupos, {
        nivel: nivelDelEmbudo, programa: programaNombre, periodo: periodoEnPalabras,
        corteId: (idMeta) => corteIdPorMeta.get(idMeta),
        enlace: puedeAbrirLista ? enlaceDeCelda : undefined,
      }),
    };
  }

  return (
    <section className="space-y-4" data-vista-de-pauta="calidad">
      <QueTraeVentas contexto={contexto} verPor={verPor} hrefDeVerPor={hrefDeVerPor} enlace={enlaceRoas} hrefEmbudo={hrefEmbudo} tablaDelEmbudo={tablaDelEmbudo}
        hrefCsv={`/p/${encodeURIComponent(slug)}/hub/pauta-citas.csv?${new URLSearchParams({ periodo: "custom", a_desde: rango.desde, a_hasta: rango.hasta, sin_b: "1", ...(corte ? { corte: corte.nivel, corte_id: corte.uuid } : {}) })}`}
        canalesDeOrigen={verPor === "canal" ? { canales: canalesConEnlaces(datos.vistaOrigen, slug, periodo, origen), totalEnvios: datos.vistaOrigen.totalEnvios } : undefined} />
      <div className="grid gap-4 xl:grid-cols-2">
        <SinOrigen aviso={corte ? ROTULO_DIAGNOSTICO_SIN_CORTE : undefined} contexto={{ ...contexto, vista: datos.roasDelDiagnostico, corte: null, enlace: puedeAbrirLista ? enlaceSinCorte : undefined }} programId={programId} rango={rango} vistaOrigen={datos.vistaOrigen}
          hrefPiezasDesconocidas={hrefDePiezasDesconocidas(slug, periodo, origen)} />
        <DondeSeVaLaGente embudo={datos.formulario} porPregunta={datos.porPregunta} programa={programaNombre} periodo={periodoEnPalabras}
          hrefNoAgendaron={puedeAbrirLista ? urlDeLista({ slug, metrica: "no_agendaron", periodo, origen }) : undefined} />
      </div>
    </section>
  );
}
