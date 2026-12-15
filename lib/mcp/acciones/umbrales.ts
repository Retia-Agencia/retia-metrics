import { z } from "zod";
import { configuraPrograma } from "@/lib/auth/roles";
import { huellaDeUmbral, leerUmbralParaAccion, resumenDeUmbral } from "@/lib/catalogo/configuracion-para-accion";
import { leerProgramaParaAccion } from "@/lib/catalogo/skus-para-accion";
import { esquemaUmbral, guardarUmbral, METRICAS_CON_UMBRAL, NOMBRE_DE_METRICA_CON_UMBRAL } from "@/lib/catalogo/umbrales";
import type { Db } from "@/lib/db/tipos";
import type { ActorDeMovimiento } from "@/lib/deals/mover-deal";
import { ensayar } from "./ensayo";
import { sinCreados } from "./creados";
import { programaDelPedido } from "./programa-del-pedido";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { SIN_LOTE_POR_PROGRAMA, llaveDelObjetivo } from "./tipos";

/**
 * Guardar un umbral de alerta por persistencia (ticket 386, configuración, tanda 1). Llama la MISMA función que la sección
 * «Alertas por persistencia» de Programa › Ventas (`guardarUmbral` en `lib/catalogo/umbrales.ts`): validación, reja de
 * programa, molde y rastro en `change_log` con origen mcp viven allá. Capacidad: `configuraPrograma`, la de la pantalla.
 *
 * No declara `creados`: el umbral se identifica por programa y métrica y ninguna otra acción ni lectura recibe su id,
 * así que aunque la primera vez abra la fila no hay nada que encadenar (`TIPOS_DE_CREADO` solo lleva ids que se usan).
 */

const argumentos = z.object({
  programa_id: programaDelPedido,
  metrica: z.enum(METRICAS_CON_UMBRAL).describe("Métrica vigilada: meta_mes (Meta del mes) o meta_cohorte (Meta de la cohorte)."),
  aceptable_porcentaje: z.number().describe("Cumplimiento mínimo aceptable, de 1 a 100: 80 es el 80 % de la meta. La alerta sale cuando queda por debajo."),
  dias_seguidos: z.number().int("Los días son un número entero.").describe("Días hábiles seguidos bajo el aceptable que disparan la alerta, de 1 a 30."),
  activo: z.boolean().default(true).describe("Si la alerta está encendida. Falso la deja guardada pero apagada."),
}).strict();

type Actor = ActorDeMovimiento;

/** Las razones del esquema y, si la ensayo dio otra distinta (permisos, programa), también esa. */
function razonCompleta(datos: z.output<typeof argumentos>, razonDelEnsayo: string): string {
  const delEsquema = todasLasRazones(datos);
  if (!delEsquema) return razonDelEnsayo;
  return delEsquema.includes(razonDelEnsayo) ? delEsquema : `${delEsquema} ${razonDelEnsayo}`;
}

/** Todo lo que está mal en el pedido, no solo la primera razón: así se corrige de una vez. Null si el esquema lo acepta. */
function todasLasRazones(datos: z.output<typeof argumentos>): string | null {
  const resultado = esquemaUmbral.safeParse({ programId: datos.programa_id, metrica: datos.metrica, aceptable: datos.aceptable_porcentaje, diasSeguidos: datos.dias_seguidos });
  return resultado.success ? null : [...new Set(resultado.error.issues.map((issue) => issue.message))].join(" ");
}

/** «80% de cumplimiento, 5 días hábiles seguidos» (como `resumenDeUmbral`): cada número con su etiqueta y unidad, también en un rechazo. */
const fraseDeUmbral = (aceptable: number, dias: number, activo: boolean) =>
  `${aceptable}% de cumplimiento, ${dias} ${dias === 1 ? "día hábil seguido" : "días hábiles seguidos"}${activo ? "" : ", apagado"}`;

interface ObjetivoUmbral extends ObjetivoAccionMcp {
  datos: z.output<typeof argumentos>;
}

function ejecutar(db: Db, actor: Actor, { datos }: ObjetivoUmbral) {
  return guardarUmbral(db, { id: actor.userId, rol: actor.rol }, {
    programId: datos.programa_id,
    metrica: datos.metrica,
    aceptable: datos.aceptable_porcentaje,
    diasSeguidos: datos.dias_seguidos,
    activo: datos.activo,
  }, { origen: "mcp" });
}

export const guardarUmbralMcp: AccionMcp<typeof argumentos, Awaited<ReturnType<typeof ejecutar>>> = {
  clave: "guardar_umbral",
  titulo: "Guardar un umbral de alerta",
  cuandoUsarla: "Cuando administración fija o cambia cuándo avisa la alerta por persistencia de un programa: el cumplimiento mínimo aceptable de la meta del mes o de la cohorte y cuántos días hábiles seguidos por debajo la disparan. Si el programa ya tiene umbral de esa métrica lo cambia; si no, lo crea.",
  argumentos,
  ejemplo: {
    metrica: "meta_mes",
    aceptable_porcentaje: 80,
    dias_seguidos: 5,
    activo: true,
  },
  puede: (contexto) => configuraPrograma(contexto.rol),
  puerta: "ficha", // `guardarUmbral` exige el acceso al programa (`exigirAccesoAlPrograma`).
  objetivoAusente: "No existe ese programa.",
  objetivos: (entrada) => [{ id: entrada.programa_id, datos: entrada }],
  async ubicar(db, objetivo) {
    const programa = await leerProgramaParaAccion(db, objetivo.id);
    return programa ? { programId: programa.id, nombre: programa.nombre, antes: null } : null;
  },
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoUmbral;
    const { datos } = objetivo;
    const actual = await leerUmbralParaAccion(db, datos.programa_id, datos.metrica);
    const prueba = await ensayar(db, (tx) => ejecutar(tx, actor, objetivo));
    const antes = actual ? resumenDeUmbral(actual) : null;
    const despues = prueba.ok ? resumenDeUmbral(prueba.resultado) : null;
    const cambios = antes && despues
      ? ([
        ["aceptable", antes.aceptable, despues.aceptable],
        ["días", antes.dias_seguidos, despues.dias_seguidos],
        ["activo", antes.activo ? "sí" : "no", despues.activo ? "sí" : "no"],
      ] as const).filter(([, viejo, nuevo]) => viejo !== nuevo).map(([campo, viejo, nuevo]) => `${campo}: ${viejo} → ${nuevo}`)
      : [];
    return {
      antes,
      despues,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : razonCompleta(datos, prueba.razon),
      detalle: {
        resumen: despues
          ? `${antes ? "cambiar" : "crear"} el umbral de ${NOMBRE_DE_METRICA_CON_UMBRAL[datos.metrica]}: ${antes ? (cambios.join("; ") || "sin cambios") : `${despues.aceptable}, ${despues.dias_seguidos}${despues.activo ? "" : ", apagado"}`}`
          : `guardar el umbral de ${NOMBRE_DE_METRICA_CON_UMBRAL[datos.metrica]}: ${fraseDeUmbral(datos.aceptable_porcentaje, datos.dias_seguidos, datos.activo)}`,
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeUmbral(db, (objetivo as ObjetivoUmbral).datos.programa_id, (objetivo as ObjetivoUmbral).datos.metrica, opciones?.bloquear),
  aplicar: (db, actor, objetivo) => ejecutar(db, actor, objetivo as ObjetivoUmbral),
  creados: sinCreados,
  seDeshace: false,
  comoRevertir: "Se vuelve a guardar el umbral con los valores anteriores (la vista previa los muestra en «antes»). Si era nuevo («antes» vacío), se apaga guardándolo de nuevo con activo en falso.",
  llaveDeRepetido: llaveDelObjetivo("el programa"),
  lote: SIN_LOTE_POR_PROGRAMA,
  efectoExterno: false,
};
