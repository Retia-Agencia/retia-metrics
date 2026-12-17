import { z } from "zod";
import { esAdministrador, veEquipoComercial, veTableroDelPrograma } from "@/lib/auth/roles";
import { alcanceDeDealsDeRol } from "@/lib/auth/alcance-deals";
import { ErrorDeApp } from "@/lib/errors";
import { hoyEnBogota, monto, num, pct } from "@/lib/format";
import { mesAnterior, parsearPeriodoUrl } from "@/lib/periodo";
import {
  capacidadParaMetrica,
  desglosesDelResumen,
  sinCloserDe,
  proyectarListaSegunRol,
  METRICAS_FOTO_DE_HOY,
  METRICAS_SIN_CLOSER,
  TAMANO_PAGINA,
} from "@/lib/queries/metricas-con-filas";
import { camposDeFiltrosDeLista, combinacionDeFiltrosValida, METRICAS_DE_LISTA, normalizarFiltrosDeOrigen, porQueNoHayLista, tipoDeLista } from "@/lib/queries/filtros-de-lista";
import { resolverCanalDelHub, resolverCloserDelHub, resolverCohorte, resolverNombreDeSku, resolverSku, resolverValoresDeHecho, type FiltroAplicado } from "@/lib/queries/resolver-filtros";
import { camposMcpDeFiltrosDeSku } from "@/lib/queries/filtros-de-sku";
import { resolverContextoDeVista, type EntradaDeVista } from "@/lib/queries/vista-dashboard";
import { TODAS_LAS_COHORTES } from "@/lib/queries/cohorte-del-hub";
import { nombreDeEtapa, vistaDeLista } from "@/lib/queries/vista-metrica";
import type { Herramienta } from "./tipos";
import { campoPrograma, programaVisible } from "./programa";
import { enlaceDeDeal, enlaceDeLead, enlaceDeSeccionHub } from "@/lib/mcp/enlaces";
import { busquedaDePeriodoMcp, camposDePeriodoMcp, presetDePeriodoMcp } from "./periodo";
import { campoDePagina, campoDeTamanoDePagina, cortarPagina, fraseDeSiguientePagina } from "./paginacion";
import { nombreCorto, nombreLargo, TITULOS_DE_LISTA } from "@/lib/vocabulario-metricas";
import { aSalidaDeResumen, filtrosPorBloqueDelResumen, salidaDeResumen } from "@/lib/mcp/salidas/resumen";
import { filtrosAplicadosDe } from "@/lib/mcp/salidas/filtros-aplicados";
import { salidaDeConsultaDeMetrica } from "@/lib/mcp/salidas/metrica";
import { textoDeRazon, type RazonConCobertura } from "@/lib/cobertura";
import { diasEntre, sumarDias, ultimoDiaDelMes } from "@/lib/dias-habiles";
import { criterioDeCloserDeLista } from "@/lib/metricas/registro";
import { TEXTO_DE_CRITERIO_DE_CLOSER } from "@/lib/mcp/salidas/campos";
import { HECHOS_CONSULTABLES, type HechoConsultable } from "@/lib/queries/hechos/registro";
import { consultarHechosMcp } from "./hechos";
import { misCifrasMcp } from "./mis-cifras";
import { listasQueAbre } from "@/lib/mcp/cobertura";
import type { CLAVES_DE_SIGUIENTE_PASO } from "@/lib/mcp/salidas/metrica";
import { resumenDelPrograma } from "@/lib/hub-programa/resumen-del-programa";
import { NOMBRE_DE_TIPO_DE_CIERRE, type TipoDeCierre } from "@/lib/deals/tipo-de-cita";

function tasaLegible(nombre: string, razon: RazonConCobertura, cobertura: number | null, parcial: boolean): string {
  return `${nombre}: ${textoDeRazon(razon, pct)} · cobertura ${cobertura === null ? "—" : pct(cobertura)}${parcial ? " (parcial)" : ""}`;
}

type ArgumentoDePaso = string | number | string[] | Record<string, (string | null)[]>;
interface SiguientePaso {
  clave: (typeof CLAVES_DE_SIGUIENTE_PASO)[number];
  texto: string;
  herramienta: string | null;
  argumentos: Record<string, ArgumentoDePaso>;
  enlace: string | null;
}

/**
 * El hecho (y su dimension de origen) que abre una metrica por canal o campana. Solo las metricas que son
 * el conteo de un hecho: una lista con otro universo (p. ej. citas_debidas) no se abre por aqui.
 */
const DESGLOSE_DE_ORIGEN: Partial<Record<(typeof METRICAS_DE_LISTA)[number], {
  hecho: HechoConsultable;
  dimension: string;
  texto: string;
  filtros?: Record<string, string[]>;
}>> = {
  cierres: { hecho: "venta", dimension: "canal", texto: "Abrir las ventas por canal" },
  agendas: { hecho: "cita", dimension: "canal", texto: "Abrir las citas por canal" },
  deals_creados: { hecho: "deal", dimension: "canal", texto: "Abrir los deals creados por canal" },
  shows: { hecho: "cita", dimension: "canal", texto: "Abrir los shows por canal", filtros: { ocurrio: ["si"] } },
  caja: { hecho: "abono", dimension: "plataforma", texto: "Abrir lo que entró a caja por plataforma de pago" },
  registros: { hecho: "envio", dimension: "campana", texto: "Abrir los registros por campaña" },
};

/** Qué filtro de `consultar_metrica` es qué dimensión de `consultar_hechos` (el closer es el dueño del deal). */
const DIMENSION_DE_FILTRO_DE_METRICA = { closer: "dueno", canal: "canal", source: "utm_source", medium: "utm_medium", campaign: "campana", etapa: "etapa" } as const;

/** Los filtros de la métrica que el hecho del desglose también tiene como dimensión: el paso abre lo mismo que se miraba. */
function filtrosDelDesglose(entrada: z.infer<typeof entradaMetrica>, hecho: HechoConsultable, base: Record<string, string[]> = {}): Record<string, (string | null)[]> {
  const dimensiones = HECHOS_CONSULTABLES[hecho].dimensiones as readonly string[];
  const copiados = (Object.entries(DIMENSION_DE_FILTRO_DE_METRICA) as Array<[keyof typeof DIMENSION_DE_FILTRO_DE_METRICA, string]>)
    .flatMap(([filtro, dimension]) => {
      const valor = (entrada as Record<string, unknown>)[filtro];
      return typeof valor === "string" && dimensiones.includes(dimension) ? [[dimension, [valor === "__null__" ? null : valor]] as [string, (string | null)[]]] : [];
    });
  return { ...Object.fromEntries(copiados), ...base };
}

/**
 * El periodo inmediatamente anterior, en dias de Bogota (AAAA-MM-DD). Un mes completo compara con el mes anterior entero
 * (557, H-MET-16: con la misma duracion en dias saltaba el dia 1); cualquier otro rango, con uno de la misma duracion.
 */
export function periodoAnteriorDe(desde: string, hasta: string): { desde: string; hasta: string; mesCompleto: boolean } {
  if (desde.endsWith("-01") && hasta === ultimoDiaDelMes(desde)) return { ...mesAnterior(desde), mesCompleto: true };
  const dias = diasEntre(desde, hasta) + 1;
  return { desde: sumarDias(desde, -dias), hasta: sumarDias(desde, -1), mesCompleto: false };
}

/** Los pasos proactivos de una consulta (407, ADR 0135): solo los que la herramienta destino permite a este rol. */
function siguientesPasosDeMetrica(
  contexto: Parameters<typeof consultarMetricaMcp.ejecutar>[0],
  entrada: z.infer<typeof entradaMetrica>,
  vista: { desde: string; hasta: string; haySiguiente: boolean; enlace: string },
): SiguientePaso[] {
  const pasos: SiguientePaso[] = [];
  const filtros: Record<string, ArgumentoDePaso> = {};
  for (const [clave, valor] of Object.entries(entrada) as Array<[string, unknown]>) {
    if (["periodo", "desde", "hasta", "pagina"].includes(clave)) continue;
    if (typeof valor === "string" || typeof valor === "number") filtros[clave] = valor;
  }
  // Una foto de hoy no tiene periodo anterior con el que comparar.
  if (!METRICAS_FOTO_DE_HOY.includes(entrada.metrica)) {
    const anterior = periodoAnteriorDe(vista.desde, vista.hasta);
    pasos.push({
      clave: "comparar_periodo_anterior",
      texto: `Comparar con el periodo anterior (${anterior.desde} a ${anterior.hasta}, ${anterior.mesCompleto ? "el mes anterior completo" : "misma duración"})`,
      herramienta: "consultar_metrica",
      argumentos: { ...filtros, periodo: "custom", desde: anterior.desde, hasta: anterior.hasta, pagina: 1 },
      enlace: null,
    });
  }
  const desglose = DESGLOSE_DE_ORIGEN[entrada.metrica];
  // Un hecho sin canal abriría la cifra de todos los canales.
  const pierdeElCanal = desglose && entrada.canal !== undefined
    && !(HECHOS_CONSULTABLES[desglose.hecho].dimensiones as readonly string[]).includes("canal");
  if (desglose && !pierdeElCanal && consultarHechosMcp.puede(contexto)) {
    pasos.push({
      clave: "desglosar_por_origen",
      texto: desglose.texto,
      herramienta: "consultar_hechos",
      argumentos: {
        programa: entrada.programa,
        hecho: desglose.hecho,
        periodo: "custom",
        desde: vista.desde,
        hasta: vista.hasta,
        agrupar_por: [desglose.dimension],
        ...(Object.keys(filtrosDelDesglose(entrada, desglose.hecho, desglose.filtros)).length > 0
          ? { filtros: filtrosDelDesglose(entrada, desglose.hecho, desglose.filtros) }
          : {}),
      },
      enlace: null,
    });
  }
  if (vista.haySiguiente) {
    pasos.push({
      clave: "ver_mas_filas",
      texto: `Ver la página ${entrada.pagina + 1} de filas`,
      herramienta: "consultar_metrica",
      argumentos: { ...filtros, periodo: "custom", desde: vista.desde, hasta: vista.hasta, pagina: entrada.pagina + 1 },
      enlace: null,
    });
  }
  pasos.push({ clave: "abrir_en_el_hub", texto: "Abrir el Hub del programa para verificar la cifra", herramienta: null, argumentos: {}, enlace: vista.enlace });
  return pasos;
}

const entradaResumen = z.object({
  programa: campoPrograma,
  ...camposDePeriodoMcp,
  cohorte: z.string().min(1).max(2_000).optional()
    .describe("Nombre o id de una o varias cohortes separadas por coma, o «todas». Como el filtro de cohorte del Hub; sin pedirla tampoco filtra."),
  closer: z.string().min(1).max(300).optional()
    .describe("Nombre o id del closer, como el filtro de closer del Hub. Solo gerencia (quien ve al equipo comercial)."),
  nombre_del_sku: camposMcpDeFiltrosDeSku.nombre_del_sku
    .describe("Nombre del SKU, como el filtro de SKU del Hub y de consultar_metrica; las opciones salen de opciones_de_filtros (de hechos)."),
  canal: z.string().min(1).max(300).optional()
    .describe("Canal del envío que abrió el deal: uno solo. «__null__» es Sin UTM (hubo envío, sin fuente) y «sin_envio_origen» es el deal que ningún envío abrió; son dos grupos distintos. Uno que no existe falla con las opciones."),
}).strict();

export const resumenDelHubMcp: Herramienta<typeof entradaResumen, typeof salidaDeResumen> = {
  nombre: "resumen_del_hub",
  titulo: "Resumen del Hub",
  descripcion:
    `Úsala cuando necesites las cifras principales del Hub de un programa para un periodo. Devuelve ${nombreCorto("ventas").toLocaleLowerCase()}, ${nombreCorto("vendido").toLocaleLowerCase()}, recaudado, por cobrar, dinero que entró a caja, ${nombreCorto("citas").toLocaleLowerCase()}, ${nombreCorto("shows").toLocaleLowerCase()} y tasas con cobertura. También devuelve la columna Total de Pauta, pérdidas por motivo con ticket perdido en USD, medianas de días hábiles de cita a pago y las proyecciones de Planeación, Cumplimiento y ROAS. ` +
    "Las fechas son días de Bogotá (AAAA-MM-DD), cada monto conserva su moneda y toda tasa informa su cobertura; " +
    "— significa que no se puede calcular. Admite los filtros de la barra del Hub: cohorte, closer (solo gerencia) y SKU, y además el canal de origen del deal; sin ellos es el programa completo. Los declara en filtros_aplicados. " +
    "Pauta, pérdidas, norte, la proyección y los leads no responden a todos los filtros: cada filtro lo dice en no_aplica_a, y el bloque proyeccion es de la cohorte activa (rotulo). " +
    "Para comparar canales entre sí se usa consultar_hechos (hecho deal, cita o venta, agrupado por canal); campaña, fuente y medio no filtran este resumen. No mezcla programas ni devuelve filas individuales.",
  entrada: entradaResumen,
  salida: salidaDeResumen,
  puede: (contexto) => veTableroDelPrograma(contexto.rol),
  soloLectura: true,
  async ejecutar(contexto, entrada) {
    const programa = await programaVisible(contexto, entrada.programa);
    const hoy = hoyEnBogota();
    const enlace = enlaceDeSeccionHub(programa.slug, "comercial");
    // Como la barra del Hub: closer solo para quien ve al equipo (nunca se filtra en silencio), cohorte y SKU por nombre.
    if (entrada.closer && !veEquipoComercial(contexto.rol)) {
      throw new ErrorDeApp("Filtrar por closer solo está disponible para quien ve al equipo comercial (gerencia).", 403, "closer_por_rol");
    }
    const filtroDeCohorte: FiltroAplicado = entrada.cohorte
      ? await resolverCohorte(contexto.db, programa.id, programa.nombre, entrada.cohorte)
      : { campo: "cohorte", id: null, nombre: "Todas", origen: "por_defecto", como_quitarlo: "Pide cohorte con su nombre (por ejemplo C4, o C3, C4 para varias)." };
    const filtroDeSku = entrada.nombre_del_sku ? await resolverNombreDeSku(contexto.db, programa.id, programa.nombre, entrada.nombre_del_sku) : null;
    const filtroDeCanal = entrada.canal ? await resolverCanalDelHub(contexto.db, programa.id, programa.nombre, entrada.canal) : null;
    const entradaBase: EntradaDeVista = {
      programId: programa.id, hoy, ahora: new Date(),
      periodo: parsearPeriodoUrl(busquedaDePeriodoMcp(entrada)), preset: presetDePeriodoMcp(entrada),
      // Sin cohorte pedida no se manda el filtro: el camino es el de siempre y la cifra no cambia (ADR 0155).
      ...(entrada.cohorte ? { filtroDeCohorte: { parametro: filtroDeCohorte.id ?? TODAS_LAS_COHORTES } } : {}),
      ...(filtroDeSku ? { filtrosDeSku: { nombreDeSku: filtroDeSku.id } } : {}),
      canal: normalizarFiltrosDeOrigen({ canal: filtroDeCanal?.id ?? undefined }).canal,
    };
    // El closer se elige entre las opciones del selector del Hub para ese periodo; solo cuesta lecturas si se pide.
    const filtroDeCloser = entrada.closer
      ? await resolverCloserDelHub(contexto.db, programa.id, programa.nombre, entrada.closer, await (await resolverContextoDeVista(entradaBase, contexto.db)).closers(), veTableroDelPrograma(contexto.rol))
      : null;
    const filtrosAplicados = filtrosPorBloqueDelResumen(filtrosAplicadosDe(entrada, [
      { ...filtroDeCohorte, campo: "cohorte" },
      ...(filtroDeCloser ? [{ ...filtroDeCloser, campo: "closer" }] : []),
      ...(filtroDeSku ? [{ ...filtroDeSku, campo: "nombre_del_sku" }] : []),
      ...(filtroDeCanal ? [filtroDeCanal] : []),
    ], { periodoAparte: true }));
    const { vista, elDia, ...extras } = await resumenDelPrograma(contexto.db, {
      programa,
      rol: contexto.rol,
      hoy,
      entradaDeVista: { ...entradaBase, ...(filtroDeCloser ? { claveCloser: filtroDeCloser.id } : {}) },
      origen: enlace,
    });
    const { conteosDeCitas, conteosDeVentas } = extras;
    const grupo = vista.embudo.grupo;
    const caja = vista.caja.map((valor) => monto(valor.total, valor.moneda));
    const lineas = [
      `Programa: ${programa.nombre}`,
      `Periodo: ${vista.periodo.a.desde} a ${vista.periodo.a.hasta} (Bogotá)`,
      ...(filtrosAplicados.some((f) => f.origen === "pedido") ? [`Filtros: ${filtrosAplicados.filter((f) => f.origen === "pedido").map((f) => `${f.campo} ${f.nombre}`).join(" · ")}`] : []),
      `${nombreLargo("ventas")}: ${num(elDia.ventas.valor ?? 0)}`,
      `${nombreCorto("vendido")}: ${monto(vista.dinero.vendido, "USD")}`,
      `${nombreCorto("entro_a_caja")}: ${caja.join(", ")}`,
      `${nombreCorto("citas")}: ${num(elDia.citas.valor ?? 0)}`,
      `${nombreCorto("citas_confirmadas")}: ${num(elDia.confirmadas.valor ?? 0)}${elDia.citas.valor ? ` de ${num(elDia.citas.valor)}` : ""}`,
      ...((Object.keys(NOMBRE_DE_TIPO_DE_CIERRE) as TipoDeCierre[]).map((tipo) =>
        `${NOMBRE_DE_TIPO_DE_CIERRE[tipo]}: ${tipo === "sin_llamada" ? "—" : num(conteosDeCitas[tipo])} citas · ${num(conteosDeVentas[tipo])} ventas`)),
      `Llamadas realizadas: ${num(elDia.realizadas.valor ?? 0)}`,
      `% de show: ${elDia.showPorCita.valor === null ? "—" : pct(elDia.showPorCita.valor)} · ${num(elDia.partes.showPorCita[0])} de ${num(elDia.partes.showPorCita[1])}${elDia.showPorCita.etiquetas.includes("Parcial") ? " · parcial" : ""}`,
      `${nombreCorto("ventas_sobre_llamadas")}: ${elDia.ventasSobreLlamadas.valor === null ? "—" : pct(elDia.ventasSobreLlamadas.valor)} · ${num(elDia.partes.ventasSobreLlamadas[0])} de ${num(elDia.partes.ventasSobreLlamadas[1])}${elDia.ventasSobreLlamadas.etiquetas.includes("Parcial") ? " · parcial" : ""}`,
      `${nombreCorto("ventas_sobre_citas")}: ${elDia.ventasSobreCitas.valor === null ? "—" : pct(elDia.ventasSobreCitas.valor)} · ${num(elDia.partes.ventasSobreCitas[0])} de ${num(elDia.partes.ventasSobreCitas[1])}`,
      ...(vista.periodo.a.desde > hoy ? [`Aviso: el periodo empieza después de hoy (${hoy}): los ceros son porque aún no pasa nada, no porque falten datos.`] : []),
      tasaLegible(nombreCorto("asistencia"), vista.embudo.razonShow, grupo.cobertura, grupo.parcial),
      tasaLegible(nombreCorto("cierre_de_ventas"), vista.embudo.razonCierre, grupo.cobertura, grupo.parcial),
      `${nombreCorto("cita_a_venta")}: ${vista.embudo.agendaAVenta === null ? "—" : pct(vista.embudo.agendaAVenta)} · cobertura ${grupo.cobertura === null ? "—" : pct(grupo.cobertura)}${grupo.parcial ? " (parcial)" : ""}`,
      enlace,
    ];
    return {
      texto: lineas.join("\n"),
      estructurado: aSalidaDeResumen(
        vista,
        elDia,
        extras,
        { nombre: programa.nombre, slug: programa.slug },
        enlace,
        filtrosAplicados,
      ),
    };
  },
};

const entradaMetrica = z.object({
  programa: campoPrograma,
  metrica: z.enum(METRICAS_DE_LISTA),
  ...camposDePeriodoMcp,
  pagina: campoDePagina,
  tamano_de_pagina: campoDeTamanoDePagina(TAMANO_PAGINA),
  cohorte: z.string().min(1).max(2_000).optional()
    .describe("Nombre o id de una o varias cohortes separadas por coma, o «todas». Sin pedirla tampoco filtra; la diferencia es que con «todas» el periodo `desde_el_inicio` es la historia completa del programa."),
  ...camposDeFiltrosDeLista,
  closer: z.string().min(1).max(300).optional()
    .describe("Nombre del closer, entre los responsables de esta métrica en el periodo, o el `codigo_del_responsable` de una fila de esta métrica (el desglose por responsable solo trae nombres)."),
}).strict();

/** El filtro de closer con el criterio con que la métrica se atribuye a un closer (557, H-MET-10). */
function conCriterioDeCloser(filtro: FiltroAplicado, metrica: (typeof METRICAS_DE_LISTA)[number]): FiltroAplicado {
  const criterio = criterioDeCloserDeLista(metrica);
  return criterio ? { ...filtro, criterio_de_closer: `Atribución: ${TEXTO_DE_CRITERIO_DE_CLOSER[criterio]}.` } : filtro;
}

/** El código opaco de closer que viaja en el enlace de la lista (`codigoDeCloser`); cualquier otro texto es un nombre. */
const CODIGO_DE_CLOSER = /^[a-f0-9]{64}$/;

/** Los filtros de origen de la lista y la dimensión de envíos de la que salen sus valores. */
const ORIGEN_EN_ENVIOS = { canal: "canal", source: "utm_source", medium: "utm_medium", campaign: "campana" } as const;

export const consultarMetricaMcp: Herramienta<typeof entradaMetrica, typeof salidaDeConsultaDeMetrica> = {
  nombre: "consultar_metrica",
  titulo: "Consultar una métrica",
  descripcion:
    "Úsala cuando necesites explicar una métrica del Hub, filtrarla o abrir sus filas. Devuelve su total, desgloses por responsable, etapa y antigüedad, y 50 filas por página (tamano_de_pagina cambia cuántas). " +
    "Programa y periodo son obligatorios; las fechas son días de Bogotá. La cohorte acepta nombre o id, una o varias separadas por coma (C3, C4); sin pedirla son todas. Admite los mismos filtros semánticos de las listas del Hub: origen " +
    "(fuente, medio, categoría, área, canal y campaña), escalera de conversión, jerarquía de pauta y cupo (las líneas de skus_vendidos o contratado que ocupan un cupo, las que cuenta el objetivo); cada filtro solo existe para las métricas donde tiene sentido. " +
    "El canal es el del envío que abrió el deal («__null__» es Sin UTM y «sin_envio_origen», sin envío) y lo aceptan deals creados, deals por dueño, citas, realizadas, ventas, líneas vendidas, vendido, caja, compromisos verbales y por cobrar hoy; deals creados acepta además la etapa de hoy del deal. " +
    "El filtro closer acepta el nombre del closer o el código de una fila (`codigo_del_responsable`), y falla en las métricas que no se atribuyen a un closer (registros, leads, deals creados, agendas creadas y los embudos de deals). Deals por dueño trae los mismos deals que deals creados repartidos por su dueño de hoy, y sí acepta closer; los sin dueño son el responsable vacío, y se piden con su `codigo_del_responsable`. Un canal, fuente, medio o campaña que no existe falla con sus opciones. " +
    "Los montos siempre incluyen moneda, — significa que no se puede calcular y la respuesta indica si existe una página siguiente. No mezcla programas ni modifica datos.",
  entrada: entradaMetrica,
  salida: salidaDeConsultaDeMetrica,
  puede: (contexto) => veTableroDelPrograma(contexto.rol) || veEquipoComercial(contexto.rol),
  soloLectura: true,
  async ejecutar(contexto, entrada) {
    const programa = await programaVisible(contexto, entrada.programa);
    const { tieneOrigen, esListaDePauta, esListaDeOrigen } = tipoDeLista(entrada);
    const capacidad = capacidadParaMetrica({ metrica: entrada.metrica, tieneOrigen });
    // El programa ya se validó como visible: decir que no existe mandaba a la persona a revisar el programa, no la métrica.
    if (!capacidad(contexto.rol)) {
      const abiertas = listasQueAbre({ rol: contexto.rol, herramientas: new Set([consultarMetricaMcp.nombre]) });
      throw new ErrorDeApp([
        "Esa métrica del programa no está disponible para tu rol.",
        abiertas.length > 0 ? `Con tu rol abres: ${abiertas.join(", ")}.` : "Con tu rol no abres ninguna lista.",
        misCifrasMcp.puede(contexto) ? "Tus propias cifras del periodo están en mis_cifras." : null,
      ].filter(Boolean).join(" "), 403, "metrica_por_rol");
    }
    const quien = { esAdmin: esAdministrador(contexto.rol) };
    if (!combinacionDeFiltrosValida(entrada, quien)) throw new ErrorDeApp(porQueNoHayLista(entrada, quien), 404, "lista");
    // Sin atribución a un closer la lista saldría vacía y con «—»: parecería que ese closer no tiene nada.
    if (entrada.closer !== undefined && METRICAS_SIN_CLOSER.includes(entrada.metrica)) {
      throw new ErrorDeApp(`${entrada.metrica} no se atribuye a un closer; quita el filtro de closer. Con closer sí funcionan, por ejemplo: cierres, agendas, shows, caja y contratado.`, 422, "closer");
    }
    const busqueda = busquedaDePeriodoMcp(entrada);
    // Sin cohorte pedida son todas, y «Desde el inicio» arranca donde arranca en el Hub sin filtro (`elegirCohorteDelHub`):
    // el mismo periodo da la misma cifra en la pantalla, en `resumen_del_hub` y aquí (ADR 0155).
    const filtroDeCohorte: FiltroAplicado = entrada.cohorte
      ? await resolverCohorte(contexto.db, programa.id, programa.nombre, entrada.cohorte)
      : { campo: "cohorte", id: null, nombre: "Todas", origen: "por_defecto" };
    // Un SKU que no existe en el programa falla con sus opciones: filtrar a cero daría una cifra falsa (ADR 0119 punto 16).
    const [filtroDeNombreDeSku, filtroDeSku] = await Promise.all([
      entrada.nombre_del_sku ? resolverNombreDeSku(contexto.db, programa.id, programa.nombre, entrada.nombre_del_sku) : null,
      entrada.sku ? resolverSku(contexto.db, programa.id, programa.nombre, entrada.sku) : null,
    ]);
    // Un valor de origen que no existe en el programa falla con sus opciones, como el SKU; «__null__» (sin valor) pasa tal cual.
    // El canal de un registro es el de su envío; en las demás métricas es el del deal, que también puede no tener envío.
    const canalDelDeal = entrada.canal && entrada.metrica !== "registros"
      ? await resolverCanalDelHub(contexto.db, programa.id, programa.nombre, entrada.canal)
      : null;
    const origen = normalizarFiltrosDeOrigen({ ...entrada, canal: canalDelDeal?.id ?? entrada.canal });
    const resolverOrigen = async (filtro: keyof typeof ORIGEN_EN_ENVIOS) => {
      const valor = origen[filtro];
      if (filtro === "canal" && canalDelDeal) return { valor, aplicado: canalDelDeal };
      if (typeof valor !== "string") return { valor, aplicado: null };
      const [resuelto] = await resolverValoresDeHecho(contexto.db, "envio", programa.id, programa.nombre, ORIGEN_EN_ENVIOS[filtro], [valor], filtro);
      return { valor: resuelto.id ?? undefined, aplicado: resuelto };
    };
    const delOrigen = await Promise.all([resolverOrigen("source"), resolverOrigen("medium"), resolverOrigen("canal"), resolverOrigen("campaign")]);
    const [source, medium, canal, campaign] = delOrigen.map((resuelto) => resuelto.valor);
    const filtrosDeOrigen = delOrigen.flatMap((resuelto) => resuelto.aplicado ?? []);
    const closerEsCodigo = entrada.closer !== undefined && CODIGO_DE_CLOSER.test(entrada.closer);
    const alcanceDelRol = alcanceDeDealsDeRol(contexto.rol, contexto.session.user.id);
    const vista = await vistaDeLista({
      programId: programa.id,
      metrica: entrada.metrica,
      busqueda,
      hoy: hoyEnBogota(),
      codigoCloser: closerEsCodigo ? entrada.closer : undefined,
      nombreDeCloser: closerEsCodigo ? undefined : entrada.closer,
      nombreDelPrograma: programa.nombre,
      verOpcionesDeCloser: veTableroDelPrograma(contexto.rol),
      cohorteId: entrada.cohorte ? filtroDeCohorte.id ?? TODAS_LAS_COHORTES : undefined,
      moneda: entrada.moneda,
      nombreDeSku: filtroDeNombreDeSku?.id ?? undefined,
      skuId: filtroDeSku?.id ?? undefined,
      soloCupo: entrada.cupo === "ocupa",
      origenDeal: entrada.origen,
      tipoDeCita: entrada.tipo_de_cita,
      confirmacion: entrada.confirmacion,
      tipoDeCierre: entrada.tipo_de_cierre,
      etapa: entrada.etapa,
      antiguedad: entrada.antiguedad,
      tramo: entrada.tramo,
      source,
      medium,
      campaign,
      resultado: entrada.resultado,
      categoria: entrada.categoria,
      tipo: entrada.tipo,
      orden: entrada.orden,
      area: entrada.area,
      canal,
      escalon: entrada.escalon,
      grupo: entrada.grupo,
      calidad: entrada.calidad,
      pago: entrada.pago,
      nivel: entrada.nivel,
      idMeta: entrada.id,
      paso: entrada.paso,
      pagina: entrada.pagina,
      tamanoDePagina: entrada.tamano_de_pagina,
      alcanceDelRol,
    }, contexto.db);
    // `vistaDeLista` solo devuelve null con un código de closer que no existe en el programa.
    if (!vista) throw new ErrorDeApp("Ese código de closer no existe en el programa: usa el que devuelve el desglose por responsable de esta métrica, sin closer.", 422, "closer");
    const lista = proyectarListaSegunRol(vista.lista, { rol: contexto.rol, metrica: entrada.metrica, esListaDePauta, esListaDeOrigen });
    const desgloses = desglosesDelResumen(lista.grupos, nombreDeEtapa, sinCloserDe(entrada.metrica));
    const { haySiguiente } = cortarPagina(entrada.pagina, entrada.tamano_de_pagina, lista.subtotal.cantidad);
    const montosDeLaLista = lista.subtotal.caja.map((valor) => monto(valor.total, valor.moneda));
    const filas = lista.filas.map((fila) => {
      const enlace = fila.dealId
        ? enlaceDeDeal(programa.slug, fila.dealId)
        : fila.persona
          ? enlaceDeLead(programa.slug, fila.persona.leadId)
          : null;
      const valor = fila.monto === null || fila.moneda === null ? null : { valor: fila.monto, moneda: fila.moneda };
      const recaudado = fila.recaudado === undefined || fila.recaudado === null || fila.moneda === null
        ? null
        : { valor: fila.recaudado, moneda: fila.moneda };
      const porCobrar = fila.porCobrar === undefined || fila.porCobrar === null || fila.moneda === null
        ? null
        : { valor: fila.porCobrar, moneda: fila.moneda };
      return {
        fecha: fila.fecha === "" ? null : fila.fecha,
        cita_en: fila.citaEn?.toISOString() ?? null,
        resultado: fila.resultado ?? null,
        responsable: fila.closer,
        codigo_del_responsable: fila.claveCloser,
        etapa: fila.etapa,
        dias_sin_actividad: fila.antiguedad,
        rango_de_antiguedad: fila.bucket,
        valor,
        recaudado,
        por_cobrar: porCobrar,
        concepto: fila.concepto,
        nota: fila.nota,
        cantidad: fila.cantidad,
        persona: fila.persona ? { nombre: fila.persona.nombre, id: fila.persona.leadId } : null,
        ultima_actividad: fila.ultimaActividad ?? null,
        enlace,
      };
    });
    const texto = [
      `${TITULOS_DE_LISTA[entrada.metrica]}: ${lista.disponible ? num(lista.subtotal.cantidad) : "—"}`,
      ...(montosDeLaLista.length ? [`${nombreCorto(entrada.metrica === "caja" ? "entro_a_caja" : entrada.metrica === "por_cobrar_hoy" ? "por_cobrar_hoy" : "vendido")}: ${montosDeLaLista.join(", ")}`] : []),
      ...(lista.sinSaldoCalculable ? [`${num(lista.sinSaldoCalculable)} negocios sin saldo calculable, aparte del total.`] : []),
      METRICAS_FOTO_DE_HOY.includes(entrada.metrica)
        ? `Foto de hoy (${hoyEnBogota()}, Bogotá): el periodo no la mueve.`
        : `Periodo: ${vista.periodo.a.desde} a ${vista.periodo.a.hasta} (Bogotá)`,
      `Página ${num(entrada.pagina)}: ${num(lista.filas.length)} filas. ${fraseDeSiguientePagina(entrada.pagina, entrada.tamano_de_pagina, lista.subtotal.cantidad)}`,
    ].join("\n");
    const dinero = lista.dinero;
    const cifraUsd = (valor: number) => ({ valor, unidad: "dinero" as const, moneda: "USD" as const });
    // El total de dinero de una lista es lo que suman sus filas: abonos solo en la de caja, lo vendido en las de ventas.
    const entroACaja = (totales: Array<{ moneda: string; total: number }>) => entrada.metrica === "caja" ? totales : [];
    const linea = (item: { etiqueta: string; cantidad: number; caja: Array<{ moneda: string; total: number }> }) => ({
      nombre: item.etiqueta,
      cantidad: item.cantidad,
      entro_a_caja: entroACaja(item.caja),
      vendido: entrada.metrica === "contratado" ? cifraUsd(item.caja[0]?.total ?? 0) : null,
      por_cobrar_hoy: entrada.metrica === "por_cobrar_hoy" ? cifraUsd(item.caja[0]?.total ?? 0) : null,
    });
    return {
      texto,
      estructurado: {
        programa: { nombre: programa.nombre, slug: programa.slug },
        metrica: entrada.metrica,
        periodo: { desde: vista.periodo.a.desde, hasta: vista.periodo.a.hasta },
        filtros_aplicados: filtrosAplicadosDe(entrada, [
          {
            campo: "cohorte", id: filtroDeCohorte.id, nombre: filtroDeCohorte.nombre, origen: filtroDeCohorte.origen,
            ...(filtroDeCohorte.origen === "por_defecto" ? { como_quitarlo: "Pide cohorte con su nombre (por ejemplo C4, o C3, C4 para varias)." } : {}),
          },
          ...(filtroDeNombreDeSku ? [{ ...filtroDeNombreDeSku, campo: "nombre_del_sku", origen: "pedido" as const }] : []),
          ...(filtroDeSku ? [{ ...filtroDeSku, campo: "sku", origen: "pedido" as const }] : []),
          ...(vista.closerAplicado ? [conCriterioDeCloser(vista.closerAplicado, entrada.metrica)] : []),
          ...filtrosDeOrigen,
          // Solo No agendaron se acota al alcance del rol (decisión 1 del 561); se declara como en tablero_de_deals.
          ...(entrada.metrica === "no_agendaron" && alcanceDelRol.tipo === "dueno"
            ? [{ campo: "dueno", id: alcanceDelRol.userId, nombre: "Tus deals y los sin dueño", origen: "acotado_al_alcance" as const, como_quitarlo: "Tu rol solo ve sus propios deals: la lista trae los tuyos y los sin dueño." }]
            : []),
        ], { periodoAparte: true }),
        resumen: {
          disponible: lista.disponible,
          total: lista.subtotal.cantidad,
          entro_a_caja: entroACaja(lista.subtotal.caja),
          vendido: dinero ? cifraUsd(dinero.vendido) : null,
          recaudado: dinero ? cifraUsd(dinero.recaudado) : null,
          por_cobrar: dinero ? cifraUsd(dinero.porCobrar) : null,
          por_cobrar_hoy: entrada.metrica === "por_cobrar_hoy" ? cifraUsd(lista.subtotal.caja[0]?.total ?? 0) : null,
          sin_saldo_calculable: lista.sinSaldoCalculable ?? null,
          foto_de_hoy: METRICAS_FOTO_DE_HOY.includes(entrada.metrica) ? hoyEnBogota() : null,
          sobrepago: dinero ? cifraUsd(dinero.sobrepago) : null,
        },
        desgloses: {
          // Una métrica que no se atribuye a un closer tampoco se desglosa por él: el filtro de closer la rechaza.
          por_responsable: METRICAS_SIN_CLOSER.includes(entrada.metrica) ? [] : desgloses.porCloser.map(linea),
          por_etapa: desgloses.porEtapa.map(linea),
          por_antiguedad: desgloses.porAntiguedad.map(linea),
        },
        paginacion: { pagina: entrada.pagina, filas_en_esta_pagina: filas.length, hay_siguiente: haySiguiente },
        filas,
        // El canal viaja resuelto: el paso no vuelve a interpretar un nombre escrito a medias.
        siguientes_pasos: siguientesPasosDeMetrica(contexto, { ...entrada, canal: canalDelDeal?.id ?? entrada.canal }, {
          desde: vista.periodo.a.desde,
          hasta: vista.periodo.a.hasta,
          haySiguiente,
          enlace: enlaceDeSeccionHub(programa.slug, "comercial"),
        }),
        enlace: enlaceDeSeccionHub(programa.slug, "comercial"),
      },
    };
  },
};
