import { z } from "zod";

/**
 * El porcentaje de comisión en puntos (15 = 15 %): lo valida igual el SKU que lo fija y la corrección de una línea ya
 * congelada. Vive solo, sin dependencias, para que la escritura de la comisión de una línea no arrastre el catálogo de
 * SKUs entero (objetivos y alcance) al importarlo.
 */
export const porcentajeDeComision = z.coerce.number()
  .min(0, "La comisión debe estar entre 0 y 100.")
  .max(100, "La comisión debe estar entre 0 y 100.")
  .refine((valor) => /^\d+(\.\d{1,2})?$/.test(String(valor)), "La comisión debe tener máximo dos decimales.");
