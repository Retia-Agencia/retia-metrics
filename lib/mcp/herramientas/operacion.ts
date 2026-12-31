import { z } from "zod";
import { abreArchivosDelLead, abreFichaDeLead, veCedula, veEquipoComercial, veTableroDelPrograma, veTodosLosDuenos } from "@/lib/auth/roles";
import { alcanceDeDealsDeRol } from "@/lib/auth/alcance-deals";
import { DEAL_AUSENTE } from "@/lib/deals/alcance";
import { ErrorDeApp } from "@/lib/errors";
import { fechaDeInstanteEnBogota, hoyEnBogota, monto, num } from "@/lib/format";
import { idOpacoSchema } from "@/lib/identificadores";
import { enlaceDeArchivo, enlaceDeDeal, enlaceDeLead, enlaceDeTab } from "@/lib/mcp/enlaces";
import { conAlias } from "@/lib/mcp/vocabulario";
import { filtroDeFechaAplicado, filtrosAplicadosDe } from "@/lib/mcp/salidas/filtros-aplicados";
import { aDealsDeOtroCloser, aSalidaDeBandeja, aSalidaDeBuscarLeads, paginarSalidaDeBandeja, SECCIONES_DE_BANDEJA, FILAS_DE_VISTA_GENERAL_DE_BANDEJA, aSalidaDeFichaDeDeal, aSalidaDeFichaDeLead, aSalidaDeTablero, salidaDeBandeja, salidaDeBuscar, salidaDeBuscarLeads, salidaDeFichaDeDeal, salidaDeFichaDeLead, salidaDeTablero } from "@/lib/mcp/salidas/operacion";
import { camposDeFiltrosDeLeads, filtrosDeLeads } from "@/lib/queries/filtros-de-leads";
import { alertasDelDeal } from "@/lib/queries/ficha-deal";
import { anexosDelLead } from "@/lib/queries/anexos-del-lead";
import { camposDeFiltrosKanban, opcionesDeTablero, paginaDelTablero, parsearFiltros, vistaDelTablero } from "@/lib/queries/kanban";
import { cohorteActiva } from "@/lib/queries/cohortes";
import { inicioDeDesdeElInicio } from "@/lib/queries/cohorte-del-hub";
import { buscarEnPrograma } from "@/lib/queries/busqueda-global";
import { consultarHechosMcp } from "./hechos";
import { dimensionesVisibles, HECHOS_CONSULTABLES } from "@/lib/queries/hechos/registro";
import { DIMENSIONES_POR_ID, duenosPosiblesDelPrograma, nombresDeUsuariosYCohortes, opcionesDeDimensionesPorId, resolverCatalogo, resolverCohorte, resolverDueno, type FiltroAplicado } from "@/lib/queries/resolver-filtros";
import { nombreDeEtapa } from "@/lib/queries/vista-metrica";
import { COLUMNAS_DE_VISTA, ETAPAS, type EtapaDeal } from "@/lib/deals/etapas";
import { MOTIVOS_DE_ATENCION } from "@/lib/queries/inbox";
import { leadsDelPrograma } from "@/lib/queries/leads";
import { TAMANO_PAGINA } from "@/lib/queries/metricas-con-filas";
import { opcionesDeFiltrosDeSku } from "@/lib/queries/filtros-de-sku";
import { bandejaParaActor, fichaDeDealVisible, fichaDeLeadParaActor, sinComprobanteSiNoLoAbre } from "@/lib/queries/operacion";
import { lineasVisiblesDelDeal } from "@/lib/queries/lineas-de-deal";
import { devolucionesDeLaFicha } from "@/lib/deals/ficha/devoluciones-de-ficha";
import { campoPrograma, programaOperativoMcp, programaOperativoOVisible, programasOperativosMcp } from "./programa";
import { camposDeFiltroDeFechaMcp } from "./periodo";
import { campoDePagina, campoDeTamanoDePagina, cortarPagina, fraseDeSiguientePagina } from "./paginacion";
import { abreOperacionMcp, leeOperacionMcp, type Herramienta } from "./tipos";

const programa = campoPrograma;
const pagina = campoDePagina;

const CAMPOS_DE_BUSQUEDA = ["id_de_la_persona", "nombre", "email", "telefono", "enlace", "deals", "deals_de_otros", "llamadas", "id_del_deal", "etapa", "dueno", "cohorte", "ultima_actividad", "ultimo_cambio_de_dueno", "pendiente"] as const;
const entradaBusqueda = z.object({
  texto: z.string().min(2).max(200),
  programa: programa.optional(),
  tipos: z.array(z.enum(["persona", "deal", "llamada"])).max(3).default(["persona", "deal", "llamada"]),
  pagina,
  tamano_de_pagina: campoDeTamanoDePagina(20),
  detalle: z.enum(["compacta", "completa"]).default("compacta"),
  campos: z.array(z.string().min(1).max(100)).max(CAMPOS_DE_BUSQUEDA.length).optional(),
}).strict();

export const buscarMcp: Herramienta<typeof entradaBusqueda, typeof salidaDeBuscar> = {
  nombre: "buscar",
  titulo: "Buscar en el CRM",
  descripcion: "Úsala cuando necesites saber de quién es una persona, encontrar sus deals y llamadas o verificar un traspaso, incluso sin conocer el programa. Devuelve una sección independiente por programa y nunca suma programas.",
  entrada: entradaBusqueda,
  salida: salidaDeBuscar,
  puede: (contexto) => leeOperacionMcp(contexto),
  soloLectura: true,
  async ejecutar(contexto, entrada) {
    const invalidos = entrada.campos?.filter((campo) => !(CAMPOS_DE_BUSQUEDA as readonly string[]).includes(campo)) ?? [];
    if (invalidos.length > 0) throw new ErrorDeApp(`Campos desconocidos: ${invalidos.join(", ")}. Válidos: ${CAMPOS_DE_BUSQUEDA.join(", ")}`, 422, "campos");
    const visibles = entrada.programa
      ? [await programaOperativoMcp(contexto, entrada.programa)]
      : await programasOperativosMcp(contexto);
    const alcance = alcanceDeDealsDeRol(contexto.rol, contexto.session.user.id);
    const resultados = await Promise.all(visibles.map(async (visible) => {
      const resultado = await buscarEnPrograma(contexto.db, visible.id, entrada.texto, alcance, {
        limite: entrada.tamano_de_pagina,
        offset: (entrada.pagina - 1) * entrada.tamano_de_pagina,
      });
      const filas = resultado.filas.map((persona) => ({
        id_de_la_persona: persona.id,
        nombre: persona.nombre,
        email: persona.email,
        ...(entrada.detalle === "completa" ? { telefono: persona.telefono } : {}),
        enlace: enlaceDeLead(visible.slug, persona.id),
        ...(entrada.tipos.includes("deal") ? { deals: persona.deals.map((deal) => ({
          id_del_deal: deal.id,
          etapa: { clave: deal.etapa, nombre: nombreDeEtapa(deal.etapa) },
          dueno: deal.dueno,
          cohorte: deal.cohorte,
          ultima_actividad: deal.ultima_actividad.toISOString(),
          ultimo_cambio_de_dueno: deal.ultimo_cambio_de_dueno ? { ...deal.ultimo_cambio_de_dueno, cuando: deal.ultimo_cambio_de_dueno.cuando.toISOString() } : null,
          enlace: enlaceDeDeal(visible.slug, deal.id),
          ...(entrada.detalle === "completa" ? { pendiente: deal.pendiente } : {}),
          ...(entrada.tipos.includes("llamada") ? { llamadas: deal.llamadas.map((llamada) => ({ ...llamada, fecha_de_agenda: llamada.fecha_de_agenda?.toISOString() ?? null })) } : {}),
        })) } : {}),
        ...(entrada.tipos.includes("deal") && persona.dealsDeOtros.length > 0 ? { deals_de_otros: aDealsDeOtroCloser(persona.dealsDeOtros) } : {}),
      }));
      return { programa: { nombre: visible.nombre, slug: visible.slug }, total: resultado.total, filas, hay_otra_pagina: entrada.pagina * entrada.tamano_de_pagina < resultado.total };
    }));
    const texto = resultados.map((seccion) => {
      const detalles = seccion.filas.flatMap((persona) => (persona.deals ?? []).map((deal) => {
        const cambio = deal.ultimo_cambio_de_dueno;
        const antes = cambio?.de ? ` · antes ${cambio.de}${cambio.cuando ? ` (cambió el ${fechaDeInstanteEnBogota(cambio.cuando)}${cambio.por ? ` por ${cambio.por}` : ""})` : ""}` : "";
        return `${persona.nombre ?? persona.email} · deal en ${deal.etapa.nombre} · dueño ${deal.dueno?.nombre ?? "sin dueño"}${antes}`;
      }).concat((persona.deals_de_otros ?? []).map((deal) => `${persona.nombre ?? persona.email} · deal de otro closer en ${deal.etapa.nombre} · dueño ${deal.dueno ?? "sin nombre"}`)));
      return `${seccion.programa.nombre}: ${num(seccion.total)} personas.${detalles.length ? ` ${detalles.join("; ")}` : ""}`;
    }).join("\n");
    const proyectados = entrada.campos ? resultados.map((seccion) => ({ ...seccion, filas: seccion.filas.map((persona) => {
      const permitidos = new Set(entrada.campos);
      const camposDeDeal = new Set(["id_del_deal", "etapa", "dueno", "cohorte", "ultima_actividad", "ultimo_cambio_de_dueno", "pendiente", "enlace", "llamadas"]);
      const salida = Object.fromEntries(Object.entries(persona).filter(([campo]) => campo !== "deals" && permitidos.has(campo))) as Record<string, unknown>;
      if (persona.deals && (permitidos.has("deals") || [...permitidos].some((campo) => camposDeDeal.has(campo)))) {
        salida.deals = persona.deals.map((deal) => Object.fromEntries(Object.entries(deal).filter(([campo]) => permitidos.has("deals") || permitidos.has(campo))));
        // El deal de otro closer sale con los deals: si no, pedir campos lo escondería y la persona parecería libre.
        if (persona.deals_de_otros) salida.deals_de_otros = persona.deals_de_otros;
      }
      return salida;
    }) })) : resultados;
    return { texto, estructurado: { programas: proyectados } };
  },
};

const entradaBuscar = z.object({ programa, ...camposDeFiltrosDeLeads, ...camposDeFiltroDeFechaMcp, pagina, tamano_de_pagina: campoDeTamanoDePagina(TAMANO_PAGINA) }).strict();

export const buscarLeadsMcp: Herramienta<typeof entradaBuscar, typeof salidaDeBuscarLeads> = {
  nombre: "buscar_leads",
  titulo: "Buscar personas",
  descripcion:
    "Úsala cuando necesites encontrar a una persona dentro de un programa por nombre, correo, teléfono o cédula (si tu rol la ve), o listar la base del programa como la pantalla Leads. Aplica los mismos filtros de Leads: deal, calidad, abandono, duplicado, fecha y orden. " +
    "Sin texto lista la base con los demás filtros (por ejemplo, los leads de esta semana sin deal). El texto, cuando viene, requiere al menos dos caracteres y no se guarda en la bitácora. Devuelve 50 filas por página (tamano_de_pagina cambia cuántas) y dice si hay otra página; cada fila incluye el enlace a la ficha.",
  entrada: entradaBuscar,
  salida: salidaDeBuscarLeads,
  // La puerta de la pantalla Leads: quien abre la ficha de la persona, abre la lista.
  puede: (contexto) => abreFichaDeLead({ rol: contexto.rol, operaComoCloser: contexto.session.user.operaComoCloser }),
  soloLectura: true,
  async ejecutar(contexto, entrada) {
    const visible = await programaOperativoOVisible(contexto, entrada.programa);
    const hoy = hoyEnBogota();
    const { filtro, filtroDeFecha } = filtrosDeLeads(entrada, entrada.pagina - 1, hoy, await inicioDeDesdeElInicio(contexto.db, visible.id, entrada, hoy));
    const resultado = await leadsDelPrograma(contexto.db, visible.id, { ...filtro, porPagina: entrada.tamano_de_pagina, sinCedula: !veCedula(contexto.rol) });
    const { haySiguiente } = cortarPagina(entrada.pagina, entrada.tamano_de_pagina, resultado.total);
    const estructurado = aSalidaDeBuscarLeads(resultado, { nombre: visible.nombre, slug: visible.slug }, entrada.pagina, haySiguiente, (id) => enlaceDeLead(visible.slug, id), filtrosAplicadosDe(entrada, filtroDeFechaAplicado(filtroDeFecha, entrada.fecha)));
    return {
      texto: [
        `${num(resultado.total)} leads encontrados.`,
        // El aviso que la pantalla muestra cuando el periodo pedido no aplica a una lista y cae a otro.
        ...(filtroDeFecha?.periodo.aviso ? [`Aviso: ${filtroDeFecha.periodo.aviso}`] : []),
        `Página ${num(entrada.pagina)}: ${num(resultado.filas.length)} filas. ${fraseDeSiguientePagina(entrada.pagina, entrada.tamano_de_pagina, resultado.total)}`,
        ...estructurado.filas.map((fila) => `- ${fila.nombre ?? fila.email} · ${fila.email} · ${fila.enlace_de_la_persona}`),
      ].join("\n"),
      estructurado,
    };
  },
};

const entradaFichaDeLead = conAlias(
  z.object({ programa, id_de_la_persona: idOpacoSchema.optional(), detalle: z.enum(["compacta", "completa"]).default("compacta") }).strict(),
  { id: "id_de_la_persona" },
).refine((entrada) => entrada.id_de_la_persona !== undefined, { message: "Falta id_de_la_persona." });

const entradaFichaDeDeal = conAlias(
  z.object({ programa, id_del_deal: idOpacoSchema.optional() }).strict(),
  { id: "id_del_deal" },
).refine((entrada) => entrada.id_del_deal !== undefined, { message: "Falta id_del_deal." });

export const fichaDeLeadMcp: Herramienta<typeof entradaFichaDeLead, typeof salidaDeFichaDeLead> = {
  nombre: "ficha_de_lead",
  titulo: "Ficha de una persona",
  descripcion:
    "Úsala cuando ya tengas el identificador opaco de una persona y necesites su detalle. Devuelve contactos, envíos, deals y los archivos y notas que el equipo guardó en la persona (el RUT, por ejemplo; si tu rol los abre) con la misma proyección de la pantalla; Customer Success recibe solo el detalle básico. La persona incluye enlace al CRM, y cada deal el suyo si quien consulta puede abrirlo. No modifica la ficha.",
  entrada: entradaFichaDeLead,
  salida: salidaDeFichaDeLead,
  puede: (contexto) => abreFichaDeLead({ rol: contexto.rol, operaComoCloser: contexto.session.user.operaComoCloser }),
  soloLectura: true,
  async ejecutar(contexto, entrada) {
    const visible = await programaOperativoOVisible(contexto, entrada.programa);
    const resultado = await fichaDeLeadParaActor(contexto.db, visible.id, entrada.id_de_la_persona!, {
      userId: contexto.session.user.id,
      rol: contexto.rol,
      operaComoCloser: contexto.session.user.operaComoCloser,
    });
    if (!resultado) throw new ErrorDeApp("No existe ese lead", 404, "lead");
    const anexos = abreArchivosDelLead(contexto.rol) ? await anexosDelLead(contexto.db, resultado.ficha.id) : undefined;
    const estructurado = aSalidaDeFichaDeLead({ ...resultado, anexos }, { nombre: visible.nombre, slug: visible.slug }, { persona: (id) => enlaceDeLead(visible.slug, id), archivo: (id) => enlaceDeArchivo(visible.slug, id), deal: (id) => resultado.dealsQueAbre.has(id) ? enlaceDeDeal(visible.slug, id) : null }, entrada.detalle);
    return {
      texto: `${resultado.ficha.nombre ?? resultado.ficha.email} · ${resultado.ficha.email}\n${num(resultado.ficha.envios.length)} envíos · ${num(resultado.ficha.deals.length)} deals${resultado.dealsDeOtros.length > 0 ? ` y ${num(resultado.dealsDeOtros.length)} de otro closer` : ""}\n${estructurado.ficha.enlace}`,
      estructurado,
    };
  },
};

export const fichaDeDealMcp: Herramienta<typeof entradaFichaDeDeal, typeof salidaDeFichaDeDeal> = {
  nombre: "ficha_de_deal",
  titulo: "Ficha de un deal",
  descripcion:
    "Úsala cuando ya tengas el identificador opaco de un deal y necesites su historia operativa. Devuelve etapa, dueño, llamadas, abonos, devoluciones (plata que entró y salió, con su devolucion_id; el abonado ya las descuenta), actividades, alertas y la bitácora: qué pasó en el deal, quién lo hizo y si se puede deshacer, con el evento_id que pide deshacer_evento; un closer solo puede abrir los mismos deals que en la pantalla. El dinero conserva su moneda y — significa que no se puede calcular. No modifica el deal.",
  entrada: entradaFichaDeDeal,
  salida: salidaDeFichaDeDeal,
  puede: (contexto) => leeOperacionMcp(contexto),
  soloLectura: true,
  async ejecutar(contexto, entrada) {
    const visible = await programaOperativoMcp(contexto, entrada.programa);
    const resultado = await fichaDeDealVisible(contexto.db, visible.id, entrada.id_del_deal!, contexto.session, contexto.rol);
    if (!resultado) throw new ErrorDeApp(DEAL_AUSENTE, 404, "deal");
    const [alertas, lineas, devoluciones] = await Promise.all([
      alertasDelDeal(contexto.db, visible.id, resultado.ficha.dealId),
      lineasVisiblesDelDeal(contexto.db, resultado.ficha.dealId),
      devolucionesDeLaFicha(contexto.db, resultado.ficha.dealId),
    ]);
    const estructurado = aSalidaDeFichaDeDeal(resultado.ficha, alertas, { nombre: visible.nombre, slug: visible.slug }, { deal: (id) => enlaceDeDeal(visible.slug, id), persona: (id) => enlaceDeLead(visible.slug, id) }, lineas, sinComprobanteSiNoLoAbre(devoluciones, contexto.rol));
    const vendido = resultado.ficha.valorVendidoUsd === null ? "—" : monto(resultado.ficha.valorVendidoUsd, "USD");
    return {
      texto: `${resultado.ficha.lead.nombre ?? resultado.ficha.lead.email} · ${resultado.ficha.etapa}\nVendido: ${vendido}\nAlertas: ${num((alertas?.urgentes.length ?? 0) + (alertas?.alertas.length ?? 0))}\n${estructurado.ficha.enlace}`,
      estructurado,
    };
  },
};

const camposDeFiltrosSinCloser = Object.fromEntries(
  Object.entries(camposDeFiltrosKanban).filter(([clave]) => clave !== "closer"),
) as Omit<typeof camposDeFiltrosKanban, "closer">;
const entradaTablero = conAlias(z.object({
  programa,
  ...camposDeFiltrosSinCloser,
  ...camposDeFiltroDeFechaMcp,
  dueno: z.string().max(300).optional().describe("Dueño por nombre o id; «sin_dueno» trae solo los deals sin dueño."),
  etapa: z.enum(ETAPAS as [EtapaDeal, ...EtapaDeal[]]).optional().describe("Solo la columna de esta etapa, dentro de la vista."),
  pagina,
  tamano_de_pagina: campoDeTamanoDePagina(50),
  detalle: z.enum(["compacta", "completa"]).default("compacta"),
  campos: z.array(z.string().min(1).max(100)).max(30).optional(),
}).strict(), { closer: "dueno" });

/** El valor de `dueno` que pide los deals sin dueño (H-OPE-4); un nombre de persona nunca es este texto. */
const SIN_DUENO = "sin_dueno";
const CAMPOS_DE_TARJETA = ["id_del_deal", "id_de_la_persona", "nombre", "etapa", "dueno", "cohorte", "ultima_actividad", "fecha_de_seguimiento", "llamada", "enlace", "cantidad_de_envios", "email", "pendiente", "es_nuevo", "saldo", "fuente", "medio", "calidad", "valor", "dias_en_la_etapa", "creado_en", "potencial", "recaudado", "avisos", "enlace_de_la_persona"] as const;

function parametrosDeTablero(entrada: z.output<typeof entradaTablero>): Record<string, string | undefined> {
  return Object.fromEntries(Object.entries(entrada)
    .filter(([clave, valor]) => !["programa", "pagina", "tamano_de_pagina", "campos", "dueno", "detalle", "etapa"].includes(clave) && valor !== undefined)
    .map(([clave, valor]) => [clave, String(valor)]));
}

export const tableroDeDealsMcp: Herramienta<typeof entradaTablero, typeof salidaDeTablero> = {
  nombre: "tablero_de_deals",
  titulo: "Tablero de deals",
  descripcion:
    "Úsala cuando necesites ver o filtrar el pipeline comercial de un programa. Devuelve 50 tarjetas por página (tamano_de_pagina cambia cuántas) con las mismas vistas, orden y filtros de la pantalla; el potencial y el recaudado de cada columna son de la columna entera y vienen solo en la página 1 (desde la 2 son null); las opciones válidas salen de opciones_de_filtros. Cada tarjeta enlaza al deal y a la persona. No modifica ni mueve deals.",
  entrada: entradaTablero,
  salida: salidaDeTablero,
  puede: (contexto) => leeOperacionMcp(contexto),
  soloLectura: true,
  async ejecutar(contexto, entrada) {
    const visible = await programaOperativoMcp(contexto, entrada.programa);
    const camposInvalidos = entrada.campos?.filter((campo) => !(CAMPOS_DE_TARJETA as readonly string[]).includes(campo)) ?? [];
    if (camposInvalidos.length > 0) throw new ErrorDeApp(`Campos desconocidos: ${camposInvalidos.join(", ")}. Válidos: ${CAMPOS_DE_TARJETA.join(", ")}`, 422, "campos");
    const alcance = alcanceDeDealsDeRol(contexto.rol, contexto.session.user.id);
    const filtrosAplicados: FiltroAplicado[] = [];
    const parametros = parametrosDeTablero(entrada);
    if (entrada.dueno === SIN_DUENO) {
      filtrosAplicados.push({ campo: "dueno", id: null, nombre: "Sin dueño", origen: "pedido", como_quitarlo: "Quita dueno para ver todos los deals." });
    } else if (entrada.dueno) {
      const filtro = await resolverDueno(contexto.db, visible.id, visible.nombre, entrada.dueno);
      parametros.closer = filtro.id ?? undefined;
      // El alcance del rol manda: el dueño de otra persona no amplía lo que un closer ve.
      const acotado = alcance.tipo === "dueno" && filtro.id !== alcance.userId;
      if (acotado) parametros.closer = alcance.userId;
      filtrosAplicados.push(acotado
        ? { ...filtro, id: alcance.userId, nombre: "Tú", origen: "acotado_al_alcance", como_quitarlo: "Tu rol solo ve tus propios deals: el tablero muestra los tuyos, no los de esa persona." }
        : filtro);
    }
    if (entrada.cohorte) {
      const filtro = await resolverCohorte(contexto.db, visible.id, visible.nombre, entrada.cohorte);
      parametros.cohorte = filtro.id ?? "todas";
      filtrosAplicados.push(filtro);
    }
    // SKU, canal, calidad y valor se buscan entre las opciones de los selectores de la pantalla: uno que no existe falla con
    // ellas en vez de vaciar el tablero (ADR 0119 punto 16). Solo cuesta la lectura si se pide alguno.
    const porSelector = (["sku", "nombre_sku", "canal", "calidad", "valor"] as const).filter((campo) => entrada[campo] !== undefined);
    if (porSelector.length > 0) {
      const opciones = await opcionesDeTablero(contexto.db, visible.id);
      const delSelector = {
        sku: opciones.skus,
        nombre_sku: opciones.nombresDeSku.map((n) => ({ id: n.slug, nombre: n.nombre })),
        canal: opciones.canales.map((c) => ({ id: c.clave, nombre: c.clave })),
        calidad: opciones.leadQualities.map((v) => ({ id: v, nombre: v })),
        valor: opciones.leadValues.map((v) => ({ id: v, nombre: v })),
      };
      for (const campo of porSelector) {
        const elegido = resolverCatalogo(entrada[campo]!, delSelector[campo], campo, visible.nombre, campo);
        parametros[campo] = elegido.id;
        filtrosAplicados.push({ campo, id: elegido.id, nombre: elegido.nombre, origen: "pedido" });
      }
    }
    const vista = vistaDelTablero(parametros);
    const hoy = hoyEnBogota();
    if (entrada.etapa && !COLUMNAS_DE_VISTA[vista].includes(entrada.etapa)) {
      throw new ErrorDeApp(`La vista ${vista} no tiene la etapa ${entrada.etapa}. Sus columnas: ${COLUMNAS_DE_VISTA[vista].join(", ")}.`, 422, "etapa");
    }
    if (entrada.etapa) filtrosAplicados.push({ campo: "etapa", id: entrada.etapa, nombre: nombreDeEtapa(entrada.etapa), origen: "pedido" });
    const filtros = {
      ...parsearFiltros(parametros, hoy, await inicioDeDesdeElInicio(contexto.db, visible.id, parametros, hoy)),
      vista,
      ...(entrada.dueno === SIN_DUENO ? { sinDueno: true } : {}),
      ...(entrada.etapa ? { etapa: entrada.etapa } : {}),
    };
    const { inicio } = cortarPagina(entrada.pagina, entrada.tamano_de_pagina, 0);
    const resultado = await paginaDelTablero(contexto.db, visible.id, alcance, filtros, { limite: entrada.tamano_de_pagina, offset: inicio });
    const { haySiguiente } = cortarPagina(entrada.pagina, entrada.tamano_de_pagina, resultado.total);
    const ciclos = [...new Set(resultado.tablero.columnas.flatMap((columna) => columna.tarjetas.flatMap((tarjeta) => tarjeta.cohortId ? [tarjeta.cohortId] : [])))];
    const { cohortes } = await nombresDeUsuariosYCohortes(contexto.db, [], ciclos);
    const base = aSalidaDeTablero(resultado.tablero, resultado.totalesDeColumna, filtros, filtrosAplicadosDe(entrada, [...filtrosAplicados, ...filtroDeFechaAplicado(filtros.fecha, entrada.fecha)]), { nombre: visible.nombre, slug: visible.slug }, { deal: (id) => enlaceDeDeal(visible.slug, id), persona: (id) => enlaceDeLead(visible.slug, id) }, cohortes, entrada.detalle);
    base.tablero.total = resultado.total;
    if (entrada.campos) {
      const permitidos = new Set(entrada.campos);
      for (const columna of base.tablero.columnas) columna.tarjetas = columna.tarjetas.map((tarjeta) => Object.fromEntries(Object.entries(tarjeta).filter(([campo]) => permitidos.has(campo))) as typeof tarjeta);
    }
    const estructurado = { ...base, pagina: entrada.pagina, hay_otra_pagina: haySiguiente };
    return {
      texto: `${num(resultado.total)} deals en el tablero. Página ${num(entrada.pagina)}: ${num(resultado.ids.length)} tarjetas. ${fraseDeSiguientePagina(entrada.pagina, entrada.tamano_de_pagina, resultado.total)}${resultado.totalesDeColumna ? "" : " El potencial y el recaudado de cada columna vienen en la página 1."}\n${enlaceDeTab(visible.slug, "deals")}`,
      estructurado,
    };
  },
};

const entradaOpciones = z.object({ programa, de: z.enum(["tablero", "leads", "hechos"]).optional().describe("Familia de filtros. Sin ella, tablero si tu rol tiene tablero_de_deals; si no, hechos; si no, leads.") }).strict();
const salidaOpciones = z.object({ programa: z.object({ nombre: z.string().describe("Nombre legible del programa."), slug: z.string().describe("Identificador opaco del programa.") }).strict().describe("Programa consultado."), de: z.enum(["tablero", "leads", "hechos"]).describe("Familia de filtros consultada."), opciones: z.record(z.string(), z.unknown()).describe("Valores y contratos disponibles para filtrar.") }).strict().describe("Opciones de filtros de un programa.");
export const opcionesDeFiltrosMcp: Herramienta<typeof entradaOpciones, typeof salidaOpciones> = {
  nombre: "opciones_de_filtros",
  titulo: "Opciones de filtros",
  descripcion: "Úsala cuando necesites filtrar y no conozcas los valores permitidos para tu rol en el tablero, Leads o hechos; cada familia es de quien tiene su herramienta (tablero_de_deals, buscar_leads), y cada una exige la herramienta de su familia. Con de tablero también da los ids de motivos, plataformas y SKU que piden las acciones (motivo_id, plataforma_id, sku_id), y la cohorte activa con su inicio de clases (no el de ventas: es la fecha límite que sugiere el tablero). No consulta resultados ni modifica datos.",
  entrada: entradaOpciones,
  salida: salidaOpciones,
  puede: (contexto) => buscarLeadsMcp.puede(contexto) || veTableroDelPrograma(contexto.rol),
  soloLectura: true,
  async ejecutar(contexto, entrada) {
    // Cada familia de opciones es la de una herramienta: quien no la tiene no recibe sus filtros.
    const duenas = { tablero: tableroDeDealsMcp, leads: buscarLeadsMcp, hechos: consultarHechosMcp };
    const de = entrada.de ?? (["tablero", "hechos", "leads"] as const).find((familia) => duenas[familia].puede(contexto));
    if (!de) throw new ErrorDeApp("Tu rol no tiene ninguna herramienta con filtros que ofrecer.", 403, "opciones_por_rol");
    if (!duenas[de].puede(contexto)) {
      const alternativa = (["tablero", "hechos", "leads"] as const).find((familia) => duenas[familia].puede(contexto));
      throw new ErrorDeApp(`Las opciones de ${de} son los filtros de ${duenas[de].nombre}, que tu rol no tiene.${alternativa ? ` Pide de: ${alternativa}.` : ""}`, 403, "opciones_por_rol");
    }
    const visible = await programaOperativoOVisible(contexto, entrada.programa);
    const veEquipo = veEquipoComercial(contexto.rol) || veTodosLosDuenos(contexto.rol);
    const opcionesSku = await opcionesDeFiltrosDeSku(contexto.db, visible.id);
    let opciones: Record<string, unknown>;
    if (de === "tablero") {
      const [tablero, activa, duenos] = await Promise.all([opcionesDeTablero(contexto.db, visible.id), cohorteActiva(visible.id, contexto.db), veEquipo ? duenosPosiblesDelPrograma(contexto.db, visible.id) : null]);
      // El inicio de clases va con su cohorte y en snake_case (557, H-MET-25): suelto parecía el inicio de la venta.
      // Los dueños son los mismos entre los que `resolverDueno` elige, para que la lista y el error de un dueño coincidan.
      const { inicioDeLaCohorteActiva, ...conOwners } = tablero;
      const resto: Omit<typeof conOwners, "owners"> & { owners?: unknown } = { ...conOwners };
      delete resto.owners;
      opciones = {
        ...resto, ...(duenos ? { duenos } : {}),
        cohorte_activa: activa ? { id: activa.id, codigo: activa.codigo, inicio_de_clases: inicioDeLaCohorteActiva } : null,
      };
    } else if (de === "leads") {
      opciones = Object.fromEntries(Object.entries(camposDeFiltrosDeLeads).map(([nombre, esquema]) => {
        const { enum: valores, type, format } = z.toJSONSchema(esquema, { unrepresentable: "any" }) as { enum?: unknown[]; type?: string; format?: string };
        return [nombre, valores ? { valores } : type === "boolean" ? { valores: [true, false] } : { texto_libre: true, formato: format ?? type ?? null }];
      }));
    } else {
      const [tablero, duenos] = await Promise.all([opcionesDeTablero(contexto.db, visible.id), veEquipo ? duenosPosiblesDelPrograma(contexto.db, visible.id) : null]);
      opciones = {
        hechos: Object.fromEntries(Object.entries(HECHOS_CONSULTABLES).map(([nombre, hecho]) => [nombre, {
          dimensiones: dimensionesVisibles(hecho.dimensiones, veEquipo),
          medidas: hecho.medidas,
        }])),
        ...(duenos ? { duenos } : {}),
        cohortes: tablero.ciclos,
        nombres_del_sku: opcionesSku.nombres,
        skus: opcionesSku.skus.map(({ id, codigo }) => ({ id, codigo })),
        // Fuente, plataforma, objeto de pauta y cuenta de Meta: id y nombre, para quien agrupa o filtra hechos (consultar_hechos).
        ...(veTableroDelPrograma(contexto.rol) ? { valores_por_id: await opcionesDeDimensionesPorId(contexto.db, visible.id, DIMENSIONES_POR_ID) } : {}),
      };
    }
    return { texto: `Opciones de ${de} para ${visible.nombre}.`, estructurado: { programa: { nombre: visible.nombre, slug: visible.slug }, de, opciones } };
  },
};

const entradaBandeja = z.object({
  programa,
  seccion: z.enum(SECCIONES_DE_BANDEJA).optional().describe(`Sección a paginar. Sin ella, cada sección trae solo sus primeras ${FILAS_DE_VISTA_GENERAL_DE_BANDEJA} filas y el total real.`),
  pagina: pagina.describe("Página de la sección pedida, desde 1. Sin seccion se ignora."),
  tamano_de_pagina: campoDeTamanoDePagina(TAMANO_PAGINA),
  motivo: z.array(z.enum(MOTIVOS_DE_ATENCION)).min(1).optional().describe("Solo estos motivos en atención (por ejemplo pago_vencido); el total de atención cuenta solo los pedidos."),
  antiguedad_maxima: z.number().int().min(1).optional().describe("Deja fuera de atención los estancados con más de estos días hábiles sin actividad; los demás motivos no se tocan."),
}).strict();

export const bandejaMcp: Herramienta<typeof entradaBandeja, typeof salidaDeBandeja> = {
  nombre: "bandeja",
  titulo: "Bandeja de pendientes",
  descripcion:
    "Úsala cuando necesites saber qué trabajo operativo está pendiente hoy en un programa. Devuelve llamadas vencidas sin resultado, llamadas sueltas, atención, deals por preparar y agendados sin dueño igual que la pantalla. Un closer ve sus deals donde aplica dueño y Gerencia ve el equipo. Sin seccion devuelve solo las primeras " + FILAS_DE_VISTA_GENERAL_DE_BANDEJA + " filas de cada sección y el total real de cada una en paginacion.totales; para ver más, pide una sección (por ejemplo atencion) con pagina 1, 2, 3…: trae " + TAMANO_PAGINA + " filas por página (tamano_de_pagina cambia cuántas) y paginacion.hay_siguiente dice si hay otra. No resuelve los pendientes ni modifica datos.",
  entrada: entradaBandeja,
  salida: salidaDeBandeja,
  puede: (contexto) => abreOperacionMcp(contexto),
  soloLectura: true,
  async ejecutar(contexto, entrada) {
    const visible = await programaOperativoMcp(contexto, entrada.programa);
    const resultado = await bandejaParaActor(contexto.db, visible.id, contexto.session, contexto.rol);
    if (!resultado) throw new ErrorDeApp("No existe ese programa", 404, "programa_sin_bandeja");
    // ponytail: la bandeja completa se arma en memoria (bandejaParaActor, el orden de la pantalla) y se corta aquí; el techo
    // medido es ~2.000 filas de atención en el programa más grande. Si crece 10x, paginar en SQL dentro de bandejaParaActor.
    const completa = aSalidaDeBandeja(resultado, { nombre: visible.nombre, slug: visible.slug }, { deal: (id) => enlaceDeDeal(visible.slug, id), persona: (id) => enlaceDeLead(visible.slug, id) });
    // Los filtros de atención van antes de paginar: el total y las páginas son los de lo pedido (H-OPE-11).
    completa.atencion = completa.atencion.filter((fila) => (!entrada.motivo || entrada.motivo.includes(fila.motivo))
      && (entrada.antiguedad_maxima === undefined || fila.dias_sin_actividad === null || fila.dias_sin_actividad <= entrada.antiguedad_maxima));
    const estructurado = paginarSalidaDeBandeja(completa, entrada.seccion, entrada.pagina, entrada.tamano_de_pagina, FILAS_DE_VISTA_GENERAL_DE_BANDEJA);
    const t = estructurado.paginacion.totales;
    // El total legible es el de main: sin llamadas_sin_closer (cubre todo el programa y repite filas de llamadas_por_registrar).
    const total = t.llamadas_por_registrar + t.llamadas_sin_deal + t.atencion + t.formularios_abandonados + t.pendiente_de_setteo + t.sin_dueno;
    const pedir = SECCIONES_DE_BANDEJA.filter((s) => estructurado.paginacion.hay_siguiente[s]).map((s) => `pide la sección ${s}, página ${estructurado.paginacion.seccion === s ? estructurado.paginacion.pagina + 1 : 1}`);
    const { seccion: pedida, pagina: paginaPedida } = estructurado.paginacion;
    const fueraDeRango = pedida && paginaPedida > 1 && (estructurado[pedida] as unknown[]).length === 0
      ? `\nLa página ${num(paginaPedida)} de ${pedida} no tiene filas: la sección tiene ${num(t[pedida])} (${num(Math.ceil(t[pedida] / entrada.tamano_de_pagina))} páginas de ${entrada.tamano_de_pagina}).`
      : "";
    return {
      texto: `${num(total)} pendientes en la bandeja.\nPor registrar: ${num(t.llamadas_por_registrar)} · sin deal: ${num(t.llamadas_sin_deal)} · atención: ${num(t.atencion)} · sin dueño: ${num(t.pendiente_de_setteo + t.sin_dueno)}\n${estructurado.paginacion.seccion ? `Sección ${estructurado.paginacion.seccion}, página ${num(estructurado.paginacion.pagina)}.` : `Vista general: primeras ${FILAS_DE_VISTA_GENERAL_DE_BANDEJA} filas de cada sección.`}${pedir.length ? ` Hay más: ${pedir.join("; ")}.` : ""}${fueraDeRango}\n${enlaceDeTab(visible.slug, "inbox")}`,
      estructurado,
    };
  },
};
