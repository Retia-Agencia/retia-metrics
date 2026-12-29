import { z } from "zod";
import { configuraPrograma } from "@/lib/auth/roles";
import { leerProgramaParaAccion } from "@/lib/catalogo/skus-para-accion";
import { fijarReglaDeComision, personasConComision, tocaMesesCerrados } from "@/lib/comision/fijar-regla";
import { huellaDeReglasDeComision } from "@/lib/comision/regla-para-accion";
import { MONEDAS_DEL_FIJO, reglaDelMes, reglaEnPalabras } from "@/lib/comision/regla";
import type { Db } from "@/lib/db/tipos";
import type { ActorDeMovimiento } from "@/lib/deals/mover-deal";
import { hoyEnBogota } from "@/lib/format";
import { comisionEnUnaFrase } from "@/lib/mcp/salidas/comision";
import { esquemaDeMes } from "@/lib/periodo";
import { comisionesPorCloser, reglasDelPrograma, sumarComisiones } from "@/lib/queries/comision";
import { nombreDelMes } from "@/lib/queries/metas";
import { resolverCatalogo } from "@/lib/queries/resolver-filtros";
import { sinCreados } from "./creados";
import { ensayar, intentar } from "./ensayo";
import { programaDelPedido } from "./programa-del-pedido";
import { dineroEnUsd } from "./resumen";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { MARCA_DE_EJEMPLO, SIN_LOTE_POR_PROGRAMA, llaveDelObjetivo } from "./tipos";

/** Fija la regla de comisión de un closer con la misma función que la sección Equipo del programa (`fijarReglaDeComision`). */

const argumentos = z.object({
  programa_id: programaDelPedido,
  closer: z.string().trim().min(1, "Di de quién es la comisión.").max(200, "Máximo 200 caracteres.")
    .describe("La persona del equipo comercial del programa: su nombre o su id."),
  desde_mes: esquemaDeMes.describe("Primer mes que rige, AAAA-MM. Los meses anteriores no cambian."),
  porcentaje: z.number().nullable()
    .describe("Porcentaje sobre lo recaudado, de 0 a 100 (10 es 10 %). null si la comisión es solo fija."),
  fijo_mensual: z.number().nullable()
    .describe("Monto fijo de cada mes, completo aunque el closer no venda. null si la comisión es solo variable."),
  fijo_moneda: z.enum(MONEDAS_DEL_FIJO).nullable()
    .describe("Moneda del fijo: USD o COP. null si no hay fijo. Un fijo en COP se paga aparte: nunca se convierte ni se suma al total en USD."),
}).strict();

interface ObjetivoDeRegla extends ObjetivoAccionMcp {
  datos: z.output<typeof argumentos>;
}

async function closerDelPrograma(db: Db, { programa_id, closer }: ObjetivoDeRegla["datos"]) {
  const programa = await leerProgramaParaAccion(db, programa_id);
  return resolverCatalogo(closer, await personasConComision(db, programa_id), "Closer", programa?.nombre ?? "este programa", "closer");
}

function ejecutar(db: Db, actor: ActorDeMovimiento, { datos }: ObjetivoDeRegla, userId: string) {
  return fijarReglaDeComision(db, { id: actor.userId, rol: actor.rol }, {
    programId: datos.programa_id,
    userId,
    desdeMes: datos.desde_mes,
    porcentaje: datos.porcentaje,
    fijoMensual: datos.fijo_mensual,
    fijoMoneda: datos.fijo_moneda,
    // La vista previa ya advierte que cambia meses cerrados, y sin el sí de la persona no se aplica.
    confirmaMesesCerrados: true,
  }, { origen: "mcp" });
}

export const fijarComisionDeCloserMcp: AccionMcp<typeof argumentos, { id: string }> = {
  clave: "fijar_comision_de_closer",
  titulo: "Fijar la comisión de un closer",
  cuandoUsarla: "Cuando administración fija o cambia lo que gana un closer en un programa desde un mes: un porcentaje de lo recaudado, un fijo mensual o los dos. Rige hasta la siguiente regla de esa persona; los meses anteriores no cambian. Si ya tenía una regla que empezaba ese mes, la corrige. La vista previa muestra cuánto cambia su comisión.",
  argumentos,
  ejemplo: { closer: `${MARCA_DE_EJEMPLO} Nombre de la persona`, desde_mes: "2026-12", porcentaje: 10, fijo_mensual: null, fijo_moneda: null },
  puede: (contexto) => configuraPrograma(contexto.rol),
  puerta: "ficha", // `fijarReglaDeComision` exige el acceso al programa (`exigirAccesoAlPrograma`).
  objetivoAusente: "No existe ese programa.",
  objetivos: (entrada) => [{ id: entrada.programa_id, datos: entrada }],
  async ubicar(db, objetivo) {
    const programa = await leerProgramaParaAccion(db, objetivo.id);
    return programa ? { programId: programa.id, nombre: programa.nombre, antes: null } : null;
  },
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoDeRegla;
    const { datos } = objetivo;
    const nueva = { porcentaje: datos.porcentaje, fijoMensual: datos.fijo_mensual, fijoMoneda: datos.fijo_moneda };
    const pedido = `desde ${nombreDelMes(datos.desde_mes)}, ${reglaEnPalabras(nueva)}`;
    const resuelto = await intentar(() => closerDelPrograma(db, datos));
    if (!resuelto.ok) return { antes: null, despues: null, sePuedeAplicar: false, razon: resuelto.razon, detalle: { resumen: `comisión de ${datos.closer} ${pedido}` } };

    const { id: userId, nombre } = resuelto.resultado;
    const hoy = hoyEnBogota();
    const mesActual = hoy.slice(0, 7);
    const rango = { desde: `${datos.desde_mes < mesActual ? datos.desde_mes : mesActual}-01`, hasta: hoy };
    const comision = async (tx: Db) =>
      sumarComisiones((await comisionesPorCloser({ programId: datos.programa_id, rango }, tx)).filter((fila) => fila.userId === userId));
    const suyas = (await reglasDelPrograma(db, datos.programa_id)).filter((regla) => regla.userId === userId);
    const rige = reglaDelMes(suyas, datos.desde_mes);
    const siguiente = suyas.find((regla) => regla.vigenteDesde.slice(0, 7) > datos.desde_mes);
    const [comisionAntes, prueba] = [
      await comision(db),
      await ensayar(db, async (tx) => {
        await ejecutar(tx, actor, objetivo, userId);
        return comision(tx);
      }),
    ];
    const antes = { closer: nombre, regla: rige ? reglaEnPalabras(rige) : null, desde_mes: rige?.vigenteDesde.slice(0, 7) ?? null };
    return {
      antes,
      despues: prueba.ok ? { closer: nombre, regla: reglaEnPalabras(nueva), desde_mes: datos.desde_mes } : null,
      dinero: { comision: { antes: dineroEnUsd(comisionAntes.totalUsd), despues: dineroEnUsd(prueba.ok ? prueba.resultado.totalUsd : null) } },
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: `comisión de ${nombre} ${pedido} (antes: ${antes.regla ?? "sin regla"})`,
        aviso: [
          prueba.ok && `Entre ${rango.desde} y ${rango.hasta} su comisión pasa de ${comisionEnUnaFrase(comisionAntes)} a ${comisionEnUnaFrase(prueba.resultado)}.`,
          datos.desde_mes > mesActual && `Hasta ${nombreDelMes(datos.desde_mes)} no cambia nada.`,
          tocaMesesCerrados(datos.desde_mes, hoy) && "Cambia meses que ya cerraron y pueden estar liquidados.",
          siguiente && `Rige hasta que empiece su regla de ${nombreDelMes(siguiente.vigenteDesde.slice(0, 7))}.`,
        ].filter(Boolean).join(" ") || undefined,
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeReglasDeComision(db, objetivo.id, opciones?.bloquear),
  async aplicar(db, actor, base) {
    const objetivo = base as ObjetivoDeRegla;
    return ejecutar(db, actor, objetivo, (await closerDelPrograma(db, objetivo.datos)).id);
  },
  creados: sinCreados,
  seDeshace: false,
  comoRevertir: "Se fija otra vez la regla anterior desde el mismo mes (la vista previa la muestra en «antes»). Una regla no se borra: si no tenía ninguna, se deja en 0 %.",
  llaveDeRepetido: llaveDelObjetivo("el programa"),
  lote: SIN_LOTE_POR_PROGRAMA,
  efectoExterno: false,
};
