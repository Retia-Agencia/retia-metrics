import { z } from "zod";
import { configuraPrograma } from "@/lib/auth/roles";
import { editarCohorte, esquemaNotasDeCohorte } from "@/lib/catalogo/cohortes";
import { huellaDeNotasDeCohorte, leerNotasDeCohorteParaAccion } from "@/lib/catalogo/notas-de-cohorte-para-accion";
import type { Db } from "@/lib/db/tipos";
import type { ActorDeMovimiento } from "@/lib/deals/mover-deal";
import { ErrorDeApp } from "@/lib/errors";
import { ensayar } from "./ensayo";
import { sinCreados } from "./creados";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { EN_LOTE, llaveDelObjetivo } from "./tipos";

/**
 * Notas de una cohorte. Llama la MISMA función que la pestaña Programa (`editarCohorte` en
 * `lib/catalogo/cohortes.ts`): validación (500 caracteres, vacío = sin notas) y rastro en `change_log` con origen mcp
 * viven allá. Capacidad: `configuraPrograma`, la de la pantalla (la server action pide `gerente`). Puerta `"ficha"`: la
 * pestaña Programa. No abre filas: `sinCreados`.
 */

const argumentos = z.object({
  cohorte_id: z.string().uuid("Cohorte inválida.").describe("Cohorte (ciclo) cuyas notas se cambian."),
  notas: esquemaNotasDeCohorte.shape.notas
    .describe("El texto de las notas de la cohorte (máximo 500 caracteres), o null para dejarla sin notas. Reemplaza las notas actuales completas."),
}).strict();

interface ObjetivoNotas extends ObjetivoAccionMcp {
  notas: string | null;
}

async function ejecutar(db: Db, actor: ActorDeMovimiento, objetivo: ObjetivoNotas) {
  const actual = await leerNotasDeCohorteParaAccion(db, objetivo.id);
  if (actual && actual.notas === objetivo.notas) throw new ErrorDeApp("La cohorte ya tiene esas notas: no cambia nada.", 409);
  return editarCohorte(db, actor.userId, objetivo.id, { notas: objetivo.notas }, "mcp");
}

export const editarNotasDeCohorteMcp: AccionMcp<typeof argumentos, Awaited<ReturnType<typeof ejecutar>>> = {
  clave: "editar_notas_de_cohorte",
  titulo: "Editar las notas de una cohorte",
  cuandoUsarla: "Cuando administración escribe, cambia o borra las notas de gerencia de una cohorte (texto libre de hasta 500 caracteres). Reemplaza el texto completo: para conservar lo anterior hay que volver a incluirlo. No toca la ventana, la meta ni los objetivos.",
  argumentos,
  ejemplo: {
    cohorte_id: "00000000-0000-4000-8000-000000000000",
    notas: "Cierre de ventas el viernes; priorizar seguimiento de agendados.",
  },
  puede: (contexto) => configuraPrograma(contexto.rol),
  puerta: "ficha", // La pestaña Programa abre con la puerta de la ficha y la edición de notas es de su pantalla.
  objetivoAusente: "No existe esa cohorte en este programa.",
  objetivos: (entrada) => [{ id: entrada.cohorte_id, notas: entrada.notas }],
  async ubicar(db, objetivo) {
    const cohorte = await leerNotasDeCohorteParaAccion(db, objetivo.id);
    return cohorte ? { programId: cohorte.programId, nombre: `Cohorte ${cohorte.codigo}`, antes: { notas: cohorte.notas } } : null;
  },
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoNotas;
    const actual = await leerNotasDeCohorteParaAccion(db, objetivo.id);
    if (!actual) throw new ErrorDeApp("No existe esa cohorte en este programa.", 404);
    const prueba = await ensayar(db, (tx) => ejecutar(tx, actor, objetivo));
    const despues = prueba.ok ? { notas: prueba.resultado.notas } : null;
    return {
      antes: { notas: actual.notas },
      despues,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: !despues
          ? `cambiar las notas de la cohorte ${actual.codigo}: ${actual.notas ?? "sin notas"} → ${objetivo.notas ?? "sin notas"}`
          : `notas de la cohorte ${actual.codigo}: ${actual.notas ?? "sin notas"} → ${despues.notas ?? "sin notas"}`,
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeNotasDeCohorte(db, objetivo.id, opciones?.bloquear),
  aplicar: (db, actor, objetivo) => ejecutar(db, actor, objetivo as ObjetivoNotas),
  creados: sinCreados,
  seDeshace: false,
  llaveDeRepetido: llaveDelObjetivo("la cohorte"),
  lote: EN_LOTE,
  efectoExterno: false,
};
