import { z } from "zod";
import { ETAPAS } from "@/lib/deals/etapas";
import { ONBOARDING_STUDENTS, VALORES_ORDEN_STUDENTS } from "@/lib/queries/estudiantes";

const programa = z.object({
  nombre: z.string().describe("Nombre legible del programa."),
  slug: z.string().describe("Identificador opaco del programa usado en sus enlaces."),
}).strict().describe("Programa al que pertenecen todas las filas.");

const dineroUsd = (descripcion: string) => z.object({
  valor: z.number().describe("Valor en dólares sin formato."),
  moneda: z.literal("USD").describe("Moneda del valor; esta lista siempre va en USD, sin conversiones."),
  legible: z.string().describe("Valor listo para mostrar, con su moneda."),
}).strict().describe(descripcion);

export const salidaDeStudents = z.object({
  programa,
  filtros: z.object({
    cohorte: z.string().describe("Identificadores opacos de las cohortes elegidas separados por coma, o todas."),
    nombre_sku: z.string().nullable().describe("Nombre del SKU aplicado (su identificador de texto), o null si no se filtró."),
    sku: z.string().nullable().describe("Identificador opaco del SKU aplicado, o null si no se filtró."),
    onboarding: z.enum(ONBOARDING_STUDENTS).nullable().describe("Estado de onboarding aplicado: si es hecho, no es pendiente; null incluye ambos."),
    busqueda: z.string().nullable().describe("Texto de búsqueda aplicado, o null cuando no se filtró por texto."),
    orden: z.enum(VALORES_ORDEN_STUDENTS).describe("Orden aplicado a los estudiantes."),
  }).strict().describe("Filtros resueltos con los mismos criterios de la pantalla Students."),
  moneda: z.literal("USD").describe("Moneda de todos los montos de la lista; no hay conversión a pesos."),
  total_de_estudiantes: z.number().int().describe("Estudiantes (deals vigentes en Abonado o Completo) que cumplen los filtros."),
  total: z.number().int().describe("Filas de la lista: una por línea vendida de cada estudiante, como la pantalla."),
  pagina: z.number().int().describe("Página devuelta."),
  hay_otra_pagina: z.boolean().describe("Indica si quedan filas en otra página."),
  filas: z.array(z.object({
    id_del_deal: z.string().describe("Identificador opaco del deal del estudiante."),
    id_de_la_persona: z.string().describe("Identificador opaco de la persona."),
    nombre: z.string().nullable().describe("Nombre de la persona, cuando está disponible."),
    email: z.string().describe("Correo principal de la persona."),
    cedula: z.string().nullable().describe("Cédula normalizada de la persona, o null si no se ha registrado."),
    cedula_falta: z.boolean().describe("Verdadero si el programa exige la cédula y esta persona no la tiene: hay que pedírsela."),
    onboarding: z.object({
      hecho: z.boolean().describe("Indica si el onboarding ya se marcó."),
      fecha: z.string().nullable().describe("Día de Bogotá en que se marcó, con formato AAAA-MM-DD, o null si está pendiente."),
    }).strict().describe("Estado de onboarding del estudiante."),
    etapa: z.object({
      clave: z.enum(ETAPAS as [typeof ETAPAS[number], ...typeof ETAPAS[number][]]).describe("Clave estable de la etapa."),
      nombre: z.string().describe("Nombre de negocio de la etapa."),
    }).strict().describe("Etapa del deal."),
    sku: z.object({
      codigo: z.string().describe("Código del SKU vendido."),
      nombre: z.string().describe("Nombre del SKU vendido."),
    }).strict().describe("SKU de la línea vendida."),
    ciclo: z.string().describe("Código del ciclo (cohorte) de la línea vendida."),
    dueno: z.object({
      id_del_usuario: z.string().describe("Identificador opaco del closer dueño del deal."),
      nombre: z.string().nullable().describe("Nombre del closer, cuando está disponible."),
    }).strict().nullable().describe("Closer dueño del deal, o null si no tiene dueño."),
    vendido: dineroUsd("Valor vendido de la línea, con descuento."),
    abonado: dineroUsd("Lo abonado a la línea."),
    saldo: dineroUsd("Lo que falta por cobrar de la línea.").nullable()
      .describe("Saldo de la línea, o null cuando no se puede calcular (ver saldo_no_calculable_porque); null nunca es 0."),
    saldo_no_calculable_porque: z.enum(["moneda_distinta"]).nullable()
      .describe("Razón por la que el saldo es null: moneda_distinta si algún abono está en otra moneda; null si el saldo se calculó."),
    acuerdo_de_pago: z.string().nullable().describe("Acuerdo de pago registrado en el deal, cuando existe."),
    fecha_limite_de_pago: z.string().nullable().describe("Fecha límite de pago pactada en el deal con formato AAAA-MM-DD, o null si el deal no la tiene (entonces vence con el inicio de clases: mira vencida.fecha_limite)."),
    primer_pago: z.string().nullable().describe("Fecha del primer abono vigente del deal (AAAA-MM-DD, Bogotá), o null sin abonos."),
    ultimo_pago: z.string().nullable().describe("Fecha del último abono vigente del deal (AAAA-MM-DD, Bogotá), o null sin abonos."),
    vencida: z.object({
      fecha_limite: z.string().describe("Fecha límite contra la que venció, con formato AAAA-MM-DD."),
      fecha_definida_en_el_deal: z.boolean().describe("Verdadero si la fecha es la pactada en el deal; falso si es el inicio de clases de sus SKUs o de la cohorte activa."),
      dias_de_atraso: z.number().int().describe("Días calendario transcurridos desde la fecha límite."),
    }).strict().nullable().describe("Presente solo si el deal está en cartera vencida a hoy (Bogotá)."),
    enlace_del_deal: z.string().url().nullable().describe("Enlace al deal en el CRM; null si la persona no puede abrir ese deal (Customer Success, o un closer con el deal de otro dueño)."),
    enlace_de_la_persona: z.string().url().describe("Enlace a la ficha de la persona en el CRM."),
  }).strict().describe("Una línea vendida de un estudiante.")).describe("Filas de la página pedida."),
}).strict();
