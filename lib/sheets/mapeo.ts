/**
 * El vocabulario del formulario de aplicacion: que titulo de pregunta alimenta que campo.
 * Los titulos viven aqui y no en `lib/ingesta/` (regla de lint). La resolucion por
 * texto es de `lib/ingesta/mapeo-de-columnas.ts`.
 */

import type { MapeoColumnas } from "@/lib/ingesta/mapeo-de-columnas";

/** El mapeo por defecto de un formulario de aplicacion. Sirve para los dos programas. */
export const MAPEO_FORMULARIO: MapeoColumnas = {
  nombre: "nombre completo",
  emailNormalizado: "correo electronico",
  telefono: "whatsapp",
  ingresoDeclarado: "ganas mensualmente",
  porQueAplico: "que te motivo",
  urgencia: "que tan urgente",
  cargo: "situacion profesional",
  capacidadInvertir: "capacidad de invertir",
  agenda: "agenda aqui tu entrevista",
  utmSource: "utm_source",
  utmMedium: "utm_medium",
  utmCampaign: "utm_campaign",
  fechaAplicacion: "submitted at",
  estado: "estado",
};

export const OBLIGATORIOS_FORMULARIO = ["emailNormalizado", "fechaAplicacion"];
