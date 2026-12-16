import { z } from "zod";
import { estadoParaAccionDeal, nombresDeCatalogosParaAccion } from "@/lib/deals/estado-para-accion";
import { monto, usd } from "@/lib/format";
import { TOPE_VALOR_DE_LINEA_USD } from "@/lib/db/limites-de-dinero";
import { actualizarVentaTrasCambiarLineas, anularLinea, asignarLineaYRecalcular, cambiarSkuDeLinea, quitarLinea } from "@/lib/deals/cambios-de-linea";
import { editarValorDeLinea } from "@/lib/deals/lineas";
import {
  dealEditableParaLineas as dealEditable,
  estadoDeLineasParaAccion as estadoDeLineas,
  huellaDeAccionLineas as huellaDeLineas,
  lineaEsSinClasificarParaAccion,
  preciosDeListaParaAccion,
} from "@/lib/deals/lineas-para-accion";
import type { ActorDeMovimiento } from "@/lib/deals/mover-deal";
import type { Db } from "@/lib/db/tipos";
import { ensayar } from "./ensayo";
import { saldosDeLineas } from "@/lib/queries/saldo";
import { dineroEnUsd, entreComillas, fraseDeAbonos, unir } from "./resumen";
import { cambioDeDineroDelDeal, dineroDelDeal } from "./dinero-del-deal";
import { sinCreados, type CreadoMcp } from "./creados";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { EN_LOTE, EN_LOTE_NOMBRANDO_CADA_FILA, llave } from "./tipos";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";

/**
 * Acciones de líneas (SKUs) de un deal del MCP (ticket 386). Llaman las MISMAS funciones que la ficha
 * (`lib/deals/lineas.ts` y `lib/deals/cambios-de-linea.ts`): el valor vendido del deal, la cohorte, el rastro y la etapa tras anular se
 * recalculan allá. Quién puede es la regla de la ficha: el deal visible en el alcance de la sesión y
 * `puedeTrabajarDeal` (dueño o quien administra). La línea anulada no se edita ni se quita (`lineaVigente`).
 */

type Ejecucion<R> = (db: Db, actor: ActorDeMovimiento, objetivo: ObjetivoAccionMcp) => Promise<R>;

/** Lo que `describir` necesita para decir un SKU o una línea por su nombre, y el valor que la línea tiene hoy. */
interface NombresDeLinea {
  sku: (id: unknown) => string | undefined;
  linea: (id: unknown) => string | undefined;
  valorDeLinea: (id: unknown) => string | undefined;
  /** El precio de lista del SKU, con USD. */
  precioDeLista: (id: unknown) => string | undefined;
  /** El valor vendido de cada línea vigente que el deal ya tiene de ese SKU (otras distintas de la pedida). */
  valoresDeLineasDelSku: (skuId: unknown) => string[];
  /** La línea pedida es «Sin clasificar»: pasarla a un SKU que el deal ya tiene la funde con esa línea. */
  desdeSinClasificar: boolean;
  /** Los abonos vigentes de la línea en una frase con su moneda («2 abonos por USD 300,00»), o null si no tiene. */
  abonosDeLinea: string | null;
}

const dinero = (valor: unknown) => (valor == null ? undefined : monto(Number(valor), "USD"));

/** Lo común de todas: revisar es ensayar la ejecución real y comparar el estado de las líneas antes y después. */
function accionDeLinea<E extends z.ZodObject, R>(definicion: {
  clave: string;
  titulo: string;
  cuandoUsarla: string;
  argumentos: E;
  ejemplo: z.input<E>;
  objetivos: AccionMcp<E>["objetivos"];
  ejecutar: Ejecucion<R>;
  /** Lo que se va a guardar, con el SKU y el valor por nombre (`detalle.resumen`). */
  describir: (objetivo: ObjetivoAccionMcp, nombres: NombresDeLinea) => string;
  /** Las filas que la ejecución abrió (ticket 386): obligatorio, `sinCreados` si solo edita, quita o anula. */
  creados: AccionMcp<E, R>["creados"];
  /** Texto fijo, o uno que depende de si el deal es una cortesía (el párrafo de la cortesía solo se lee en una). */
  aviso?: string | ((cortesia: boolean) => string);
  /** La ejecución anula la línea sin más: su evento se puede deshacer. */
  seDeshace?: true;
  lote: AccionMcp<E, R>["lote"];
}): AccionMcp<E, R> {
  return {
    clave: definicion.clave,
    titulo: definicion.titulo,
    cuandoUsarla: definicion.cuandoUsarla,
    argumentos: definicion.argumentos,
    ejemplo: definicion.ejemplo,
    puede: (contexto) => abreOperacionMcp(contexto),
    objetivos: definicion.objetivos,
    async revisar(db, actor, objetivo) {
      const [deal, antes, dineroAntes, catalogos, precios, saldosDelDeal, desdeSinClasificar] = await Promise.all([
        estadoParaAccionDeal(db, objetivo.id),
        estadoDeLineas(db, objetivo.id),
        dineroDelDeal(db, objetivo.id),
        nombresDeCatalogosParaAccion(db, objetivo.id, { skus: [objetivo.skuId as string | undefined], lineas: [objetivo.lineaId as string | undefined] }),
        preciosDeListaParaAccion(db, objetivo.id, [objetivo.skuId as string | undefined].filter((id): id is string => !!id)),
        saldosDeLineas(db, [objetivo.id]),
        objetivo.lineaId ? lineaEsSinClasificarParaAccion(db, objetivo.id, objetivo.lineaId as string) : false,
      ]);
      const lineaDeAntes = (id: unknown) => antes?.lineas.find((linea) => linea.id === id);
      const prueba = await ensayar(db, async (tx) => {
        await definicion.ejecutar(tx, actor, objetivo);
        return { lineas: await estadoDeLineas(tx, objetivo.id), dinero: await dineroDelDeal(tx, objetivo.id) };
      });
      return {
        antes: deal && antes ? { ...antes, pendiente: deal.pendiente } : null,
        despues: prueba.ok ? prueba.resultado.lineas : null,
        dinero: {
          valor_vendido: { antes: dineroEnUsd(antes?.valor_vendido_usd), despues: dineroEnUsd(prueba.ok ? prueba.resultado.lineas?.valor_vendido_usd : null) },
          ...cambioDeDineroDelDeal(dineroAntes, prueba.ok ? prueba.resultado.dinero : null),
        },
        sePuedeAplicar: prueba.ok,
        razon: prueba.ok ? null : prueba.razon,
        detalle: {
          resumen: definicion.describir(objetivo, {
            sku: (id) => catalogos.skus.get(id as string),
            linea: (id) => catalogos.lineas.get(id as string),
            valorDeLinea: (id) => dinero(lineaDeAntes(id)?.valor_vendido_usd),
            precioDeLista: (id) => dinero(precios.get(id as string)),
            valoresDeLineasDelSku: (id) => {
              const codigo = catalogos.skus.get(id as string);
              return (antes?.lineas ?? []).filter((linea) => linea.sku === codigo && linea.id !== objetivo.lineaId)
                .map((linea) => dinero(linea.valor_vendido_usd) ?? "sin valor");
            },
            desdeSinClasificar,
            abonosDeLinea: fraseDeAbonos([...saldosDelDeal.values()].filter((linea) => linea.lineaId === objetivo.lineaId)),
          }),
          ...(definicion.aviso ? { aviso: typeof definicion.aviso === "string" ? definicion.aviso : definicion.aviso(deal?.cortesia ?? false) } : {}),
        },
      };
    },
    huella: (db, objetivo, opciones) => huellaDeLineas(db, objetivo.id, opciones),
    aplicar: (db, actor, objetivo) => definicion.ejecutar(db, actor, objetivo),
    creados: definicion.creados,
    eventoDeshacer: (nuevos) => nuevos.find((evento) => evento.tabla === "deal_lineas" && evento.anulacion != null),
    seDeshace: definicion.seDeshace ?? false,
    llaveDeRepetido: (objetivo) => (objetivo.lineaId ? [llave("la línea", objetivo.lineaId)] : [llave("el deal", objetivo.id)]),
    lote: definicion.lote,
    efectoExterno: false,
  };
}

const dealId = z.string().uuid("Deal inválido.");
const lineaId = z.string().uuid("Línea inválida.");
const valor = z.number().nonnegative("El valor vendido no puede ser negativo.")
  .max(TOPE_VALOR_DE_LINEA_USD, `El valor vendido no puede pasar de ${usd(TOPE_VALOR_DE_LINEA_USD)}.`);
const EJEMPLO_DEAL = "00000000-0000-4000-8000-000000000000";
const EJEMPLO_LINEA = "00000000-0000-4000-8000-000000000001";

// ───────────────────────────────────────────── asignar

const argumentosAsignar = z.object({
  deal_id: dealId,
  sku_id: z.string().uuid("SKU inválido."),
  valor_vendido_usd: valor.optional(),
  confirmar_repetido: z.boolean().optional(),
}).strict();

const FRASE_DE_REPETIDO = "otra vez, el deal ya lo tiene (confirmado: la persona compra otro cupo)";

export const asignarSkuMcp = accionDeLinea<typeof argumentosAsignar, Awaited<ReturnType<typeof asignarLineaYRecalcular>>>({
  clave: "asignar_sku",
  titulo: "Asignar SKU a un deal",
  cuandoUsarla: "Cuando un deal debe llevar un SKU más. Sin valor vendido se usa el precio de lista del SKU. El SKU tiene que estar activo y ser del programa del deal. Si el deal ya tiene una línea vigente de ese SKU se rechaza: confirmar_repetido: true la asigna otra vez, solo cuando la persona compra otro cupo del mismo SKU (por ejemplo varios puestos); si pagó de más, se usa editar_valor_linea con el sobrepago.",
  argumentos: argumentosAsignar,
  ejemplo: { deal_id: EJEMPLO_DEAL, sku_id: EJEMPLO_LINEA, valor_vendido_usd: 797 },
  lote: EN_LOTE,
  objetivos: (entrada) => [{ id: entrada.deal_id, skuId: entrada.sku_id, valor: entrada.valor_vendido_usd, confirmarRepetido: entrada.confirmar_repetido }],
  creados: (linea): CreadoMcp[] => [{ tipo: "linea", id: linea.id }],
  describir: (objetivo, nombres) => `asignar el SKU ${nombres.sku(objetivo.skuId) ?? "elegido"} al deal ${objetivo.valor != null ? `con valor vendido ${dinero(objetivo.valor)}` : `al precio de lista${nombres.precioDeLista(objetivo.skuId) ? ` (${nombres.precioDeLista(objetivo.skuId)})` : ""}`}${objetivo.confirmarRepetido && nombres.valoresDeLineasDelSku(objetivo.skuId).length > 0 ? `, ${FRASE_DE_REPETIDO}` : ""}`,
  async ejecutar(db, actor, objetivo) {
    const { deal, etiqueta } = await dealEditable(db, actor, objetivo.id);
    const rastro = { actorId: actor.userId, etiqueta, origen: "mcp" as const };
    return asignarLineaYRecalcular(db, {
      deal,
      skuId: objetivo.skuId as string,
      valorVendidoUsd: objetivo.valor as number | undefined,
      confirmarRepetido: objetivo.confirmarRepetido as boolean | undefined,
      ...rastro,
    });
  },
});

// ───────────────────────────────────────────── editar valor

const argumentosEditarValor = z.object({
  deal_id: dealId,
  linea_id: lineaId,
  valor_vendido_usd: valor,
  confirmar_sobrepago: z.boolean().optional(),
}).strict();

export const editarValorLineaMcp = accionDeLinea({
  clave: "editar_valor_linea",
  titulo: "Editar el valor vendido de una línea",
  cuandoUsarla: "Cuando el valor vendido de un SKU del deal se pactó distinto al precio de lista. No sirve con una línea anulada. El valor tiene que ser mayor que cero: una venta sin cobro es una cortesía: usa marcar_cortesia. Si el valor queda por debajo de lo ya abonado deja un sobrepago: la vista previa lo nombra y confirmar_sobrepago: true lo acepta.",
  argumentos: argumentosEditarValor,
  ejemplo: { deal_id: EJEMPLO_DEAL, linea_id: EJEMPLO_LINEA, valor_vendido_usd: 697 },
  lote: EN_LOTE,
  objetivos: (entrada) => [{ id: entrada.deal_id, lineaId: entrada.linea_id, valor: entrada.valor_vendido_usd, confirmarSobrepago: entrada.confirmar_sobrepago }],
  creados: sinCreados,
  describir: (objetivo, nombres) => `cambiar el valor vendido de la línea ${nombres.linea(objetivo.lineaId) ?? "elegida"}: ${nombres.valorDeLinea(objetivo.lineaId) ?? "sin valor"} → ${dinero(objetivo.valor)}${objetivo.confirmarSobrepago ? ", con el sobrepago confirmado" : ""}`,
  async ejecutar(db, actor, objetivo) {
    const { deal, etiqueta } = await dealEditable(db, actor, objetivo.id);
    const rastro = { actorId: actor.userId, etiqueta, origen: "mcp" as const };
    await editarValorDeLinea(db, {
      deal,
      lineaId: objetivo.lineaId as string,
      valorVendidoUsd: objetivo.valor as number,
      confirmarSobrepago: objetivo.confirmarSobrepago as boolean | undefined,
      ...rastro,
    });
    await actualizarVentaTrasCambiarLineas(db, deal.id, rastro);
  },
});

// ───────────────────────────────────────────── quitar y anular

const argumentosLinea = z.object({ deal_id: dealId, linea_id: lineaId }).strict();

export const quitarLineaMcp = accionDeLinea({
  clave: "quitar_linea",
  titulo: "Quitar una línea sin abonos",
  cuandoUsarla: "Cuando un SKU se asignó por error a un deal y todavía no tiene abonos. Con abonos se usa anular_linea.",
  argumentos: argumentosLinea,
  ejemplo: { deal_id: EJEMPLO_DEAL, linea_id: EJEMPLO_LINEA },
  lote: EN_LOTE_NOMBRANDO_CADA_FILA,
  objetivos: (entrada) => [{ id: entrada.deal_id, lineaId: entrada.linea_id }],
  creados: sinCreados,
  aviso: (cortesia) => cortesia
    ? "Si fue un error, se puede deshacer: la línea vuelve al deal. Es una cortesía, así que solo quien administra puede hacerlo: quitar la línea le quita la marca y la saca de Completo; deshacerlo la devuelve si mientras tanto el deal no se perdió, no pasó a A futuro y no recibió pagos ni otra línea."
    : "Si fue un error, se puede deshacer: la línea vuelve al deal.",
  seDeshace: true,
  describir: (objetivo, nombres) => `quitar la línea ${nombres.linea(objetivo.lineaId) ?? "elegida"}${nombres.valorDeLinea(objetivo.lineaId) ? ` (valor vendido ${nombres.valorDeLinea(objetivo.lineaId)})` : ""}${nombres.abonosDeLinea ? `, que tiene ${nombres.abonosDeLinea}` : ", que no tiene abonos"}`,
  async ejecutar(db, actor, objetivo) {
    const { deal, etiqueta } = await dealEditable(db, actor, objetivo.id);
    return quitarLinea(db, { deal, lineaId: objetivo.lineaId as string, rol: actor.rol, actorId: actor.userId, etiqueta, origen: "mcp" });
  },
});

export const anularLineaMcp = accionDeLinea({
  clave: "anular_linea",
  titulo: "Anular una línea con abonos",
  cuandoUsarla: "Cuando la línea de un deal que ya tiene abonos debe dejar de contar. Anula también sus abonos y recalcula el valor vendido y la etapa del deal. Si la persona sí pagó y solo cambia de SKU o de cohorte, usa cambiar SKU.",
  argumentos: argumentosLinea,
  ejemplo: { deal_id: EJEMPLO_DEAL, linea_id: EJEMPLO_LINEA },
  lote: EN_LOTE_NOMBRANDO_CADA_FILA,
  objetivos: (entrada) => [{ id: entrada.deal_id, lineaId: entrada.linea_id }],
  creados: sinCreados,
  aviso: (cortesia) => cortesia
    ? "Si fue un error, se puede deshacer: la línea vuelve con los abonos que se anulan ahora, y la etapa y el saldo se recalculan. Es una cortesía, así que solo quien administra puede hacerlo: anular la línea le quita la marca y la saca de Completo; deshacerlo la devuelve si mientras tanto el deal no se perdió, no pasó a A futuro y no recibió pagos ni otra línea."
    : "Si fue un error, se puede deshacer: la línea vuelve con los abonos que se anulan ahora, y la etapa y el saldo se recalculan.",
  seDeshace: true,
  describir: (objetivo, nombres) => `anular la línea ${nombres.linea(objetivo.lineaId) ?? "elegida"}${nombres.valorDeLinea(objetivo.lineaId) ? ` (valor vendido ${nombres.valorDeLinea(objetivo.lineaId)})` : ""}${nombres.abonosDeLinea ? ` y sus abonos (${nombres.abonosDeLinea})` : ""}`,
  async ejecutar(db, actor, objetivo) {
    const { deal, etiqueta } = await dealEditable(db, actor, objetivo.id);
    return anularLinea(db, { deal, lineaId: objetivo.lineaId as string, rol: actor.rol, actorId: actor.userId, etiqueta, origen: "mcp" });
  },
});

// ───────────────────────────────────────────── cambiar SKU (ADR 0147)

const argumentosCambiar = z.object({
  deal_id: dealId,
  linea_id: lineaId,
  sku_id: z.string().uuid("SKU inválido."),
  motivo: z.string().trim().min(1, "El motivo es obligatorio."),
  abonos: z.enum(["pasar", "descartar"]),
  confirmar_repetido: z.boolean().optional(),
}).strict();

/** Reclasificar un cobro «Sin clasificar» a un SKU que el deal ya tiene no crea otra línea. */
const seFunde = (objetivo: ObjetivoAccionMcp, nombres: NombresDeLinea) =>
  nombres.desdeSinClasificar && nombres.valoresDeLineasDelSku(objetivo.skuId).length > 0;

function textoDelValor(objetivo: ObjetivoAccionMcp, nombres: NombresDeLinea): string {
  const existentes = nombres.valoresDeLineasDelSku(objetivo.skuId);
  if (seFunde(objetivo, nombres)) {
    // Con varios cupos del mismo SKU no se sabe de antemano a cuál van los abonos: no se nombra un valor que podría ser otro.
    return existentes.length === 1
      ? `el deal ya tiene una línea de ese SKU: conserva su valor vendido (${existentes[0]}) y no se crea otra`
      : `el deal ya tiene varias líneas de ese SKU${objetivo.abonos === "pasar" ? ": los abonos pasan a la primera que los admite" : ""} y no se crea otra`;
  }
  const valorNuevo = `valor vendido de la línea: ${nombres.valorDeLinea(objetivo.lineaId) ?? "sin valor"} → ${nombres.precioDeLista(objetivo.skuId) ?? "el precio de lista del SKU nuevo"} (precio de lista)`;
  return objetivo.confirmarRepetido && existentes.length > 0 ? `${valorNuevo}, ${FRASE_DE_REPETIDO}` : valorNuevo;
}

export const cambiarSkuMcp = accionDeLinea<typeof argumentosCambiar, Awaited<ReturnType<typeof cambiarSkuDeLinea>>>({
  clave: "cambiar_sku",
  titulo: "Cambiar el SKU de una línea",
  cuandoUsarla: "Cuando un deal debe pasar a otro SKU, por ejemplo de otra cohorte: así cambia la cohorte del deal. Anula la línea anterior y crea otra al precio de lista del SKU nuevo. Si la línea tiene abonos, «pasar» los mueve a la línea nueva y «descartar» los anula. El motivo es obligatorio. Para sumar un SKU sin quitar otro se usa asignar_sku. Si el deal ya tiene una línea vigente del SKU nuevo se rechaza: confirmar_repetido: true lo permite, solo cuando la persona tiene varios cupos del mismo SKU y los pasa juntos (una línea «Sin clasificar» no lo necesita: se funde con la que ya hay). En una cortesía se rechaza: primero se deshace la cortesía.",
  argumentos: argumentosCambiar,
  ejemplo: { deal_id: EJEMPLO_DEAL, linea_id: EJEMPLO_LINEA, sku_id: EJEMPLO_LINEA, motivo: "Pasa a la cohorte siguiente.", abonos: "pasar" },
  creados: (cambio): CreadoMcp[] => [{ tipo: "linea", id: cambio.linea.id }],
  lote: EN_LOTE_NOMBRANDO_CADA_FILA,
  objetivos: (entrada) => [{ id: entrada.deal_id, lineaId: entrada.linea_id, skuId: entrada.sku_id, motivo: entrada.motivo, abonos: entrada.abonos, confirmarRepetido: entrada.confirmar_repetido }],
  aviso: "Este cambio no se deshace: para volver atrás, se cambia otra vez al SKU anterior.",
  describir: (objetivo, nombres) => unir([
    `cambiar la línea ${nombres.linea(objetivo.lineaId) ?? "elegida"} al SKU ${nombres.sku(objetivo.skuId) ?? "elegido"}`,
    textoDelValor(objetivo, nombres),
    `abonos${nombres.abonosDeLinea ? ` (${nombres.abonosDeLinea})` : ""}: ${objetivo.abonos !== "pasar" ? "se anulan" : seFunde(objetivo, nombres) ? "pasan a la línea que ya existe" : "pasan a la línea nueva"}`,
    `motivo: ${entreComillas(objetivo.motivo as string)}`,
  ], ", "),
  async ejecutar(db, actor, objetivo) {
    const { deal, etiqueta } = await dealEditable(db, actor, objetivo.id);
    return cambiarSkuDeLinea(db, {
      deal,
      lineaId: objetivo.lineaId as string,
      skuId: objetivo.skuId as string,
      motivo: objetivo.motivo as string,
      abonos: objetivo.abonos as "pasar" | "descartar",
      confirmarRepetido: objetivo.confirmarRepetido as boolean | undefined,
      actorId: actor.userId,
      etiqueta,
      origen: "mcp",
    });
  },
});
