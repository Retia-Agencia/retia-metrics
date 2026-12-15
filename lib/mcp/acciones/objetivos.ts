import { createHash } from "node:crypto";
import { z } from "zod";
import { esAdministrador } from "@/lib/auth/roles";
import {
  AREAS_DE_OBJETIVO,
  areaCanonicaDeObjetivo,
  borrarObjetivo,
  copiarObjetivos,
  guardarObjetivo,
  MENSAJE_CUPOS_ES_DEL_SKU,
} from "@/lib/catalogo/objetivos";
import {
  huellaDeCopiaDeObjetivos,
  huellaDeObjetivoParaAccion,
  leerCohorteParaAccion,
  leerObjetivoPorClaveParaAccion,
  resumenDeObjetivo,
  valorDeObjetivoConUnidad,
} from "@/lib/catalogo/configuracion-para-accion";
import type { Db } from "@/lib/db/tipos";
import type { ActorDeMovimiento } from "@/lib/deals/mover-deal";
import { ErrorDeApp } from "@/lib/errors";
import { DEFINICION_METRICAS_OBJETIVO, METRICAS_OBJETIVO } from "@/lib/objetivos/metricas";
import { editaObjetivosEnMcp } from "./capacidad";
import { ensayar } from "./ensayo";
import { sinCreados, type CreadoMcp } from "./creados";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { EN_LOTE, EN_LOTE_NOMBRANDO_CADA_FILA, llaveDelObjetivo } from "./tipos";

/**
 * Acciones de objetivos del programa del MCP (ticket 386, configuración, tanda 1). Llaman las MISMAS funciones que la
 * pestaña Programa (`lib/catalogo/objetivos.ts`): validación, reja de programa, molde y rastro en
 * `change_log` (con origen mcp) viven allá. Aquí solo se decide quién puede, de qué programa es el objetivo y qué se
 * muestra antes de confirmar.
 *
 * Capacidad: la de la pantalla. Guardar y quitar, `editaObjetivo` (administración, y el paid trafficker solo en las
 * métricas de pauta: esa mitad la decide `lib/catalogo/objetivos.ts` en cada fila); copiar, `esAdministrador`.
 *
 * Un objetivo se pide por lo que lo identifica ante una persona (cohorte, métrica y área), no por un id: ninguna lectura
 * del MCP lista ids de objetivos y el índice único de la tabla ya garantiza que esa clave nombra una sola fila. El
 * objetivo de guardar y quitar es esa clave (`idDeObjetivo`), con su propia huella: un lote de varias métricas de la misma
 * cohorte no se toma como un registro repetido.
 */

type Actor = ActorDeMovimiento;
const ORIGEN = { origen: "mcp" } as const;

const clave = {
  cohorte_id: z.string().uuid("Cohorte inválida.").describe("Cohorte (ciclo) a la que pertenece el objetivo."),
  metrica: z.enum(METRICAS_OBJETIVO, { error: (issue) => (issue.input === "cupos" ? MENSAJE_CUPOS_ES_DEL_SKU : undefined) }).exclude(["cupos"]).describe("Métrica del objetivo: costo_por_agenda, roas, conversion_agenda_venta, agendas, inversion o costo_por_venta. La meta de cupos no es un objetivo: es de cada SKU con cupo."),
  area: z.enum(AREAS_DE_OBJETIVO).nullable().default(null)
    .describe("Área del objetivo: paid, organico o referidos. Sin área (null) es el objetivo total; solo las métricas que admiten área la usan."),
};

/** La clave de búsqueda con el área que la tabla guarda de verdad (la misma regla del esquema): `paid` en una métrica sin área es el total. */
const claveDe = (datos: { cohorte_id: string; metrica: z.output<z.ZodObject<typeof clave>>["metrica"]; area: z.output<z.ZodObject<typeof clave>>["area"] }) =>
  ({ cohortId: datos.cohorte_id, metrica: datos.metrica, area: areaCanonicaDeObjetivo(datos.metrica, datos.area) });

/**
 * El id opaco del objetivo en `preparar_accion`: la clave cohorte, métrica y área canónica como UUID (versión 8, la de uso
 * propio), porque crear no tiene fila todavía. Dos filas de un lote con la misma clave son el mismo objetivo.
 */
function idDeObjetivo(datos: Parameters<typeof claveDe>[0]): string {
  const { cohortId, metrica, area } = claveDe(datos);
  const hex = createHash("sha256").update(`objetivo:${cohortId.toLowerCase()}:${metrica}:${area ?? "total"}`).digest("hex");
  const variante = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variante}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const actorDeLib = (actor: Actor) => ({ id: actor.userId, rol: actor.rol });

async function cohorteDelPrograma(db: Db, cohortId: string, programId?: string) {
  const cohorte = await leerCohorteParaAccion(db, cohortId);
  if (!cohorte || (programId && cohorte.programId !== programId)) throw new ErrorDeApp("No existe esa cohorte en este programa.", 404);
  return cohorte;
}

async function ubicarCohorte(db: Db, cohortId: string) {
  const cohorte = await leerCohorteParaAccion(db, cohortId);
  return cohorte ? { programId: cohorte.programId, nombre: `Cohorte ${cohorte.codigo}`, antes: null } : null;
}

// ───────────────────────────────────────────── guardar

const argumentosGuardar = z.object({
  ...clave,
  meta: z.number().describe("La meta, el valor del semáforo verde, en la unidad de la métrica (COP en las de costo e inversión, veces en ROAS, % en conversión, conteo en agendas)."),
  aceptable: z.number().nullable().optional()
    .describe("El valor del semáforo amarillo, en la misma unidad. En una métrica de costo debe ser mayor o igual que la meta; en las demás, menor o igual. Si no lo mandas, el objetivo conserva el que tenga; null lo quita."),
}).strict();

interface ObjetivoGuardar extends ObjetivoAccionMcp {
  datos: z.output<typeof argumentosGuardar>;
}

/** Con el objetivo existente (misma cohorte, métrica y área) lo edita; si no, lo crea: la misma regla de «Guardar» de la pantalla. */
async function ejecutarGuardar(db: Db, actor: Actor, { datos }: ObjetivoGuardar) {
  const existente = await leerObjetivoPorClaveParaAccion(db, claveDe(datos));
  return guardarObjetivo(db, actorDeLib(actor), {
    ...(existente ? { id: existente.id } : {}),
    cohortId: datos.cohorte_id,
    area: datos.area,
    metrica: datos.metrica,
    meta: datos.meta,
    aceptable: datos.aceptable === undefined && existente?.aceptable != null ? Number(existente.aceptable) : datos.aceptable ?? null,
  }, ORIGEN);
}

export const guardarObjetivoMcp: AccionMcp<typeof argumentosGuardar, Awaited<ReturnType<typeof ejecutarGuardar>>> = {
  clave: "guardar_objetivo",
  titulo: "Guardar un objetivo de la cohorte",
  cuandoUsarla: "Cuando alguien con permiso fija o cambia el objetivo de una métrica de una cohorte (el verde y, si quiere, el amarillo). Si ya hay objetivo de esa cohorte, métrica y área lo cambia; si no, lo crea. La meta de cupos no se fija aquí: es de cada SKU con cupo. Para borrarlo usa quitar_objetivo.",
  argumentos: argumentosGuardar,
  ejemplo: {
    cohorte_id: "00000000-0000-4000-8000-000000000000",
    metrica: "roas",
    area: "paid",
    meta: 4,
    aceptable: 3,
  },
  puede: editaObjetivosEnMcp,
  // La pestaña Programa abre el programa con `programaDeLaFichaPorSlug` (también inactivos para quien administra), no por la operación.
  puerta: "ficha",
  objetivoAusente: "No existe esa cohorte en este programa.",
  objetivos: (entrada) => [{ id: idDeObjetivo(entrada), datos: entrada }],
  ubicar: (db, objetivo) => ubicarCohorte(db, (objetivo as ObjetivoGuardar | ObjetivoQuitar).datos.cohorte_id),
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoGuardar;
    const { datos } = objetivo;
    const existente = await leerObjetivoPorClaveParaAccion(db, claveDe(datos));
    const cohorte = await leerCohorteParaAccion(db, datos.cohorte_id);
    const prueba = await ensayar(db, (tx) => ejecutarGuardar(tx, actor, objetivo));
    const antes = existente ? resumenDeObjetivo(existente) : null;
    const despues = prueba.ok ? resumenDeObjetivo(prueba.resultado.objetivo) : null;
    const nombre = DEFINICION_METRICAS_OBJETIVO[datos.metrica].nombre;
    // Sin ensayo (rechazado) se dice lo pedido, para que la razón se lea junto al valor.
    const cambio = despues
      ? `verde ${antes && antes.verde !== despues.verde ? `${antes.verde} → ` : ""}${despues.verde}`
        + (despues.amarillo
          ? `, amarillo ${antes?.amarillo && antes.amarillo !== despues.amarillo ? `${antes.amarillo} → ` : ""}${despues.amarillo}`
          : antes?.amarillo ? `, se quita el amarillo (${antes.amarillo})` : "")
      : `verde ${valorDeObjetivoConUnidad(datos.metrica, datos.meta)}${datos.aceptable != null ? `, amarillo ${valorDeObjetivoConUnidad(datos.metrica, datos.aceptable)}` : ""}`;
    return {
      antes,
      despues,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: `${existente ? "cambiar" : "crear"} el objetivo ${nombre} (${antes?.area ?? despues?.area ?? "Total"}) de la cohorte ${cohorte?.codigo ?? ""}: ${cambio}`,
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeObjetivoParaAccion(db, claveDe((objetivo as ObjetivoGuardar | ObjetivoQuitar).datos), opciones?.bloquear),
  aplicar: (db, actor, objetivo) => ejecutarGuardar(db, actor, objetivo as ObjetivoGuardar),
  // Solo lo que se crea: editar uno existente no abre fila (el objetivo se vuelve a pedir por cohorte, métrica y área).
  creados: (hecho): CreadoMcp[] => (hecho.creado ? [{ tipo: "objetivo", id: hecho.objetivo.id }] : []),
  seDeshace: false,
  comoRevertir: "Se vuelve a guardar el objetivo con el valor anterior (la vista previa lo muestra en «antes»). Si no existía («antes» vacío), se quita con quitar_objetivo.",
  llaveDeRepetido: llaveDelObjetivo("el objetivo"),
  lote: EN_LOTE_NOMBRANDO_CADA_FILA,
  efectoExterno: false,
};

// ───────────────────────────────────────────── quitar

const argumentosQuitar = z.object(clave).strict();

interface ObjetivoQuitar extends ObjetivoAccionMcp {
  datos: z.output<typeof argumentosQuitar>;
}

async function ejecutarQuitar(db: Db, actor: Actor, { datos }: ObjetivoQuitar) {
  const existente = await leerObjetivoPorClaveParaAccion(db, claveDe(datos), true);
  if (!existente) throw new ErrorDeApp("No hay un objetivo de esa métrica y área en esta cohorte. Los objetivos que sí existen se ven con consultar_datos sobre la tabla objetivos (mcp_tablas).", 404);
  return borrarObjetivo(db, actorDeLib(actor), existente.id, ORIGEN);
}

export const quitarObjetivoMcp: AccionMcp<typeof argumentosQuitar, Awaited<ReturnType<typeof ejecutarQuitar>>> = {
  clave: "quitar_objetivo",
  titulo: "Quitar un objetivo de la cohorte",
  cuandoUsarla: "Cuando alguien con permiso retira el objetivo de una métrica de una cohorte. Borra la fila (queda en el historial de cambios) y no se puede deshacer; para dejarlo con otro valor usa guardar_objetivo.",
  argumentos: argumentosQuitar,
  ejemplo: {
    cohorte_id: "00000000-0000-4000-8000-000000000000",
    metrica: "roas",
    area: "paid",
  },
  puede: editaObjetivosEnMcp,
  // La pestaña Programa abre el programa con `programaDeLaFichaPorSlug` (también inactivos para quien administra), no por la operación.
  puerta: "ficha",
  objetivoAusente: "No existe esa cohorte en este programa.",
  objetivos: (entrada) => [{ id: idDeObjetivo(entrada), datos: entrada }],
  ubicar: (db, objetivo) => ubicarCohorte(db, (objetivo as ObjetivoGuardar | ObjetivoQuitar).datos.cohorte_id),
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoQuitar;
    const { datos } = objetivo;
    const existente = await leerObjetivoPorClaveParaAccion(db, claveDe(datos));
    const cohorte = await leerCohorteParaAccion(db, datos.cohorte_id);
    const prueba = await ensayar(db, (tx) => ejecutarQuitar(tx, actor, objetivo));
    const antes = existente ? resumenDeObjetivo(existente) : null;
    return {
      antes,
      despues: null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      aviso: "Quitar un objetivo lo borra y no se puede deshacer; para recuperarlo hay que volver a guardarlo.",
      detalle: {
        resumen: `quitar el objetivo ${DEFINICION_METRICAS_OBJETIVO[datos.metrica].nombre} (${antes?.area ?? "Total"}) de la cohorte ${cohorte?.codigo ?? ""}${antes ? `, que hoy es verde ${antes.verde}` : ""}`,
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeObjetivoParaAccion(db, claveDe((objetivo as ObjetivoGuardar | ObjetivoQuitar).datos), opciones?.bloquear),
  aplicar: (db, actor, objetivo) => ejecutarQuitar(db, actor, objetivo as ObjetivoQuitar),
  creados: sinCreados,
  seDeshace: false,
  comoRevertir: "Se guarda de nuevo el objetivo con el valor que tenía.",
  llaveDeRepetido: llaveDelObjetivo("el objetivo"),
  lote: EN_LOTE_NOMBRANDO_CADA_FILA,
  efectoExterno: false,
};

// ───────────────────────────────────────────── copiar

const argumentosCopiar = z.object({
  desde_cohorte_id: z.string().uuid("Cohorte inválida.").describe("Cohorte de la que se copian los objetivos activos."),
  hacia_cohorte_id: z.string().uuid("Cohorte inválida.").describe("Cohorte que recibe la copia; tiene que ser del mismo programa y no tener objetivos todavía."),
}).strict();

interface ObjetivoCopiar extends ObjetivoAccionMcp {
  desdeCohorteId: string;
}

async function ejecutarCopiar(db: Db, actor: Actor, objetivo: ObjetivoCopiar) {
  // El programa es frontera: una cohorte de otro programa responde igual que una inexistente, sin decir que existe.
  const hacia = await cohorteDelPrograma(db, objetivo.id);
  await cohorteDelPrograma(db, objetivo.desdeCohorteId, hacia.programId);
  return copiarObjetivos(db, actorDeLib(actor), { desdeCohorteId: objetivo.desdeCohorteId, haciaCohorteId: objetivo.id }, ORIGEN);
}

export const copiarObjetivosMcp: AccionMcp<typeof argumentosCopiar, Awaited<ReturnType<typeof ejecutarCopiar>>> = {
  clave: "copiar_objetivos",
  titulo: "Copiar los objetivos de otra cohorte",
  cuandoUsarla: "Cuando administración quiere partir de los objetivos de una cohorte anterior en una cohorte nueva del mismo programa que aún no tiene ninguno. Copia solo los activos, con los mismos valores; después se ajustan con guardar_objetivo.",
  argumentos: argumentosCopiar,
  ejemplo: {
    desde_cohorte_id: "00000000-0000-4000-8000-000000000001",
    hacia_cohorte_id: "00000000-0000-4000-8000-000000000000",
  },
  puede: (contexto) => esAdministrador(contexto.rol),
  puerta: "ficha", // `copiarObjetivos` exige el programa en alcance.
  objetivoAusente: "No existe esa cohorte en este programa.",
  objetivos: (entrada) => [{ id: entrada.hacia_cohorte_id, desdeCohorteId: entrada.desde_cohorte_id }],
  ubicar: (db, objetivo) => ubicarCohorte(db, objetivo.id),
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoCopiar;
    const prueba = await ensayar(db, (tx) => ejecutarCopiar(tx, actor, objetivo));
    const copiados = prueba.ok ? prueba.resultado.map((fila) => resumenDeObjetivo(fila)) : null;
    // Mismo cerco que `ejecutarCopiar`: el código de una cohorte de otro programa no se nombra.
    const hacia = await cohorteDelPrograma(db, objetivo.id).catch(() => null);
    const desde = hacia ? await cohorteDelPrograma(db, objetivo.desdeCohorteId, hacia.programId).catch(() => null) : null;
    return {
      antes: null,
      despues: copiados ? { objetivos_que_se_crean: copiados } : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: `copiar ${copiados?.length ?? 0} objetivos de ${desde ? `la cohorte ${desde.codigo}` : "una cohorte que no es de este programa"} a ${hacia ? `la cohorte ${hacia.codigo}` : "la cohorte pedida"}`,
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeCopiaDeObjetivos(
    db,
    { desdeCohorteId: (objetivo as ObjetivoCopiar).desdeCohorteId, haciaCohorteId: objetivo.id },
    opciones?.bloquear,
  ),
  aplicar: (db, actor, objetivo) => ejecutarCopiar(db, actor, objetivo as ObjetivoCopiar),
  creados: (copiados): CreadoMcp[] => copiados.map((fila) => ({ tipo: "objetivo", id: fila.id })),
  seDeshace: false,
  llaveDeRepetido: llaveDelObjetivo("la cohorte"),
  lote: EN_LOTE,
  efectoExterno: false,
};
