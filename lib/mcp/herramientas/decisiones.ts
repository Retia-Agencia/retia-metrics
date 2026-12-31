import { z } from "zod";
import { manejaPauta, veCedula, veStudents, veTableroDelPrograma } from "@/lib/auth/roles";
import { abreFichaDeDeal } from "@/lib/auth/alcance-deals";
import { listarCohortes } from "@/lib/catalogo/cohortes";
import { cohorteParaStudents } from "@/lib/queries/resolver-filtros";
import { estadoDeCobertura } from "@/lib/cobertura";
import { ErrorDeApp } from "@/lib/errors";
import { cierreDelDiaDeBogota, hoyEnBogota, monto, num, pct } from "@/lib/format";
import { enlaceDeDeal, enlaceDeLead, enlaceDeSeccionHub } from "@/lib/mcp/enlaces";
import { aDesgloseDeRoas, ORDENES_DE_ROAS, aSalidaDeCarteraVencida, aSalidaDeOrigenDelPrograma, aSalidaDePautaRoas, salidaDeCarteraVencida, salidaDeOrigenDelPrograma, salidaDePautaRoas } from "@/lib/mcp/salidas/decisiones";
import { parsearPeriodoUrl } from "@/lib/periodo";
import { carteraVencida } from "@/lib/queries/cartera";
import { parametroDeCohortes } from "@/lib/queries/cohorte-del-hub";
import { leadsQueCasan } from "@/lib/queries/busqueda-de-leads";
import {
  ONBOARDING_STUDENTS,
  resolverFiltroStudents,
  studentsDelPrograma,
  VALORES_ORDEN_STUDENTS,
} from "@/lib/queries/estudiantes";
import { PRECISION_PAID, origenDelPrograma, resumenDeOrigen } from "@/lib/queries/origen";
import { cargarRoasDePauta, NIVEL_PAUTA_POR_DEFECTO, NIVELES_PAUTA, renglonesRoasDeVista, renglonRoasDeVista } from "@/lib/queries/roas-de-pauta";
import { resolverContextoDeVista } from "@/lib/queries/vista-dashboard";
import { TAMANO_PAGINA } from "@/lib/queries/metricas-con-filas";
import { busquedaDePeriodoMcp, camposDePeriodoMcp, presetDePeriodoMcp, type EntradaDePeriodoMcp } from "./periodo";
import { campoPrograma, programaVisible } from "./programa";
import { campoDePagina, campoDeTamanoDePagina, cortarPagina, fraseDeSiguientePagina } from "./paginacion";
import type { ContextoMcp, Herramienta } from "./tipos";
import { nombreCorto, VOCABULARIO_PAUTA_SEMANAL } from "@/lib/vocabulario-metricas";

const programa = campoPrograma;
const pagina = campoDePagina;

async function programaVisibleConCapacidad(
  contexto: ContextoMcp,
  slug: string,
  capacidad: (rol: ContextoMcp["rol"]) => boolean,
) {
  if (!capacidad(contexto.rol)) throw new ErrorDeApp("No existe ese programa", 404, "programa_por_rol");
  return programaVisible(contexto, slug);
}

const entradaCartera = z.object({
  programa,
  cohorte: z.string().min(1).max(400).optional().describe("Una o varias cohortes separadas por coma, por nombre (C3) o id, o «todas»; como el filtro de la pantalla Students. Una que no existe falla con sus opciones."),
  onboarding: z.enum(ONBOARDING_STUDENTS).optional(),
  q: z.string().max(200).optional(),
  orden: z.enum(VALORES_ORDEN_STUDENTS).optional(),
  pagina: pagina.optional(),
  tamano_de_pagina: campoDeTamanoDePagina(TAMANO_PAGINA),
}).strict();

export const carteraVencidaMcp: Herramienta<typeof entradaCartera, typeof salidaDeCarteraVencida> = {
  nombre: "cartera_vencida",
  titulo: "Cartera vencida",
  descripcion:
    "Úsala cuando necesites saber quién tiene saldos vencidos en un programa. Devuelve la cartera vencida que muestra Students, con sus mismos filtros de cohorte, onboarding, búsqueda y orden. " +
    "La fecha de corte es hoy en Bogotá; cada saldo conserva su moneda y cada fila enlaza al deal y a la persona. Devuelve 50 filas por página (tamano_de_pagina cambia cuántas).",
  entrada: entradaCartera,
  salida: salidaDeCarteraVencida,
  puede: (contexto) => veStudents(contexto.rol),
  soloLectura: true,
  async ejecutar(contexto, entrada) {
    const visible = await programaVisibleConCapacidad(contexto, entrada.programa, veStudents);
    const [cohortes, leadsCasan] = await Promise.all([
      listarCohortes(contexto.db, visible.id),
      leadsQueCasan(contexto.db, visible.id, entrada.q ?? "", { porCedula: veCedula(contexto.rol) }),
    ]);
    // La cohorte por nombre o id; una que no existe falla con sus opciones en vez de traer toda la cartera (ADR 0119 punto 16).
    const cohorte = entrada.cohorte === undefined ? undefined
      : cohorteParaStudents(entrada.cohorte, cohortes, visible.nombre);
    const resueltos = resolverFiltroStudents({ ...entrada, cohorte, cohortes, leadsCasan });
    const hoy = hoyEnBogota();
    const [students, cartera] = await Promise.all([
      studentsDelPrograma(contexto.db, visible.id, resueltos.filtro, hoy),
      carteraVencida(contexto.db, visible.id, hoy, resueltos.filtro.cicloId),
    ]);
    const orden = new Map(students.map((fila, indice) => [fila.dealId, indice]));
    const vencidos = cartera.vencidos
      .filter((fila) => orden.has(fila.dealId))
      .sort((a, b) => orden.get(a.dealId)! - orden.get(b.dealId)!);
    const numeroPagina = entrada.pagina ?? 1;
    const { inicio, haySiguiente } = cortarPagina(numeroPagina, entrada.tamano_de_pagina, vencidos.length);
    const filas = vencidos.slice(inicio, inicio + entrada.tamano_de_pagina);
    const actor = { userId: contexto.session.user.id, rol: contexto.rol, operaComoCloser: contexto.session.user.operaComoCloser };
    const estructurado = { ...aSalidaDeCarteraVencida(
      { ...cartera, vencidos: filas }, { nombre: visible.nombre, slug: visible.slug }, hoy,
      { cohorte: parametroDeCohortes(resueltos.filtro.cicloId) ?? "todas", onboarding: resueltos.filtro.onboarded, busqueda: entrada.q ?? null, orden: resueltos.orden },
      // El enlace, solo del deal que esta persona puede abrir (como Students, ADR 0154).
      { deal: (fila) => abreFichaDeDeal(actor, { ownerUserId: fila.ownerUserId }) ? enlaceDeDeal(visible.slug, fila.dealId) : null, persona: (id) => enlaceDeLead(visible.slug, id) },
      monto,
      vencidos,
    ), pagina: numeroPagina, hay_otra_pagina: haySiguiente };
    return {
      texto: [
        `${num(vencidos.length)} en cartera vencida al ${hoy} (Bogotá). Página ${num(numeroPagina)}: ${num(filas.length)} filas. ${fraseDeSiguientePagina(numeroPagina, entrada.tamano_de_pagina, vencidos.length)}`,
        ...(estructurado.saldo_vencido_total.length > 0 ? [`Saldo vencido total: ${estructurado.saldo_vencido_total.map((saldo) => saldo.legible).join(" · ")}.`] : []),
        ...estructurado.filas.map((fila) => `- ${fila.nombre ?? fila.email} · ${fila.saldo?.legible ?? "—"} · ${num(fila.dias_de_atraso)} días · ${fila.enlace ?? fila.enlace_de_la_persona}`),
      ].join("\n"),
      estructurado,
    };
  },
};

const entradaRoas = z.object({
  programa,
  ...camposDePeriodoMcp,
  nivel: z.enum(NIVELES_PAUTA).default(NIVEL_PAUTA_POR_DEFECTO),
  id: z.string().min(1).max(200).optional().describe("Identificador de una fila, tomado del desglose de ese nivel. Sin él, se listan todas."),
  orden: z.enum(ORDENES_DE_ROAS).optional().describe("Orden del desglose, de mayor a menor; por defecto, gasto."),
  pagina: pagina.optional(),
  tamano_de_pagina: campoDeTamanoDePagina(TAMANO_PAGINA),
}).strict();

async function rangoDelHub(contexto: ContextoMcp, programId: string, entrada: EntradaDePeriodoMcp) {
  const hoy = hoyEnBogota();
  const periodo = parsearPeriodoUrl(busquedaDePeriodoMcp(entrada));
  const entradaDeVista = { programId, hoy, periodo, preset: presetDePeriodoMcp(entrada) };
  const resuelto = await resolverContextoDeVista(entradaDeVista, contexto.db);
  return { hoy, periodo: resuelto.periodo, rango: resuelto.seleccion.rango };
}

export const pautaRoasMcp: Herramienta<typeof entradaRoas, typeof salidaDePautaRoas> = {
  nombre: "pauta_roas",
  titulo: "ROAS de pauta",
  descripcion:
    "Úsala cuando necesites evaluar el rendimiento de pauta: el ROAS del periodo en la misma jerarquía del Hub. Con nivel proposito, campana, conjunto, anuncio, canal o cuenta_meta lista todas las filas de ese nivel, 50 por página (tamano_de_pagina cambia cuántas), ordenadas por gasto o por roas; con un id trae el detalle de una sola. " +
    "Las fechas son días de Bogotá. Envíos, agendadas, ventas y vendido son de la cohorte de registro (los envíos de pauta del periodo y lo que esas personas hicieron después), no las ventas del periodo por su fecha del Hub; la conciliación entre las dos viene aparte. " +
    "Con nivel proposito reparte todo el total según para qué es cada campaña: Agenda, Lanzamiento, Otro, Sin clasificar y Sin campaña (incluye el gasto cargado a mano); el ROAS de agenda es la fila Agenda. " +
    "Un lanzamiento con gasto y cero registros en el periodo y filtro pedidos trae el ROAS sin dato (no_calculable): el CRM no tiene ventas que atribuirle, así que no lo presentes como 0. " +
    "Con nivel canal el gasto y el ROAS vienen sin dato (no_calculable) aunque el total sí tenga gasto: Meta da el gasto por anuncio, no por canal; para el gasto de un canal baja a campana, conjunto o anuncio. " +
    "Vendido y gasto están en USD; la cobertura siempre acompaña al ROAS, parcial se declara y — significa que no se puede calcular. Las citas de hoy cuentan hasta el cierre del día, como la tabla semanal de Pauta: las agendas pendientes son citas de días posteriores a hoy, y una cita de más tarde hoy cuenta como sin marcar.",
  entrada: entradaRoas,
  salida: salidaDePautaRoas,
  puede: (contexto) => manejaPauta(contexto.rol),
  soloLectura: true,
  async ejecutar(contexto, entrada) {
    const visible = await programaVisibleConCapacidad(contexto, entrada.programa, manejaPauta);
    const periodo = await rangoDelHub(contexto, visible.id, entrada);
    // El mismo reloj que la tabla de Pauta del Hub (557, H-HEC-5): con la hora real difería en las citas que quedan del día.
    const vista = await cargarRoasDePauta(contexto.db, visible.id, periodo.rango, periodo.hoy, cierreDelDiaDeBogota(periodo.hoy));
    const nivel = entrada.nivel ?? NIVEL_PAUTA_POR_DEFECTO;
    const renglones = entrada.id === undefined ? renglonesRoasDeVista(vista, nivel) : null;
    const desglose = renglones && aDesgloseDeRoas({
      vista, renglones, nivel, orden: entrada.orden ?? "gasto", pagina: entrada.pagina ?? 1, tamano: entrada.tamano_de_pagina,
    });
    const fila = desglose ? vista.total : renglonRoasDeVista(vista, nivel, entrada.id);
    if (!fila) throw new ErrorDeApp("Ese identificador no tiene datos en el periodo. Pide el nivel sin id para ver los que hay.", 404, "id");
    const estado = estadoDeCobertura(fila.roas);
    const pendientes = fila.roas.agendasPendientes ?? 0;
    const roas = fila.roas.valor === null ? "—" : `${num(fila.roas.valor, 2)}${estado === "parcial" ? pendientes > 0 ? ` (parcial: ${num(pendientes)} ${pendientes === 1 ? "agenda pendiente de un día posterior a hoy" : "agendas pendientes de días posteriores a hoy"})` : " (parcial)" : ""}`;
    const enlace = enlaceDeSeccionHub(visible.slug, "pauta");
    return {
      texto: [
        `${fila.nombre} · ${periodo.rango.desde} a ${periodo.rango.hasta} (Bogotá)`,
        `${VOCABULARIO_PAUTA_SEMANAL.roas}: ${roas} · cobertura ${num(fila.roas.base)} de ${num(fila.roas.base + fila.roas.faltan)}${fila.roas.motivo ? ` · ${fila.roas.motivo}` : ""}`,
        `${nombreCorto("vendido")}: ${monto(fila.valorVendidoUsd, "USD")} · ${VOCABULARIO_PAUTA_SEMANAL.gasto.toLocaleLowerCase()}: ${fila.gastoUsd === null ? "—" : monto(fila.gastoUsd, "USD")}`,
        `De la cohorte de registro · ${VOCABULARIO_PAUTA_SEMANAL.envios}: ${num(fila.registros)} · ${nombreCorto("agendadas").toLocaleLowerCase()}: ${num(fila.agendas)} · ${nombreCorto("shows").toLocaleLowerCase()}: ${num(fila.shows)} · ${nombreCorto("ventas").toLocaleLowerCase()}: ${num(fila.ventas)}`,
        ...(desglose ? [
          `Desglose: ${num(desglose.total)} filas, por ${desglose.orden}. Página ${num(desglose.pagina)}. ${desglose.hay_otra_pagina ? `Hay otra página; pide pagina ${desglose.pagina + 1}.` : "No hay otra página."}`,
          ...desglose.filas.map((f) => `- ${f.nombre} · ${VOCABULARIO_PAUTA_SEMANAL.roas}: ${f.roas === null ? `—${f.motivo ? ` (${f.motivo})` : ""}` : num(f.roas, 2)}${f.estado === "parcial" ? " (parcial)" : ""} · ${nombreCorto("vendido").toLocaleLowerCase()}: ${monto(f.vendido_usd, "USD")} · ${VOCABULARIO_PAUTA_SEMANAL.gasto.toLocaleLowerCase()}: ${f.gasto_usd === null ? "—" : monto(f.gasto_usd, "USD")} · ${num(f.agendadas)} ${nombreCorto("agendadas").toLocaleLowerCase()} · ${num(f.ventas)} ${nombreCorto("ventas").toLocaleLowerCase()}`),
        ] : []),
        enlace,
      ].join("\n"),
      estructurado: aSalidaDePautaRoas({ programa: { nombre: visible.nombre, slug: visible.slug }, periodo: periodo.rango, fila, vista, desglose, estado, roasLegible: roas, enlace, dineroLegible: monto }),
    };
  },
};

const entradaOrigen = z.object({ programa, ...camposDePeriodoMcp }).strict();

export const origenDelProgramaMcp: Herramienta<typeof entradaOrigen, typeof salidaDeOrigenDelPrograma> = {
  nombre: "origen_del_programa",
  titulo: "Origen del programa",
  descripcion:
    "Úsala cuando necesites entender de dónde llegaron los envíos de un programa. Devuelve el resumen del periodo con los mismos canales del Hub, conteos y porcentajes. " +
    "Cuenta solo envíos completos. porcentaje_del_total es la parte de todos los envíos; porcentaje_de_agendadas es agendadas ÷ envíos de ese mismo origen. " +
    "Las fechas son días de Bogotá; Sin UTM siempre aparece con su conteo y porcentaje. No expone nombres técnicos ni pagina.",
  entrada: entradaOrigen,
  salida: salidaDeOrigenDelPrograma,
  puede: (contexto) => veTableroDelPrograma(contexto.rol),
  soloLectura: true,
  async ejecutar(contexto, entrada) {
    const visible = await programaVisibleConCapacidad(contexto, entrada.programa, veTableroDelPrograma);
    const periodo = await rangoDelHub(contexto, visible.id, entrada);
    const vista = await origenDelPrograma(contexto.db, { programId: visible.id, rango: periodo.rango, hoy: periodo.hoy });
    const canales = resumenDeOrigen(vista);
    const precision = PRECISION_PAID.map((item) => ({
      nivel: item.nivel,
      titulo: item.titulo,
      detalle: item.detalle,
      registros: vista.trazaPaid[item.nivel],
    }));
    const enlace = `${enlaceDeSeccionHub(visible.slug, "pauta")}&ver_por=canal`;
    const porcentaje = (valor: number | null) => valor === null ? "—" : pct(valor);
    return {
      texto: [
        `Origen · ${periodo.rango.desde} a ${periodo.rango.hasta} (Bogotá) · ${num(vista.totalEnvios)} envíos.`,
        ...canales.map((fila) => `- ${fila.nombre}: ${num(fila.registros)} (${porcentaje(fila.porcentajeDelTotal)}) · ${num(fila.agendas)} ${nombreCorto("agendadas").toLocaleLowerCase()} (${porcentaje(fila.porcentajeAgenda)})`),
        enlace,
      ].join("\n"),
      estructurado: aSalidaDeOrigenDelPrograma({ programa: { nombre: visible.nombre, slug: visible.slug }, periodo: periodo.rango, vista, canales, precision, enlace }),
    };
  },
};
