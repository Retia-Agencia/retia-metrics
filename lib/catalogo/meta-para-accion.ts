import { eq, and } from "drizzle-orm";
import { cuentasPublicitarias, integraciones } from "@/lib/db/schema";
import { huellaDeEstado } from "@/lib/db/huella";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { leerCuentasDelPrograma, type CuentaDelPrograma } from "./meta";

/**
 * Lecturas de las cuentas de Meta de un programa para las acciones del MCP: la cuenta que alguien nombró y la huella que
 * detecta un cambio entre la vista previa y el sí. Ninguna lee los secretos de la integración.
 */

/** La cuenta del programa que alguien nombró: por su nombre, su número en Meta o su id. */
export async function resolverCuentaParaAccion(db: Db, programId: string, pedida: string): Promise<CuentaDelPrograma> {
  const cuentas = await leerCuentasDelPrograma(db, programId);
  const buscada = pedida.trim().toLowerCase();
  const exacta = cuentas.find((cuenta) => cuenta.id === buscada || cuenta.idMeta === buscada);
  if (exacta) return exacta;
  const porNombre = cuentas.filter((cuenta) => cuenta.nombre.toLowerCase() === buscada);
  if (porNombre.length === 1) return porNombre[0];
  const lista = (porNombre.length > 1 ? porNombre : cuentas).map((cuenta) => `${cuenta.nombre} (${cuenta.idMeta})`).join(", ");
  throw porNombre.length > 1
    ? new ErrorDeApp(`Hay varias cuentas con ese nombre; di su número: ${lista}.`, 409)
    : new ErrorDeApp(`No hay una cuenta «${pedida}» en este programa. Cuentas del programa: ${lista || "ninguna"}.`, 404);
}

/**
 * Las cuentas del programa, cuándo cambió su conexión con Meta y, al vincular, dónde está ya la cuenta pedida. Sin las
 * fechas de sincronización: el cron las mueve solo.
 */
export async function huellaDeCuentasMeta(
  db: Db,
  programId: string,
  { idMeta, bloquear }: { idMeta?: string; bloquear?: true } = {},
): Promise<string> {
  if (bloquear) {
    await db.select({ id: cuentasPublicitarias.id }).from(cuentasPublicitarias)
      .where(eq(cuentasPublicitarias.programId, programId)).orderBy(cuentasPublicitarias.id).for("update");
  }
  const cuentas = await leerCuentasDelPrograma(db, programId);
  const [conexion] = await db.select({ actualizadaEn: integraciones.updatedAt }).from(integraciones)
    .where(and(eq(integraciones.programId, programId), eq(integraciones.tipo, "meta")));
  const [vinculo] = idMeta
    ? await db.select({ programId: cuentasPublicitarias.programId }).from(cuentasPublicitarias).where(eq(cuentasPublicitarias.idMeta, idMeta))
    : [];
  return huellaDeEstado({
    cuentas: cuentas.sort((a, b) => a.id.localeCompare(b.id)),
    conexion: conexion?.actualizadaEn.toISOString() ?? null,
    vinculo: vinculo?.programId ?? null,
  });
}
