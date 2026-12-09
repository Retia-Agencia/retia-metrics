import { z } from "zod";
import { sumarDias } from "@/lib/dias-habiles";

export const fechaBogotaSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(esFechaCalendario, {
  message: "Fecha inválida.",
});

export function desplazarFecha(fecha: string, dias: number): string {
  return sumarDias(fechaBogotaSchema.parse(fecha), dias);
}

function esFechaCalendario(fecha: string): boolean {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha);
  if (!partes) return false;
  const [, anioTexto, mesTexto, diaTexto] = partes;
  const anio = Number(anioTexto);
  const mes = Number(mesTexto);
  const dia = Number(diaTexto);
  const instante = new Date(0);
  instante.setUTCHours(0, 0, 0, 0);
  instante.setUTCFullYear(anio, mes - 1, dia);
  return instante.getUTCFullYear() === anio
    && instante.getUTCMonth() === mes - 1
    && instante.getUTCDate() === dia;
}
