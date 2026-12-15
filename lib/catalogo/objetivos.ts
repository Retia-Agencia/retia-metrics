import { and, desc, eq, inArray, isNotNull, isNull, lt, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { editaObjetivo, esAdministrador, type Rol } from "@/lib/auth/roles";
import { cohorts, objetivos } from "@/lib/db/schema";
import { esViolacionCheck } from "@/lib/db/errores";
import type { OrigenOperativo } from "@/lib/crm/rastro";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import {
  DEFINICION_METRICAS_OBJETIVO,
  METRICAS_OBJETIVO,
  METRICAS_OFRECIDAS,
  monedaDeMetrica,
  type MetricaObjetivo,
} from "@/lib/objetivos/metricas";
import { moldeDeCatalogo } from "./molde";
import { exigirProgramaEnAlcance } from "./acceso-programa";

export const AREAS_DE_OBJETIVO = ["paid", "organico", "referidos"] as const;

/** El 400 de un objetivo `cupos` (ADR 0151 punto 6): la pantalla y el MCP lo muestran tal cual. */
export const MENSAJE_CUPOS_ES_DEL_SKU = "La meta de cupos es de cada SKU: se fija en el SKU que cuenta como cupo, no como objetivo de la cohorte.";
export type AreaDeObjetivo = (typeof AREAS_DE_OBJETIVO)[number];
type MonedaDeObjetivo = "COP" | "USD";

const numeroDecimal = (nombre: string) =>
  z.coerce
    .number({ message: `${nombre} debe ser un número.` })
    .min(0, `${nombre} no puede ser negativo.`)
    .transform((valor) => valor.toFixed(2));

/** El único esquema de la entidad; altas y ediciones pasan por la misma validación. */
const esquemaEntradaObjetivo = z
  .object({
    cohortId: z.string().uuid("Cohorte inválida."),
    area: z.enum(AREAS_DE_OBJETIVO).nullable(),
    metrica: z.enum(METRICAS_OBJETIVO),
    meta: numeroDecimal("La meta"),
    aceptable: z
      .union([z.literal(""), z.null(), z.undefined(), numeroDecimal("El aceptable")])
      .transform((valor) => (valor === "" || valor === null || valor === undefined ? null : valor)),
  })
  .superRefine((datos, ctx) => {
    const definicion = DEFINICION_METRICAS_OBJETIVO[datos.metrica];
    // ADR 0151 punto 6: la meta de cupos es de cada SKU con cupo (`skus.meta_cupos`), no un objetivo del ciclo. El valor
    // `cupos` sigue en el enum de la base (quitarlo de un enum de Postgres no vale la pena), pero nadie lo escribe ni lo lee.
    if (datos.metrica === "cupos") {
      ctx.addIssue({
        code: "custom",
        path: ["metrica"],
        message: MENSAJE_CUPOS_ES_DEL_SKU,
      });
    }
    // Un porcentaje no pasa de 100, como el aceptable de un umbral (`umbrales.ts`).
    if (definicion.unidad === "porcentaje") {
      for (const campo of ["meta", "aceptable"] as const) {
        if (datos[campo] !== null && Number(datos[campo]) > 100) {
          ctx.addIssue({
            code: "custom",
            path: [campo],
            message: `${campo === "meta" ? "La meta" : "El aceptable"} de ${definicion.nombre} es un porcentaje: va de 0 a 100 %.`,
          });
        }
      }
    }
    if (datos.aceptable !== null) {
      const meta = Number(datos.meta);
      const aceptable = Number(datos.aceptable);
      const ladoIncorrecto = definicion.sentido === "menor_es_mejor" ? aceptable < meta : aceptable > meta;
      if (ladoIncorrecto) {
        ctx.addIssue({
          code: "custom",
          path: ["aceptable"],
          message:
            definicion.sentido === "menor_es_mejor"
              ? "En una métrica de costo, el aceptable debe ser mayor o igual que la meta."
              : "El aceptable debe ser menor o igual que la meta.",
        });
      }
    }
  });

/** El área que de verdad lleva un objetivo: las métricas que no admiten área la guardan siempre como total (null). */
export function areaCanonicaDeObjetivo(metrica: MetricaObjetivo, area: AreaDeObjetivo | null): AreaDeObjetivo | null {
  return DEFINICION_METRICAS_OBJETIVO[metrica].admiteArea ? area : null;
}

/** Moneda y área se derivan de la métrica aunque un cliente viejo todavía las mande. */
const esquemaObjetivo = esquemaEntradaObjetivo.transform((datos) => {
  const definicion = DEFINICION_METRICAS_OBJETIVO[datos.metrica];
  return {
    ...datos,
    area: areaCanonicaDeObjetivo(datos.metrica, datos.area),
    moneda: monedaDeMetrica(datos.metrica),
  };
});

export type EntradaObjetivo = z.input<typeof esquemaObjetivo> & { moneda?: unknown };

export interface ObjetivoDeCohorte {
  id: string;
  cohortId: string;
  area: AreaDeObjetivo | null;
  metrica: MetricaObjetivo;
  meta: number;
  aceptable: number | null;
  moneda: MonedaDeObjetivo | null;
  activo: boolean;
}

type ActorObjetivos = { id: string; rol: Rol };
/** Quién pidió la escritura queda en el rastro: la app por defecto, el MCP cuando lo dice. */
type OpcionesObjetivo = { origen?: OrigenOperativo };
type BaseConTransaccion = { transaction: <T>(fn: (tx: Db) => Promise<T>) => Promise<T> };

function catalogo(db: Db, nota?: string) {
  return moldeDeCatalogo(
    {
      tabla: objetivos,
      nombreTabla: "objetivos",
      esquema: esquemaObjetivo,
      etiqueta: (fila) => {
        const metrica = fila.metrica as MetricaObjetivo;
        const area = fila.area === null ? "total" : String(fila.area);
        return `${DEFINICION_METRICAS_OBJETIVO[metrica]?.nombre ?? metrica} · ${area}${nota ? ` (${nota})` : ""}`;
      },
      nombreEntidad: "un objetivo",
      mensajeDuplicado: "Ya hay un objetivo de esa métrica para esa área en esta cohorte.",
    },
    db,
  );
}

function exigirEdicion(actor: ActorObjetivos, metrica: MetricaObjetivo) {
  if (!editaObjetivo(actor.rol, DEFINICION_METRICAS_OBJETIVO[metrica].dePauta)) {
    throw new ErrorDeApp("Solo quien administra cambia este objetivo.", 403);
  }
}

async function programaDeCohorte(db: Db, cohortId: string): Promise<string> {
  const [cohorte] = await db
    .select({ programId: cohorts.programId })
    .from(cohorts)
    .where(eq(cohorts.id, cohortId));
  if (!cohorte) throw new ErrorDeApp("No existe la cohorte.", 404);
  return cohorte.programId;
}

function aObjetivo(fila: typeof objetivos.$inferSelect): ObjetivoDeCohorte {
  return {
    id: fila.id,
    cohortId: fila.cohortId,
    area: fila.area as AreaDeObjetivo | null,
    metrica: fila.metrica,
    meta: Number(fila.meta),
    aceptable: fila.aceptable === null ? null : Number(fila.aceptable),
    moneda: fila.moneda as MonedaDeObjetivo | null,
    activo: fila.activo,
  };
}

export async function objetivosDeCohortes(db: Db, cohortIds: string[]): Promise<ObjetivoDeCohorte[]> {
  if (cohortIds.length === 0) return [];
  return unaVezPorSolicitud(db, claveDe("objetivosDeCohortes", cohortIds), async () => {
    const filas = await db.select().from(objetivos).where(inArray(objetivos.cohortId, cohortIds));
    return filas.map(aObjetivo);
  });
}

export async function metaActivaDeObjetivo(
  db: Db,
  cohortId: string,
  metrica: MetricaObjetivo,
  area: AreaDeObjetivo | null,
) {
  return unaVezPorSolicitud(db, claveDe("metaActivaDeObjetivo", cohortId, metrica, area), () => db
    .select({ meta: objetivos.meta })
    .from(objetivos)
    .where(and(
      eq(objetivos.cohortId, cohortId),
      eq(objetivos.metrica, metrica),
      area === null ? isNull(objetivos.area) : eq(objetivos.area, area),
      eq(objetivos.activo, true),
    ))
    .limit(1));
}

async function normalizarEscritura<T>(fn: () => Promise<T>): Promise<T> {
  return normalizando(async () => {
    try {
      return await fn();
    } catch (error) {
      if (
        error instanceof ErrorDeApp &&
        error.message === "Ya hay un objetivo de esa métrica para esa área en esta cohorte."
      ) {
        throw new ErrorDeApp(error.message, 400);
      }
      if (error instanceof ErrorDeApp) throw error;
      if (esViolacionCheck(error)) {
        throw new ErrorDeApp("La moneda no corresponde a la métrica del objetivo.", 400);
      }
      throw error;
    }
  });
}

async function crearEnTransaccion(db: Db, actor: ActorObjetivos, input: EntradaObjetivo, nota?: string, origen: OrigenOperativo = "app") {
  const datos = esquemaObjetivo.parse(input);
  if (!METRICAS_OFRECIDAS.includes(datos.metrica)) {
    throw new ErrorDeApp("Esa métrica todavía no tiene quien la lea.", 400);
  }
  return aObjetivo((await catalogo(db, nota).crear(actor.id, datos, origen)) as typeof objetivos.$inferSelect);
}

export async function crearObjetivo(db: Db, actor: ActorObjetivos, input: EntradaObjetivo, opciones: OpcionesObjetivo = {}) {
  return normalizarEscritura(async () => {
    const datos = esquemaObjetivo.parse(input);
    exigirEdicion(actor, datos.metrica);
    await exigirProgramaEnAlcance(db, actor, await programaDeCohorte(db, datos.cohortId), "No puedes cambiar objetivos de este programa.");
    return (db as unknown as BaseConTransaccion).transaction((tx) => crearEnTransaccion(tx, actor, input, undefined, opciones.origen));
  });
}

/**
 * "Guardar" de la pantalla Programa: con `id` edita ese objetivo y sin él crea uno. LA función de la server action y de la
 * acción del MCP; `creado` dice cuál de las dos pasó (el MCP devuelve el id solo de lo que creó).
 */
export async function guardarObjetivo(
  db: Db,
  actor: ActorObjetivos,
  input: EntradaObjetivo & { id?: string },
  opciones: OpcionesObjetivo = {},
): Promise<{ objetivo: ObjetivoDeCohorte; creado: boolean }> {
  if (input.id) return { objetivo: await editarObjetivo(db, actor, input.id, input, opciones), creado: false };
  return { objetivo: await crearObjetivo(db, actor, input, opciones), creado: true };
}

export async function editarObjetivo(db: Db, actor: ActorObjetivos, id: string, input: EntradaObjetivo, opciones: OpcionesObjetivo = {}) {
  return normalizarEscritura(() =>
    (db as unknown as BaseConTransaccion).transaction(async (tx) => {
      const [actual] = await tx.select().from(objetivos).where(eq(objetivos.id, id)).for("update");
      if (!actual) throw new ErrorDeApp("No existe un objetivo con ese id.", 404);
      const datos = esquemaObjetivo.parse(input);
      exigirEdicion(actor, actual.metrica);
      exigirEdicion(actor, datos.metrica);
      await exigirProgramaEnAlcance(tx, actor, await programaDeCohorte(tx, actual.cohortId), "No puedes cambiar objetivos de este programa.");
      await exigirProgramaEnAlcance(tx, actor, await programaDeCohorte(tx, datos.cohortId), "No puedes cambiar objetivos de este programa.");
      if (!METRICAS_OFRECIDAS.includes(datos.metrica)) {
        throw new ErrorDeApp("Esa métrica todavía no tiene quien la lea.", 400);
      }
      return aObjetivo((await catalogo(tx).editar(actor.id, id, datos, opciones.origen)) as typeof objetivos.$inferSelect);
    }),
  );
}

export async function borrarObjetivo(db: Db, actor: ActorObjetivos, id: string, opciones: OpcionesObjetivo = {}) {
  return normalizarEscritura(() =>
    (db as unknown as BaseConTransaccion).transaction(async (tx) => {
      const [actual] = await tx
        .select({ metrica: objetivos.metrica, cohortId: objetivos.cohortId })
        .from(objetivos)
        .where(eq(objetivos.id, id))
        .for("update");
      if (!actual) throw new ErrorDeApp("No existe un objetivo con ese id.", 404);
      exigirEdicion(actor, actual.metrica);
      await exigirProgramaEnAlcance(tx, actor, await programaDeCohorte(tx, actual.cohortId), "No puedes cambiar objetivos de este programa.");
      return catalogo(tx).borrarSiNoSeUso(actor.id, id, opciones.origen);
    }),
  );
}

export async function copiarObjetivos(
  db: Db,
  actor: ActorObjetivos,
  ids: { desdeCohorteId: string; haciaCohorteId: string },
  opciones: OpcionesObjetivo = {},
): Promise<ObjetivoDeCohorte[]> {
  if (!esAdministrador(actor.rol)) {
    throw new ErrorDeApp("Solo quien administra cambia este objetivo.", 403);
  }
  return normalizarEscritura(() =>
    (db as unknown as BaseConTransaccion).transaction(async (tx) => {
      const filasCohorte = await tx
        .select({ id: cohorts.id, programId: cohorts.programId })
        .from(cohorts)
        .where(inArray(cohorts.id, [ids.desdeCohorteId, ids.haciaCohorteId]));
      const desde = filasCohorte.find((fila) => fila.id === ids.desdeCohorteId);
      const hacia = filasCohorte.find((fila) => fila.id === ids.haciaCohorteId);
      if (!desde || !hacia) throw new ErrorDeApp("No existe una de las cohortes.", 404);
      if (desde.id === hacia.id) throw new ErrorDeApp("Origen y destino son la misma cohorte: elige otra de la que copiar.", 400);
      if (desde.programId !== hacia.programId) {
        throw new ErrorDeApp("Solo se pueden copiar objetivos entre cohortes del mismo programa.", 400);
      }
      await exigirProgramaEnAlcance(tx, actor, desde.programId, "No puedes cambiar objetivos de este programa.");
      const [conteo] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(objetivos)
        .where(eq(objetivos.cohortId, ids.haciaCohorteId));
      if (Number(conteo?.n ?? 0) > 0) {
        throw new ErrorDeApp("La cohorte de destino ya tiene objetivos.", 400);
      }
      // Solo las métricas que alguien lee: un `cupos` heredado de antes de ADR 0151 se queda en su ciclo, no tumba la copia.
      const origen = await tx
        .select()
        .from(objetivos)
        .where(and(
          eq(objetivos.cohortId, ids.desdeCohorteId),
          eq(objetivos.activo, true),
          inArray(objetivos.metrica, [...METRICAS_OFRECIDAS]),
        ));
      const copiados: ObjetivoDeCohorte[] = [];
      for (const fila of origen) {
        copiados.push(
          await crearEnTransaccion(tx, actor, {
            cohortId: ids.haciaCohorteId,
            area: fila.area as AreaDeObjetivo | null,
            metrica: fila.metrica,
            meta: fila.meta,
            aceptable: fila.aceptable,
          }, undefined, opciones.origen),
        );
      }
      return copiados;
    }),
  );
}

/**
 * ADR 0141: los umbrales (calidad del gasto) que un ciclo nuevo hereda; agendas e inversión son del tamaño de cada ciclo.
 * `cupos` no se hereda ni se escribe: la meta de cupos es de cada SKU (ADR 0151 punto 6).
 */
const METRICAS_HEREDABLES: readonly MetricaObjetivo[] = [
  "costo_por_agenda",
  "costo_por_venta",
  "roas",
  "conversion_agenda_venta",
];

export interface HerenciaDeUmbrales {
  desde: string;
  metricas: string[];
}

/**
 * Dentro de la transacción que crea el ciclo (`tx` ya abierta, actor real): copia los umbrales activos del ciclo
 * anterior del programa, el de ventana más reciente que empieza ANTES del nuevo (un ciclo atrasado no hereda de uno
 * posterior). Cada fila pasa por el esquema y el molde, y su rastro dice "heredado de C<N>". Nunca inventa un valor.
 * La moneda la deriva el esquema de la métrica (`monedaDeMetrica`), igual que en cualquier alta.
 */
export async function heredarUmbrales(
  tx: Db,
  actor: ActorObjetivos,
  ids: { programId: string; cohortIdNuevo: string; inicioVentasNuevo: string },
): Promise<HerenciaDeUmbrales | null> {
  const [anterior] = await tx
    .select({ id: cohorts.id, codigo: cohorts.codigo })
    .from(cohorts)
    .where(and(
      eq(cohorts.programId, ids.programId),
      ne(cohorts.id, ids.cohortIdNuevo),
      isNotNull(cohorts.fechaCierreVentas),
      lt(cohorts.fechaInicioVentas, ids.inicioVentasNuevo),
    ))
    .orderBy(desc(cohorts.fechaInicioVentas), desc(cohorts.fechaCierreVentas))
    .limit(1);
  if (!anterior) return null;
  const origen = await tx
    .select()
    .from(objetivos)
    .where(and(
      eq(objetivos.cohortId, anterior.id),
      eq(objetivos.activo, true),
      inArray(objetivos.metrica, [...METRICAS_HEREDABLES]),
    ));
  if (origen.length === 0) return null;
  for (const fila of origen) {
    await crearEnTransaccion(tx, actor, {
      cohortId: ids.cohortIdNuevo,
      area: fila.area as AreaDeObjetivo | null,
      metrica: fila.metrica,
      meta: fila.meta,
      aceptable: fila.aceptable,
    }, `heredado de ${anterior.codigo}`);
  }
  const metricas = [...new Set(origen.map((f) => DEFINICION_METRICAS_OBJETIVO[f.metrica]?.nombre ?? f.metrica))];
  return { desde: anterior.codigo, metricas };
}
