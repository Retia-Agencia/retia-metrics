import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import {
  cuentasPublicitarias,
  programs,
} from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import { cuentasVisibles, type CuentaVisibleMeta } from "@/lib/pauta/meta-api";
import { tokenMeta } from "@/lib/integraciones";
import { MONEDAS_GUARDADAS } from "@/lib/monedas";
import { esAdministrador, type Rol } from "@/lib/auth/roles";
import type { OrigenOperativo } from "@/lib/crm/rastro";
import { exigirAccesoAlPrograma } from "./acceso-programa";
import { moldeDeCatalogo, type FilaCatalogo } from "./molde";

type FetchMeta = typeof globalThis.fetch;

const esquemaIdMeta = z.string().trim().min(1, "La cuenta de Meta es obligatoria.");

const esquemaCuenta = z.object({
  idMeta: esquemaIdMeta,
  programId: z.string().uuid("Programa inválido."),
  nombre: z.string().trim().min(1),
  moneda: z.string().trim().min(1),
  zonaHoraria: z.string().trim().min(1),
});

function catalogoCuentas(db: Db, mensajeDuplicado = "Esa cuenta de Meta ya está vinculada.") {
  return moldeDeCatalogo(
    {
      tabla: cuentasPublicitarias,
      nombreTabla: "cuentas_publicitarias",
      esquema: esquemaCuenta,
      etiqueta: (fila) => String(fila.nombre),
      nombreEntidad: "una cuenta de Meta",
      mensajeDuplicado,
    },
    db,
  );
}

export interface CuentaDisponibleMeta extends CuentaVisibleMeta {
  /** Por qué no se puede vincular, o null si se puede. */
  motivoNoVinculable: string | null;
}

/** La base rechaza otra moneda (`cuentas_publicitarias_moneda_chk`): se dice antes de llegar a ella. */
function motivoDeMoneda(moneda: string): string | null {
  return (MONEDAS_GUARDADAS as readonly string[]).includes(moneda)
    ? null
    : `gasta en ${moneda} y el CRM solo admite cuentas en ${MONEDAS_GUARDADAS.join(" o ")}`;
}

/** Cuentas que Meta muestra y que todavía no pertenecen a ningún programa. */
export async function cuentasDisponibles(
  db: Db,
  programId: string,
  f: FetchMeta = globalThis.fetch,
): Promise<CuentaDisponibleMeta[]> {
  return cuentasSinVincular(db, await cuentasVisibles(await tokenMeta(db, programId), f));
}

/** De las cuentas ya leídas de Meta, las que no son de ningún programa. No llama a Meta. */
export async function cuentasSinVincular(db: Db, visibles: readonly CuentaVisibleMeta[]): Promise<CuentaDisponibleMeta[]> {
  const vinculadas = await db.select({ idMeta: cuentasPublicitarias.idMeta }).from(cuentasPublicitarias);
  const ids = new Set(vinculadas.map((cuenta) => cuenta.idMeta));
  return visibles
    .filter((cuenta) => !ids.has(cuenta.idMeta))
    .map((cuenta) => ({ ...cuenta, motivoNoVinculable: motivoDeMoneda(cuenta.moneda) }));
}

async function programaDeCuenta(db: Db, idMeta: string): Promise<string | null> {
  const [fila] = await db
    .select({ programa: programs.nombre })
    .from(cuentasPublicitarias)
    .innerJoin(programs, eq(programs.id, cuentasPublicitarias.programId))
    .where(eq(cuentasPublicitarias.idMeta, idMeta));
  return fila?.programa ?? null;
}

export type ActorDeCuentaMeta = { id: string; rol: Rol };

/** Quién toca las cuentas de Meta de un programa: la pestaña Programa y el MCP preguntan aquí. */
export async function exigirAdministraElPrograma(db: Db, actor: ActorDeCuentaMeta, programaId: string): Promise<void> {
  if (!esAdministrador(actor.rol)) throw new ErrorDeApp("No autorizado.", 403);
  // `exigirAccesoAlPrograma` y no `programaEnAlcance`: la cuenta de Meta se vincula también
  // mientras el programa está inactivo, en su recorrido de configuración (ADR 0094 punto 4, ADR 0132).
  await exigirAccesoAlPrograma(db, actor, programaId, "No autorizado para este programa.");
}

/** Las cuentas que ve el token del programa, para quien puede vincularlas. */
export async function cuentasDeMetaParaVincular(
  db: Db, actor: ActorDeCuentaMeta, programaId: string, f: FetchMeta = globalThis.fetch,
): Promise<CuentaVisibleMeta[]> {
  await exigirAdministraElPrograma(db, actor, programaId);
  return cuentasVisibles(await tokenMeta(db, programaId), f);
}

/**
 * Vincula sólo una cuenta que el token ve; Meta decide sus datos descriptivos. Quien escribe dentro de una transacción trae
 * `visibles` ya leídas con `cuentasDeMetaParaVincular`, y entonces aquí no hay red.
 */
export async function vincularCuenta(
  db: Db,
  actor: ActorDeCuentaMeta,
  programaId: string,
  idMeta: string,
  { origen, f, visibles }: { origen?: OrigenOperativo; f?: FetchMeta; visibles?: readonly CuentaVisibleMeta[] } = {},
): Promise<FilaCatalogo> {
  return normalizando(async () => {
    await exigirAdministraElPrograma(db, actor, programaId);
    const cuentaId = esquemaIdMeta.parse(idMeta);
    const cuenta = (visibles ?? await cuentasVisibles(await tokenMeta(db, programaId), f)).find((visible) => visible.idMeta === cuentaId);
    if (!cuenta) throw new ErrorDeApp("Esa cuenta no la ve el token de Meta.", 422);

    const programaExistente = await programaDeCuenta(db, cuentaId);
    if (programaExistente) {
      throw new ErrorDeApp(`Esa cuenta ya está vinculada a ${programaExistente}.`, 409);
    }
    const motivo = motivoDeMoneda(cuenta.moneda);
    if (motivo) throw new ErrorDeApp(`Esa cuenta ${motivo}.`, 422);
    try {
      return await catalogoCuentas(db).crear(actor.id, { ...cuenta, programId: programaId }, origen);
    } catch (error) {
      // El prechequeo da el mensaje normal; esta segunda lectura cubre la carrera que
      // cierre el índice único entre el SELECT y el INSERT del molde.
      if (error instanceof ErrorDeApp && error.status === 409) {
        const programa = await programaDeCuenta(db, cuentaId);
        if (programa) throw new ErrorDeApp(`Esa cuenta ya está vinculada a ${programa}.`, 409);
      }
      throw error;
    }
  });
}

async function exigirCuentaDelPrograma(db: Db, id: string, programaId: string): Promise<void> {
  const [cuenta] = await db
    .select({ id: cuentasPublicitarias.id })
    .from(cuentasPublicitarias)
    .where(
      and(
        eq(cuentasPublicitarias.id, id),
        eq(cuentasPublicitarias.programId, programaId),
      ),
    );
  if (!cuenta) throw new ErrorDeApp("No existe una cuenta de Meta con ese id en el programa.", 404);
}

export async function activarCuenta(
  db: Db,
  actor: ActorDeCuentaMeta,
  programaId: string,
  id: string,
  origen?: OrigenOperativo,
): Promise<FilaCatalogo> {
  await exigirAdministraElPrograma(db, actor, programaId);
  await exigirCuentaDelPrograma(db, id, programaId);
  return catalogoCuentas(db).reactivar(actor.id, id, origen);
}

export async function desactivarCuenta(
  db: Db,
  actor: ActorDeCuentaMeta,
  programaId: string,
  id: string,
  origen?: OrigenOperativo,
): Promise<FilaCatalogo> {
  await exigirAdministraElPrograma(db, actor, programaId);
  await exigirCuentaDelPrograma(db, id, programaId);
  return catalogoCuentas(db).desactivar(actor.id, id, origen);
}

export interface CuentaDelPrograma {
  id: string;
  idMeta: string;
  nombre: string;
  moneda: string;
  zonaHoraria: string;
  activo: boolean;
  zonaDistintaDeBogota: boolean;
}

export async function cuentasDelPrograma(db: Db, programaId: string): Promise<CuentaDelPrograma[]> {
  return unaVezPorSolicitud(db, claveDe("cuentasDelPrograma", programaId), () => leerCuentasDelPrograma(db, programaId));
}

/** Sin memo: para quien escribe y relee en el mismo pedido. */
export async function leerCuentasDelPrograma(db: Db, programaId: string): Promise<CuentaDelPrograma[]> {
  const filas = await db
    .select({
      id: cuentasPublicitarias.id,
      idMeta: cuentasPublicitarias.idMeta,
      nombre: cuentasPublicitarias.nombre,
      moneda: cuentasPublicitarias.moneda,
      zonaHoraria: cuentasPublicitarias.zonaHoraria,
      activo: cuentasPublicitarias.activo,
    })
    .from(cuentasPublicitarias)
    .where(and(eq(cuentasPublicitarias.programId, programaId)))
    .orderBy(asc(cuentasPublicitarias.nombre));
  return filas.map((fila) => ({
    ...fila,
    zonaDistintaDeBogota: fila.zonaHoraria !== "America/Bogota",
  }));
}
