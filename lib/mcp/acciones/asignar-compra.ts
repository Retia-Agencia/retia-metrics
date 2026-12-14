import { z } from "zod";
import { asignaPagosDePasarela } from "@/lib/auth/roles";
import { asignarCompraALead } from "@/lib/pagos/asignar";
import { leerCompraParaAccion, leerLeadParaAsignarCompra } from "@/lib/pagos/compra-para-accion";
import { monto } from "@/lib/format";
import { ensayar } from "./ensayo";
import { huellaDeEstado } from "@/lib/db/huella";
import { sinCreados } from "./creados";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { EN_LOTE, llaveDelObjetivo } from "./tipos";

const argumentos = z.object({
  compra_id: z.string().uuid("Compra inválida."),
  lead_id: z.string().uuid("Lead inválido."),
}).strict();

interface Entrada extends ObjetivoAccionMcp {
  id: string;
  leadId: string;
}

function antesDeCompra(compra: NonNullable<Awaited<ReturnType<typeof leerCompraParaAccion>>>) {
  return {
    estado: compra.estado,
    proveedor: compra.proveedor,
    correo: compra.correo,
    monto: compra.monto,
    moneda: compra.moneda,
    lead_id: compra.leadId,
  };
}

function escribir(
  db: Parameters<typeof asignarCompraALead>[0],
  actor: Parameters<typeof asignarCompraALead>[1],
  objetivo: Entrada,
) {
  return asignarCompraALead(db, actor, objetivo.id, objetivo.leadId, { origen: "mcp" });
}

export const asignarCompraMcp: AccionMcp<typeof argumentos> = {
  clave: "asignar_compra",
  titulo: "Asignar compra de la pasarela a un lead",
  cuandoUsarla: "Cuando una compra de la pasarela (Hotmart) quedó sin emparejar y quien administra decide a qué persona del mismo programa pertenece. Solo vincula la compra: no crea abono ni mueve el deal.",
  argumentos,
  ejemplo: {
    compra_id: "00000000-0000-4000-8000-000000000000",
    lead_id: "00000000-0000-4000-8000-000000000001",
  },
  // ADR 0133: hoy solo administración asigna pagos de la pasarela.
  puede: (contexto) => asignaPagosDePasarela(contexto.rol),
  objetivoAusente: "No existe la compra.",
  objetivos: (entrada) => [{ id: entrada.compra_id, leadId: entrada.lead_id }],
  async ubicar(db, objetivo) {
    const compra = await leerCompraParaAccion(db, objetivo.id);
    return compra ? { programId: compra.programId, nombre: compra.nombre ?? compra.correo, antes: antesDeCompra(compra) } : null;
  },
  async revisar(db, actor, base) {
    const objetivo = base as Entrada;
    const compra = await leerCompraParaAccion(db, objetivo.id);
    // El lead se busca en el programa de la compra: uno de otro programa no aparece (frontera).
    const lead = compra ? await leerLeadParaAsignarCompra(db, compra.programId, objetivo.leadId) : null;
    const prueba = await ensayar(db, (tx) => escribir(tx, { userId: actor.userId, rol: actor.rol }, objetivo));
    return {
      antes: compra ? antesDeCompra(compra) : null,
      despues: prueba.ok ? { estado: "emparejada", lead_id: objetivo.leadId, emparejada_por: "manual" } : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: `asignar la compra${compra ? ` de ${compra.monto != null && compra.moneda ? monto(Number(compra.monto), compra.moneda) : "monto sin registrar"} (${compra.proveedor}, ${compra.correo})` : ""} a ${lead?.nombre ?? lead?.correo ?? "la persona elegida"}`,
        aviso: "Solo vincula la compra con la persona; no crea el abono ni mueve el deal.",
      },
    };
  },
  async huella(db, objetivo, opciones) {
    const compra = await leerCompraParaAccion(db, objetivo.id, opciones);
    return compra ? huellaDeEstado({ estado: compra.estado, leadId: compra.leadId }) : null;
  },
  aplicar: (db, actor, objetivo) => escribir(db, { userId: actor.userId, rol: actor.rol }, objetivo as Entrada),
  creados: sinCreados,
  seDeshace: false,
  llaveDeRepetido: llaveDelObjetivo("la compra"),
  lote: EN_LOTE,
  efectoExterno: false,
};
