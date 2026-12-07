import "./load-env";
import { and, asc, eq } from "drizzle-orm";
import { db } from "../lib/db";
import { abonos, deals } from "../lib/db/schema";
import type { Db } from "../lib/db/tipos";
import { editarConRastro } from "../lib/crm/rastro";
import { estadoDePagoPorLineas } from "../lib/deals/lineas";
import { saldosDeLineas } from "../lib/queries/saldo";
import { incluyendoAnulados } from "../lib/queries/vigente";
import { actorDelScript } from "./actor";

/**
 * Ticket 520, tiempo 1: los abonos con `concepto = 'adicional'` pasan a `ticket` (ADR 0137 reemplaza al 0113).
 *
 *   npx tsx scripts/520-retirar-adicionales.ts             ensayo: solo imprime, no escribe
 *   npx tsx scripts/520-retirar-adicionales.ts --aplicar   escribe, en UNA transaccion, con rastro en change_log
 *
 * `--aplicar` exige SCRIPT_ACTOR_EMAIL (ADR 0029). Solo cambia `abonos.concepto`: no mueve etapas ni toca lineas.
 * Por cada abono imprime id, deal, linea, monto y vigencia; y, por cada deal con un abono VIGENTE, el saldo de la
 * linea y la etapa antes y despues (el saldo y la etapa salen de las lineas, nunca del concepto, asi que deben ser
 * iguales; si "destino por lineas" difiere de la etapa, el script avisa y no la corrige: eso es otra decision).
 */

interface Foto { saldoLinea: number | null; etapa: string; destinoPorLineas: string | null }

async function foto(d: Db, dealId: string, lineaId: string): Promise<Foto> {
  const [deal] = await d.select({ etapa: deals.etapa }).from(deals).where(and(eq(deals.id, dealId), incluyendoAnulados(deals)));
  const saldo = (await saldosDeLineas(d, [dealId])).get(lineaId)?.saldo ?? null;
  let destinoPorLineas: string | null = null;
  try {
    destinoPorLineas = (await estadoDePagoPorLineas(d, dealId)).destino;
  } catch {
    destinoPorLineas = "no calculable";
  }
  return { saldoLinea: saldo, etapa: deal?.etapa ?? "?", destinoPorLineas };
}

async function main(): Promise<void> {
  const aplicar = process.argv.includes("--aplicar");
  const actorId = aplicar ? await actorDelScript(db) : null;

  const filas = await db
    .select({
      id: abonos.id, dealId: abonos.dealId, lineaId: abonos.lineaId, monto: abonos.monto, moneda: abonos.moneda,
      fecha: abonos.fecha, anuladoEn: abonos.anuladoEn,
    })
    .from(abonos)
    .where(and(eq(abonos.concepto, "adicional"), incluyendoAnulados(abonos)))
    .orderBy(asc(abonos.fecha), asc(abonos.id));

  const vigentes = filas.filter((f) => f.anuladoEn === null);
  const antes = new Map<string, Foto>();
  for (const f of vigentes) antes.set(f.id, await foto(db, f.dealId, f.lineaId));

  console.table(filas.map((f) => ({
    abono: f.id, deal: f.dealId, linea: f.lineaId, monto: `${f.moneda} ${f.monto}`, fecha: f.fecha,
    vigencia: f.anuladoEn === null ? "vigente" : "anulado",
  })));

  const resumen = (nombre: string, f: Foto) =>
    `${nombre}: saldo de la linea ${f.saldoLinea ?? "—"}, etapa ${f.etapa}, destino por lineas ${f.destinoPorLineas ?? "—"}`;

  if (!aplicar) {
    for (const f of vigentes) console.log(`abono ${f.id} (deal ${f.dealId})\n  ${resumen("antes", antes.get(f.id)!)}\n  despues: igual (ningun lector usa el concepto).`);
    console.log(`Ensayo: ${filas.length} abonos pasarian a ticket (${vigentes.length} vigentes); no se escribio nada. Usa --aplicar contra una base autorizada.`);
    return;
  }

  await (db as unknown as { transaction: <T>(fn: (tx: Db) => Promise<T>) => Promise<T> }).transaction(async (tx) => {
    for (const f of filas) {
      await editarConRastro(
        { db: tx, tabla: abonos, nombreTabla: "abonos", actorId, etiqueta: f.dealId, origen: "app" },
        f.id,
        { concepto: "ticket" },
      );
    }
    for (const f of vigentes) {
      const despues = await foto(tx, f.dealId, f.lineaId);
      console.log(`abono ${f.id} (deal ${f.dealId})\n  ${resumen("antes", antes.get(f.id)!)}\n  ${resumen("despues", despues)}`);
      if (JSON.stringify(despues) !== JSON.stringify(antes.get(f.id))) {
        throw new Error(`El saldo o la etapa del deal ${f.dealId} cambio al pasar el abono a ticket: se deshace todo.`);
      }
    }
  });
  console.log(`${filas.length} abonos pasaron a ticket, con rastro en change_log.`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("No se pudo retirar el abono adicional:", error);
    process.exit(1);
  });
