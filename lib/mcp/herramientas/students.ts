import { z } from "zod";
import { abreFichaDeDeal } from "@/lib/auth/alcance-deals";
import { veStudents } from "@/lib/auth/roles";
import { NOMBRE_DE_ETAPA } from "@/lib/deals/etapas";
import { ErrorDeApp } from "@/lib/errors";
import { fechaDeInstanteEnBogota, monto, num } from "@/lib/format";
import { enlaceDeDeal, enlaceDeLead } from "@/lib/mcp/enlaces";
import { salidaDeStudents } from "@/lib/mcp/salidas/students";
import { parametroDeCohortes } from "@/lib/queries/cohorte-del-hub";
import { ONBOARDING_STUDENTS, VALORES_ORDEN_STUDENTS } from "@/lib/queries/estudiantes";
import { TAMANO_PAGINA } from "@/lib/queries/metricas-con-filas";
import { cargarDatosDeStudents } from "@/lib/students/cargar-datos";
import { lineasDeStudents } from "@/lib/students/lineas-de-students";
import { programaVisible } from "./programa";
import type { Herramienta } from "./tipos";

const entradaStudents = z.object({
  programa: z.string().min(1).max(100).describe("Slug del programa, como lo devuelve programas_visibles."),
  cohorte: z.string().min(1).max(400).optional().describe("Una o varias cohortes separadas por coma, por su identificador opaco, o «todas». Con varias salen los estudiantes con una línea vendida en alguna. Una cohorte que no existe falla con sus opciones."),
  nombre_sku: z.string().min(1).max(100).optional().describe("Nombre del SKU, por su identificador de texto: junta todos los ciclos de ese SKU."),
  sku: z.string().min(1).max(100).optional().describe("Identificador opaco de un SKU de un ciclo concreto."),
  onboarding: z.enum(ONBOARDING_STUDENTS).optional().describe("si: onboarding hecho. no: onboarding pendiente. Sin valor trae ambos."),
  q: z.string().max(200).optional().describe("Texto para buscar por nombre, correo, teléfono o cédula, como el buscador de la pantalla."),
  orden: z.enum(VALORES_ORDEN_STUDENTS).optional().describe("Orden de la lista; por defecto, por correo de la A a la Z."),
  pagina: z.number().int().min(1).max(1_000_000).default(1).describe("Página pedida, desde 1."),
}).strict();

export const studentsMcp: Herramienta<typeof entradaStudents> = {
  nombre: "students",
  titulo: "Students",
  descripcion:
    "Úsala cuando necesites la lista de estudiantes de un programa: quién ya pagó (Abonado o Completo), si su onboarding está hecho o pendiente, su SKU, ciclo, saldo y vencimiento. " +
    "Es la pantalla Students con los mismos filtros (ciclo, SKU, onboarding, búsqueda y orden) y trae el id del deal de cada estudiante para actuar sobre él. " +
    "Una fila por línea vendida, hasta 50 por página; los montos van siempre en USD. Para quién tiene saldos vencidos usa cartera_vencida. No modifica nada.",
  entrada: entradaStudents,
  salida: salidaDeStudents,
  puede: (contexto) => veStudents(contexto.rol),
  soloLectura: true,
  async ejecutar(contexto, entrada) {
    // Como la ruta del CSV de la pantalla: el alcance de la sesión, y un programa ajeno es un 404 igual que uno inexistente.
    if (!veStudents(contexto.rol)) throw new ErrorDeApp("No existe ese programa", 404);
    const visible = await programaVisible(contexto, entrada.programa);
    const datos = await cargarDatosDeStudents(contexto.db, {
      programId: visible.id,
      busqueda: {
        cohorte: entrada.cohorte, nombre_sku: entrada.nombre_sku, sku: entrada.sku,
        onboarding: entrada.onboarding, q: entrada.q, orden: entrada.orden,
      },
    });
    // La pantalla ignora en silencio un valor que no existe; una herramienta no: sería «todo» o «cero filas» sin explicación.
    for (const id of entrada.cohorte === "todas" ? [] : entrada.cohorte?.split(",") ?? []) {
      exigirOpcion("cohorte", id, null, datos.ciclos.some((c) => c.id === id) ? id : null, datos.ciclos.map((c) => `${c.codigo}: ${c.id}`));
    }
    exigirOpcion("sku", entrada.sku, null, datos.filtro.skuId, datos.opcionesSku.flatMap((o) => o.id && o.codigo ? [`${o.codigo}: ${o.id}`] : []));
    exigirOpcion("nombre_sku", entrada.nombre_sku, null, datos.filtro.nombreSku, [...new Set(datos.opcionesSku.flatMap((o) => o.slug ? [o.slug] : []))]);

    // ponytail: la lista completa se arma en memoria y se corta por página, igual que la pantalla y que cartera_vencida;
    // el techo es el de Students (cientos de estudiantes). Si crece 10x, paginar en SQL dentro de cargarDatosDeStudents.
    const lineas = lineasDeStudents(datos.filas, datos.pagos, datos.filtro);
    const numeroPagina = entrada.pagina;
    const inicio = (numeroPagina - 1) * TAMANO_PAGINA;
    const pagina = lineas.slice(inicio, inicio + TAMANO_PAGINA);
    const haySiguiente = inicio + TAMANO_PAGINA < lineas.length;
    // El enlace al deal, solo del deal que esta persona puede abrir (como la pantalla, ADR 0154).
    const actor = { userId: contexto.session.user.id, rol: contexto.rol, operaComoCloser: contexto.session.user.operaComoCloser };
    const usd = (valor: number) => ({ valor, moneda: "USD" as const, legible: monto(valor, "USD") });
    const filas = pagina.map(({ student: s, linea }) => ({
      id_del_deal: s.dealId,
      id_de_la_persona: s.leadId,
      nombre: s.nombre,
      email: s.email,
      cedula: s.cedula,
      onboarding: { hecho: s.onboardedAt != null, fecha: s.onboardedAt ? fechaDeInstanteEnBogota(s.onboardedAt) : null },
      etapa: { clave: s.etapa, nombre: NOMBRE_DE_ETAPA[s.etapa] },
      sku: { codigo: linea.skuCodigo, nombre: linea.skuNombre },
      ciclo: linea.cicloCodigo,
      dueno: s.ownerUserId ? { id_del_usuario: s.ownerUserId, nombre: s.ownerNombre } : null,
      vendido: usd(linea.valorVendidoUsd),
      abonado: usd(linea.abonadoUsd),
      saldo: linea.saldoUsd == null ? null : usd(Math.max(0, linea.saldoUsd)),
      saldo_no_calculable_porque: linea.sinSaldoPorque,
      acuerdo_de_pago: s.acuerdoPago,
      fecha_limite_de_pago: s.fechaLimitePago,
      vencida: s.vencido ? { fecha_limite: s.vencido.fechaLimite, dias_de_atraso: s.vencido.diasDeAtraso } : null,
      enlace_del_deal: abreFichaDeDeal(actor, { ownerUserId: s.ownerUserId }) ? enlaceDeDeal(visible.slug, s.dealId) : null,
      enlace_de_la_persona: enlaceDeLead(visible.slug, s.leadId),
    }));
    const estructurado = {
      programa: { nombre: visible.nombre, slug: visible.slug },
      filtros: {
        cohorte: parametroDeCohortes(datos.filtro.cicloId) ?? "todas",
        nombre_sku: datos.filtro.nombreSku ?? null,
        sku: datos.filtro.skuId ?? null,
        onboarding: datos.filtro.onboarded ?? null,
        busqueda: entrada.q?.trim() ? entrada.q : null,
        orden: datos.orden,
      },
      moneda: "USD" as const,
      total_de_estudiantes: datos.filas.length,
      total: lineas.length,
      pagina: numeroPagina,
      hay_otra_pagina: haySiguiente,
      filas,
    };
    return {
      texto: [
        `${num(datos.filas.length)} estudiantes en ${visible.nombre}; ${num(lineas.length)} filas (una por línea vendida), montos en USD. Página ${num(numeroPagina)}: ${num(filas.length)} filas. ${haySiguiente ? `Hay otra página; pide pagina ${numeroPagina + 1}.` : "No hay otra página."}`,
        ...filas.map((fila) => `- ${fila.nombre ?? fila.email} · ${fila.sku.nombre} ${fila.ciclo} · onboarding ${fila.onboarding.hecho ? `hecho el ${fila.onboarding.fecha}` : "pendiente"} · saldo ${fila.saldo?.legible ?? "—"}${fila.vencida ? ` · vencida hace ${num(fila.vencida.dias_de_atraso)} días` : ""} · ${fila.enlace_del_deal ?? fila.enlace_de_la_persona}`),
      ].join("\n"),
      estructurado,
    };
  },
};

function exigirOpcion(campo: string, pedido: string | undefined, valorTodos: string | null, resuelto: string | null, opciones: string[]) {
  if (pedido === undefined || pedido === valorTodos || resuelto !== null) return;
  throw new ErrorDeApp(`${campo} «${pedido}» no existe en este programa. Opciones: ${opciones.length ? opciones.join("; ") : "ninguna"}.`, 422);
}
