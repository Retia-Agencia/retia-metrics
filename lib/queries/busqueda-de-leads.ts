import { and, eq, or, sql } from "drizzle-orm";
import { casaSinTildes } from "@/lib/busqueda-sin-tildes";
import { leadContactos, leads } from "@/lib/db/schema";
import { normalizarCedula } from "@/lib/leads/cedula";
import type { Db } from "@/lib/db/tipos";

/**
 * El texto mínimo para que una búsqueda cuente: por debajo de esto no se filtra NADA
 * (una sola letra devolvería medio programa y no ayuda a nadie).
 */
export const MINIMO_TEXTO_BUSQUEDA = 2;

/** Un texto con letras o `@` (un correo, un nombre con año) no es un teléfono: sus dígitos no deben traer a quien los tenga en el número. */
const ESCRITO_COMO_TELEFONO = /^[\d\s+()-]+$/;

/**
 * Los ids de los leads de UN programa cuyo nombre, correo normalizado, un contacto correo
 * o un teléfono (`leads.telefono` o un contacto teléfono, por dígitos) casan con el texto.
 *
 * - **El programa es frontera** (ADR 0043): recibe UN `programId` y jamás cruza a otro; el
 *   `leadContactos.programId` denormalizado deja hacerlo en el mismo `where`.
 * - **Una sola respuesta a "¿quién casa con este texto?"** (AGENTS.md): la usan la búsqueda
 *   de Deals, Calls, Students y las Notificaciones de Mi espacio,
 *   para que todas las pantallas filtren igual.
 * - Devuelve `null` cuando el texto es más corto que `MINIMO_TEXTO_BUSQUEDA`: eso significa
 *   "no hay búsqueda, no filtres", distinto de un `Set` vacío ("nadie casa").
 *
 * El texto casa sin importar tildes (`casaSinTildes`); el teléfono, por dígitos, solo con
 * 4 o más y solo si el texto se escribe como número (dígitos, espacios, `+`, `(`, `)`, `-`). La cédula casa con el texto normalizado igual que se guarda
 * (`normalizarCedula`: "1.020.304.050" encuentra "1020304050"), solo con 4 o más caracteres y
 * al menos un dígito, para que un nombre corto no la confunda con un pasaporte. Sin `porCedula` no casa por documento:
 * lo dice `veCedula`, y es obligatorio para que ninguna lista lo olvide.
 */
export async function leadsQueCasan(
  db: Db,
  programId: string,
  texto: string,
  { porCedula }: { porCedula: boolean },
): Promise<Set<string> | null> {
  const termino = texto.trim();
  if (termino.length < MINIMO_TEXTO_BUSQUEDA) return null;

  const digitos = termino.replace(/[^0-9]/g, "");
  const patronTelefono = `%${digitos}%`;
  const coincidenciaTelefono =
    digitos.length >= 4 && ESCRITO_COMO_TELEFONO.test(termino)
      ? or(
          sql`regexp_replace(${leads.telefono}, '[^0-9]', '', 'g') like ${patronTelefono}`,
          and(
            eq(leadContactos.tipo, "telefono"),
            sql`regexp_replace(${leadContactos.valor}, '[^0-9]', '', 'g') like ${patronTelefono}`,
          ),
        )
      : undefined;

  const cedula = normalizarCedula(termino);
  const coincidenciaCedula =
    porCedula && cedula.length >= 4 && /\d/.test(cedula)
      ? sql`${leads.cedula} like ${`%${cedula.replace(/[\\%_]/g, "\\$&")}%`}`
      : undefined;

  const filas = await db
    .selectDistinct({ leadId: leads.id })
    .from(leads)
    .leftJoin(
      leadContactos,
      and(eq(leadContactos.leadId, leads.id), eq(leadContactos.programId, programId)),
    )
    .where(
      and(
        eq(leads.programId, programId),
        or(
          casaSinTildes(leads.nombre, termino),
          casaSinTildes(leads.emailNormalizado, termino),
          and(eq(leadContactos.tipo, "correo"), casaSinTildes(leadContactos.valor, termino)),
          coincidenciaTelefono,
          coincidenciaCedula,
        ),
      ),
    );

  return new Set(filas.map((fila) => fila.leadId));
}
