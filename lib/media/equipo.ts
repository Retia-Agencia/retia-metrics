import { and, asc, eq, inArray } from "drizzle-orm";
import { ROLES, type Rol } from "@/lib/auth/roles";
import { users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";

/** Las personas activas de una capacidad (`editaPiezas`, `subeCrudos`): a quién se le puede dar trabajo de media. */
type Capacidad = (rol: Rol) => boolean;
export type Persona = { id: string; nombre: string };

const activaCon = (puede: Capacidad) => and(eq(users.activo, true), inArray(users.rol, ROLES.filter(puede)));
const columnas = { id: users.id, nombre: users.nombre, email: users.email };
const aPersona = (fila: { id: string; nombre: string | null; email: string }): Persona => ({ id: fila.id, nombre: fila.nombre ?? fila.email });

export async function personasActivas(db: Db, puede: Capacidad): Promise<Persona[]> {
  return (await db.select(columnas).from(users).where(activaCon(puede)).orderBy(asc(users.nombre), asc(users.email))).map(aPersona);
}

/** Con su fila bloqueada hasta que termine la transacción: lo que se escribe sobre ella va de a uno. */
export async function tomarPersonaActiva(tx: Db, id: string, puede: Capacidad, siNoEsta: string): Promise<Persona> {
  const [persona] = await tx.select(columnas).from(users).where(and(eq(users.id, id), activaCon(puede))).for("no key update");
  if (!persona) throw new ErrorDeApp(siNoEsta, 422);
  return aPersona(persona);
}
