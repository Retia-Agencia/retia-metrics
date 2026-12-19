import { and, eq, inArray, sql, type SQLWrapper } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { abonos, dealLineas, deals, skus, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveCloserSql } from "@/lib/closers/identidad";
import { aplicarPagina, condicionesDeFiltros, expresionDeOrden, ordenDeGrupos, seleccionarDimensiones, totalDeConsulta } from "@/lib/queries/hechos/consultar";
import type { ConsultaAgrupada, ConsultaDeLista, ListaPaginada } from "@/lib/queries/hechos/dimensiones";
import { dimensionesDeDate } from "@/lib/queries/hechos/fechas";
import { closerDelMovimiento, filtroCaja, movimientosDeCaja, sumaDeCaja, usuarioDelMovimiento } from "@/lib/queries/metricas-filtros";
import { sumaDeAbonos } from "@/lib/queries/saldo";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { filtraPorSku, lineasConFiltro, type FiltroDeSku } from "@/lib/queries/filtros-de-sku";
import type { FiltroDeCohorte } from "@/lib/queries/deal-en-ciclo";

export type DimensionAbono = "dia" | "semana" | "mes" | "moneda" | "plataforma" | "registrado_por" | "dueno" | "cohorte";
export type MedidaAbono = "abonos" | "monto";

// Un abono es de UNA línea: su cohorte es el ciclo del SKU de esa línea, no la del deal (525 fase 1, la regla del dinero
// de `lineasDelFiltro`). Filtrar y agrupar leen la misma columna: un deal C3+C4 da a C4 solo sus abonos de la línea C4.
// La línea anulada entra a propósito: la vigencia del dinero la decide el abono. Toda lectura con `dimensiones` une las dos.
const lineaDelAbono = alias(dealLineas, "linea_del_abono");
const skuDelAbono = alias(skus, "sku_del_abono");

const dimensiones = {
  ...dimensionesDeDate(abonos.fecha),
  moneda: abonos.moneda,
  plataforma: abonos.plataformaId,
  registrado_por: abonos.registradoPorUserId,
  dueno: deals.ownerUserId,
  cohorte: skuDelAbono.cohortId,
} as const;

/** El SKU de la línea del abono, para agrupar (528): el abono es de UNA línea, como la cohorte de arriba. */
const dimensionesDeSku = {
  nombre_del_sku: skuDelAbono.slug,
  sku: skuDelAbono.id,
} as const satisfies Record<FiltroDeSku, SQLWrapper>;

export interface FilaAbono {
  abonoId: string;
  dealId: string;
  dia: string;
  semana: string;
  mes: string;
  moneda: string;
  plataforma: string | null;
  registrado_por: string | null;
  dueno: string | null;
  cohorte: string | null;
  monto: number;
}

/**
 * Caja agrupada por la identidad reconciliada del comparativo: abonos MENOS devoluciones (`movimientosDeCaja`, 242), la
 * misma definición que la cifra de caja. Una fila histórica sin FK toma el `users.id` cuya clave normalizada coincide,
 * igual que `porClaveConFk` al filtrar por esa cuenta. El resto de este módulo es el hecho `abono` (abonos brutos, la
 * definición `crm_definicion.abonos`), que no es caja.
 */
export async function gruposDeCajaPorCloser(
  db: Db,
  opciones: { programId: string; rango: { desde: string; hasta: string }; cohorteId?: FiltroDeCohorte; nombreDeSku?: string | null; skuId?: string | null; canal?: string | null; hoy: string },
) {
  const caja = movimientosDeCaja({ programId: opciones.programId, rango: opciones.rango, cohorteId: opciones.cohorteId, nombreDeSku: opciones.nombreDeSku, skuId: opciones.skuId, canal: opciones.canal }, db);
  const edad = sql<number>`greatest(0, ${opciones.hoy}::date - (${caja.fecha})::date)`;
  const bucket = sql<string>`case
    when ${edad} <= 7 then '0-7'
    when ${edad} <= 30 then '8-30'
    when ${edad} <= 90 then '31-90'
    else '>90' end`;
  const claveDeReparto = claveCloserSql(users.id, sql`${caja.closerTexto}`);
  const claveOriginal = claveCloserSql(sql`${caja.registradoPorUserId}`, sql`${caja.closerTexto}`);
  return db
    .select({
      dealId: sql<null>`null::text`,
      closer: sql<string | null>`min(${closerDelMovimiento(caja)})`,
      claveReparto: sql<string>`min(${claveDeReparto})`,
      claveCloser: sql<string>`min(${claveOriginal})`,
      etapa: sql<string | null>`${deals.etapa}::text`,
      bucket: bucket.as("bucket_antiguedad"),
      moneda: caja.moneda,
      monto: sumaDeCaja(caja),
      cantidad: sql<number>`count(*)::int`,
      persona: sql<null>`null::jsonb`,
    })
    .from(caja)
    .leftJoin(deals, and(eq(deals.id, caja.dealId), eq(deals.programId, opciones.programId), vigente(deals)))
    .leftJoin(users, usuarioDelMovimiento(caja))
    .where(and(incluyendoAnulados(caja), vigente(deals)))
    .groupBy(claveDeReparto, claveOriginal, deals.etapa, sql`"bucket_antiguedad"`, caja.moneda);
}

function alcance(db: Db, opciones: Pick<ConsultaDeLista<DimensionAbono, string>, "programId" | "rango" | "filtros" | "filtrosDeSku">) {
  return and(
    filtroCaja({ programId: opciones.programId, rango: opciones.rango }, db),
    // 528: el SKU del abono es el de SU línea, la regla de la caja del Hub (`filtroCaja`, 512), no cualquier SKU del deal.
    filtraPorSku(opciones.filtrosDeSku) ? inArray(abonos.lineaId, lineasConFiltro(db, opciones.programId, { ...opciones.filtrosDeSku })) : undefined,
    condicionesDeFiltros(dimensiones, opciones.filtros),
  );
}

function consultaAgrupada<D extends DimensionAbono>(db: Db, opciones: ConsultaAgrupada<D, D | MedidaAbono>) {
  const agruparPor = opciones.agruparPor.includes("moneda" as D) ? opciones.agruparPor : [...opciones.agruparPor, "moneda" as D];
  // Por SKU, cada abono cae en el grupo del SKU de SU línea (como el filtro): los grupos suman la caja total.
  const deGrupo = { ...dimensiones, ...dimensionesDeSku } as typeof dimensiones;
  const elegidas = seleccionarDimensiones(deGrupo, agruparPor);
  const grupo = agruparPor.map((nombre) => deGrupo[nombre]);
  return db.select({ ...elegidas, abonos: sql<number>`count(*)::int`, monto: sql<number>`${sumaDeAbonos()}::float8` })
    .from(abonos).innerJoin(deals, and(eq(deals.id, abonos.dealId), incluyendoAnulados(deals)))
    .innerJoin(lineaDelAbono, eq(lineaDelAbono.id, abonos.lineaId))
    .innerJoin(skuDelAbono, and(eq(skuDelAbono.id, lineaDelAbono.skuId), eq(skuDelAbono.programId, lineaDelAbono.programId)))
    .where(and(alcance(db, opciones), vigente(abonos))).groupBy(...grupo)
    .orderBy(...ordenDeGrupos({ ...deGrupo, abonos: sql<number>`count(*)::int`, monto: sql<number>`${sumaDeAbonos()}::float8` }, grupo, opciones.orden))
    .$dynamic();
}

export async function agrupar<D extends DimensionAbono>(db: Db, opciones: ConsultaAgrupada<D, D | MedidaAbono>) {
  return await aplicarPagina(consultaAgrupada(db, opciones), opciones.pagina);
}

export async function contarGrupos<D extends DimensionAbono>(db: Db, opciones: ConsultaAgrupada<D, D | MedidaAbono>): Promise<number> {
  return totalDeConsulta(db, consultaAgrupada(db, { ...opciones, pagina: undefined }));
}

export async function listar<D extends DimensionAbono = DimensionAbono>(db: Db, opciones: ConsultaDeLista<D, D | "monto">): Promise<ListaPaginada<FilaAbono>> {
  const construir = () => db.select({ abonoId: abonos.id, dealId: abonos.dealId, ...dimensiones, monto: sql<number>`${abonos.monto}::float8` })
    .from(abonos).innerJoin(deals, and(eq(deals.id, abonos.dealId), incluyendoAnulados(deals)))
    .innerJoin(lineaDelAbono, eq(lineaDelAbono.id, abonos.lineaId))
    .innerJoin(skuDelAbono, and(eq(skuDelAbono.id, lineaDelAbono.skuId), eq(skuDelAbono.programId, lineaDelAbono.programId))).where(and(alcance(db, opciones), vigente(abonos)));
  let consulta = construir().$dynamic();
  const orden = expresionDeOrden({ ...dimensiones, monto: abonos.monto }, opciones.orden);
  if (orden) consulta = consulta.orderBy(orden);
  consulta = aplicarPagina(consulta, opciones.pagina);
  const [filas, total] = await Promise.all([consulta, totalDeConsulta(db, construir())]);
  return { filas: filas as FilaAbono[], total };
}
