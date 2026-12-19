import { z } from "zod";
import { auditaComision } from "@/lib/auth/roles";
import { porcentajeDeComision } from "@/lib/catalogo/porcentaje-de-comision";
import { huellaDeEstado } from "@/lib/db/huella";
import { corregirComisionDeLinea, porcentajeCongeladoDeLinea } from "@/lib/deals/comision-de-linea";
import { estadoParaAccionDeal, nombresDeCatalogosParaAccion } from "@/lib/deals/estado-para-accion";
import { pctDePuntos } from "@/lib/format";
import { nombresDeUsuariosYCohortes } from "@/lib/queries/resolver-filtros";
import { cambioDeDineroDelDeal, dineroDelDeal } from "./dinero-del-deal";
import { sinCreados } from "./creados";
import { ensayar } from "./ensayo";
import { entreComillas, unir } from "./resumen";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { EN_LOTE, llaveDelCampo } from "./tipos";

const argumentos = z.object({
  deal_id: z.string().uuid("Deal inválido."),
  linea_id: z.string().uuid("Línea inválida."),
  porcentaje: porcentajeDeComision,
}).strict();

interface Objetivo extends ObjetivoAccionMcp {
  lineaId: string;
  comision: number;
}

type Actor = Parameters<typeof corregirComisionDeLinea>[1];

const frase = (pct: string | null) => (pct === null ? "sin porcentaje congelado" : pctDePuntos(Number(pct)));

/** Corregir el % congelado de una línea vendida: lo que la comisión ya fijó no lo cambia ninguna pantalla (ticket 546, ADR 0119 punto 3). */
export const corregirComisionMcp: AccionMcp<typeof argumentos> = {
  clave: "corregir_comision",
  titulo: "Corregir la comisión de una línea",
  cuandoUsarla: "Cuando el porcentaje de comisión que quedó congelado en una línea vendida es el equivocado (se congela con el primer pago y ninguna pantalla lo cambia). Solo gerencia. La línea tiene que estar vendida, con porcentaje ya congelado; el porcentaje va en puntos (15 = 15 %), de 0 a 100 con máximo dos decimales. Cambia la comisión de esa venta para su closer en Mi espacio, el Hub y comisión por línea; no toca el porcentaje del SKU.",
  argumentos,
  ejemplo: {
    deal_id: "00000000-0000-4000-8000-000000000000",
    linea_id: "00000000-0000-4000-8000-000000000001",
    porcentaje: 12.5,
  },
  puede: (contexto) => auditaComision(contexto.rol),
  objetivos: (entrada) => [{ id: entrada.deal_id, lineaId: entrada.linea_id, comision: entrada.porcentaje }],
  async revisar(db, actor, base) {
    const objetivo = base as Objetivo;
    const [deal, pctAntes, dineroAntes, catalogos] = await Promise.all([
      estadoParaAccionDeal(db, objetivo.id),
      porcentajeCongeladoDeLinea(db, objetivo.lineaId),
      dineroDelDeal(db, objetivo.id),
      nombresDeCatalogosParaAccion(db, objetivo.id, { lineas: [objetivo.lineaId] }),
    ]);
    const nombres = await nombresDeUsuariosYCohortes(db, deal?.ownerUserId ? [deal.ownerUserId] : [], []);
    const prueba = await ensayar(db, async (tx) => {
      const cambio = await corregirComisionDeLinea(tx, actor as Actor, { dealId: objetivo.id, lineaId: objetivo.lineaId, porcentaje: objetivo.comision }, { origen: "mcp" });
      return { cambio, dinero: await dineroDelDeal(tx, objetivo.id) };
    });
    const closer = deal?.ownerUserId ? { id: deal.ownerUserId, nombre: nombres.usuarios.get(deal.ownerUserId) ?? "Sin nombre" } : null;
    return {
      antes: { porcentaje: pctAntes === null ? null : Number(pctAntes), closer },
      despues: prueba.ok ? { porcentaje: Number(prueba.resultado.cambio.despues), closer } : null,
      dinero: cambioDeDineroDelDeal(dineroAntes, prueba.ok ? prueba.resultado.dinero : null),
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: unir([
          `corregir la comisión de la línea ${catalogos.lineas.get(objetivo.lineaId) ?? "elegida"}`,
          `porcentaje: ${frase(pctAntes)} → ${pctDePuntos(objetivo.comision)}`,
          `la comisión es de ${closer ? entreComillas(closer.nombre) : "nadie (el deal no tiene dueño)"}`,
        ], ", "),
        aviso: "Si fue un error, se puede deshacer: la línea vuelve al porcentaje anterior. El porcentaje del SKU no cambia: las próximas ventas congelan el de ese día.",
      },
    };
  },
  async huella(db, objetivo) {
    const deal = await estadoParaAccionDeal(db, objetivo.id);
    if (!deal) return null;
    return huellaDeEstado({ deal: deal.anuladoEn, pct: await porcentajeCongeladoDeLinea(db, (objetivo as Objetivo).lineaId) });
  },
  async aplicar(db, actor, objetivo) {
    const o = objetivo as Objetivo;
    return corregirComisionDeLinea(db, actor as Actor, { dealId: o.id, lineaId: o.lineaId, porcentaje: o.comision }, { origen: "mcp" });
  },
  eventoDeshacer: (nuevos) => nuevos.find((evento) =>
    evento.tabla === "deal_lineas" && evento.resumen.some((cambio) => cambio.campo === "comisionPorcentaje")
  ),
  creados: sinCreados,
  seDeshace: true,
  llaveDeRepetido: llaveDelCampo("la línea", "lineaId"),
  lote: EN_LOTE,
  efectoExterno: false,
};
