import { and, eq, inArray, notInArray, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { MEDIOS_PAGOS, UTM_MEDIUM_CONTENIDO } from "@/lib/atribucion/canal";
import { submissions } from "@/lib/db/schema";

type ColumnaTexto = PgColumn | SQL;

export interface ColumnasCanalSql {
  source: ColumnaTexto;
  medium: ColumnaTexto;
}

/** Columnas de ids cuyo significado solo interpreta este módulo de atribución. */
export const columnasIdMetaDelEnvio = {
  utmId: submissions.utmId,
  respuestas: submissions.respuestas,
};

/** Categoría operativa del UTM; encapsula también las columnas de significado contextual. */
export function categoriaUtmSql() {
  const columnas = [
    submissions.utmSource,
    submissions.utmMedium,
    submissions.utmCampaign,
    submissions.utmContent,
    submissions.utmTerm,
    submissions.utmId,
  ];
  const macro = sql.join(columnas.map((columna) => sql`${columna} like '%{{%'`), sql` or `);
  const source = normalizarSql(submissions.utmSource);
  const medium = normalizarSql(submissions.utmMedium);
  const campaign = normalizarSql(submissions.utmCampaign);
  return sql<string>`case
    when ${macro} then 'macro'
    when ${source} is null and ${medium} is null and ${campaign} is null then 'sin_utm'
    else 'con_utm' end`;
}

/**
 * Gemela SQL del aviso `pieza_desconocida` del emparejador (ADR 0108): el envio es de medio
 * `contenido` y su `utm_content` no esta entre los codigos de las piezas vivas del programa
 * (`codigosVivos`: subconsulta ya acotada a ese programa y sin las anuladas). Un codigo
 * ausente tambien es desconocido. `utm_content` cae a `respuestas` como en `utmsDelEnvio`.
 */
export function piezaDesconocidaSql(codigosVivos: SQLWrapper) {
  const { medio, contenido } = medioYCodigoDePieza();
  return sql<boolean>`(${medio} = 'contenido' and (${contenido} is null or ${notInArray(contenido, codigosVivos as never)}))`;
}

/** Los envíos que traen el código de alguna de estas piezas. Solo acota la lectura: a cuál pertenecen lo decide `emparejar`. */
export function traeCodigoDePiezaSql(codigos: readonly string[]) {
  const { medio, contenido } = medioYCodigoDePieza();
  return and(eq(medio, UTM_MEDIUM_CONTENIDO), inArray(contenido, codigos.map((codigo) => codigo.toLowerCase())));
}

function medioYCodigoDePieza() {
  return {
    medio: normalizarSql(submissions.utmMedium),
    contenido: normalizarSql(sql<string>`coalesce(${submissions.utmContent}, ${submissions.respuestas}->>'utm_content')`),
  };
}

/** Gemela SQL de `normalizarUtm`: blancos y macros sin expandir son ausencia. */
function normalizarSql(columna: ColumnaTexto) {
  return sql<string | null>`case
    when ${columna} is null or btrim(${columna}) = '' or btrim(${columna}) like '%{{%'
      then null
    else lower(btrim(${columna}))
  end`;
}

function sourceSql(columna: ColumnaTexto) {
  return sql<string | null>`regexp_replace(${normalizarSql(columna)}, '[[:space:]]+', ' ', 'g')`;
}

function plataformaSql(source: SQL<string | null>) {
  const primera = sql<string>`split_part(${source}, ' ', 1)`;
  return sql<string | null>`case ${primera}
    when 'ig' then 'instagram'
    when 'fb' then 'facebook'
    when 'an' then 'audience network'
    when 'msg' then 'messenger'
    when 'th' then 'threads'
    else ${primera}
  end`;
}

/**
 * Área calculada solo con source/medium, con las mismas prioridades que `resolverCanal`. El medio pago va antes que el árbol: dan
 * la misma área y buscar en el árbol cuesta una lectura por envío.
 */
export function areaSql(columnas: ColumnasCanalSql, idEnArbol?: SQL<boolean>) {
  const source = normalizarSql(columnas.source);
  const medium = normalizarSql(columnas.medium);
  const mediosPagos = sql.raw(MEDIOS_PAGOS.map((medio) => `'${medio}'`).join(", "));
  return sql<string>`case
    when ${medium} in (${mediosPagos}) then 'paid'
    ${idEnArbol ? sql`when ${idEnArbol} then 'paid'` : sql``}
    when ${medium} = 'referido' then 'referidos'
    when ${source} is not null or ${medium} is not null then 'organico'
    else 'sin_utm'
  end`;
}

/**
 * Un id presente en el árbol del mismo programa hace Paid al envío, sea cual sea su medio.
 * Gemela de `utmsDelEnvio` + `emparejar`: `utm_id` cae a `respuestas` como allá (envíos
 * anteriores a la 0048). Las llaves de `respuestas` van exactas en minúscula, que es como
 * las declaran los Typeform; la versión de TypeScript además tolera mayúsculas.
 */
export function idEnArbolSql(columnas: {
  programId: ColumnaTexto;
  utmId: ColumnaTexto;
  respuestas: ColumnaTexto;
}) {
  const id = (columna: ColumnaTexto) => sql<string | null>`case
    when ${columna} is null or btrim(${columna}) = '' or btrim(${columna}) like '%{{%' then null
    else btrim(${columna})
  end`;
  return sql<boolean>`exists (
    select 1 from pauta_objetos po
    where po.program_id = ${columnas.programId}
      and po.id_meta in (
        ${id(sql<string>`coalesce(${columnas.utmId}, ${columnas.respuestas}->>'utm_id')`)},
        ${id(sql<string>`${columnas.respuestas}->>'ad_id'`)},
        ${id(sql<string>`${columnas.respuestas}->>'adset_id'`)},
        ${id(sql<string>`${columnas.respuestas}->>'campaign_id'`)}
      )
  )`;
}

/** Clave del canal: primera palabra (con alias) más la cuenta restante. */
export function canalSql(columnas: ColumnasCanalSql) {
  const source = sourceSql(columnas.source);
  const plataforma = plataformaSql(source);
  const cuenta = cuentaSql(columnas);
  return sql<string | null>`case
    when ${source} is null then null
    when ${cuenta} is null then ${plataforma}
    else ${plataforma} || ' ' || ${cuenta}
  end`;
}

/** Todo lo que sigue a la primera palabra del source, ya normalizado. */
export function cuentaSql(columnas: ColumnasCanalSql) {
  const source = sourceSql(columnas.source);
  return sql<string | null>`case
    when ${source} is null or strpos(${source}, ' ') = 0 then null
    else substring(${source} from strpos(${source}, ' ') + 1)
  end`;
}
