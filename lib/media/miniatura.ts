/** Expresión regular que sirve igual en JavaScript y en Postgres. */
export const DOMINIOS_DE_META = "(cdninstagram\\.com|fbcdn\\.net)";
const DE_META = new RegExp(`(^|\\.)${DOMINIOS_DE_META}$`);

/** Instagram y Facebook no dejan mostrar sus imágenes desde otro sitio, y sus direcciones vencen en unos cinco días. */
export const esImagenDeMeta = (url: string | null): boolean => url !== null && URL.canParse(url) && DE_META.test(new URL(url).hostname);

/** La dirección si el navegador la puede mostrar. Pedir una que no carga solo cuesta tiempo y deja un error por carta. */
export const miniaturaQueSeVe = (url: string | null): string | null => (esImagenDeMeta(url) ? null : url);
