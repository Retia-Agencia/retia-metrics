import "./load-env";
import { sql } from "drizzle-orm";
import { db } from "../lib/db";
import type { Db } from "../lib/db/tipos";
import { sumarDias } from "../lib/dias-habiles";
import { hoyEnBogota } from "../lib/format";
import { opcionesDeFiltrosDeSku } from "../lib/queries/filtros-de-sku";
import { citasPorTipoDelRango } from "../lib/queries/tipo-de-cita";
import { armarVistaDelDashboard, resolverContextoDeVista } from "../lib/queries/vista-dashboard";

interface Argumentos {
  programa?: string;
  desde: string;
  hasta: string;
  detalle: boolean;
}

interface Programa { id: string; slug: string; nombre: string }
interface Cohorte { id: string; codigo: string }
interface Filtro { etiqueta: string; valor: string | null }
interface Periodo { etiqueta: string; desde: string; hasta: string }
interface Combo { cohorte: Filtro; closer: Filtro; sku: Filtro; periodo: Periodo }
interface FilaIndependiente {
  citas: number;
  realizadas: number;
  ventas: number;
  vendido: number;
  recaudado: number;
  por_cobrar: number;
  caja: Record<string, number> | null;
  ids_citas: string[] | null;
  ids_realizadas: string[] | null;
  ids_ventas: string[] | null;
  ids_caja: string[] | null;
}

const filasDe = <T>(resultado: unknown): T[] => Array.isArray(resultado)
  ? resultado as T[]
  : (resultado as { rows: T[] }).rows;

function argumentos(): Argumentos {
  const args = process.argv.slice(2);
  let programa: string | undefined;
  let desde: string | undefined;
  let hasta: string | undefined;
  let detalle = false;
  for (let i = 0; i < args.length; i += 1) {
    const actual = args[i];
    if (actual === "--detalle") detalle = true;
    else if (actual === "--programa" || actual === "--desde" || actual === "--hasta") {
      const valor = args[++i];
      if (!valor) throw new Error(`${actual} exige un valor.`);
      if (actual === "--programa") programa = valor;
      if (actual === "--desde") desde = valor;
      if (actual === "--hasta") hasta = valor;
    } else {
      throw new Error(`Argumento desconocido: ${actual}`);
    }
  }
  const ayer = sumarDias(hoyEnBogota(), -1);
  const fin = hasta ?? ayer;
  const inicio = desde ?? sumarDias(fin, -27);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio) || !/^\d{4}-\d{2}-\d{2}$/.test(fin) || inicio > fin) {
    throw new Error("--desde y --hasta deben formar un rango válido AAAA-MM-DD.");
  }
  return { programa, desde: inicio, hasta: fin, detalle };
}

function periodosDe(desde: string, hasta: string): Periodo[] {
  const candidatos: Periodo[] = [
    { etiqueta: `${desde}..${hasta}`, desde, hasta },
    ...Array.from({ length: 7 }, (_, indice) => {
      const dia = sumarDias(hasta, -indice);
      return { etiqueta: dia, desde: dia, hasta: dia };
    }),
  ];
  return [...new Map(candidatos.map((periodo) => [`${periodo.desde}:${periodo.hasta}`, periodo])).values()];
}

const numero = (valor: unknown): number => Number(valor ?? 0);
const redondear = (valor: number): number => Math.round(valor * 100) / 100;
const iguales = (a: number, b: number): boolean => Math.abs(a - b) < 0.005;

async function ladoIndependiente(tx: Db, programId: string, combo: Combo): Promise<FilaIndependiente> {
  const [fila] = filasDe<FilaIndependiente>(await tx.execute(sql`
    with ventas_filtradas as (
      select v.id_del_deal
      from crm_definicion.ventas v
      where v.programa_id = ${programId}::uuid
        and v.dia between ${combo.periodo.desde}::date and ${combo.periodo.hasta}::date
        and (${combo.closer.valor}::uuid is null or v.dueno = ${combo.closer.valor}::uuid)
        and (${combo.cohorte.valor}::uuid is null or v.cohorte_id = ${combo.cohorte.valor}::uuid or exists (
          select 1 from deal_lineas dl join skus s on s.id = dl.sku_id and s.program_id = dl.program_id
          where dl.deal_id = v.id_del_deal and dl.anulada_en is null and s.cohort_id = ${combo.cohorte.valor}::uuid
        ))
        and (${combo.sku.valor}::text is null or exists (
          select 1 from deal_lineas dl join skus s on s.id = dl.sku_id and s.program_id = dl.program_id
          where dl.deal_id = v.id_del_deal and dl.anulada_en is null and s.slug = ${combo.sku.valor}::text
        ))
    ), citas_filtradas as (
      select c.id_de_la_llamada, c.ocurrio
      from crm_definicion.citas c
      join calls llamada on llamada.id = c.id_de_la_llamada
      where c.programa_id = ${programId}::uuid
        and c.dia between ${combo.periodo.desde}::date and ${combo.periodo.hasta}::date
        and c.cuenta_en_citas = 'si'
        and (${combo.closer.valor}::uuid is null or llamada.closer_user_id = ${combo.closer.valor}::uuid)
        and (${combo.cohorte.valor}::uuid is null or c.cohorte_id = ${combo.cohorte.valor}::uuid or exists (
          select 1 from deal_lineas dl join skus s on s.id = dl.sku_id and s.program_id = dl.program_id
          where dl.deal_id = c.id_del_deal and dl.anulada_en is null and s.cohort_id = ${combo.cohorte.valor}::uuid
        ))
        and (${combo.sku.valor}::text is null or exists (
          select 1 from deal_lineas dl join skus s on s.id = dl.sku_id and s.program_id = dl.program_id
          where dl.deal_id = c.id_del_deal and dl.anulada_en is null and s.slug = ${combo.sku.valor}::text
        ))
    ), pagos_por_linea as (
      -- Lo abonado es neto (242): abonos menos devoluciones vigentes de la línea; cualquiera en otra moneda deja la línea sin cifra.
      select dl.id as linea_id,
        coalesce(sum(a.monto) filter (where a.moneda = 'USD'), 0)
          - coalesce((select sum(d.monto) from devoluciones d
              where d.linea_id = dl.id and d.anulado_en is null and d.moneda = 'USD'), 0) as abonado,
        coalesce(bool_or(a.moneda <> 'USD'), false)
          or exists (select 1 from devoluciones d where d.linea_id = dl.id and d.anulado_en is null and d.moneda <> 'USD') as moneda_distinta
      from deal_lineas dl
      left join abonos a on a.linea_id = dl.id and a.anulado_en is null
      where dl.anulada_en is null
      group by dl.id
    ), dinero as (
      select coalesce(sum(dl.valor_vendido_usd) filter (where not pp.moneda_distinta), 0) as vendido,
        coalesce(sum(pp.abonado) filter (where not pp.moneda_distinta), 0) as recaudado,
        coalesce(sum(greatest(0, dl.valor_vendido_usd - pp.abonado)) filter (where not pp.moneda_distinta), 0) as por_cobrar
      from ventas_filtradas vf
      join deal_lineas dl on dl.deal_id = vf.id_del_deal and dl.anulada_en is null
      join skus s on s.id = dl.sku_id and s.program_id = dl.program_id
      join pagos_por_linea pp on pp.linea_id = dl.id
      where (exists (select 1 from abonos a where a.deal_id = vf.id_del_deal and a.anulado_en is null)
         or s.cuenta_como_cupo)
        -- El dinero es por línea (ADR 0137): con cohorte o SKU, solo las líneas de ese ciclo o producto.
        and (${combo.cohorte.valor}::uuid is null or s.cohort_id = ${combo.cohorte.valor}::uuid)
        and (${combo.sku.valor}::text is null or s.slug = ${combo.sku.valor}::text)
    ), caja_filtrada as (
      -- La caja se filtra por la línea del abono, aun anulada (ADR 0137, filtroCaja): el abono es de esa línea.
      -- Abonos menos devoluciones, cada uno en su fecha (movimientosDeCaja, 242).
      select a.id_del_abono, a.moneda, a.monto
      from crm_definicion.abonos a
      join abonos crudo on crudo.id = a.id_del_abono
      join deal_lineas dl on dl.id = crudo.linea_id
      join skus s on s.id = dl.sku_id and s.program_id = dl.program_id
      where a.programa_id = ${programId}::uuid and a.deal_vigente
        and a.dia between ${combo.periodo.desde}::date and ${combo.periodo.hasta}::date
        and (${combo.closer.valor}::uuid is null or a.registrado_por = ${combo.closer.valor}::uuid)
        and (${combo.cohorte.valor}::uuid is null or s.cohort_id = ${combo.cohorte.valor}::uuid)
        and (${combo.sku.valor}::text is null or s.slug = ${combo.sku.valor}::text)
      union all
      -- 242: una devolución resta de la caja en SU fecha, por su línea y a quien la registró.
      select d.id, d.moneda, -d.monto
      from devoluciones d
      join deals dd on dd.id = d.deal_id and dd.anulado_en is null
      join deal_lineas dl on dl.id = d.linea_id
      join skus s on s.id = dl.sku_id and s.program_id = dl.program_id
      where d.program_id = ${programId}::uuid and d.anulado_en is null
        and d.fecha between ${combo.periodo.desde}::date and ${combo.periodo.hasta}::date
        and (${combo.closer.valor}::uuid is null or d.registrado_por_user_id = ${combo.closer.valor}::uuid)
        and (${combo.cohorte.valor}::uuid is null or s.cohort_id = ${combo.cohorte.valor}::uuid)
        and (${combo.sku.valor}::text is null or s.slug = ${combo.sku.valor}::text)
    )
    select
      (select count(*)::int from citas_filtradas) as citas,
      (select count(*)::int from citas_filtradas where ocurrio = 'si') as realizadas,
      (select count(*)::int from ventas_filtradas) as ventas,
      dinero.vendido::float8, dinero.recaudado::float8, dinero.por_cobrar::float8,
      (select jsonb_object_agg(moneda, total) from (
        select moneda, sum(monto)::float8 as total from caja_filtrada group by moneda
      ) por_moneda) as caja,
      (select array_agg(id_de_la_llamada::text order by id_de_la_llamada) from citas_filtradas) as ids_citas,
      (select array_agg(id_de_la_llamada::text order by id_de_la_llamada) from citas_filtradas where ocurrio = 'si') as ids_realizadas,
      (select array_agg(id_del_deal::text order by id_del_deal) from ventas_filtradas) as ids_ventas,
      (select array_agg(id_del_abono::text order by id_del_abono) from caja_filtrada) as ids_caja
    from dinero
  `));
  return fila;
}

function nombreDelCombo(combo: Combo): string {
  return `cohorte=${combo.cohorte.etiqueta} · closer=${combo.closer.etiqueta} · SKU=${combo.sku.etiqueta} · ${combo.periodo.etiqueta}`;
}

async function integridad(tx: Db, programa: Programa, rango: { desde: string; hasta: string }) {
  const [huerfanos] = filasDe<{ total: number; ids: string[] | null }>(await tx.execute(sql`
    select count(*)::int as total, array_agg(a.id::text order by a.id) as ids
    from abonos a join deal_lineas dl on dl.id = a.linea_id
    where a.program_id = ${programa.id}::uuid and a.anulado_en is null and dl.anulada_en is not null
  `));
  const [derivados] = filasDe<{ total: number; ids: string[] | null }>(await tx.execute(sql`
    with calculados as (
      select d.id, d.valor_vendido_usd,
        sum(dl.valor_vendido_usd) filter (where not d.cortesia and (
          pagos.tiene_abonos or (s.cuenta_como_cupo and d.etapa in ('ganado_parcial', 'ganado_completo'))
        )) as calculado
      from deals d
      left join lateral (
        select exists (select 1 from abonos a where a.deal_id = d.id and a.anulado_en is null) as tiene_abonos
      ) pagos on true
      left join deal_lineas dl on dl.deal_id = d.id and dl.anulada_en is null
      left join skus s on s.id = dl.sku_id and s.program_id = dl.program_id
      where d.program_id = ${programa.id}::uuid and d.anulado_en is null
      group by d.id, d.valor_vendido_usd
    )
    select count(*)::int as total, array_agg(id::text order by id) as ids
    from calculados where valor_vendido_usd is distinct from calculado
  `));
  const [variosCupos] = filasDe<{ total: number; ids: string[] | null }>(await tx.execute(sql`
    select count(*)::int as total, array_agg(deal_id::text order by deal_id) as ids from (
      select dl.deal_id from deal_lineas dl join deals d on d.id = dl.deal_id
      join skus s on s.id = dl.sku_id and s.program_id = dl.program_id
      where dl.program_id = ${programa.id}::uuid and dl.anulada_en is null and d.anulado_en is null and s.cuenta_como_cupo
      group by dl.deal_id having count(*) > 1
    ) repetidos
  `));
  const alcance = { programId: programa.id, rango, cohorteId: null, claveCloser: null };
  const entrada = { programId: programa.id, hoy: hoyEnBogota(), preset: "custom", desde: rango.desde, hasta: rango.hasta, filtroDeCohorte: { parametro: "todas" } };
  const contexto = await resolverContextoDeVista(entrada, tx);
  const [vista, citasPorTipo] = await Promise.all([
    armarVistaDelDashboard(entrada, tx, contexto),
    citasPorTipoDelRango(alcance, tx),
  ]);
  const sumaCitas = Object.values(citasPorTipo).reduce((total, cantidad) => total + cantidad, 0);
  console.table([
    { integridad: "Abonos vigentes en líneas anuladas", total: numero(huerfanos.total), ids: (huerfanos.ids ?? []).join(", ") || "—", detalle: "—" },
    { integridad: "Valor del deal distinto al derivado", total: numero(derivados.total), ids: (derivados.ids ?? []).join(", ") || "—", detalle: "—" },
    { integridad: "Ventas con más de una línea de cupo vigente", total: numero(variosCupos.total), ids: (variosCupos.ids ?? []).join(", ") || "—", detalle: "—" },
    { integridad: "Citas por tipo no suman Citas", total: sumaCitas === vista.embudo.agendas ? 0 : 1, ids: "—", detalle: `${sumaCitas} / ${vista.embudo.agendas}` },
  ]);
}

async function ejecutar(tx: Db, args: Argumentos): Promise<number> {
  const programas = filasDe<Programa>(await tx.execute(sql`
    select id, slug, nombre from programs
    where (${args.programa ?? null}::text is null and activo = true)
       or slug = ${args.programa ?? null}::text
    order by slug
  `));
  if (args.programa && programas.length === 0) throw new Error(`No existe un programa con slug ${args.programa}.`);
  let diferencias = 0;
  for (const programa of programas) {
    const cohortes = filasDe<Cohorte>(await tx.execute(sql`
      select id, codigo from cohorts where program_id = ${programa.id}::uuid order by codigo
    `));
    const entradaBase = { programId: programa.id, hoy: hoyEnBogota(), preset: "custom", desde: args.desde, hasta: args.hasta, filtroDeCohorte: { parametro: "todas" } };
    const contextoBase = await resolverContextoDeVista(entradaBase, tx);
    const [closers, opcionesSku] = await Promise.all([contextoBase.closers(), opcionesDeFiltrosDeSku(tx, programa.id)]);
    const filtrosCohorte: Filtro[] = [{ etiqueta: "todas", valor: null }, ...cohortes.map((c) => ({ etiqueta: c.codigo, valor: c.id }))];
    const filtrosCloser: Filtro[] = [{ etiqueta: "todos", valor: null }, ...closers.map((c) => ({ etiqueta: c.label, valor: c.id }))];
    const filtrosSku: Filtro[] = [{ etiqueta: "ninguno", valor: null }, ...(
      opcionesSku.nombres.length === 1 ? [] : opcionesSku.nombres.map((s) => ({ etiqueta: s.slug, valor: s.slug }))
    )];
    const combos: Combo[] = [];
    const vistos = new Set<string>();
    for (const cohorte of filtrosCohorte) for (const closer of filtrosCloser) for (const sku of filtrosSku) for (const periodo of periodosDe(args.desde, args.hasta)) {
      const combo = { cohorte, closer, sku, periodo };
      const clave = [cohorte.valor, closer.valor, sku.valor, periodo.desde, periodo.hasta].join(":");
      if (!vistos.has(clave)) { vistos.add(clave); combos.push(combo); }
    }
    const tabla: Array<{ combo: string; metrica: string; A: number; B: number }> = [];
    let comparadas = 0;
    const detalles: Array<{ combo: string; metrica: string; ids: string }> = [];
    for (const combo of combos) {
      const entrada = {
        programId: programa.id, hoy: hoyEnBogota(), preset: "custom", desde: combo.periodo.desde, hasta: combo.periodo.hasta,
        claveCloser: combo.closer.valor,
        filtroDeCohorte: { parametro: combo.cohorte.valor ?? "todas" },
        filtrosDeSku: combo.sku.valor ? { nombreDeSku: combo.sku.valor } : {},
      };
      const contexto = await resolverContextoDeVista(entrada, tx);
      const [vista, independiente] = await Promise.all([
        armarVistaDelDashboard(entrada, tx, contexto),
        ladoIndependiente(tx, programa.id, combo),
      ]);
      const cajaA = Object.fromEntries(vista.caja.map((fila) => [fila.moneda, fila.total]));
      const cajaB = independiente.caja ?? {};
      const metricas = [
        { nombre: "Citas", a: vista.embudo.agendas, b: numero(independiente.citas), ids: independiente.ids_citas },
        { nombre: "Llamadas realizadas", a: vista.embudo.llamadasConShow, b: numero(independiente.realizadas), ids: independiente.ids_realizadas },
        { nombre: "Ventas", a: vista.embudo.cierres, b: numero(independiente.ventas), ids: independiente.ids_ventas },
        { nombre: "Vendido USD", a: vista.dinero.vendido, b: numero(independiente.vendido), ids: independiente.ids_ventas },
        { nombre: "Recaudado USD", a: vista.dinero.recaudado, b: numero(independiente.recaudado), ids: independiente.ids_ventas },
        { nombre: "Por cobrar USD", a: vista.dinero.porCobrar, b: numero(independiente.por_cobrar), ids: independiente.ids_ventas },
        ...[...new Set([...Object.keys(cajaA), ...Object.keys(cajaB), "USD"])].sort().map((moneda) => ({
          nombre: `Entró a caja ${moneda}`, a: numero(cajaA[moneda]), b: numero(cajaB[moneda]), ids: independiente.ids_caja,
        })),
      ];
      for (const metrica of metricas) {
        const ok = iguales(metrica.a, metrica.b);
        if (!ok) {
          diferencias += 1;
          if (args.detalle) detalles.push({ combo: nombreDelCombo(combo), metrica: metrica.nombre, ids: (metrica.ids ?? []).join(", ") || "—" });
        }
        comparadas += 1;
        if (!ok) tabla.push({ combo: nombreDelCombo(combo), metrica: metrica.nombre, A: redondear(metrica.a), B: redondear(metrica.b) });
      }
    }
    console.log(`\n${programa.nombre} (${programa.slug}): ${combos.length} combinaciones, ${comparadas} cifras comparadas, ${tabla.length} DIFF`);
    if (tabla.length > 0) console.table(tabla);
    if (args.detalle && detalles.length > 0) console.table(detalles);
    console.log("Integridad");
    await integridad(tx, programa, { desde: args.desde, hasta: args.hasta });
  }
  return diferencias;
}

async function main() {
  const args = argumentos();
  const diferencias = await db.transaction(async (tx) => {
    await tx.execute(sql`set transaction read only`);
    return ejecutar(tx as Db, args);
  });
  console.log(`\n${diferencias} filas DIFF.`);
  process.exit(diferencias > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error("No se pudo cuadrar el Hub:", error);
  process.exit(1);
});
