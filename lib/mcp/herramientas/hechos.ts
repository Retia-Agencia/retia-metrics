import { z } from "zod";
import { veEquipoComercial, veTableroDelPrograma } from "@/lib/auth/roles";
import { ErrorDeApp } from "@/lib/errors";
import { hoyEnBogota, num } from "@/lib/format";
import { parsearPeriodoUrl } from "@/lib/periodo";
import { esFecha } from "@/lib/rangos";
import { ROTULO_DE_UNIVERSO_DE_ENVIO } from "@/lib/queries/hechos/envio";
import { UNIVERSO_DE_ENVIO_CONSULTABLE } from "@/lib/queries/hechos/registro";
import { salidaDeConsultaDeHechos } from "@/lib/mcp/salidas/hechos";
import { DIMENSIONES_DE_VALOR_ABIERTO, DIMENSIONES_DEL_EQUIPO_COMERCIAL, dimensionesVisibles, HECHOS_CONSULTABLES, type HechoConsultable } from "@/lib/queries/hechos/registro";
import { TODAS_LAS_COHORTES } from "@/lib/queries/cohorte-del-hub";
import { DIMENSIONES_POR_ID, nombresDeUsuariosYCohortes, opcionesDeDimensionesPorId, resolverCohorte, resolverDuenos, resolverNombreDeSku, resolverSku, resolverValoresCerrados, resolverValoresDeHecho, type FiltroAplicado } from "@/lib/queries/resolver-filtros";
import { resolverContextoDeVista } from "@/lib/queries/vista-dashboard";
import { filtrosAplicadosDe } from "@/lib/mcp/salidas/filtros-aplicados";
import { campoDePagina, campoDeTamanoDePagina, cortarPagina, fraseDeSiguientePagina } from "./paginacion";
import { busquedaDePeriodoMcp, camposDePeriodoMcp, presetDePeriodoMcp } from "./periodo";
import { campoPrograma, programaVisible } from "./programa";
import type { Herramienta } from "./tipos";
import { CAMPO_MULTIPLE_DE_FILTRO_DE_SKU, FILTROS_DE_SKU, type FiltrosDeSkuMultiples } from "@/lib/queries/filtros-de-sku";

const hechos = Object.keys(HECHOS_CONSULTABLES) as [HechoConsultable, ...HechoConsultable[]];
const dimensiones = [...new Set(Object.values(HECHOS_CONSULTABLES).flatMap((hecho) => hecho.dimensiones))] as [string, ...string[]];
// Su valor es un día de calendario (`mes` es el día 1 y `semana` el lunes): una fecha inexistente llegaba al SQL.
const DIMENSIONES_DE_FECHA = ["dia", "semana", "mes"] as const;
const valorDeFiltro = z.union([z.string().max(200), z.null()]);

const entrada = z.object({
  programa: campoPrograma,
  hecho: z.enum(hechos),
  ...camposDePeriodoMcp,
  agrupar_por: z.array(z.enum(dimensiones)).max(3).optional(),
  filtros: z.partialRecord(z.enum(dimensiones), z.array(valorDeFiltro).max(50)).optional(),
  orden: z.object({ campo: z.string().min(1).max(100), sentido: z.enum(["asc", "desc"]) }).strict().optional(),
  campos: z.array(z.string().min(1).max(100)).max(50).optional(),
  pagina: campoDePagina,
  tamano_de_pagina: campoDeTamanoDePagina(50),
}).strict().superRefine((valor, contexto) => {
  const validas = new Set(HECHOS_CONSULTABLES[valor.hecho].dimensiones);
  // Aquí no se sabe el rol: solo se ofrecen las que ve cualquiera.
  const noExiste = (dimension: string) => `${dimension} no existe para ${valor.hecho}. Opciones: ${dimensionesVisibles(HECHOS_CONSULTABLES[valor.hecho].dimensiones, false).join(", ")}.`;
  for (const dimension of valor.agrupar_por ?? []) if (!validas.has(dimension as never)) contexto.addIssue({ code: "custom", path: ["agrupar_por"], message: noExiste(dimension) });
  for (const dimension of Object.keys(valor.filtros ?? {})) if (!validas.has(dimension as never)) contexto.addIssue({ code: "custom", path: ["filtros", dimension], message: noExiste(dimension) });
  for (const dimension of DIMENSIONES_DE_FECHA) {
    const mala = valor.filtros?.[dimension]?.find((dia) => dia !== null && !esFecha(dia));
    if (mala !== undefined) contexto.addIssue({ code: "custom", path: ["filtros", dimension], message: `«${mala}» no es una fecha que exista. Usa AAAA-MM-DD de Bogotá.` });
  }
});

const nombresCanonicos: Record<string, string> = {
  envioId: "id_del_envio",
  callId: "id_de_la_llamada",
  dealId: "id_del_deal",
  abonoId: "id_del_abono",
  lineaId: "id_de_la_linea",
  horaMinuto: "hora_minuto",
};

function canonizarFila(fila: Record<string, unknown>): Record<string, string | number | null> {
  return Object.fromEntries(Object.entries(fila).flatMap(([clave, valor]) => {
    if (clave === "gastoId") return [];
    if (valor === null || typeof valor === "string" || typeof valor === "number") return [[nombresCanonicos[clave] ?? clave, valor]];
    return [];
  }));
}

async function resolverFiltros(
  contexto: Parameters<typeof consultarHechosMcp.ejecutar>[0],
  programa: { id: string; nombre: string },
  hecho: HechoConsultable,
  pedidos: Partial<Record<string, (string | null)[]>> | undefined,
) {
  const filtros: Record<string, readonly (string | null)[]> = {};
  const filtrosDeSku: FiltrosDeSkuMultiples = {};
  const aplicados: FiltroAplicado[] = [];
  let cohortePedida: string | undefined;
  for (const [dimension, valores] of Object.entries(pedidos ?? {})) {
    if (!valores) continue;
    if ((FILTROS_DE_SKU as readonly string[]).includes(dimension)) {
      const nombre = dimension as (typeof FILTROS_DE_SKU)[number];
      // Un SKU que no existe en el programa falla con sus opciones: filtrar a cero daría una cifra falsa (ADR 0119 punto 16).
      const resolver = nombre === "sku" ? resolverSku : resolverNombreDeSku;
      const resueltos = await Promise.all(valores.filter((valor): valor is string => valor !== null)
        .map((valor) => resolver(contexto.db, programa.id, programa.nombre, valor)));
      filtrosDeSku[CAMPO_MULTIPLE_DE_FILTRO_DE_SKU[nombre]] = resueltos.map((filtro) => filtro.id!);
      aplicados.push(...resueltos.map((filtro) => ({ ...filtro, campo: nombre })));
    } else if (dimension === "dueno" || dimension === "registrado_por") {
      // `registrado_por` es una columna uuid: un nombre sin resolver rompía la consulta con un error interno.
      const resueltos = await resolverDuenos(contexto.db, programa.id, programa.nombre, valores.filter((v): v is string => v !== null), dimension);
      filtros[dimension] = [...resueltos.map((filtro) => filtro.id), ...(valores.includes(null) ? [null] : [])];
      aplicados.push(...resueltos);
      if (valores.includes(null)) aplicados.push({ campo: dimension, id: null, nombre: dimension === "dueno" ? "Sin dueño" : "Sin registrador", origen: "pedido" });
    } else if (dimension === "cohorte") {
      const resueltos = await Promise.all(valores.filter((v): v is string => v !== null).map((valor) => resolverCohorte(contexto.db, programa.id, programa.nombre, valor)));
      const todas = resueltos.some((filtro) => filtro.id === null);
      if (todas && valores.length > 1) throw new ErrorDeApp("todas no se combina con otras cohortes", 422, "cohorte_todas");
      if (!todas) filtros.cohorte = [...resueltos.flatMap((filtro) => filtro.id!.split(",")), ...(valores.includes(null) ? [null] : [])];
      // «Sin cohorte» no tiene fechas propias: mira toda la vida del programa, también si va junto con una cohorte.
      cohortePedida = todas || valores.includes(null) ? TODAS_LAS_COHORTES : resueltos.map((filtro) => filtro.id).join(",") || undefined;
      aplicados.push(...resueltos);
      if (valores.includes(null)) aplicados.push({ campo: "cohorte", id: null, nombre: "Sin cohorte", origen: "pedido" });
    } else if ((DIMENSIONES_DE_VALOR_ABIERTO as readonly string[]).includes(dimension)) {
      // Un canal, campaña o fuente que no existe falla con sus opciones: filtrar a cero daría una cifra falsa (ADR 0119 punto 16).
      const textos = valores.filter((v): v is string => v !== null);
      const resueltos = textos.length > 0 ? await resolverValoresDeHecho(contexto.db, hecho, programa.id, programa.nombre, dimension, textos) : [];
      filtros[dimension] = [...resueltos.map((filtro) => filtro.id), ...(valores.includes(null) ? [null] : [])];
      aplicados.push(...resueltos, ...valores.filter((valor) => valor === null).map(() => ({ campo: dimension, id: null, nombre: "Sin valor", origen: "pedido" as const })));
    } else {
      // Enum cerrado (etapa, área, moneda…): se valida contra la lista del código, así una válida sin filas responde 0.
      const resueltos = resolverValoresCerrados(hecho, dimension, valores.filter((v): v is string => v !== null));
      filtros[dimension] = [...resueltos.map((filtro) => filtro.id), ...(valores.includes(null) ? [null] : [])];
      aplicados.push(...resueltos, ...valores.filter((valor) => valor === null).map(() => ({ campo: dimension, id: null, nombre: "Sin valor", origen: "pedido" as const })));
    }
  }
  return { filtros, filtrosDeSku, aplicados, cohortePedida };
}

export const consultarHechosMcp: Herramienta<typeof entrada, typeof salidaDeConsultaDeHechos> = {
  nombre: "consultar_hechos",
  titulo: "Consultar hechos",
  descripcion:
    "Úsala cuando necesites listar o agrupar los hechos base del CRM: envíos, agendas, citas, ventas, líneas vendidas (cupos y Vendido en USD), abonos o gasto de pauta. Pagina en la base y conserva la moneda nativa; el gasto convertido a USD pertenece a ROAS de pauta. Los filtros de dueño y cohorte aceptan nombre o identificador; un valor de filtro que no existe en el programa (canal, campaña, SKU…) falla con sus opciones.",
  entrada,
  salida: salidaDeConsultaDeHechos,
  puede: (contexto) => veTableroDelPrograma(contexto.rol),
  soloLectura: true,
  async ejecutar(contexto, pedido) {
    const programa = await programaVisible(contexto, pedido.programa);
    const definicion = HECHOS_CONSULTABLES[pedido.hecho];
    const dimensionesPedidas = new Set([...(pedido.agrupar_por ?? []), ...Object.keys(pedido.filtros ?? {}), pedido.orden?.campo, ...(pedido.campos ?? [])].filter(Boolean));
    const veEquipo = veEquipoComercial(contexto.rol);
    if (DIMENSIONES_DEL_EQUIPO_COMERCIAL.some((dimension) => dimensionesPedidas.has(dimension)) && !veEquipo) {
      throw new ErrorDeApp(`Tu rol no ve el trabajo por closer. Con ${pedido.hecho} puedes agrupar y filtrar por: ${dimensionesVisibles(definicion.dimensiones, veEquipo).join(", ")}.`, 403, "dimension_de_equipo");
    }
    const { filtros, filtrosDeSku, aplicados, cohortePedida } = await resolverFiltros(contexto, programa, pedido.hecho, pedido.filtros);
    const periodoPedido = await resolverContextoDeVista({
      programId: programa.id,
      hoy: hoyEnBogota(),
      periodo: parsearPeriodoUrl(busquedaDePeriodoMcp(pedido)),
      preset: presetDePeriodoMcp(pedido),
      filtroDeCohorte: { parametro: cohortePedida },
    }, contexto.db);
    const rango = periodoPedido.periodo.a;
    const agrupado = (pedido.agrupar_por?.length ?? 0) > 0;
    const ordenables = new Set<string>([...(agrupado ? definicion.dimensiones : definicion.camposDeLista), ...definicion.medidas]);
    if (pedido.orden && !ordenables.has(pedido.orden.campo)) throw new ErrorDeApp(`No puedes ordenar por "${pedido.orden.campo}". Opciones: ${dimensionesVisibles([...ordenables], veEquipo).join(", ")}`, 422, "orden");
    // Agrupado, una dimensión solo existe si se agrupa por ella: ordenar por otra rompía la consulta (528). La moneda del
    // dinero se agrupa siempre (abono y gasto la agregan solos).
    if (agrupado && pedido.orden && pedido.orden.campo !== "moneda" && (definicion.dimensiones as readonly string[]).includes(pedido.orden.campo)
      && !(pedido.agrupar_por as readonly string[]).includes(pedido.orden.campo)) {
      throw new ErrorDeApp(`Para ordenar por ${pedido.orden.campo}, agrupa por ${pedido.orden.campo}.`, 422, "orden_sin_agrupar");
    }
    const validos = new Set<string>(agrupado ? [...definicion.dimensiones, ...definicion.medidas] : definicion.camposDeLista);
    for (const campo of pedido.campos ?? []) if (!validos.has(campo)) throw new ErrorDeApp(`No existe el campo "${campo}". Opciones: ${dimensionesVisibles([...validos], veEquipo).join(", ")}`, 422, "campos");
    const opciones = { programId: programa.id, rango, filtros, filtrosDeSku, orden: pedido.orden, pagina: { numero: pedido.pagina, tamano: pedido.tamano_de_pagina } };
    const modulo = definicion.modulo;
    let filasCrudas: Record<string, unknown>[];
    let total: number;
    if (agrupado) {
      // Por SKU también es UNA consulta agrupada con su página y su total en SQL (528): antes se leía un SKU por consulta y
      // la página se cortaba en memoria.
      const agrupadas = { ...opciones, agruparPor: pedido.agrupar_por! };
      [filasCrudas, total] = await Promise.all([modulo.agrupar(contexto.db, agrupadas), modulo.contarGrupos(contexto.db, agrupadas)]);
    } else {
      const resultado = await modulo.listar(contexto.db, opciones);
      filasCrudas = resultado.filas;
      total = resultado.total;
    }
    const canonicas = filasCrudas.map(canonizarFila);
    const userIds = canonicas.flatMap((fila) => [fila.dueno, fila.registrado_por]).filter((id): id is string => typeof id === "string");
    const cohorteIds = canonicas.map((fila) => fila.cohorte).filter((id): id is string => typeof id === "string");
    const porIdPresentes = DIMENSIONES_POR_ID.filter((dimension) => canonicas.some((fila) => typeof fila[dimension] === "string"));
    const [nombres, opcionesPorId] = await Promise.all([
      nombresDeUsuariosYCohortes(contexto.db, userIds, cohorteIds),
      opcionesDeDimensionesPorId(contexto.db, programa.id, porIdPresentes),
    ]);
    const nombresPorId = porIdPresentes.map((dimension) => [dimension, new Map((opcionesPorId[dimension] ?? []).map((o) => [o.id, o.nombre]))] as const);
    const enriquecidas = canonicas.map((fila) => ({
      ...fila,
      ...Object.fromEntries(nombresPorId.flatMap(([dimension, nombrePorId]) => {
        const id = fila[dimension];
        return typeof id === "string" ? [[`${dimension}_nombre`, nombrePorId.get(id) ?? "Sin nombre"]] : [];
      })),
      // Un canal vacío es un envío sin utm_source («Sin UTM»), distinto de un deal sin envío (`sin_envio_origen`).
      ...(fila.canal === null ? { canal_nombre: "Sin UTM: el envío no trae fuente" } : {}),
      ...(typeof fila.dueno === "string" ? { dueno_nombre: nombres.usuarios.get(fila.dueno) ?? "Sin nombre" } : {}),
      ...(typeof fila.registrado_por === "string" ? { registrado_por_nombre: nombres.usuarios.get(fila.registrado_por) ?? "Sin nombre" } : {}),
      ...(typeof fila.cohorte === "string" ? { cohorte_nombre: nombres.cohortes.get(fila.cohorte) ?? "Sin código" } : {}),
    }));
    const predeterminados = agrupado
      ? [...pedido.agrupar_por!, ...(["abono", "gasto"].includes(pedido.hecho) ? ["moneda"] : []), ...definicion.medidas]
      : definicion.camposDeLista.filter((campo) => campo.startsWith("id_") || ["dia", "semana", "mes", "area"].includes(campo));
    const campos = pedido.campos ?? predeterminados;
    const esDelEquipoComercial = (clave: string) => DIMENSIONES_DEL_EQUIPO_COMERCIAL.some(
      (dimension) => clave === dimension || clave === `${dimension}_nombre`,
    );
    const filas = enriquecidas.map((fila) => Object.fromEntries(Object.entries(fila).filter(([clave]) =>
      (veEquipo || !esDelEquipoComercial(clave))
      && (campos.includes(clave) || campos.some((campo) => clave === `${campo}_nombre`)),
    )));
    const { haySiguiente: hayOtra } = cortarPagina(pedido.pagina, pedido.tamano_de_pagina, total);
    const estructurado = { programa: { nombre: programa.nombre, slug: programa.slug }, hecho: pedido.hecho, universo: pedido.hecho === "envio" ? ROTULO_DE_UNIVERSO_DE_ENVIO[UNIVERSO_DE_ENVIO_CONSULTABLE] : null, periodo: rango, filtros_aplicados: filtrosAplicadosDe(pedido, aplicados, { periodoAparte: true }), agrupado, filas, total, pagina: pedido.pagina, tamano_de_pagina: pedido.tamano_de_pagina, hay_otra_pagina: hayOtra };
    return { texto: `${num(filas.length)} ${agrupado ? "grupos" : "filas"} de ${num(total)}. ${fraseDeSiguientePagina(pedido.pagina, pedido.tamano_de_pagina, total)}${pedido.hecho === "envio" ? ` Envíos: ${ROTULO_DE_UNIVERSO_DE_ENVIO[UNIVERSO_DE_ENVIO_CONSULTABLE]}; agrupa por tipo para separarlos.` : ""}`, estructurado };
  },
};
