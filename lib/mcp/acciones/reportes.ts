import { z } from "zod";
import { configuraPrograma } from "@/lib/auth/roles";
import { cierreDeVentasDelPrograma, guardarCierreDeVentas, huellaDeCierreDeVentas } from "@/lib/catalogo/cierres-de-ventas-whatsapp";
import { leerEstadoYPlantillaParaAccion } from "@/lib/catalogo/configuracion-para-accion";
import {
  guardarReporte, huellaDeReporte, METRICAS_DEL_REPORTE, reporteDelPrograma, type MetricaDelReporte,
} from "@/lib/catalogo/reportes-whatsapp";
import { leerProgramaParaAccion } from "@/lib/catalogo/skus-para-accion";
import type { Db } from "@/lib/db/tipos";
import type { ActorDeMovimiento } from "@/lib/deals/mover-deal";
import { ErrorDeApp } from "@/lib/errors";
import { horaEnPunto } from "@/lib/format";
import { DEFINICION_METRICAS_OBJETIVO } from "@/lib/objetivos/metricas";
import { sinCreados } from "./creados";
import { ensayar } from "./ensayo";
import { programaDelPedido } from "./programa-del-pedido";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { MARCA_DE_EJEMPLO, SIN_LOTE_POR_PROGRAMA, llaveDelObjetivo } from "./tipos";

/**
 * Los dos envíos de WhatsApp de un programa (pestaña Programa). Llaman las MISMAS funciones que la pantalla: permiso, acceso
 * al programa, reglas y rastro con origen mcp viven allá. Esas funciones reemplazan la ficha entera, así que lo que no viene
 * sale de lo guardado. Guardar no manda nada: Juanito lee la configuración cuando consulta al CRM.
 */

const actorDeLib = (actor: ActorDeMovimiento) => ({ id: actor.userId, rol: actor.rol });
const ORIGEN = { origen: "mcp" } as const;
const grupo = z.string().trim().max(120, "Máximo 120 caracteres.");
const hora = z.number().int("Horas en punto.").min(0, "La hora va de 0 a 23.").max(23, "La hora va de 0 a 23.");
const siNo = (encendido: boolean) => encendido ? "ENCENDIDO" : "APAGADO";

interface Objetivo<D> extends ObjetivoAccionMcp {
  datos: D;
}

function envioPorWhatsapp<E extends z.ZodObject, V extends { grupo: string }>(propia: {
  nombre: string;
  /** La configuración como se lee antes de confirmar; sin fila guardada, apagada y vacía. */
  vista(db: Db, programId: string): Promise<V>;
  guardar(db: Db, actor: ActorDeMovimiento, programId: string, datos: z.output<E>): Promise<unknown>;
  describir(vista: V): string;
} & Pick<AccionMcp<E>, "clave" | "titulo" | "cuandoUsarla" | "argumentos" | "ejemplo" | "huella">): AccionMcp<E, V> {
  const { nombre, vista, guardar, describir, ...accion } = propia;
  const escribir = async (db: Db, actor: ActorDeMovimiento, { id, datos }: Objetivo<z.output<E>>) => {
    const antes = await vista(db, id);
    await guardar(db, actor, id, datos);
    const despues = await vista(db, id);
    if (JSON.stringify(antes) === JSON.stringify(despues)) throw new ErrorDeApp(`El ${nombre} ya está así: no cambia nada.`, 409);
    return despues;
  };
  return {
    ...accion,
    puede: (contexto) => configuraPrograma(contexto.rol),
    puerta: "ficha",
    objetivoAusente: "No existe ese programa.",
    objetivos: (entrada) => [{ id: (entrada as { programa_id: string }).programa_id, datos: entrada }],
    async ubicar(db, objetivo) {
      const programa = await leerProgramaParaAccion(db, objetivo.id);
      return programa ? { programId: programa.id, nombre: programa.nombre, antes: null } : null;
    },
    async revisar(db, actor, base) {
      const objetivo = base as Objetivo<z.output<E>>;
      const antes = await vista(db, objetivo.id);
      const prueba = await ensayar(db, (tx) => escribir(tx, actor, objetivo));
      const programa = await leerEstadoYPlantillaParaAccion(db, objetivo.id);
      const aviso = [
        "Guardar no manda ningún mensaje: Juanito toma la configuración en su siguiente consulta.",
        programa?.activo === false ? "El programa está inactivo: no se envía nada hasta activarlo." : null,
        "A ese grupo salen cifras del negocio y el CRM solo revisa la forma del id: comprueba que sea el grupo correcto y que Juanito esté dentro.",
      ].filter(Boolean).join(" ");
      return {
        antes,
        despues: prueba.ok ? prueba.resultado : null,
        sePuedeAplicar: prueba.ok,
        razon: prueba.ok ? null : prueba.razon,
        detalle: {
          resumen: prueba.ok
            ? `${nombre}: ${describir(prueba.resultado)}`
            : `guardar el ${nombre}: ${Object.entries(objetivo.datos).filter(([campo]) => campo !== "programa_id").map(([campo, valor]) => `${campo}: ${JSON.stringify(valor)}`).join("; ") || "sin cambios"}`,
          aviso,
        },
      };
    },
    aplicar: (db, actor, objetivo) => escribir(db, actor, objetivo as Objetivo<z.output<E>>),
    creados: sinCreados,
    seDeshace: false,
    comoRevertir: "Se vuelve a guardar con los datos anteriores, que la vista previa muestra en «antes»; para que no envíe nada, se apaga.",
    llaveDeRepetido: llaveDelObjetivo("el programa"),
    lote: SIN_LOTE_POR_PROGRAMA,
    efectoExterno: false,
  };
}

// ───────────────────────────────────────────── reporte de pauta

const argumentosDeReporte = z.object({
  programa_id: programaDelPedido,
  activo: z.boolean().optional().describe("true lo enciende y false lo apaga."),
  grupo: grupo.nullable().optional()
    .describe("Id del grupo de WhatsApp, terminado en @g.us. Null o vacío: el grupo de alertas de Retia, el que Juanito usa por defecto."),
  horas: z.array(hora).optional().describe("Horas en punto de Bogotá (0 a 23) del reporte del día. Es la lista COMPLETA que queda."),
  hora_cierre: hora.nullable().optional().describe("Hora en punto de Bogotá del resumen de cierre, o null para no mandarlo."),
  metricas: z.array(z.enum(METRICAS_DEL_REPORTE)).optional()
    .describe("Métricas que lleva el reporte. Cada una necesita su umbral en la cohorte activa."),
}).strict();

async function vistaDeReporte(db: Db, programId: string) {
  const fila = await reporteDelPrograma(db, programId);
  return {
    activo: fila?.activo ?? false,
    grupo: fila?.destino ?? "el grupo de alertas de Retia (por defecto)",
    horas: (fila?.horas ?? []).map(horaEnPunto),
    hora_cierre: fila?.horaCierre == null ? null : horaEnPunto(fila.horaCierre),
    metricas: (fila?.metricas ?? []).map((metrica) => DEFINICION_METRICAS_OBJETIVO[metrica].nombre),
  };
}

export const guardarReporteMcp = envioPorWhatsapp({
  clave: "guardar_reporte",
  titulo: "Guardar el reporte de pauta por WhatsApp de un programa",
  cuandoUsarla: "Cuando administración enciende, apaga o cambia el reporte de pauta que Juanito manda por WhatsApp: a qué grupo, a qué horas y con qué métricas. Manda solo lo que cambia. Guardar no envía ningún mensaje.",
  argumentos: argumentosDeReporte,
  ejemplo: { horas: [8, 14] },
  nombre: "reporte de pauta por WhatsApp",
  vista: vistaDeReporte,
  async guardar(db, actor, programId, datos) {
    const fila = await reporteDelPrograma(db, programId);
    await guardarReporte(db, actorDeLib(actor), programId, {
      activo: datos.activo ?? fila?.activo ?? false,
      destino: datos.grupo !== undefined ? datos.grupo : fila?.destino ?? null,
      horas: datos.horas ?? fila?.horas ?? [],
      horaCierre: datos.hora_cierre !== undefined ? datos.hora_cierre : fila?.horaCierre ?? null,
      metricas: datos.metricas ?? (fila?.metricas ?? []) as MetricaDelReporte[],
    }, ORIGEN);
  },
  describir: (v) => [
    `queda ${siNo(v.activo)}`,
    `grupo: ${v.grupo}`,
    `manda ${v.metricas.join(", ") || "ninguna métrica"}`,
    // A la hora del cierre solo sale el cierre.
    `reporte del día a las ${v.horas.filter((h) => h !== v.hora_cierre).join(", ") || "ninguna hora"}`,
    v.hora_cierre ? `resumen de cierre a las ${v.hora_cierre}, con un segundo mensaje de las horas de las agendas` : "sin resumen de cierre",
    "hora de Bogotá, de lunes a viernes",
  ].join("; "),
  huella: (db, objetivo, opciones) => huellaDeReporte(db, objetivo.id, opciones?.bloquear),
});

// ───────────────────────────────────────────── cierre de ventas

const argumentosDeCierre = z.object({
  programa_id: programaDelPedido,
  activo: z.boolean().optional().describe("true lo enciende y false lo apaga."),
  grupo: grupo.optional().describe("Id del grupo de ventas, terminado en @g.us. No tiene grupo por defecto."),
}).strict();

async function vistaDeCierre(db: Db, programId: string) {
  const fila = await cierreDeVentasDelPrograma(db, programId);
  return { activo: fila?.activo ?? false, grupo: fila?.destino ?? "" };
}

export const guardarCierreDeVentasMcp = envioPorWhatsapp({
  clave: "guardar_cierre_de_ventas",
  titulo: "Guardar el cierre de ventas por WhatsApp de un programa",
  cuandoUsarla: "Cuando administración enciende, apaga o cambia de grupo el cierre de ventas que Juanito manda cada mañana. La primera vez hace falta el grupo. Guardar no envía ningún mensaje.",
  argumentos: argumentosDeCierre,
  ejemplo: { activo: true, grupo: `${MARCA_DE_EJEMPLO} 120363000000000000@g.us` },
  nombre: "cierre de ventas por WhatsApp",
  vista: vistaDeCierre,
  async guardar(db, actor, programId, datos) {
    const actual = await vistaDeCierre(db, programId);
    await guardarCierreDeVentas(db, actorDeLib(actor), programId, {
      activo: datos.activo ?? actual.activo,
      destino: datos.grupo ?? actual.grupo,
    }, ORIGEN);
  },
  describir: (v) => `queda ${siNo(v.activo)}; grupo: ${v.grupo}; manda las citas, llamadas realizadas y ventas de ayer por closer a las 7:30 a. m. de Bogotá (el lunes trae sábado y domingo)`,
  huella: (db, objetivo, opciones) => huellaDeCierreDeVentas(db, objetivo.id, opciones?.bloquear),
});
