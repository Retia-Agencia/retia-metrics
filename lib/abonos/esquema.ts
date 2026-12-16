import { z } from "zod";
import { PATRON_DE_PESOS } from "./cobro-en-cop";
import { esquemaEnlaceComprobante } from "./enlace-comprobante";

/**
 * Esquema zod de un abono (ADR 0013). Solo la validacion del borde. Desde el corte
 * de la migracion 0020 el abono cuelga del DEAL (`abonos.deal_id`, ADR 0037): `sales`
 * ya no existe. La funcion que escribe abonos la trae el ticket 060.
 *
 * La moneda vive al lado del monto para que nunca se convierta en silencio
 * (restriccion dura de AGENTS.md). `monto` es siempre USD (`z.literal`): lo que el abono
 * vale para ventas, saldos y caja. Si se cobro en pesos, `montoCop` guarda los que dice el
 * comprobante (ADR 0161); no se calcula a partir de la TRM y nunca se suma al USD.
 *
 * El monto se recibe como texto (la columna es `numeric`, que Drizzle mapea a
 * string): un adelanto POSITIVO con hasta dos decimales. Cero o negativo no es un
 * abono.
 *
 * El historico y el importador escriben por su lado (`lib/deals/historico.ts`,
 * `lib/migracion/importar.ts`) y pueden dejar la plataforma nula.
 */
export const esquemaAbono = z.object({
  dealId: z.string().uuid("Deal inválido."),
  lineaId: z.string().uuid("Línea inválida.").optional(),
  programId: z.string().uuid("Programa inválido."),
  fecha: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha debe ser YYYY-MM-DD."),
  monto: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "El monto debe ser un número (por ejemplo 750 o 750.00).")
    .refine((v) => Number(v) > 0, "El monto debe ser mayor que cero."),
  moneda: z.literal("USD").default("USD"),
  montoCop: z
    .string()
    .trim()
    .regex(PATRON_DE_PESOS, "Los pesos son un número entero sin puntos ni signos (por ejemplo 1700000).")
    .optional(),
  plataformaId: z
    .string({ error: "Elige la plataforma por la que entró el pago." })
    .uuid("Plataforma inválida."),
  comprobanteUrl: esquemaEnlaceComprobante().optional(),
});
