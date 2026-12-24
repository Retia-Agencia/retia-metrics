import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { changeLog, miembrosPrograma, miembrosProgramaCalendlyExtra, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { BASE, coleccionCompleta, ErrorDeCalendly, organizacionDelToken, type FetchLike } from "./cita";
import { tokensCalendly } from "@/lib/integraciones";
import { fetchDisponible } from "./escritura";

/**
 * Las cuentas de Calendly de la organizacion de un programa (ticket 096), leidas con el
 * token del programa (rol owner, ADR 0057): `GET /organization_memberships`.
 *
 * Sirven para vincular cada membresia (closer × programa) con SU cuenta sin que nadie
 * escriba un correo: el administrador elige de esta lista, y el servidor vuelve a
 * comprobar contra ella antes de guardar. Esa cuenta decide de quien es un deal (la host
 * se lo queda), asi que un correo tecleado mal —o una cuenta ajena— moveria deals sin un
 * solo error.
 *
 * Un fallo de la API lanza `ErrorDeCalendly`, nunca una lista vacia silenciosa: "no hay
 * cuentas" y "el token vencio" no pueden verse igual.
 */

export interface CuentaDeCalendly {
  nombre: string | null;
  /** En minusculas y sin espacios: la forma con la que se compara y se guarda. */
  correo: string;
  /** Membresia de ESTE programa que ya tiene la cuenta, activa o no. */
  membresiaId: string | null;
}

export async function cuentasDeCalendly({
  token,
  fetch: fetchInyectado,
}: {
  token: string;
  fetch?: FetchLike;
}): Promise<CuentaDeCalendly[]> {
  const fetchImpl = fetchDisponible(fetchInyectado);
  const organizacion = await organizacionDelToken(fetchImpl, token);
  const miembros = await coleccionCompleta(
    fetchImpl,
    `${BASE}/organization_memberships?organization=${encodeURIComponent(organizacion)}&count=100`,
    token,
    "miembros de la organización",
  );

  const porCorreo = new Map<string, CuentaDeCalendly>();
  for (const m of miembros) {
    const usuario = typeof m === "object" && m !== null ? (m as { user?: unknown }).user : null;
    if (typeof usuario !== "object" || usuario === null) continue;
    const { email, name } = usuario as { email?: unknown; name?: unknown };
    if (typeof email !== "string" || !email.includes("@")) continue;
    const correo = email.trim().toLowerCase();
    porCorreo.set(correo, {
      correo,
      nombre: typeof name === "string" && name.trim() ? name.trim() : null,
      membresiaId: null,
    });
  }
  return [...porCorreo.values()].sort((a, b) => (a.nombre ?? a.correo).localeCompare(b.nombre ?? b.correo, "es"));
}

/** Lo que la pantalla recibe por programa: la lista, o por que no la hay. Nunca el token. */
export type CuentasDelPrograma = { ok: true; cuentas: CuentaDeCalendly[] } | { ok: false; error: string };

/**
 * Las cuentas de Calendly de varios programas, en paralelo y FUERA de toda transaccion.
 * Un programa sin token o con el token rechazado devuelve su error, sin tumbar a los demas.
 */
export async function cuentasPorPrograma(
  db: Db,
  programIds: readonly string[],
  opciones: { fetch?: FetchLike } = {},
): Promise<Record<string, CuentasDelPrograma>> {
  if (programIds.length === 0) return {};
  const tokens = await tokensCalendly(db, programIds);
  const ocupadas = await db
    .select({
      programId: miembrosPrograma.programId,
      membresiaId: miembrosPrograma.id,
      correo: miembrosPrograma.calendlyEmail,
    })
    .from(miembrosPrograma)
    .where(and(inArray(miembrosPrograma.programId, [...programIds]), isNotNull(miembrosPrograma.calendlyEmail)));
  const adicionales = await db
    .select({
      programId: miembrosProgramaCalendlyExtra.programId,
      membresiaId: miembrosProgramaCalendlyExtra.membresiaId,
      correo: miembrosProgramaCalendlyExtra.email,
    })
    .from(miembrosProgramaCalendlyExtra)
    .where(inArray(miembrosProgramaCalendlyExtra.programId, [...programIds]));
  const membresiaPorCuenta = new Map(
    [...ocupadas, ...adicionales].map((m) => [`${m.programId}:${m.correo!.toLowerCase()}`, m.membresiaId]),
  );

  const pares = await Promise.all(
    programIds.map(async (id): Promise<[string, CuentasDelPrograma]> => {
      const token = tokens.get(id);
      if (!token) return [id, { ok: false, error: "El programa no tiene token de Calendly." }];
      try {
        const cuentas = await cuentasDeCalendly({ token, fetch: opciones.fetch });
        return [
          id,
          {
            ok: true,
            cuentas: cuentas.map((cuenta) => ({
              ...cuenta,
              membresiaId: membresiaPorCuenta.get(`${id}:${cuenta.correo}`) ?? null,
            })),
          },
        ];
      } catch (e) {
        if (e instanceof ErrorDeCalendly) return [id, { ok: false, error: e.message }];
        throw e;
      }
    }),
  );
  return Object.fromEntries(pares);
}

/**
 * El programa y la cuenta de Calendly de una membresía ACTIVA, o `null` si no existe o está inactiva. Para las acciones
 * que leen los tipos de evento de la cuenta de un closer: el programa decide el alcance y el token, el correo decide
 * de quién se leen.
 */
export async function membresiaActivaConCuenta(db: Db, membresiaId: string): Promise<{ programId: string; userId: string; email: string | null } | null> {
  const [m] = await db
    .select({ programId: miembrosPrograma.programId, userId: miembrosPrograma.userId, email: miembrosPrograma.calendlyEmail })
    .from(miembrosPrograma)
    .where(and(eq(miembrosPrograma.id, membresiaId), eq(miembrosPrograma.activo, true)));
  return m ?? null;
}

/**
 * Todo lo que el CRM guarda de Calendly en un programa: su reparto de turnos y las cuentas y eventos de sus membresías, activas o
 * no. Es lo que una acción del MCP vigila entre la vista previa y el sí. `bloquear` toma las filas que esas acciones escriben; la
 * del programa deja entrar leads, citas y abonos, que solo apuntan a ella.
 */
export async function calendlyGuardadoDelPrograma(db: Db, programId: string, bloquear = false) {
  const programa = db
    .select({ url: programs.calendlyUrl, evento: programs.calendlyEventType, orgCompartida: programs.calendlyOrgCompartida, activo: programs.activo })
    .from(programs)
    .where(eq(programs.id, programId));
  const membresias = db
    .select({
      id: miembrosPrograma.id,
      activa: miembrosPrograma.activo,
      cuenta: miembrosPrograma.calendlyEmail,
      evento: miembrosPrograma.calendlyEventType,
      nombre: users.nombre,
      correo: users.email,
      rol: users.rol,
      operaComoCloser: users.operaComoCloser,
      usuarioActivo: users.activo,
    })
    .from(miembrosPrograma)
    .innerJoin(users, eq(users.id, miembrosPrograma.userId))
    .where(eq(miembrosPrograma.programId, programId))
    .orderBy(miembrosPrograma.id);
  return {
    programa: await (bloquear ? programa.for("no key update") : programa),
    membresias: await (bloquear ? membresias.for("update", { of: miembrosPrograma }) : membresias),
    adicionales: await db
      .select({ membresiaId: miembrosProgramaCalendlyExtra.membresiaId, cuenta: miembrosProgramaCalendlyExtra.email })
      .from(miembrosProgramaCalendlyExtra)
      .where(eq(miembrosProgramaCalendlyExtra.programId, programId))
      .orderBy(miembrosProgramaCalendlyExtra.id),
  };
}

/** Quién fue el último en soltar esta cuenta en el programa, según el rastro, o `null` si nadie la tuvo. */
export async function titularAnteriorDeCuenta(db: Db, programId: string, correo: string): Promise<string | null> {
  const [fila] = await db
    .select({ userId: miembrosPrograma.userId })
    .from(changeLog)
    .innerJoin(miembrosPrograma, eq(miembrosPrograma.id, changeLog.registroId))
    .where(
      and(
        eq(changeLog.tabla, "miembros_programa"),
        inArray(changeLog.campo, ["calendlyEmail", "calendlyEmailAdicional"]),
        eq(sql`lower(${changeLog.valorAnterior})`, correo),
        eq(miembrosPrograma.programId, programId),
      ),
    )
    .orderBy(desc(changeLog.detectadoEn))
    .limit(1);
  return fila?.userId ?? null;
}
