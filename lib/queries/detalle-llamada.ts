import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";
import { calls, changeLog, deals, leads, motivos, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { invitadoDe } from "@/lib/queries/inbox";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { disponibilidadParaMarcarAtendida } from "@/lib/queries/disponibilidad-de-llamada";

export interface DetalleDeLlamada {
  id: string;
  resultado: (typeof calls.$inferSelect)["resultado"];
  confirmacion: (typeof calls.$inferSelect)["confirmacion"];
  confirmacionEn: Date | null;
  fechaAgenda: Date | null;
  fechaLlamada: Date | null;
  fechaSeguimiento: Date | null;
  origen: string;
  linkCalendly: string | null;
  linkGrain: string | null;
  calendlyHostEmail: string | null;
  emailLead: string | null;
  notas: string | null;
  closer: { nombre: string | null; email: string | null } | null;
  dealId: string | null;
  etapaDelDeal: (typeof deals.$inferSelect)["etapa"] | null;
  lead: { nombre: string | null; email: string } | null;
  /** Quien agendó, si la llamada está sin deal y sin correo. */
  invitado: { nombre: string | null; telefono: string | null } | null;
  setter: { nombre: string | null } | null;
  motivo: { nombre: string } | null;
  anuladoEn: Date | null;
  anuladoPorNombre: string | null;
  motivoAnulacion: string | null;
  createdAt: Date;
  historial: {
    campo: string;
    valorAnterior: string | null;
    valorNuevo: string | null;
    detectadoEn: Date;
    userNombre: string | null;
    userEmail: string | null;
  }[];
  nombresDelHistorial: Record<string, string>;
  puedeMarcarAtendida: boolean;
  mensajeNoPuedeMarcarAtendida: string | null;
}

export async function detalleDeLlamada(
  db: Db,
  programId: string,
  callId: string,
): Promise<DetalleDeLlamada | null> {
  const [fila] = await db
    .select({
      llamada: calls,
      dealId: deals.id,
      etapaDelDeal: deals.etapa,
      leadNombre: leads.nombre,
      leadEmail: leads.emailNormalizado,
      motivoNombre: motivos.nombre,
    })
    .from(calls)
    .leftJoin(deals, and(eq(deals.id, calls.dealId), incluyendoAnulados(deals)))
    .leftJoin(leads, eq(leads.id, deals.leadId))
    .leftJoin(motivos, eq(motivos.id, calls.motivoId))
    .where(and(eq(calls.id, callId), eq(calls.programId, programId), incluyendoAnulados(calls)));
  if (!fila) return null;

  const [citaDeSetteo] = fila.dealId === null
    ? []
    : await db
      .select({ setterUserId: calls.setterUserId })
      .from(calls)
      .where(and(eq(calls.dealId, fila.dealId), isNotNull(calls.setterUserId), vigente(calls)))
      .limit(1);
  const setterUserId = citaDeSetteo?.setterUserId ?? null;

  const idsDeUsuarios = [fila.llamada.closerUserId, setterUserId, fila.llamada.anuladoPor].filter(
    (id): id is string => id != null,
  );
  const [usuarios, historial] = await Promise.all([
    idsDeUsuarios.length === 0
      ? Promise.resolve([])
      : db.select({ id: users.id, nombre: users.nombre, email: users.email }).from(users).where(inArray(users.id, idsDeUsuarios)),
    db
      .select({
        campo: changeLog.campo,
        valorAnterior: changeLog.valorAnterior,
        valorNuevo: changeLog.valorNuevo,
        detectadoEn: changeLog.detectadoEn,
        userNombre: users.nombre,
        userEmail: users.email,
      })
      .from(changeLog)
      .leftJoin(users, eq(users.id, changeLog.userId))
      .where(and(eq(changeLog.tabla, "calls"), eq(changeLog.registroId, callId)))
      .orderBy(asc(changeLog.detectadoEn)),
  ]);
  const usuario = (id: string | null) => usuarios.find((u) => u.id === id) ?? null;
  const closer = usuario(fila.llamada.closerUserId);
  const setter = usuario(setterUserId);
  const anuladoPor = usuario(fila.llamada.anuladoPor);
  const esUuid = (valor: string): boolean => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(valor);
  const valoresDeCampos = (campos: Set<string>): string[] => [...new Set(
    historial.flatMap((cambio) => campos.has(cambio.campo)
      ? [cambio.valorAnterior, cambio.valorNuevo].filter((valor): valor is string => valor != null && esUuid(valor))
      : []),
  )];
  const idsDeUsuariosDelHistorial = valoresDeCampos(new Set([
    "closerUserId", "closer_user_id", "setterUserId", "setter_user_id", "anuladoPor", "anulado_por",
  ]));
  const idsDeMotivosDelHistorial = valoresDeCampos(new Set(["motivoId", "motivo_id"]));
  const [usuariosDelHistorial, motivosDelHistorial] = await Promise.all([
    idsDeUsuariosDelHistorial.length === 0
      ? Promise.resolve([])
      : db.select({ id: users.id, nombre: users.nombre, email: users.email }).from(users).where(inArray(users.id, idsDeUsuariosDelHistorial)),
    idsDeMotivosDelHistorial.length === 0
      ? Promise.resolve([])
      : db.select({ id: motivos.id, nombre: motivos.nombre }).from(motivos).where(inArray(motivos.id, idsDeMotivosDelHistorial)),
  ]);
  const nombresDelHistorial = Object.fromEntries([
    ...usuariosDelHistorial.map((u) => [u.id, u.nombre ?? u.email]),
    ...motivosDelHistorial.map((motivo) => [motivo.id, motivo.nombre]),
  ]);

  return {
    ...disponibilidadParaMarcarAtendida(fila.llamada.fechaAgenda, new Date()),
    id: fila.llamada.id,
    resultado: fila.llamada.resultado,
    confirmacion: fila.llamada.confirmacion,
    confirmacionEn: fila.llamada.confirmacionEn,
    fechaAgenda: fila.llamada.fechaAgenda,
    fechaLlamada: fila.llamada.fechaLlamada,
    fechaSeguimiento: fila.llamada.fechaSeguimiento,
    origen: fila.llamada.origen,
    linkCalendly: fila.llamada.linkCalendly,
    linkGrain: fila.llamada.linkGrain,
    calendlyHostEmail: fila.llamada.calendlyHostEmail,
    emailLead: fila.llamada.emailLead,
    notas: fila.llamada.notas,
    closer: closer ? { nombre: closer.nombre, email: closer.email } : null,
    dealId: fila.dealId,
    etapaDelDeal: fila.etapaDelDeal,
    lead: fila.dealId && fila.leadEmail
      ? { nombre: fila.leadNombre, email: fila.leadEmail }
      : null,
    invitado: fila.dealId === null && !fila.llamada.emailLead ? invitadoDe(fila.llamada.raw) : null,
    setter: setter ? { nombre: setter.nombre } : null,
    motivo: fila.motivoNombre ? { nombre: fila.motivoNombre } : null,
    anuladoEn: fila.llamada.anuladoEn,
    anuladoPorNombre: anuladoPor?.nombre ?? null,
    motivoAnulacion: fila.llamada.motivoAnulacion,
    createdAt: fila.llamada.createdAt,
    historial,
    nombresDelHistorial,
  };
}
