import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { after } from "next/server";
import { ComparativoPorPrograma } from "@/components/hub/comparativo-por-programa";
import { CuerpoDelHub } from "@/components/hub/cuerpo-del-hub";
import { EsqueletoDelHub, EsqueletoDelNorte } from "@/components/hub/esqueleto-del-hub";
import { FiltrosDelHub } from "@/components/hub/filtros-del-hub";
import { Pestanas, pestanaActiva, urlConSeccion, type Pestana } from "@/components/layout/pestanas";
import { PantallaFija, clasesDeZonaConScroll } from "@/components/layout/pantalla-fija";
import { VamosALlegar } from "@/components/metas/vamos-a-llegar";
import { PageShell } from "@/components/page-shell";
import { Cifra } from "@/components/cifra-con-lista";
import { Enlace } from "@/components/enlace";
import { paginaConCapacidad } from "@/lib/auth/page-guards";
import { programasVisibles, type ProgramaVisible } from "@/lib/auth/alcance";
import { veEquipoComercial, veTableroDelPrograma, type Rol } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { db } from "@/lib/db";
import { hoyEnBogota } from "@/lib/format";
import { cifrasDeTotalesDePauta } from "@/lib/hub/cifras-de-pauta-de-todos";
import { sumarCifrasDeProgramas, type ConceptoSumableDeTodos } from "@/lib/hub/cifras-de-todos";
import { cargarDatosDeLaPantallaDelHub } from "@/lib/hub-programa/cargar-datos-de-pauta";
import { cargarDatosDelHubDeTodos, contextosDelHubDeTodos, entradaDelProgramaDeTodos, type DatosDelHubDeTodos } from "@/lib/hub-todos/cargar-datos";
import { COHORTE_ACTIVA, filtrosDeTodos, type FiltrosDeTodos } from "@/lib/hub-todos/filtros";
import { queryDePeriodo, urlDeListaTodos } from "@/lib/hub-todos/navegacion";
import type { CifraDeMetrica } from "@/lib/metricas/cifra";
import { origenDeLaPagina } from "@/lib/navegacion/volver";
import { queryDeComercialDesdeHoy, queryDePautaDesdeOrigen, RUTA_HUB_TODOS, rutaDePrograma, type SeccionDelHub } from "@/lib/nav";
import { VISTAS_DE_PAUTA, vistaDePauta } from "@/lib/pauta/vista-de-pauta";
import { cifraDeCeldaSemanal } from "@/lib/pauta/cifra-de-celda-semanal";
import { sincronizarPautaDesdeElHub } from "@/lib/pauta/dia-en-curso";
import { TODAS_LAS_COHORTES } from "@/lib/queries/cohorte-del-hub";
import { parsearPeriodoUrl, periodoPorDefectoDelHub, resolverPeriodo } from "@/lib/periodo";

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function texto(valor: string | string[] | undefined): string | undefined {
  return typeof valor === "string" && valor !== "" ? valor : undefined;
}

const PESTANAS = [
  { id: "comercial", etiqueta: "Comercial", descripcion: "El embudo, las llamadas y el trabajo de cada programa." },
  { id: "dinero", etiqueta: "Dinero", descripcion: "Lo vendido, lo recaudado y lo que falta por cobrar." },
  { id: "pauta", etiqueta: "Pauta", descripcion: "De dónde vienen los registros, qué rindió la plata y cómo va cada programa." },
  { id: "objetivos", etiqueta: "Objetivos", descripcion: "El mes, la cohorte, la semana y hoy contra su objetivo." },
] as const;

export default async function HubDeTodosPage({ searchParams }: Props) {
  const session = await paginaConCapacidad(veTableroDelPrograma);
  const rol = await rolDeVista(session);
  const programas = await programasVisibles(session.user.id, rol);
  if (programas.length === 0) notFound();
  const busqueda = await searchParams;
  const haciaPauta = queryDePautaDesdeOrigen(busqueda);
  if (haciaPauta) redirect(`${RUTA_HUB_TODOS}${haciaPauta}`);
  const haciaComercial = queryDeComercialDesdeHoy(busqueda);
  if (haciaComercial) redirect(`${RUTA_HUB_TODOS}${haciaComercial}`);

  const pestanas: Pestana[] = PESTANAS.map((pestana) => ({
    ...pestana,
    href: urlConSeccion(RUTA_HUB_TODOS, busqueda, pestana.id),
  }));
  const seccion = pestanaActiva(texto(busqueda.seccion), pestanas, "comercial") as SeccionDelHub;
  const hoy = hoyEnBogota();
  const origen = origenDeLaPagina(RUTA_HUB_TODOS, busqueda);
  const filtros = await filtrosDeTodos(db, programas, busqueda, { aplica: seccion !== "objetivos" });
  const entrada = {
    programas,
    rol,
    busqueda,
    seccion,
    hoy,
    origen,
    elegido: texto(busqueda.programa),
    filtros,
  };
  const sinProgramas = filtros.incluidos.length === 0;
  const contextosPendientes = sinProgramas ? null : contextosDelHubDeTodos(db, entrada);
  const datosPendientes = contextosPendientes ? cargarDatosDelHubDeTodos(db, entrada, contextosPendientes) : null;
  datosPendientes?.catch(() => undefined);
  // Abrir Pauta refresca el día en curso de Meta si la última sincronización ya envejeció. Corre después de la respuesta;
  // si la carga falló, no hay con qué decidir y no sincroniza.
  if (seccion === "pauta" && datosPendientes) {
    after(async () => {
      const datos = await datosPendientes.catch(() => null);
      if (datos?.seccion !== "pauta") return;
      await sincronizarPautaDesdeElHub(db, { ultimaSincronizacion: datos.elegido.datos.ultimaSincronizacion?.inicio ?? null, ahora: datos.elegido.datos.ahora });
    });
  }
  const contextos = contextosPendientes ? await contextosPendientes : null;
  const periodo = contextos
    ? contextos.bases.find(({ programa }) => programa.id === contextos.elegido.id)!.contexto.periodo
    // Solo sin programas tras filtrar, y Objetivos no filtra: aquí la sección nunca es Objetivos.
    : resolverPeriodo(parsearPeriodoUrl(busqueda, { porDefecto: periodoPorDefectoDelHub(seccion === "objetivos" ? "comercial" : seccion, { todos: false }) }), { hoy });
  const etiqueta = filtros.cohorte === COHORTE_ACTIVA ? "cohorte activa" : `la cohorte ${filtros.cohorte}`;

  return (
    <PageShell titulo="Todos los programas" fija>
      <PantallaFija>
        <div className="flex min-w-0 flex-wrap items-start gap-x-4 gap-y-2">
          <Pestanas grupos={[{ pestanas }]} activa={seccion} etiqueta="Sección del Hub" />
          {seccion === "objetivos" ? null : (
            <div className="min-w-0 flex-auto">
              <FiltrosDelHub
                periodo={periodo}
                anteriorDisponible={false}
                conDesdeElInicio={false}
                claveCloser={null}
                closers={[]}
                filtraCloser={false}
                mostrarCohortes={false}
                cohorte={{
                  valor: filtros.cohorte,
                  opciones: [
                    { id: COHORTE_ACTIVA, codigo: "Activa", activa: false },
                    ...filtros.opcionesDeCohorte.map((codigo) => ({ id: codigo, codigo, activa: false })),
                  ],
                }}
                sku={{ valor: { nombreDeSku: filtros.nombreDeSku }, opciones: { nombres: filtros.opcionesDeSku, skus: [] } }}
                conComparacion={false}
              />
            </div>
          )}
        </div>
        <div className={clasesDeZonaConScroll()}>
          {sinProgramas ? <p className="text-sm text-muted-foreground">Ningún programa tiene {etiqueta}.</p> : (
          <Suspense key={JSON.stringify(busqueda)} fallback={<EsqueletoDelHub />}>
            <Contenido
              rol={rol}
              busqueda={busqueda}
              seccion={seccion}
              hoy={hoy}
              origen={origen}
              datosPendientes={datosPendientes!}
              filtros={filtros}
            />
          </Suspense>
          )}
        </div>
      </PantallaFija>
    </PageShell>
  );
}

async function Contenido(p: {
  rol: Rol | null;
  busqueda: Record<string, string | string[] | undefined>;
  seccion: SeccionDelHub;
  hoy: string;
  origen: string;
  datosPendientes: Promise<DatosDelHubDeTodos>;
  filtros: FiltrosDeTodos;
}) {
  const datos = await p.datosPendientes;
  const periodo = datos.elegido.contexto.periodo;
  const detalle = datos.elegido;
  const selector = p.filtros.incluidos.map((programa) => ({
    id: programa.slug,
    etiqueta: programa.nombre,
    descripcion: `Ver el detalle de ${programa.nombre}.`,
    href: urlConSeccion(RUTA_HUB_TODOS, p.busqueda, programa.slug, { parametro: "programa" }),
  }));
  // Objetivos no lee periodo (505): su enlace lleva solo la pestaña.
  const parametrosDelPrograma = new URLSearchParams(p.seccion === "objetivos" ? "" : queryDePeriodo(periodo));
  parametrosDelPrograma.set("seccion", p.seccion);
  if (p.seccion !== "objetivos") {
    parametrosDelPrograma.set("cohorte", p.filtros.cohorte === TODAS_LAS_COHORTES
      ? TODAS_LAS_COHORTES
      : p.filtros.cohortePorPrograma.get(detalle.programa.id)!);
    if (p.filtros.nombreDeSku) parametrosDelPrograma.set("sku_nombre", p.filtros.nombreDeSku);
  }
  if (p.seccion === "pauta" && texto(p.busqueda.vista)) parametrosDelPrograma.set("vista", texto(p.busqueda.vista)!);
  const hrefDelPrograma = `${rutaDePrograma(detalle.programa.slug, "hub")}?${parametrosDelPrograma}`;
  const tabla = comparativo(datos, p.hoy);

  return (
    <div className="space-y-6">
      <section className="space-y-4">
        {p.seccion === "objetivos" ? null : (
          <>
            <h2 className="text-lg font-semibold">Retia completa</h2>
            <div className={`grid gap-4 sm:grid-cols-2 ${p.seccion === "comercial" ? "xl:grid-cols-3" : "xl:grid-cols-4"}`}>
              {totales(datos, p.origen, p.hoy, veEquipoComercial(p.rol), p.filtros).map((cifra) => <Cifra key={`${cifra.concepto}:${cifra.unidad}`} cifra={cifra} />)}
            </div>
          </>
        )}
        <h2 className="text-lg font-semibold">Por programa</h2>
        {p.filtros.excluidos.length > 0 ? (
          <p className="text-sm text-muted-foreground">Sin {p.filtros.cohorte === COHORTE_ACTIVA ? "cohorte activa" : `la cohorte ${p.filtros.cohorte}`}: {p.filtros.excluidos.map((programa) => programa.nombre).join(", ")}.</p>
        ) : null}
        <ComparativoPorPrograma programas={tabla.programas} columnas={tabla.columnas} busqueda={p.busqueda} />
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Detalle de {detalle.programa.nombre}</h2>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Pestanas grupos={[{ pestanas: selector }]} activa={detalle.programa.slug} etiqueta="Programa del detalle" />
          <Enlace precarga="al-pasar" className="text-sm font-medium text-marca hover:underline" href={hrefDelPrograma}>
            Abrir el Hub de {detalle.programa.nombre} →
          </Enlace>
        </div>
        {p.seccion === "pauta" ? (
          <Pestanas
            grupos={[{ pestanas: VISTAS_DE_PAUTA.map((vista) => ({
              ...vista,
              href: urlConSeccion(RUTA_HUB_TODOS, p.busqueda, vista.id === "resultados" ? null : vista.id, { parametro: "vista" }),
            })) }]}
            activa={vistaDePauta(p.busqueda.vista)}
            etiqueta="Vista de Pauta"
          />
        ) : null}
        <CuerpoDelHub
          base={RUTA_HUB_TODOS}
          rol={p.rol}
          programa={detalle.programa}
          busqueda={p.busqueda}
          corte={null}
          hoy={p.hoy}
          ventanaRitmo={datos.ventanaRitmo}
          contexto={detalle.contexto}
          datosPendientes={cargarDatosDeLaPantallaDelHub(db, entradaDelProgramaDeTodos(
            { rol: p.rol, busqueda: p.busqueda, hoy: p.hoy, origen: p.origen }, datos.ventanaRitmo, detalle, p.seccion,
          ), detalle.datos)}
          origen={p.origen}
          norte={<Suspense fallback={<EsqueletoDelNorte />}><VamosALlegar programa={detalle.programa} hoy={p.hoy} origen={p.origen} conListas={veEquipoComercial(p.rol)} configurar={null} /></Suspense>}
        />
      </section>
    </div>
  );
}

const NOMBRE_DE_LA_LISTA = { citas: "citas", realizadas: "llamadas realizadas", ventas: "ventas" } as const;

function sumar(concepto: ConceptoSumableDeTodos, programas: readonly { programa: ProgramaVisible; cifra: CifraDeMetrica }[], motivo: string, lista?: Parameters<typeof sumarCifrasDeProgramas>[0]["lista"]) {
  return sumarCifrasDeProgramas({
    concepto,
    motivoSinDatos: motivo,
    programas: programas.map(({ programa, cifra }) => ({ nombre: programa.nombre, cifra })),
    lista,
  });
}

/** `conListas`: el rol abre listas (el paid trafficker no, como en el Hub de un programa): sin él, el total no enlaza. */
function totales(datos: DatosDelHubDeTodos, origen: string, hoy: string, conListas: boolean, filtros: FiltrosDeTodos): CifraDeMetrica[] {
  if (datos.seccion === "comercial") {
    const periodo = datos.elegido.contexto.periodo;
    const total = (concepto: "citas" | "shows" | "ventas", campo: "citas" | "realizadas" | "ventas", metrica: "agendas" | "shows" | "cierres") => sumar(
      concepto,
      datos.programas.map((programa) => ({ programa: programa.programa, cifra: programa.cifras.dia[campo] })),
      "Ningún programa tiene dato en el periodo",
      conListas ? { href: urlDeListaTodos({ metrica, periodo, origen, filtros }), nombre: NOMBRE_DE_LA_LISTA[campo], articulo: "las" } : undefined,
    );
    return [total("citas", "citas", "agendas"), total("shows", "realizadas", "shows"), total("ventas", "ventas", "cierres")];
  }
  if (datos.seccion === "dinero") {
    const periodo = datos.elegido.contexto.periodo;
    const total = (concepto: "skus_vendidos" | "vendido" | "recaudado" | "por_cobrar", campo: "skusVendidos" | "vendido" | "recaudado" | "porCobrar") => sumar(
      concepto,
      datos.programas.map((programa) => ({ programa: programa.programa, cifra: programa.cifras.cifras[campo] })),
      "Ningún programa tiene dato en el periodo",
      concepto === "skus_vendidos" || !conListas ? undefined : { href: urlDeListaTodos({ metrica: "contratado", periodo, origen, filtros }), nombre: "líneas", articulo: "las" },
    );
    const monedas = [...new Set(datos.programas.flatMap((programa) => programa.cifras.cifras.entroACaja.map((cifra) => cifra.unidad)))];
    const caja = monedas.map((moneda) => {
      const base = datos.programas.flatMap((programa) => programa.cifras.cifras.entroACaja).find((cifra) => cifra.unidad === moneda)!;
      return sumar(
      "entro_a_caja",
      datos.programas.map((programa) => {
        const cifra = programa.cifras.cifras.entroACaja.find((candidata) => candidata.unidad === moneda)
          ?? { ...base, valor: null, textoDelValor: "—" };
        return { programa: programa.programa, cifra };
      }),
      `Ningún programa tiene caja en ${moneda.toUpperCase()} en el periodo`,
      conListas ? { href: urlDeListaTodos({ metrica: "caja", periodo, origen, moneda: moneda.toUpperCase(), filtros }), nombre: "abonos", articulo: "los" } : undefined,
    );
    });
    return [
      total("skus_vendidos", "skusVendidos"),
      total("vendido", "vendido"),
      total("recaudado", "recaudado"),
      total("por_cobrar", "porCobrar"),
      ...caja,
    ];
  }
  if (datos.seccion === "pauta") {
    return cifrasDeTotalesDePauta({
      programas: datos.programas,
      rango: datos.elegido.contexto.seleccion.rango,
      hoy,
    });
  }
  return [];
}

type FilaComparativa = {
  programa: ProgramaVisible;
  celdas: Record<string, CifraDeMetrica | null>;
};

/**
 * La cabecera de cada columna es el rótulo de la propia cifra (el mismo de su tarjeta en el Hub del programa), para que
 * la tabla y las tarjetas digan lo mismo. Solo Entró a caja conserva la moneda en la cabecera: hay una columna por moneda.
 */
function tabla(columnas: readonly string[], programas: FilaComparativa[], { conRotulo = true } = {}) {
  const rotuloDe = (clave: string) => !conRotulo || clave.startsWith("Entró a caja (")
    ? clave
    : programas.map((programa) => programa.celdas[clave]?.rotulo).find(Boolean) ?? clave;
  return {
    programas,
    columnas: columnas.map((clave) => ({ titulo: rotuloDe(clave), celda: (programa: FilaComparativa) => programa.celdas[clave] ?? null })),
  };
}

function comparativo(datos: DatosDelHubDeTodos, hoy: string) {
  if (datos.seccion === "comercial") {
    const claves = ["citas", "realizadas", "ventas", "asistencia", "ventas_sobre_llamadas", "ventas_sobre_citas"];
    return tabla(claves, datos.programas.map((p) => ({ programa: p.programa, celdas: {
      citas: p.cifras.dia.citas,
      realizadas: p.cifras.dia.realizadas,
      ventas: p.cifras.dia.ventas,
      asistencia: p.cifras.dia.showPorCita,
      ventas_sobre_llamadas: p.cifras.dia.ventasSobreLlamadas,
      ventas_sobre_citas: p.cifras.dia.ventasSobreCitas,
    } })));
  }
  if (datos.seccion === "dinero") {
    const monedas = [...new Set(datos.programas.flatMap((p) => p.cifras.cifras.entroACaja.map((c) => c.unidad)))];
    const titulos = ["SKUs vendidos", "Vendido", "Recaudado", "Por cobrar", ...monedas.map((moneda) => `Entró a caja (${moneda.toUpperCase()})`)];
    return tabla(titulos, datos.programas.map((p) => ({ programa: p.programa, celdas: {
      "SKUs vendidos": p.cifras.cifras.skusVendidos,
      Vendido: p.cifras.cifras.vendido,
      Recaudado: p.cifras.cifras.recaudado,
      "Por cobrar": p.cifras.cifras.porCobrar,
      ...Object.fromEntries(monedas.map((moneda) => [
        `Entró a caja (${moneda.toUpperCase()})`,
        p.cifras.cifras.entroACaja.find((c) => c.unidad === moneda) ?? null,
      ])),
    } })));
  }
  if (datos.seccion === "pauta") {
    const claves = ["inversion", "agendas", "costo_agenda_crm", "ventas", "cac", "facturacion", "roas"] as const;
    return tabla(claves, datos.programas.map((programa) => ({
      programa: programa.programa,
      celdas: Object.fromEntries(claves.map((clave) => {
        const fila = programa.semanal.filas.find((candidata) => candidata.clave === clave);
        return [clave, fila ? cifraDeCeldaSemanal({
          fila,
          celda: fila.celdas.total,
          rango: programa.contexto.seleccion.rango,
          esTotal: true,
          paso: "semana",
          hoy,
          objetivos: [],
          programa: programa.programa.nombre,
        }) : null];
      })),
    })));
  }
  // Objetivos repite rótulos entre bloques (Hoy y La semana dicen «Llevamos» y «Leads»): aquí la cabecera dice el horizonte.
  const titulos = ["Ventas de hoy", "Leads de hoy", "Leads que hacen falta hoy", "Cupos de la semana", "Leads de la semana"];
  return tabla(titulos, datos.programas.map((p) => ({ programa: p.programa, celdas: {
    "Ventas de hoy": p.cifras.cuposVendidos,
    "Leads de hoy": p.cifras.leads,
    "Leads que hacen falta hoy": p.cifras.leadsQueHacenFalta,
    "Cupos de la semana": p.cifras.semana.cupos,
    "Leads de la semana": p.cifras.semana.leads,
  } })), { conRotulo: false });
}
