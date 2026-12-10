import "./load-env";
import { notInArray, sql } from "drizzle-orm";
import { reservaDeLlamada } from "../lib/calendly/colgar-llamada";
import { db } from "../lib/db";
import { calls, dealLineas, deals } from "../lib/db/schema";
import type { Db } from "../lib/db/tipos";
import { ETAPAS_VENDIDAS } from "../lib/deals/etapas";
import { pasarAlSkuQueVende } from "../lib/deals/lineas";
import { diaEnBogota } from "../lib/queries/hechos/fechas";
import { vigente } from "../lib/queries/vigente";

/**
 * Aplica UNA vez la regla del ADR 0157 a los leads que volvieron antes de que existiera. La decisión es la de
 * `pasarAlSkuQueVende`; esto solo busca a quién preguntarle y cuándo volvió (su último envío completo o su última cita).
 * Un deal que nació con el SKU ya cerrado queda por fuera: ese lead no volvió.
 *
 *   npx tsx scripts/pasar-regresos-al-sku-que-vende.ts <slug del programa>... [--aplicar]
 *
 * ENSAYO por defecto: corre la regla y deshace cada deal. `--aplicar` escribe en la base de `.env.local`, un deal por
 * transacción, para no tener bloqueados los demás. Repetirlo no cambia nada más. Solo imprime conteos.
 */
class Ensayo extends Error {}

async function main() {
  const aplicar = process.argv.includes("--aplicar");
  const slugs = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
  if (slugs.length === 0) throw new Error("Falta el slug de al menos un programa.");
  const ref = process.env.DATABASE_URL?.match(/postgres\.([a-z0-9]+)[:@]/)?.[1] ?? "local o sin ref";
  console.log(`Base: ${ref} · ${aplicar ? "APLICANDO" : "ensayo (no escribe)"}`);

  for (const slug of slugs) {
    const respuesta = await db.execute(sql`
      with "vueltas" as (select "deals"."id", "leads"."email_normalizado" as "etiqueta", greatest(
        (select max("s"."fecha_envio") from "submissions" "s" where "s"."lead_id" = "deals"."lead_id" and not "s"."es_parcial"),
        (select max(${reservaDeLlamada}) from "calls"
          where "calls"."deal_id" = "deals"."id" and "calls"."origen" = 'calendly' and ${vigente(calls)})
      ) as "regreso"
      from "deals"
      inner join "leads" on "leads"."id" = "deals"."lead_id"
      inner join "programs" on "programs"."id" = "deals"."program_id"
      where "programs"."slug" = ${slug} and ${vigente(deals)} and ${notInArray(deals.etapa, [...ETAPAS_VENDIDAS, "cierre_perdido"])})
      select "vueltas".* from "vueltas" inner join "deals" on "deals"."id" = "vueltas"."id" and ${vigente(deals)}
      where exists (
        select 1 from "deal_lineas" inner join "skus" on "skus"."id" = "deal_lineas"."sku_id"
        where "deal_lineas"."deal_id" = "deals"."id" and ${vigente(dealLineas)}
          and ${diaEnBogota(deals.createdAt)} <= "skus"."fecha_cierre_ventas"
          and ${diaEnBogota(sql`"vueltas"."regreso"`)} > "skus"."fecha_cierre_ventas"
      )
    `);
    const filas = (Array.isArray(respuesta) ? respuesta : respuesta.rows) as { id: string; etiqueta: string; regreso: string }[];

    let cambiados = 0;
    for (const fila of filas) {
      const entrada = { dealId: fila.id, regreso: new Date(fila.regreso), etiqueta: fila.etiqueta };
      try {
        await db.transaction(async (tx) => {
          if (await pasarAlSkuQueVende(tx as unknown as Db, entrada)) cambiados++;
          if (!aplicar) throw new Ensayo();
        });
      } catch (e) {
        if (!(e instanceof Ensayo)) throw e;
      }
    }
    console.log(`${slug}: ${cambiados} deals ${aplicar ? "pasaron" : "pasarían"} al SKU que vende (${filas.length} revisados).`);
  }
}

main().then(() => process.exit(0)).catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
