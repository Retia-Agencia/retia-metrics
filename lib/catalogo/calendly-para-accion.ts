import { and, eq } from "drizzle-orm";
import type { ActorDeOperacion } from "@/lib/auth/operacion";
import { administraUsuarios, trabajaLeads } from "@/lib/auth/roles";
import { closersConCalendly } from "@/lib/calendly/colgar-llamada";
import { calendlyGuardadoDelPrograma, type CuentaDeCalendly } from "@/lib/calendly/cuentas";
import { closerHost } from "@/lib/calendly/emparejar-llamada";
import type { AnfitrionDeEvento } from "@/lib/calendly/escritura";
import { citasMoviblesDeCuenta } from "@/lib/calendly/rellenar-closer";
import { integraciones } from "@/lib/db/schema";
import { huellaDeEstado } from "@/lib/db/huella";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { membresiasConCalendly, membresiasConCalendlyDe, type MembresiaConCalendly } from "./usuarios";

/**
 * Lecturas de la configuración de Calendly de un programa para las acciones del MCP: la persona que alguien nombró y la huella
 * que detecta un cambio entre la vista previa y el sí. Ninguna lee los secretos de la integración ni llama a Calendly.
 */

/**
 * La membresía de la persona nombrada, o la propia si no se nombra a nadie. Quien no administra solo alcanza la suya: otra
 * responde como una que no existe, sin decir quién más está en el equipo.
 */
export async function membresiaParaAccion(db: Db, actor: ActorDeOperacion, programId: string, persona?: string): Promise<MembresiaConCalendly> {
  const administra = administraUsuarios(actor.rol);
  const alcanzables = administra
    ? (await membresiasConCalendly(db, programId)).filter(trabajaLeads)
    : (await membresiasConCalendlyDe(db, actor.userId)).filter((membresia) => membresia.programId === programId);
  const opciones = administra ? ` Personas del equipo: ${alcanzables.map((m) => `${m.usuario} (${m.emailUsuario})`).join(", ") || "ninguna"}.` : "";
  if (persona === undefined) {
    const propia = alcanzables.find((membresia) => membresia.userId === actor.userId);
    if (!propia) throw new ErrorDeApp(`No estás en el equipo de este programa: di de quién es la cuenta.${opciones}`, 404);
    return propia;
  }
  const buscada = persona.trim().toLowerCase();
  const exacta = alcanzables.find((m) => m.id === buscada || m.userId === buscada || m.emailUsuario.toLowerCase() === buscada);
  if (exacta) return exacta;
  const porNombre = alcanzables.filter((m) => m.usuario.toLowerCase() === buscada);
  if (porNombre.length === 1) return porNombre[0];
  throw porNombre.length > 1
    ? new ErrorDeApp(`Hay varias personas con ese nombre; di su correo: ${porNombre.map((m) => m.emailUsuario).join(", ")}.`, 409)
    : new ErrorDeApp(administra
      ? `No hay nadie «${persona}» en el equipo de este programa.${opciones}`
      : "No existe esa cuenta de Calendly en este programa. Solo puedes cambiar la tuya.", 404);
}

/** Las cuentas que esta membresía podría vincular. Las que ya tiene otra persona no salen, ni se dice quién las tiene. */
export async function cuentasLibresParaAccion(db: Db, programId: string, membresiaId: string, cuentas: readonly CuentaDeCalendly[]): Promise<CuentaDeCalendly[]> {
  const { membresias, adicionales } = await calendlyGuardadoDelPrograma(db, programId);
  const ocupadas = new Set([
    ...membresias.filter((m) => m.id !== membresiaId).map((m) => m.cuenta?.toLowerCase()),
    ...adicionales.filter((m) => m.membresiaId !== membresiaId).map((m) => m.cuenta.toLowerCase()),
  ]);
  return cuentas.filter((cuenta) => !ocupadas.has(cuenta.correo));
}

/** Cada anfitrión de un evento de equipo con la persona del CRM que recibe sus citas, o `null` si sus citas llegarían sin closer. */
export async function anfitrionesConPersona(db: Db, programId: string, anfitriones: readonly AnfitrionDeEvento[]) {
  const closers = await closersConCalendly(db, programId);
  const nombres = new Map((await membresiasConCalendly(db, programId)).map((m) => [m.userId, m.usuario]));
  return anfitriones.map(({ correo, nombre }) => {
    const userId = closerHost(correo, closers);
    return { cuenta: correo, nombre_en_calendly: nombre, persona_en_el_crm: userId ? nombres.get(userId) ?? null : null };
  });
}

/**
 * Lo guardado de Calendly en el programa, cuándo cambió su conexión y, si se va a vincular una cuenta, las citas que esa cuenta
 * podría mover: entre la vista previa y el sí puede entrar otra.
 */
export async function huellaDeCalendly(
  db: Db, programId: string, { cuenta, bloquear }: { cuenta?: string; bloquear?: true } = {},
): Promise<string> {
  const guardado = await calendlyGuardadoDelPrograma(db, programId, bloquear);
  const [conexion] = await db.select({ actualizadaEn: integraciones.updatedAt }).from(integraciones)
    .where(and(eq(integraciones.programId, programId), eq(integraciones.tipo, "calendly")));
  return huellaDeEstado({
    guardado,
    conexion: conexion?.actualizadaEn.toISOString() ?? null,
    citas: cuenta ? await citasMoviblesDeCuenta(db, programId, cuenta) : [],
  });
}
