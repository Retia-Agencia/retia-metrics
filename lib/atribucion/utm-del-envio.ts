import { sql } from "drizzle-orm";
import { submissions } from "@/lib/db/schema";

export type CampoUtm = "source" | "medium" | "campaign" | "content" | "term" | "id";

/** Una macro sin expandir es un centinela, no un dato atribuible. */
export function esMacro(valor: string | null): boolean {
  return valor?.includes("{{") ?? false;
}

export interface UtmsDelEnvio {
  fbclid: string | null;
  source: string | null;
  medium: string | null;
  campaign: string | null;
  content: string | null;
  term: string | null;
  id: string | null;
  idsMeta: {
    adId: string | null;
    adsetId: string | null;
    campaignId: string | null;
  };
}

export const columnasUtmDelEnvio = {
  utmSource: submissions.utmSource,
  utmMedium: submissions.utmMedium,
  utmCampaign: submissions.utmCampaign,
  utmContent: submissions.utmContent,
  utmTerm: submissions.utmTerm,
  utmId: submissions.utmId,
  respuestasUtm: sql<unknown>`jsonb_path_query_array(
    ${submissions.respuestas},
    '$.keyvalue() ? (@.key like_regex "^ *(fbclid|utm_content|utm_term|utm_id|ad_id|adset_id|campaign_id) *$" flag "i")'
  )`,
};

/** Proyeccion completa reservada para las fichas que muestran las respuestas del formulario. */
export const columnasDelEnvioConRespuestas = {
  utmSource: submissions.utmSource,
  utmMedium: submissions.utmMedium,
  utmCampaign: submissions.utmCampaign,
  utmContent: submissions.utmContent,
  utmTerm: submissions.utmTerm,
  utmId: submissions.utmId,
  respuestas: submissions.respuestas,
};

/** Convierte los pares filtrados por SQL en el objeto minimo que espera `utmsDelEnvio`. */
export function respuestasUtmDelEnvioLiviano(valor: unknown): Record<string, unknown> {
  if (!Array.isArray(valor)) return {};
  const respuestas: Record<string, unknown> = {};
  for (const par of valor) {
    if (!par || typeof par !== "object") continue;
    const { key, value } = par as { key?: unknown; value?: unknown };
    if (typeof key !== "string") continue;
    respuestas[key] = value;
  }
  return respuestas;
}

/** Interpreta la proyeccion ligera con la misma semantica que el JSON completo. */
export function utmsDeLaProyeccion(fila: {
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  utmTerm: string | null;
  utmId: string | null;
  respuestasUtm: unknown;
}): UtmsDelEnvio {
  return utmsDelEnvio({ ...fila, respuestas: respuestasUtmDelEnvioLiviano(fila.respuestasUtm) });
}

/** Recupera los UTM crudos del envio sin interpretar el significado de cada campo. */
export function utmsDelEnvio(fila: {
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  utmTerm: string | null;
  utmId: string | null;
  respuestas: unknown;
}): UtmsDelEnvio {
  const respuestas =
    fila.respuestas !== null && typeof fila.respuestas === "object" && !Array.isArray(fila.respuestas)
      ? (fila.respuestas as Record<string, unknown>)
      : {};
  const leer = (llave: string): string | null => {
    for (const [clave, valor] of Object.entries(respuestas)) {
      if (clave.trim().toLowerCase() === llave && typeof valor === "string" && valor.trim() !== "") {
        return valor;
      }
    }
    return null;
  };

  const fbclid = leer("fbclid");
  return {
    fbclid: fbclid && !esMacro(fbclid) ? fbclid : null,
    source: fila.utmSource,
    medium: fila.utmMedium,
    campaign: fila.utmCampaign,
    content: fila.utmContent ?? leer("utm_content"),
    term: fila.utmTerm ?? leer("utm_term"),
    // Desde el 116 las tres viven en su columna; `respuestas` queda para lo anterior a la 0048.
    id: fila.utmId ?? leer("utm_id"),
    idsMeta: {
      adId: leer("ad_id"),
      adsetId: leer("adset_id"),
      campaignId: leer("campaign_id"),
    },
  };
}
