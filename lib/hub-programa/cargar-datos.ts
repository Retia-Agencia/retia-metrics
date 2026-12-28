import { desc } from "drizzle-orm";
import { AREAS } from "@/lib/atribucion/canal";
import type { Rol } from "@/lib/auth/roles";
import { auditaComision, veEquipoComercial, veTableroDelPrograma } from "@/lib/auth/roles";
import { objetivosDeCohortes } from "@/lib/catalogo/objetivos";
import { pautaSincronizaciones } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { fechaCorta, monto, usd } from "@/lib/format";
import type { SeccionDelHubDelPrograma } from "@/lib/nav";
import { corteSinElCanalMeta } from "@/lib/pauta/corte-de-pauta";
import { vistaDePauta } from "@/lib/pauta/vista-de-pauta";
import type { CortePauta } from "@/lib/queries/atribucion-de-pauta";
import { leerConfiguracionDeHoy } from "@/lib/queries/configuracion-de-hoy";
import {
  cargarEmbudoComercial,
  type AreaEmbudoComercial,
  type OrigenEmbudoComercial,
} from "@/lib/queries/embudo-comercial";
import { embudoDelFormulario } from "@/lib/queries/embudo-formulario";
import { embudoPorPregunta } from "@/lib/queries/embudo-por-pregunta";
import { comisionesPorCloser, cuentaElFijo, delCloser } from "@/lib/queries/comision";
import { cajaPorOrigen, embudoPorCloser } from "@/lib/queries/dashboard";
import { cartera } from "@/lib/queries/cartera";
import { compromisosVerbales } from "@/lib/queries/compromisos-verbales";
import { cargarEscalera, filtrarEscalera } from "@/lib/queries/escalera";
import { parsearClaveCloser } from "@/lib/closers/identidad";
import { listaDeMetrica } from "@/lib/queries/metricas-con-filas";
import { origenDelPrograma } from "@/lib/queries/origen";
import type { DatosDeObjetivos } from "@/lib/queries/objetivos";
import { cargarRoasDePauta } from "@/lib/queries/roas-de-pauta";
import { agrupar as agruparDeals, type DimensionDeal } from "@/lib/queries/hechos/deal";
import { agrupar as agruparVentas, type DimensionVenta } from "@/lib/queries/hechos/venta";
import type { Filtros } from "@/lib/queries/hechos/dimensiones";
import { leerRitmoEsperado, leerSeriesDeDinero } from "@/lib/queries/series-dinero";
import { agendasCreadasPorDia, resultadoDeCitasPorDia } from "@/lib/queries/tasa-show-por-cita";
import {
  armarVistaDelDashboard,
  cohorteDeLaPauta,
  type ContextoDeVista,
  type EntradaDeVista,
  type VistaDelDashboard,
} from "@/lib/queries/vista-dashboard";
import {
  detalleDeCifra,
  detallesDeOperacion,
  detallesDelDashboard,
  proyectarDashboardSegunRol,
  urlDeLista,
  type DetalleDeCifra,
} from "@/lib/queries/vista-metrica";
import type { VentanaRitmo } from "@/lib/queries/proyeccion";
import { escaleraDeLaVista, lecturasComercialesDelPeriodo, roasConProyeccion } from "@/lib/hub-programa/resumen-del-programa";
import { cohortesDelFiltro, type FiltroDeCohorte } from "@/lib/queries/deal-en-ciclo";

export interface EntradaDeDatosDelHubDelPrograma {
  programa: { id: string; slug: string; nombre: string };
  rol: Rol | null;
  busqueda: Record<string, string | string[] | undefined>;
  seccion: SeccionDelHubDelPrograma;
  hoy: string;
  ventanaRitmo: VentanaRitmo;
  entradaDeVista: EntradaDeVista;
  contexto: ContextoDeVista;
  datosDeObjetivos: Promise<DatosDeObjetivos> | null;
  origen: string;
  configurar: { hrefBase: string; origen: string } | null;
  /** «Ver solo» de Pauta (420), ya validado contra el programa; nulo es todo el programa. */
  corte?: CortePauta | null;
}

export async function cargarDatosDelHubDelPrograma(db: Db, entrada: EntradaDeDatosDelHubDelPrograma) {
  if (entrada.seccion === "pauta") return cargarDatosDePauta(db, entrada);

  const {
    programa, rol, busqueda, seccion, hoy, entradaDeVista, contexto, datosDeObjetivos, origen, configurar,
  } = entrada;
  const slug = programa.slug;
  const veEquipo = veEquipoComercial(rol);
  const proyectar = <T,>(valor: T): T => proyectarDashboardSegunRol(valor, rol);
  const periodoDelDia = { preset: "custom" as const, a: { desde: hoy, hasta: hoy }, b: null };
  const listaDelDia = (metrica: "skus_vendidos" | "leads") =>
    detalleDeCifra(metrica, {
      programId: programa.id, slug, hoy, periodo: periodoDelDia,
      claveCloser: null, origen, soloCupo: metrica === "skus_vendidos",
    }, db);

  if (seccion === "objetivos") {
    if (!datosDeObjetivos) throw new Error("Objetivos necesita sus datos");
    const [objetivos, detalleCupos, detalleRegistros, configuracionCruda, cuposDelDia] = await Promise.all([
      datosDeObjetivos,
      listaDelDia("skus_vendidos"),
      listaDelDia("leads"),
      configurar ? leerConfiguracionDeHoy(programa.id, db) : null,
      // Los cinco primeros cupos del día en el panel de Cupos vendidos; solo para quien abre listas.
      veEquipo ? datosDeObjetivos.then(({ corte }) => listaDeMetrica("skus_vendidos", {
        programId: programa.id, hoy, rango: periodoDelDia.a, soloCupo: true,
        claveCloser: null, cohorteId: null, ahora: corte,
      }, 1, db)) : null,
    ]);
    return {
      seccion: "objetivos",
      objetivos,
      configuracionCruda,
      detalles: proyectar({ cupos: detalleCupos, leads: detalleRegistros }),
      evidencia: cuposDelDia ? {
        cupos: cuposDelDia[0].filas.slice(0, 5).map((fila) => [fila.persona?.nombre ?? "Sin nombre", fila.concepto ?? "—"]),
      } : undefined,
    } as const;
  }

  // Antes de `armarVistaDelDashboard`: esta pestaña no paga las consultas de las tarjetas. Sin esperar: cada gráfica
  // llega en su `<Suspense>`; el `catch` vacío solo evita el aviso de rechazo sin manejar. Sin el ritmo, la gráfica sirve.
  if (seccion === "graficas") {
    const { periodo: { a, b }, filtroDeCohorte: { cohorteId, cohorteIdDeB }, claveCloser, filtrosDeSku: { nombreDeSku, skuId }, canal } = contexto;
    const base = { programId: programa.id, claveCloser, nombreDeSku, skuId, canal, hoy };
    const dinero = leerSeriesDeDinero({ ...base, a: { rango: a, cohorteId }, b: b ? { rango: b, cohorteId: cohorteIdDeB } : null }, db);
    const ritmo = leerRitmoEsperado({ ...base, rango: a, cohorteId }, db).catch((error: unknown) => {
      console.error("[graficas] no se pudo leer el ritmo esperado", error);
      return null;
    });
    const alcance = { programId: programa.id, rango: a, claveCloser, cohorteId, nombreDeSku, skuId, canal };
    const citas = resultadoDeCitasPorDia(alcance, entradaDeVista.ahora ?? new Date(), db);
    const agendas = agendasCreadasPorDia(alcance, db);
    // Un deal no es de un closer (`METRICAS_SIN_CLOSER`): con closer no se lee, la tarjeta dice «—».
    const cohortes = cohortesDelFiltro(cohorteId);
    const filtros: Filtros<DimensionDeal> = { ...(cohortes.length ? { cohorte: cohortes } : {}), ...(canal !== undefined ? { canal: [canal] } : {}) };
    const delHecho = {
      programId: programa.id, rango: a, filtros,
      filtrosDeSku: { nombresDeSku: nombreDeSku ? [nombreDeSku] : undefined, skuIds: skuId ? [skuId] : undefined },
    };
    const dealsPorCanal = claveCloser ? null : agruparDeals(db, { ...delHecho, agruparPor: ["dia", "canal"] as const });
    const dealsPorEtapa = claveCloser ? null : agruparDeals(db, { ...delHecho, agruparPor: ["etapa"] as const });
    // Ventas se le cuentan al dueño del deal. El selector del Hub solo ofrece closers con cuenta: su clave es el `users.id`.
    const dueno = parsearClaveCloser(claveCloser);
    const ventasPorGrupo = agruparVentas(db, {
      ...delHecho,
      filtros: { ...filtros, ...(dueno?.tipo === "usuario" ? { dueno: [dueno.userId] } : {}) } satisfies Filtros<DimensionVenta>,
      agruparPor: ["dia", "grupo_de_cierre"] as const,
    });
    // Las dos fotos de hoy: el periodo no las mueve; closer (el dueño), cohorte, SKU y canal sí.
    const deLosDeals = { programId: programa.id, cohorteId, nombreDeSku, skuId, canal, claveCloser };
    // «No cerró» se cuenta por día de creación del deal: va aparte de las ventas, en Perdido y Sigue abierto.
    const noCompraron = cargarEscalera(db, { ...deLosDeals, rango: a }, entradaDeVista.ahora ?? new Date()).then((cargada) => ({
      perdidos: filtrarEscalera(cargada, { grupo: "perdido", claveCloser }).length,
      siguenAbiertos: filtrarEscalera(cargada, { grupo: "sigue_abierto", claveCloser }).length,
    }));
    const compromisos = compromisosVerbales(db, deLosDeals);
    const porCobrar = cartera(db, deLosDeals, hoy);
    // El comparativo no se filtra por closer (ADR 0023). Sin ver al equipo comercial no se lee: no basta con esconderlo.
    const porCloser = veEquipo
      ? embudoPorCloser({ programId: programa.id, rango: a, cohorteId, nombreDeSku, skuId, canal }, db, entradaDeVista.ahora ?? new Date(), { conMetricasDeGraficas: true, sinTasas: true })
      : null;
    for (const promesa of [dinero, citas, agendas, dealsPorCanal, dealsPorEtapa, ventasPorGrupo, noCompraron, compromisos, porCobrar, porCloser]) promesa?.catch(() => undefined);
    return { seccion, dinero, ritmo, citas, agendas, dealsPorCanal, dealsPorEtapa, ventasPorGrupo, noCompraron, compromisos, porCobrar, porCloser } as const;
  }

  const vista = await armarVistaDelDashboard(entradaDeVista, db, contexto);
  const ahoraDeVista = entradaDeVista.ahora ?? new Date();
  const cohorteId = vista.filtroDeCohorte.cohorteId;
  const { elegida } = vista.filtroDeCohorte;
  // El fijo de un closer se causa aunque el periodo no haya vendido ni cobrado nada: quien audita la comisión debe verlo.
  const hayFijoPorPagar = seccion === "dinero" && auditaComision(rol) && (vista.comision.fijoUsd !== 0 || vista.comision.fijoCop !== 0);
  const sinActividad = elegida !== null && !hayFijoPorPagar
    && vista.embudo.agendas === 0 && vista.embudo.cierres === 0 && vista.caja.every((c) => c.total === 0)
    && (vista.leads.leads ?? 0) === 0 && vista.cortesias === 0;

  const entradaDetalles = {
    programId: programa.id, slug, hoy, periodo: vista.periodo,
    claveCloser: vista.claveCloser, cohorteId, ...vista.filtrosDeSku, origen,
  };
  const comparativoClaves = vista.comparativo.map((fila) => fila.clave);
  const [
    detallesCrudos,
    detalleCitasSinMarcarComercial,
    detallesOperacionCrudos,
    vistaComercial,
    lecturasComerciales,
    origenDeLaCaja,
  ] = await Promise.all([
    detallesDelDashboard(entradaDetalles, db),
    seccion === "comercial" && !sinActividad
      ? detalleDeCifra("citas_sin_marcar", { ...entradaDetalles, ahora: ahoraDeVista }, db)
      : undefined,
    seccion === "comercial" && !sinActividad
      ? detallesDeOperacion(
          { programId: programa.id, slug, hoy, periodo: vista.periodo, cohorteId, ...vista.filtrosDeSku, origen },
          comparativoClaves,
          db,
        )
      : undefined,
    seccion === "comercial" && !sinActividad
      ? cargarVistaComercial(db, {
          programa, busqueda, vista, cohorteId, origen, hoy, veEquipo, rol,
        })
      : null,
    seccion === "comercial" && !sinActividad
      ? lecturasComercialesDelPeriodo(db, { programId: programa.id, vista, ahora: ahoraDeVista })
      : undefined,
    seccion === "dinero"
      ? cajaPorOrigen({
          programId: programa.id, rango: vista.periodo.a, claveCloser: vista.claveCloser,
          cohorteId, ...vista.filtrosDeSku,
        }, db)
      : undefined,
  ]);

  const detalles = proyectar(detallesCrudos);
  const detallesOperacion = detallesOperacionCrudos ? proyectar(detallesOperacionCrudos) : undefined;
  if (seccion === "comercial") {
    const showPorCita = lecturasComerciales?.showPorCita;
    const distribucionPorTipo = lecturasComerciales?.conteosDeCitas ?? null;
    const evidencia = veEquipo && !sinActividad ? Object.fromEntries(await Promise.all(
      (["agendas", "shows", "cierres", "citas_sin_marcar", "grupo_citas", "grupo_shows", "grupo_pendientes"] as const).map(async (metrica) => {
        const [lista] = await listaDeMetrica(metrica, {
          programId: programa.id, hoy, rango: vista.periodo.a, claveCloser: vista.claveCloser, cohorteId,
          ...vista.filtrosDeSku, ahora: ahoraDeVista,
        }, 1, db);
        return [metrica, lista.filas.slice(0, 5).map((fila) => [fila.persona?.nombre ?? "Sin nombre", fechaCorta(fila.fecha)])] as const;
      }),
    )) : undefined;
    return {
      seccion, vista, cohorteId, sinActividad, detalles, detallesOperacion, vistaComercial, distribucionPorTipo, evidencia, showPorCita,
      detalleCitasSinMarcarComercial: proyectar(detalleCitasSinMarcarComercial),
    } as const;
  }

  if (seccion === "dinero") {
    const detallesPorCohorte = Object.fromEntries(await Promise.all(
      (veEquipo && !sinActividad ? vista.ventasPorCohorte : []).flatMap((fila) => fila.cohorteId ? [fila.cohorteId] : [])
        .map(async (id) => [id, await detalleDeCifra("contratado", { ...entradaDetalles, cohorteId: id }, db)] as const),
    ));
    const enlacesDeVentasPorCohorte = Object.fromEntries(
      (veEquipo && !sinActividad ? vista.ventasPorCohorte : []).flatMap((fila) => fila.cohorteId
        ? [[fila.cohorteId, urlDeLista({
            slug, metrica: "cierres", periodo: vista.periodo, origen,
            claveCloser: vista.claveCloser, cohorteId: fila.cohorteId, ...vista.filtrosDeSku,
          })] as const]
        : []),
    );
    const evidencia = veEquipo && !sinActividad ? Object.fromEntries(await Promise.all(
      (["contratado", "caja"] as const).map(async (metrica) => {
        const [lista] = await listaDeMetrica(metrica, {
          programId: programa.id, hoy, rango: vista.periodo.a, claveCloser: vista.claveCloser, cohorteId,
          ...vista.filtrosDeSku,
        }, 1, db);
        return [metrica, lista.filas.slice(0, 5).map((fila) => [
          fila.persona?.nombre ?? "Sin nombre", fechaCorta(fila.fecha),
          fila.monto === null ? "—" : metrica === "caja" ? monto(fila.monto, fila.moneda ?? "USD") : usd(fila.monto),
        ])] as const;
      }),
    )) : undefined;
    const enlaceDeSkus = veEquipo && !sinActividad ? urlDeLista({
      slug, metrica: "skus_vendidos", periodo: vista.periodo, origen,
      claveCloser: vista.claveCloser, cohorteId, ...vista.filtrosDeSku,
    }) : undefined;
    // Comisión por closer línea por línea (527): solo quien la audita, decidido aquí y no en la pantalla; el paid
    // trafficker ve Dinero pero no recibe estos datos. Misma clave que la lectura de la vista: no relee.
    const alcanceDeComision = { programId: programa.id, cohorteId, ...vista.filtrosDeSku, canal: vista.canal };
    const auditoriaDeComision = auditaComision(rol) && !sinActividad
      ? {
          closers: delCloser(await comisionesPorCloser({ ...alcanceDeComision, rango: vista.periodo.a }, db), vista.claveCloser),
          conFijo: cuentaElFijo(alcanceDeComision),
        }
      : undefined;
    return {
      seccion, vista, cohorteId, sinActividad, detalles, detallesPorCohorte,
      enlacesDeVentasPorCohorte, enlaceDeSkus, evidencia, origenDeLaCaja,
      auditoriaDeComision,
    } as const;
  }

  throw new Error(`Sección del Hub no soportada: ${seccion satisfies never}`);
}

async function cargarVistaComercial(
  db: Db,
  { programa, busqueda, vista, cohorteId, origen, hoy, veEquipo, rol }: {
    programa: { id: string; slug: string };
    busqueda: Record<string, string | string[] | undefined>;
    vista: VistaDelDashboard;
    cohorteId: FiltroDeCohorte;
    origen: string;
    hoy: string;
    veEquipo: boolean;
    rol: Rol | null;
  },
) {
  const slug = programa.slug;
  const origenPedido = texto(busqueda.origen);
  const origenEmbudo = origenPedido === "completo" || origenPedido === "parcial" ? origenPedido : "todos";
  const filtroDeOrigen: OrigenEmbudoComercial | undefined = origenEmbudo === "todos" ? undefined : origenEmbudo;
  const areaPedida = texto(busqueda.area);
  const areaEmbudo: AreaEmbudoComercial | "todas" = AREAS.find((area) => area === areaPedida) ?? "todas";
  const filtroDeArea: AreaEmbudoComercial | undefined = areaEmbudo === "todas" ? undefined : areaEmbudo;
  const datos = { programId: programa.id, slug, hoy, periodo: vista.periodo, claveCloser: vista.claveCloser, cohorteId, ...vista.filtrosDeSku, origen };
  const metricas = ["embudo_comercial_creados", "embudo_comercial_agendaron", "embudo_comercial_shows", "embudo_comercial_compraron"] as const;
  const [pasos, detallesEmbudo, escalera] = await Promise.all([
    cargarEmbudoComercial(
      db, { programId: programa.id, rango: vista.periodo.a, claveCloser: vista.claveCloser, cohorteId, ...vista.filtrosDeSku },
      filtroDeOrigen, filtroDeArea,
    ),
    Promise.all(metricas.map((metrica) => detalleDeCifra(
      metrica, { ...datos, origenDeal: filtroDeOrigen, area: filtroDeArea }, db,
    ))),
    escaleraDeLaVista(db, { programa, vista, hoy, origen, conEquipo: veEquipo }),
  ]);
  const enlacesDeOrigen = Object.fromEntries((["todos", "completo", "parcial"] as const).map((valor) => {
    const url = new URL(origen, "http://retia.local");
    if (valor === "todos") url.searchParams.delete("origen");
    else url.searchParams.set("origen", valor);
    return [valor, `${url.pathname}${url.search}`];
  })) as Record<"todos" | "completo" | "parcial", string>;
  const enlacesDeArea = Object.fromEntries(([
    "todas", "paid", "organico", "referidos", "sin_utm",
  ] as const).map((valor) => {
    const url = new URL(origen, "http://retia.local");
    if (valor === "todas") url.searchParams.delete("area");
    else url.searchParams.set("area", valor);
    return [valor, `${url.pathname}${url.search}`];
  })) as Record<"todas" | AreaEmbudoComercial, string>;
  const proyectar = <T,>(valor: T): T => proyectarDashboardSegunRol(valor, rol);
  // Solo los detalles del embudo comercial (sus listas) se conservan para quien ve el tablero aunque no vea el
  // equipo comercial: pauta abre esas cuatro listas (ADR 0138). Todo lo demás de Comercial sigue cerrado.
  // Para pauta queda el enlace y el conteo: sin los grupos ni el desglose por closer, que llevan closer y monto (ADR 0052).
  const proyectarDetalleDelEmbudo = <T extends DetalleDeCifra | undefined>(valor: T): T =>
    !valor || veEquipoComercial(rol) || !veTableroDelPrograma(rol) ? proyectarDashboardSegunRol(valor, rol) : {
      ...valor,
      resumen: { ...valor.resumen, dinero: undefined, grupos: [] },
      desgloses: { ...valor.desgloses, porCloser: [] },
    };
  return {
    embudo: pasos.map((paso, indice) => ({
      ...paso,
      detalle: proyectarDetalleDelEmbudo(detallesEmbudo[indice]),
      detallePerdidos: indice > 0 ? proyectarDetalleDelEmbudo(detallesEmbudo[indice - 1]) : undefined,
    })),
    origenEmbudo: origenEmbudo as "todos" | "completo" | "parcial",
    enlacesDeOrigen,
    areaEmbudo,
    enlacesDeArea,
    escalera: proyectar(escalera),
  };
}

async function cargarDatosDePauta(db: Db, entrada: EntradaDeDatosDelHubDelPrograma) {
  const { programa, busqueda, hoy, contexto } = entrada;
  const corte = entrada.corte ?? null;
  // Canal › Meta es todo el gasto y todos los registros de Paid: el ROAS lo lee sin corte (solo cambia el rótulo).
  const corteDeRoas = corteSinElCanalMeta(corte);
  const cohorteId = cohorteDeLaPauta(contexto);
  const ahora = new Date();
  const [ultimaSincronizacion] = await db
    .select({ inicio: pautaSincronizaciones.inicio })
    .from(pautaSincronizaciones)
    .orderBy(desc(pautaSincronizaciones.inicio))
    .limit(1);
  const vista = vistaDePauta(busqueda.vista);

  if (vista === "resultados") {
    const [{ roas, proyeccion }, objetivosDeLaCohorte] = await Promise.all([
      roasConProyeccion(db, { programId: programa.id, rango: contexto.seleccion.rango, hoy, ahora, cohorteId, corte: corteDeRoas }),
      contexto.filtroDeCohorte.elegida?.id
        ? objetivosDeCohortes(db, [contexto.filtroDeCohorte.elegida.id])
        : Promise.resolve([]),
    ]);
    return { seccion: "pauta", vista, ahora, ultimaSincronizacion, roas, objetivosDeLaCohorte, proyeccion } as const;
  }

  const [roas, vistaOrigen, formulario, porPregunta] = await Promise.all([
    cargarRoasDePauta(db, programa.id, contexto.seleccion.rango, hoy, ahora, cohorteId, corteDeRoas),
    origenDelPrograma(db, { programId: programa.id, rango: contexto.seleccion.rango, hoy }),
    embudoDelFormulario(db, { programId: programa.id, rango: contexto.seleccion.rango }),
    embudoPorPregunta(db, programa.id),
  ]);
  // «¿Qué llega sin origen?» no sigue «Ver solo» ni la cohorte (un registro sin deal no tiene ninguna): con alguno de
  // los dos lee además el ROAS de todo el programa.
  const roasDelDiagnostico = corteDeRoas || cohorteId ? await cargarRoasDePauta(db, programa.id, contexto.seleccion.rango, hoy, ahora) : roas;
  return { seccion: "pauta", vista, ahora, ultimaSincronizacion, roas, roasDelDiagnostico, vistaOrigen, formulario, porPregunta } as const;
}

function texto(valor: string | string[] | undefined): string | undefined {
  return typeof valor === "string" && valor !== "" ? valor : undefined;
}

export type DatosDelHubDelPrograma = Awaited<ReturnType<typeof cargarDatosDelHubDelPrograma>>;
