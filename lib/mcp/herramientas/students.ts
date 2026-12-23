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
import { campoPrograma, programaVisible } from "./programa";
import { faltaCedula } from "@/lib/leads/cedula";
import { campoDePagina, campoDeTamanoDePagina, cortarPagina, fraseDeSiguientePagina } from "./paginacion";
import type { Herramienta } from "./tipos";

const entradaStudents = z.object({
  programa: campoPrograma,
  cohorte: z.string().min(1).max(400).optional().describe("Una o varias cohortes separadas por coma, por nombre (C3) o id, o «todas». Con varias salen los estudiantes con una línea vendida en alguna. Una cohorte que no existe falla con sus opciones."),
  nombre_sku: z.string().min(1).max(100).optional().describe("Nombre del SKU, por nombre o su identificador de texto: junta todos los ciclos de ese SKU. Uno que no existe falla con sus opciones."),
  sku: z.string().min(1).max(100).optional().describe("SKU de un ciclo concreto, por su código o id. Uno que no existe falla con sus opciones."),
  onboarding: z.enum(ONBOARDING_STUDENTS).optional().describe("si: onboarding hecho. no: onboarding pendiente. Sin valor trae ambos."),
  q: z.string().max(200).optional().describe("Texto para buscar por nombre, correo, teléfono o cédula, como el buscador de la pantalla."),
  orden: z.enum(VALORES_ORDEN_STUDENTS).optional().describe("Orden de la lista; por defecto, por correo de la A a la Z. primer_pago:asc empieza por quien pagó hace más tiempo; sin abonos va al final."),
  pagina: campoDePagina,
  tamano_de_pagina: campoDeTamanoDePagina(TAMANO_PAGINA),
}).strict();

export const studentsMcp: Herramienta<typeof entradaStudents, typeof salidaDeStudents> = {
  nombre: "students",
  titulo: "Students",
  descripcion:
    "Úsala cuando necesites la lista de estudiantes de un programa: quién ya pagó (Abonado o Completo), si su onboarding está hecho o pendiente, su SKU, ciclo, saldo y vencimiento. " +
    "Es la pantalla Students con los mismos filtros (ciclo, SKU, onboarding, búsqueda y orden) y trae el id del deal de cada estudiante para actuar sobre él. " +
    "Una fila por línea vendida, 50 por página (tamano_de_pagina cambia cuántas); los montos van siempre en USD. Para quién tiene saldos vencidos usa cartera_vencida. No modifica nada.",
  entrada: entradaStudents,
  salida: salidaDeStudents,
  puede: (contexto) => veStudents(contexto.rol),
  soloLectura: true,
  async ejecutar(contexto, entrada) {
    // Como la ruta del CSV de la pantalla: el alcance de la sesión, y un programa ajeno es un 404 igual que uno inexistente.
    if (!veStudents(contexto.rol)) throw new ErrorDeApp("No existe ese programa", 404, "programa_por_rol");
    const visible = await programaVisible(contexto, entrada.programa);
    const datos = await cargarDatosDeStudents(contexto.db, {
      programId: visible.id,
      busqueda: {
        cohorte: entrada.cohorte, nombre_sku: entrada.nombre_sku, sku: entrada.sku,
        onboarding: entrada.onboarding, q: entrada.q, orden: entrada.orden,
      },
      // Cohorte y SKU por nombre o id; uno que no existe falla con sus opciones en vez de traer «todo» o «cero filas».
      resolverPara: visible.nombre,
    });
    // ponytail: la lista completa se arma en memoria y se corta por página, igual que la pantalla y que cartera_vencida;
    // el techo es el de Students (cientos de estudiantes). Si crece 10x, paginar en SQL dentro de cargarDatosDeStudents.
    const lineas = lineasDeStudents(datos.filas, datos.pagos, datos.filtro);
    const numeroPagina = entrada.pagina;
    const { inicio, haySiguiente } = cortarPagina(numeroPagina, entrada.tamano_de_pagina, lineas.length);
    const pagina = lineas.slice(inicio, inicio + entrada.tamano_de_pagina);
    // El enlace al deal, solo del deal que esta persona puede abrir (como la pantalla, ADR 0154).
    const actor = { userId: contexto.session.user.id, rol: contexto.rol, operaComoCloser: contexto.session.user.operaComoCloser };
    const usd = (valor: number) => ({ valor, moneda: "USD" as const, legible: monto(valor, "USD") });
    const filas = pagina.map(({ student: s, linea }) => ({
      id_del_deal: s.dealId,
      id_de_la_persona: s.leadId,
      nombre: s.nombre,
      email: s.email,
      cedula: s.cedula,
      cedula_falta: faltaCedula(s),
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
      primer_pago: s.primerPago,
      ultimo_pago: s.ultimoPago,
      vencida: s.vencido ? { fecha_limite: s.vencido.fechaLimite, fecha_definida_en_el_deal: s.vencido.fechaPropia, dias_de_atraso: s.vencido.diasDeAtraso } : null,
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
        `${num(datos.filas.length)} estudiantes en ${visible.nombre}; ${num(lineas.length)} filas (una por línea vendida), montos en USD. Página ${num(numeroPagina)}: ${num(filas.length)} filas. ${fraseDeSiguientePagina(numeroPagina, entrada.tamano_de_pagina, lineas.length)}`,
        ...filas.map((fila) => `- ${fila.nombre ?? fila.email} · ${fila.sku.nombre} ${fila.ciclo} · onboarding ${fila.onboarding.hecho ? `hecho el ${fila.onboarding.fecha}` : "pendiente"} · saldo ${fila.saldo?.legible ?? "—"}${fila.vencida ? ` · vencida hace ${num(fila.vencida.dias_de_atraso)} días` : ""} · ${fila.enlace_del_deal ?? fila.enlace_de_la_persona}`),
      ].join("\n"),
      estructurado,
    };
  },
};

