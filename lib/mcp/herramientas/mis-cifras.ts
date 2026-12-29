import { z } from "zod";
import { trabajaLeads } from "@/lib/auth/roles";
import { hoyEnBogota, monto, num } from "@/lib/format";
import { enlaceDeMisMetricas } from "@/lib/mcp/enlaces";
import { comisionEnUnaFrase } from "@/lib/mcp/salidas/comision";
import { cargarDatosDeMetricas } from "@/lib/mi-espacio/datos-metricas";
import type { CifrasDePeriodo } from "@/lib/queries/mi-espacio-metricas";
import { salidaDeMisCifras } from "@/lib/mcp/salidas/mis-cifras";
import { criterioDeCloserDeCifras } from "@/lib/mcp/salidas/campos";
import { nombreLargo } from "@/lib/vocabulario-metricas";
import { busquedaDePeriodoMcp, camposDePeriodoMcp } from "./periodo";
import { campoPrograma, programaVisible } from "./programa";
import type { Herramienta } from "./tipos";

const entrada = z.object({
  programa: campoPrograma,
  ...camposDePeriodoMcp,
  comparar: z.enum(["no", "anterior"]).default("no")
    .describe("anterior: compara con el mismo tramo del periodo anterior (los mismos días hábiles), como Mi espacio > Métricas. Sin él, no compara."),
}).strict();

function razon(valor: CifrasDePeriodo["razonShow"]) {
  return {
    valor: valor.valor,
    base: valor.base,
    unidad_de_la_base: "deals" as const,
    faltan: valor.faltan,
    motivo: valor.motivo,
    ...(valor.agendasPendientes === undefined ? {} : { agendas_pendientes: valor.agendasPendientes }),
  };
}

function cifras(valor: CifrasDePeriodo) {
  return {
    citas_agendadas: { valor: valor.agendas, unidad: "citas" as const },
    citas_realizadas: { valor: valor.shows, unidad: "citas" as const },
    no_shows: { valor: valor.noShows, unidad: "citas" as const },
    ventas: { valor: valor.cierres, unidad: "ventas" as const },
    pendientes_de_resultado: { valor: valor.pendientesDeResultado, unidad: "personas" as const },
    caja_recaudada: valor.caja,
    comision: {
      total: valor.comision.totalUsd,
      moneda: "USD" as const,
      variable: valor.comision.variableUsd,
      fijo: valor.comision.fijoUsd,
      fijo_cop: valor.comision.fijoCop,
      recaudado_sin_regla: valor.comision.sinReglaUsd,
    },
    tasas: {
      asistencia: razon(valor.razonShow),
      asistencia_sin_confirmar: razon(valor.razonShowSinConfirmar),
      cierre_de_ventas: razon(valor.razonCierre),
    },
    madurando: valor.madurando,
  };
}

export const misCifrasMcp: Herramienta<typeof entrada, typeof salidaDeMisCifras> = {
  nombre: "mis_cifras",
  titulo: "Mis cifras",
  descripcion: "Úsala cuando un closer pregunte por sus propias cifras del periodo (ventas, caja, citas, comisión). Son las mismas de su pantalla Mi espacio > Métricas.",
  entrada,
  salida: salidaDeMisCifras,
  puede: (contexto) => trabajaLeads({
    rol: contexto.rol,
    operaComoCloser: contexto.session.user.operaComoCloser,
  }),
  soloLectura: true,
  async ejecutar(contexto, pedido) {
    const programa = await programaVisible(contexto, pedido.programa);
    const enlace = enlaceDeMisMetricas();
    const { vista } = await cargarDatosDeMetricas(contexto.db, {
      programa,
      closerUserId: contexto.session.user.id,
      hoy: hoyEnBogota(),
      busqueda: { ...busquedaDePeriodoMcp(pedido), comparar: pedido.comparar },
      origen: enlace,
    });
    const estructurado = {
      programa: { nombre: programa.nombre, slug: programa.slug },
      criterio_de_closer: criterioDeCloserDeCifras(["citas", "shows", "no_asistio", "ventas", "entro_a_caja", "comision"]),
      enlace,
      periodo: { desde: vista.periodo.a.desde, hasta: vista.periodo.a.hasta },
      cifras: cifras(vista.a),
      comparacion: vista.b && vista.periodo.b
        ? {
            periodo: { desde: vista.periodo.b.desde, hasta: vista.periodo.b.hasta },
            cifras: cifras(vista.b),
          }
        : null,
    };
    const caja = vista.a.caja.map((item) => monto(item.total, item.moneda)).join(", ") || "sin caja";
    return {
      texto: [
        `Programa: ${programa.nombre}`,
        `Periodo: ${vista.periodo.a.desde} a ${vista.periodo.a.hasta} (Bogotá)`,
        `Ventas: ${num(vista.a.cierres)} · citas: ${num(vista.a.agendas)} · realizadas: ${num(vista.a.shows)}`,
        `${nombreLargo("entro_a_caja")}: ${caja} · comisión: ${comisionEnUnaFrase(vista.a.comision)}`,
        enlace,
      ].join("\n"),
      estructurado,
    };
  },
};
