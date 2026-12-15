/**
 * Las columnas de las vistas `crm_definicion.agendas` y `ventas` que copian el conjunto y el anuncio del envío de origen
 * (la pauta de Retia los lleva en utm_content y utm_term). Archivo sin imports: `lib/db/definiciones.ts` lo usa y el esquema
 * carga definiciones, así que importar desde `utm-del-envio.ts` (que importa el esquema) haría un ciclo.
 */
export const COLUMNAS_DE_LA_PAUTA_EN_VISTAS = { conjunto: "utm_content", anuncio: "utm_term" } as const;
