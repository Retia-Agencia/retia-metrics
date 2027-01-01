import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { changeLog, leads } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import { esViolacionUnica } from "@/lib/db/errores";
import { ejecutarJuntas } from "@/lib/db/ejecutar-juntas";
import { insertarContactosDeAlta } from "@/lib/ingesta/contactos-de-alta";
import { DIGITOS_MINIMOS_TELEFONO, normalizarTelefono } from "@/lib/ingesta/envio";
import { esquemaParecidosVistos, exigirParecidosVistos, rastroDeParecidos, type Parecido } from "@/lib/leads/parecidos";
import type { Rol } from "@/lib/auth/roles";
import { trabajaLeads } from "@/lib/auth/roles";
import { esDuenoPosible } from "@/lib/deals/duenos";
import type { Lead } from "@/lib/db/schema";
import type { OrigenOperativo } from "@/lib/crm/rastro";

/**
 * Alta manual de un lead (ticket 026, ADR 0021, 0011, 0005, 0003). El "responsable"
 * de una persona salio con la migracion 0020: el dueno vive ahora en `deals.owner_user_id`
 * (ADR 0037), y reclamarlo es del ticket 070.
 *
 * A diferencia de `lib/catalogo/*`, `leads` NO tiene columna `activo`, asi que esto
 * no usa `moldeDeCatalogo`: escribe directo, pero con el mismo estilo — la base entra
 * por inyeccion (para testear con PGlite), sin `"use server"`, errores via
 * `ErrorDeApp`, y toda escritura atomica con `ejecutarJuntas` dejando rastro en
 * `change_log` con `origen = "app"` y el `userId` del actor.
 *
 * La identidad del actor se copia SIEMPRE de la sesion; el closer nunca la elige
 * (ADR 0011).
 */

/** Quien realiza la operacion: `users.id` es su identidad; `closerId` queda transitorio en la sesion. */
export interface Actor {
  id: string;
  rol: Rol;
  operaComoCloser: boolean;
  closerId: string | null;
}

/**
 * Lo que devuelve un alta manual: la persona, y si ESTA llamada fue la que la creo.
 * `creada: false` significa que el correo ya existia en ese programa y se devolvio la
 * fila de siempre, sin tocar nada (dedup del ADR 0005).
 */
export interface ResultadoAltaManual {
  persona: Lead;
  creada: boolean;
  /** Los parecidos que quien la creó tenía delante; vacío si no se creó. */
  parecidos: Parecido[];
}

/** El correo de una persona que se crea sin formulario, a mano o desde Fluxi: normalizado y válido. */
export const esquemaCorreoDePersona = z.string().trim().toLowerCase().email("Correo inválido.");

/** Entrada de `crearPersonaManual`. El correo es obligatorio y se normaliza. */
const esquemaPersonaManual = z.object({
  programId: z.string().uuid("Programa inválido."),
  correo: esquemaCorreoDePersona,
  nombre: z.string().trim().max(120, "Máximo 120 caracteres.").optional(),
  // La regla de la ingesta: se guarda en dígitos, y menos de 7 no es un teléfono («abc», «0»).
  telefono: z.string().trim().max(40, "Máximo 40 caracteres.").optional().transform((valor, ctx) => {
    if (!valor) return undefined;
    const digitos = normalizarTelefono(valor);
    if (digitos) return digitos;
    ctx.addIssue({ code: "custom", message: `Teléfono inválido: necesita al menos ${DIGITOS_MINIMOS_TELEFONO} dígitos.` });
    return z.NEVER;
  }),
  parecidosVistos: esquemaParecidosVistos,
});

export type EntradaPersonaManual = z.input<typeof esquemaPersonaManual>;

/** Lee una persona por id. */
async function leerPersona(db: Db, id: string): Promise<Lead | undefined> {
  const [fila] = await db.select().from(leads).where(eq(leads.id, id)).limit(1);
  return fila as Lead | undefined;
}

/** Lee una persona por (programa, correo normalizado): la llave del dedup (ADR 0005). */
async function leerPorCorreo(
  db: Db,
  programId: string,
  emailNormalizado: string,
): Promise<Lead | undefined> {
  const [fila] = await db
    .select()
    .from(leads)
    .where(and(eq(leads.programId, programId), eq(leads.emailNormalizado, emailNormalizado)))
    .limit(1);
  return fila as Lead | undefined;
}

/** La persona del programa con ese correo (normalizado como el alta), o `null` si no hay o el correo no es válido. Para que una vista previa diga si el alta duplicaría. */
export async function buscarPersonaPorCorreoDeAlta(db: Db, programId: string, correo: string): Promise<Lead | null> {
  const normalizado = esquemaPersonaManual.shape.correo.safeParse(correo);
  if (!normalizado.success) return null;
  return (await leerPorCorreo(db, programId, normalizado.data)) ?? null;
}

/**
 * Crea a mano una persona que no paso por el formulario (WhatsApp, masivos), solo un
 * closer. Entra por el CRM (`entrada = "crm"`); es la
 * entrada, no otro campo, lo que la separa en las metricas (ADR 0021).
 *
 * Dedup (ADR 0005): si ya existe una persona con ese `(programId, correo)` no crea ni
 * modifica nada, devuelve la existente. La misma garantia esta en el indice unico de
 * la base, asi que una carrera entre dos closers se resuelve releyendo tras el choque.
 *
 * **Devuelve tambien si la creo o si ya existia**, y no es un adorno: son dos cosas
 * distintas que el llamador tiene que poder distinguir. Hasta el 18-sep devolvia solo
 * la persona y `/mi-dia` confirmaba "Persona creada" en los dos casos, asi que un
 * closer que reescribia un nombre sobre un correo ya existente veia un toast verde y
 * se iba creyendo que lo habia guardado. El nombre se descartaba en silencio.
 *
 * Si se parece a alguien del programa que no viene en `parecidosVistos`, no crea nada y
 * lanza `ParecidosSinConfirmar` (ADR 0158).
 */
export async function crearPersonaManual(
  db: Db,
  actor: Actor,
  input: EntradaPersonaManual,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<ResultadoAltaManual> {
  return normalizando(async () => {
    // Puede crear quien TRABAJA LEADS (closer, developer o quien tenga `operaComoCloser`,
    // `trabajaLeads`), NO el gerente sin esa capacidad (ADR 0003, 0084). Antes era `actor.rol !== "closer"` a mano, y por eso un
    // developer en vista `todo` —la mas ancha— no podia crear pero en vista `closer`
    // si: la comparacion literal excluia al developer, que es justo el bug que el
    // ADR 0025 punto 5 prohibe. La excepcion del developer vive en `roles.ts`, no
    // aca (ticket 032).
    if (!trabajaLeads(actor)) {
      throw new ErrorDeApp("Registrar trabajo de venta es del closer.", 403);
    }
    const datos = esquemaPersonaManual.parse(input);

    // Debe trabajar leads en ESE programa (ADR 0148): el closer con membresia activa, el
    // developer, o el gerente con `operaComoCloser` dentro de su alcance. Es la misma
    // pregunta que "¿puede ser dueño de un deal de aqui?", y tiene una sola respuesta, leida
    // de la base (rol y capacidad reales, usuario activo), no de la sesion.
    if (!(await esDuenoPosible(db, datos.programId, actor.id))) {
      throw new ErrorDeApp("No puedes crear personas en un programa donde no vendes.", 403);
    }

    // Dedup: si ya existe, se devuelve sin tocar nada ni escribir bitacora.
    const existente = await leerPorCorreo(db, datos.programId, datos.correo);
    if (existente) return { persona: existente, creada: false, parecidos: [] };

    const parecidos = await exigirParecidosVistos(db, datos, datos.parecidosVistos);

    // El id se genera en codigo para meter el alta y su change_log en el mismo lote.
    const id = crypto.randomUUID();
    const etiqueta = datos.nombre ?? datos.correo;
    // `numAplicaciones` va en 0 EXPLICITO: una persona creada a mano nunca aplico al
    // formulario, y dejarla en el default 1 afirmaria una aplicacion que no existio
    // (ADR 0005). `estado` si queda con el default de la base.
    const valores = {
      id,
      programId: datos.programId,
      emailNormalizado: datos.correo,
      nombre: datos.nombre ?? null,
      telefono: datos.telefono ?? null,
      entrada: "crm" as const,
      numAplicaciones: 0,
    };
    // Una fila de bitacora por campo escrito, como `molde.crear`. El `id` no es un
    // campo del alta (ya es `registroId`) y lo que llego vacio no se registra.
    const aBitacora = Object.entries(valores).filter(
      ([campo, valor]) => campo !== "id" && valor !== null,
    );

    try {
      await ejecutarJuntas(db, (tx) => [
        (tx as Db).insert(leads).values(valores),
        // Su correo y su telefono como contactos (ticket 389): sin ellos el lead no se
        // encuentra por telefono ni lo ve el dedup. Los escribe el modulo de la ingesta.
        insertarContactosDeAlta(tx as Db, {
          leadId: id,
          programId: datos.programId,
          correo: datos.correo,
          telefono: datos.telefono,
        }),
        ...aBitacora.map(([campo, valor]) =>
          (tx as Db).insert(changeLog).values({
            tabla: "leads",
            registroId: id,
            etiqueta,
            campo,
            valorAnterior: null,
            valorNuevo: String(valor),
            origen: opciones.origen ?? "app",
            userId: actor.id,
          }),
        ),
        ...(parecidos.length > 0
          ? [rastroDeParecidos(tx as Db, { tabla: "leads", registroId: id, etiqueta, userId: actor.id, origen: opciones.origen }, parecidos)]
          : []),
      ]);
    } catch (error) {
      // Carrera con otro closer sobre el indice unico (programId, emailNormalizado):
      // se relee y se devuelve la existente en vez de propagar el error.
      if (esViolacionUnica(error)) {
        // La creo el OTRO closer, no esta llamada: `creada: false` es correcto y es
        // justo lo que hace que la pantalla no afirme un alta que no hizo.
        const yaCreada = await leerPorCorreo(db, datos.programId, datos.correo);
        if (yaCreada) return { persona: yaCreada, creada: false, parecidos: [] };
      }
      throw error;
    }

    return { persona: (await leerPersona(db, id))!, creada: true, parecidos };
  });
}
