import { asc, eq } from "drizzle-orm";
import { cuentasPublicitarias } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { objetosDePautaDelPrograma } from "@/lib/pauta/objetos-del-programa";
import { opcionesDeCorteDeCanal, type OpcionDeCorte } from "./corte-de-pauta";

/** Lectura liviana compartida por el selector y la validación de la URL; nunca trae datos personales. */
export function opcionesDeCorteDePauta(db: Db, programId: string): Promise<OpcionDeCorte[]> {
  return unaVezPorSolicitud(db, claveDe("opcionesDeCorteDePauta", programId), async () => {
    const [cuentas, objetos] = await Promise.all([
      db.select({ id: cuentasPublicitarias.id, nombre: cuentasPublicitarias.nombre }).from(cuentasPublicitarias)
        .where(eq(cuentasPublicitarias.programId, programId)).orderBy(asc(cuentasPublicitarias.nombre), asc(cuentasPublicitarias.id)),
      objetosDePautaDelPrograma(db, programId).then((filas) => filas
        .map(({ id, nivel, nombre, idMeta }) => ({ id, nivel, nombre, idMeta }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, "en-US") || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))),
    ]);
    return [...opcionesDeCorteDeCanal(), ...cuentas.map((c) => ({ ...c, nivel: "cuenta_meta" as const, idMeta: c.id })), ...objetos];
  });
}
