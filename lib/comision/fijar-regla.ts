import { z } from "zod";
import { esAdministrador, type Rol } from "@/lib/auth/roles";
import { exigirAccesoAlPrograma } from "@/lib/catalogo/acceso-programa";
import { MONEDAS_DEL_FIJO, reglaDelMes } from "@/lib/comision/regla";
import { editarConRastro, crearConRastro, type OrigenOperativo } from "@/lib/crm/rastro";
import { esViolacionUnica } from "@/lib/db/errores";
import { reglasComision } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp, ErrorDeCampo } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import { hoyEnBogota } from "@/lib/format";
import { esquemaDeMes } from "@/lib/periodo";
import { reglasDelPrograma } from "@/lib/queries/comision";
import { nombreDelMes } from "@/lib/queries/metas";
import type { OpcionCatalogo } from "@/lib/queries/kanban";
import { duenosPosiblesDelPrograma } from "@/lib/queries/resolver-filtros";

/** La única escritura de `reglas_comision` (ADR 0165): la usan la sección Equipo del programa y el MCP. */

const esquema = z.object({
  programId: z.string().uuid("Programa inválido."),
  userId: z.string().uuid("Persona inválida."),
  /** El primer mes que rige, 'YYYY-MM'. */
  desdeMes: esquemaDeMes,
  porcentaje: z.number({ message: "El porcentaje es un número." })
    .min(0, "El porcentaje va de 0 a 100.").max(100, "El porcentaje va de 0 a 100.").nullable(),
  fijoMensual: z.number({ message: "El fijo es un número." })
    .min(0.01, "El fijo tiene que ser mayor que cero.").max(9_999_999_999, "Ese fijo es demasiado grande.").nullable(),
  fijoMoneda: z.enum(MONEDAS_DEL_FIJO, { message: "El fijo va en USD o en COP." }).nullable(),
})
  .refine((regla) => regla.porcentaje !== null || regla.fijoMensual !== null, { message: "Pon un porcentaje, un fijo mensual o los dos.", path: ["porcentaje"] })
  .refine((regla) => (regla.fijoMensual === null) === (regla.fijoMoneda === null), { message: "El fijo mensual va con su moneda.", path: ["fijoMoneda"] });
export type EntradaReglaDeComision = z.input<typeof esquema>;

/** Si fijar una regla desde ese mes cambia comisiones de meses que ya cerraron. */
export const tocaMesesCerrados = (desdeMes: string, hoy: string = hoyEnBogota()) => desdeMes < hoy.slice(0, 7);

/**
 * Fija lo que se le paga a una persona desde un mes. Si ya tenía una regla que empezaba ese mismo mes, la corrige; si no,
 * crea otra y las anteriores siguen rigiendo sus meses. Cambiar un mes que ya cerró exige `confirmaMesesCerrados`.
 */
export async function fijarReglaDeComision(
  db: Db,
  actor: { id: string; rol: Rol },
  input: EntradaReglaDeComision & { confirmaMesesCerrados: boolean },
  { origen = "app" }: { origen?: OrigenOperativo } = {},
): Promise<{ id: string }> {
  return normalizando(async () => {
    if (!esAdministrador(actor.rol)) throw new ErrorDeApp("Solo quien administra cambia la comisión de un closer.", 403);
    const { programId, userId, desdeMes, porcentaje, fijoMensual, fijoMoneda } = esquema.parse(input);
    await exigirAccesoAlPrograma(db, actor, programId, "No puedes cambiar comisiones de este programa.");
    const persona = (await personasConComision(db, programId)).find((una) => una.id === userId)?.nombre;
    if (!persona) throw new ErrorDeApp("Esa persona no es del equipo de este programa.", 422);
    if (tocaMesesCerrados(desdeMes) && !input.confirmaMesesCerrados) {
      throw new ErrorDeCampo(`${nombreDelMes(desdeMes)} ya cerró y puede estar liquidado: confirma que quieres cambiarlo.`, 422, "confirmaMesesCerrados");
    }

    const valores = {
      porcentaje: porcentaje === null ? null : porcentaje.toFixed(2),
      fijoMensual: fijoMensual === null ? null : fijoMensual.toFixed(2),
      fijoMoneda,
    };
    const suyas = (await reglasDelPrograma(db, programId)).filter((regla) => regla.userId === userId);
    const rige = reglaDelMes(suyas, desdeMes);
    if (rige && rige.porcentaje === aNumero(valores.porcentaje) && rige.fijoMensual === aNumero(valores.fijoMensual) && rige.fijoMoneda === fijoMoneda) {
      throw new ErrorDeApp("Esa ya es su comisión en ese mes: no cambia nada.", 409);
    }

    const vigenteDesde = `${desdeMes}-01`;
    const contexto = {
      db, tabla: reglasComision, nombreTabla: "reglas_comision" as const, actorId: actor.id, origen,
      etiqueta: `Comisión de ${persona} desde ${nombreDelMes(desdeMes)}`,
    };
    if (rige?.vigenteDesde === vigenteDesde) {
      await editarConRastro(contexto, rige.id, valores);
      return { id: rige.id };
    }
    try {
      return { id: await crearConRastro(contexto, { programId, userId, vigenteDesde, ...valores, creadoPor: actor.id }) };
    } catch (error) {
      if (esViolacionUnica(error)) throw new ErrorDeApp("Alguien acaba de fijar su comisión desde ese mes. Recarga y revisa.", 409);
      throw error;
    }
  });
}

const aNumero = (valor: string | null) => (valor === null ? null : Number(valor));

/** A quién se le puede fijar una comisión: el equipo, quien es dueño de algún deal y quien ya tiene una regla aunque se haya ido. */
export async function personasConComision(db: Db, programId: string): Promise<OpcionCatalogo[]> {
  const [posibles, reglas] = await Promise.all([duenosPosiblesDelPrograma(db, programId), reglasDelPrograma(db, programId)]);
  return [...new Map([...reglas.map((regla) => ({ id: regla.userId, nombre: regla.persona })), ...posibles].map((una) => [una.id, una])).values()];
}
