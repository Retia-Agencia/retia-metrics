import { esCanalSinGasto, esCorteDeCanal, nombreVisibleDelCorte, type CorteResuelto } from "@/lib/pauta/corte-de-pauta";
import type { JSX, ReactNode } from "react";
import { Enlace } from "@/components/enlace";
import { Cifra } from "@/components/cifra-con-lista";
import { Pestanas } from "@/components/layout/pestanas";
import { listaDeVentas } from "@/components/pauta/cumplimiento";
import { MovimientoDiario } from "@/components/pauta/movimiento-diario";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { objetivosDeCohortes } from "@/lib/catalogo/objetivos";
import { db } from "@/lib/db";
import { cop, fechaCorta } from "@/lib/format";
import { filasVisiblesDePauta } from "@/lib/pauta/filas-sin-datos";
import { leerEvidencia } from "@/lib/metas/cumplimiento-de-cohorte";
import type { CifraDeMetrica } from "@/lib/metricas/cifra";
import { cifraDeCeldaSemanal, type EntradaDeCeldaSemanal } from "@/lib/pauta/cifra-de-celda-semanal";
import { EVIDENCIA_DE_CELDA_SEMANAL, LISTAS_DE_LA_TABLA_SEMANAL } from "@/lib/pauta/evidencia-de-celda-semanal";
import type { PeriodoResuelto } from "@/lib/periodo";
import { etiquetaDeSemana } from "@/lib/pauta/csv-tabla-semanal";
import { cargarPautaSemanalDelCorte } from "@/lib/pauta/pauta-semanal-del-corte";
import {
  type CeldaPautaSemanal,
  type ClavePautaSemanal,
  type FilaPautaSemanal,
  type PasoDeTablaDePauta,
  type SubfilaPautaSemanal,
} from "@/lib/queries/hechos/pauta-semanal";
import { nombreDeEtapa, urlDeLista } from "@/lib/queries/vista-metrica";
import type { Metrica } from "@/lib/queries/metricas-con-filas";
import { UNIVERSO_PAUTA, VOCABULARIO_PAUTA_SEMANAL } from "@/lib/vocabulario-metricas";

const NOMBRE_DE_BLOQUE = { general: "General", comercial: "Comercial", trafico: "Tráfico" } as const;

/**
 * La lista que abre cada celda vive en `lib/pauta/evidencia-de-celda-semanal.ts` (414 H-3, lo vigila
 * `tests/pauta-semanal.test.ts`). Aquí solo se lee la que la sesión puede abrir (`listasQueAbre`).
 */
export { LISTAS_DE_LA_TABLA_SEMANAL };

type Lista = NonNullable<EntradaDeCeldaSemanal["lista"]>;

function periodoDelRango(rango: { desde: string; hasta: string }): PeriodoResuelto {
  return { preset: "custom", a: rango, b: null, comparaciones: [] };
}

async function listaDelRango(p: PropsTabla, metrica: Metrica, rango: { desde: string; hasta: string }): Promise<Lista> {
  const seccion = await leerEvidencia(metrica, { programId: p.programId, cohorteId: p.cohorteId, desde: rango.desde, hasta: rango.hasta, hoy: p.hoy, area: "paid", corte: p.corte });
  const enlace = urlDeLista({
    slug: p.slug,
    metrica,
    periodo: periodoDelRango(rango),
    origen: p.origen,
    cohorteId: p.cohorteId,
    filtrosDeOrigen: { area: "paid" },
  });
  const href = p.corte ? `${enlace}&${new URLSearchParams({ corte: p.corte.nivel, corte_id: p.corte.uuid })}` : enlace;
  if (metrica === "cierres") return listaDeVentas(seccion, href);
  return {
    href,
    nombre: "",
    total: seccion.subtotal.cantidad,
    filas: seccion.filas.slice(0, 5).map((fila) => [
      fila.persona?.nombre ?? "Sin nombre",
      fila.etapa ? nombreDeEtapa(fila.etapa) : "—",
      fechaCorta(fila.fecha),
    ]),
  };
}

function Celda({ cifra, celda }: { cifra: CifraDeMetrica; celda: CeldaPautaSemanal }) {
  return (
    <div className="flex flex-col items-end gap-0.5">
      <Cifra cifra={cifra} tamano="celda" />
      {celda.otrasCampanasCop !== undefined
        ? <p className="text-[11px] text-muted-foreground">{VOCABULARIO_PAUTA_SEMANAL.otras_campaignas}: <span className="cifra">{cop(celda.otrasCampanasCop)}</span></p>
        : null}
    </div>
  );
}

interface PropsTabla {
  programId: string;
  programa?: string;
  cohorte?: string;
  slug: string;
  rango: { desde: string; hasta: string };
  periodo: PeriodoResuelto;
  origen: string;
  hoy: string;
  cohorteId: string | null;
  corte?: CorteResuelto | null;
  /** Las listas que la sesión abre (la reja de la página de lista): solo esas celdas traen su evidencia. */
  listasQueAbre?: readonly Metrica[];
  /** Por semana o por día (`?tabla=dia`, 414), y el enlace de cada lado del interruptor; sin enlaces no se muestra. */
  paso?: PasoDeTablaDePauta;
  hrefDePaso?: Record<PasoDeTablaDePauta, string>;
  /** «Por cuenta» (`?por_cuenta=1`, 416): subfilas por cuenta de Meta bajo las filas de Meta; sin enlaces no hay interruptor. */
  porCuenta?: boolean;
  hrefDeCuenta?: { total: string; cuenta: string };
  /** `?filas_vacias=1`: pinta las filas sin ningún dato (por defecto se esconden); sin enlaces no hay botón. */
  mostrarFilasVacias?: boolean;
  hrefDeFilasVacias?: { mostrar: string; esconder: string };
}

const TEXTOS_DEL_PASO = {
  semana: {
    titulo: "¿Qué semana rindió mejor?",
    leyenda: "Debajo de cada número, en gris: cuánto cambió contra la semana de la izquierda, en cantidad y en porcentaje. El punto de color solo aparece donde hay objetivo cargado.",
    caption: "Métricas de Paid Media del periodo y por semana, de lunes a domingo en Bogotá.",
  },
  dia: {
    titulo: "¿Qué día rindió mejor?",
    leyenda: "Debajo de cada número, en gris: cuánto cambió contra el día de la izquierda, en cantidad y en porcentaje. El punto de color solo aparece donde hay objetivo cargado.",
    caption: "Métricas de Paid Media del periodo y por día, en Bogotá, hasta hoy.",
  },
} as const;

function filasPorBloque(filas: FilaPautaSemanal[], bloque: FilaPautaSemanal["bloque"]): FilaPautaSemanal[] {
  return filas.filter((fila) => fila.bloque === bloque);
}

export async function TablaSemanalDePauta(p: PropsTabla): Promise<JSX.Element> {
  const [vista, objetivos] = await Promise.all([
    cargarPautaSemanalDelCorte(db, { programId: p.programId, rango: p.rango, hoy: p.hoy, cohorteId: p.cohorteId, paso: p.paso, porCuenta: p.porCuenta, corte: p.corte }),
    p.cohorteId ? objetivosDeCohortes(db, [p.cohorteId]) : Promise.resolve([]),
  ]);
  const paso = vista.paso;
  const textos = TEXTOS_DEL_PASO[paso];
  // Una lectura por lista y columna (Total y cada semana o día); Ventas y Vendido comparten la de ventas.
  const columnas = [p.rango, ...vista.columnas];
  const metricas = LISTAS_DE_LA_TABLA_SEMANAL.filter((m) => p.listasQueAbre?.includes(m));
  const leidas = new Map(await Promise.all(metricas.map(async (m) => [m, await Promise.all(columnas.map((rango) => listaDelRango(p, m, rango)))] as const)));
  const listaDe = (clave: ClavePautaSemanal, columna: number): Lista | undefined => {
    const e = EVIDENCIA_DE_CELDA_SEMANAL[clave];
    const lista = e ? leidas.get(e.metrica)?.[columna] : undefined;
    return e && lista ? { ...lista, nombre: e.nombre, articulo: e.articulo, ...(e.parte ? { parte: e.parte } : {}) } : undefined;
  };
  const cifra = (fila: FilaPautaSemanal, columna: number, sub?: SubfilaPautaSemanal) => {
    const esTotal = columna === 0;
    const rango = esTotal ? p.rango : vista.columnas[columna - 1];
    const celdas = sub?.celdas ?? fila.celdas;
    const celda = esTotal ? celdas.total : celdas.porColumna[columna - 1];
    const anterior = columna > 1 ? { celda: celdas.porColumna[columna - 2], rango: vista.columnas[columna - 2] } : undefined;
    return cifraDeCeldaSemanal({
      fila, celda, rango, esTotal, paso, anterior, hoy: p.hoy, objetivos, programa: p.programa, cohorte: p.cohorte,
      cuenta: sub?.nombre, corte: p.corte ?? undefined,
      lista: sub ? undefined : listaDe(fila.clave, columna),
    });
  };
  const paramsCsv = new URLSearchParams({ a_desde: p.rango.desde, a_hasta: p.rango.hasta });
  if (p.cohorteId) paramsCsv.set("cohorte", p.cohorteId);
  if (paso === "dia") paramsCsv.set("tabla", "dia");
  if (p.porCuenta) paramsCsv.set("por_cuenta", "1");
  if (p.corte) {
    paramsCsv.set("corte", p.corte.nivel);
    paramsCsv.set("corte_id", p.corte.uuid);
  }
  const hrefCsv = `/p/${encodeURIComponent(p.slug)}/hub/pauta-semanal.csv?${paramsCsv}`;
  const bloques = ["general", "comercial", "trafico"] as const;
  // Las filas sin ningún dato (todo «—») se esconden por defecto; el CSV las trae todas.
  const mostrarVacias = p.mostrarFilasVacias === true;
  const { visibles: filasVisibles, sinDatos: filasSinDatos } = filasVisiblesDePauta(vista.filas, mostrarVacias);

  return (
    <>
    <Card aria-labelledby="tabla-semanal-pauta">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><CardTitle id="tabla-semanal-pauta" className="text-base">{textos.titulo}</CardTitle><p className="text-xs text-muted-foreground">{esCorteDeCanal(p.corte) ? `solo ${nombreVisibleDelCorte(p.corte)}` : UNIVERSO_PAUTA}</p></div>
          <div className="flex flex-wrap items-center gap-2">
            {p.hrefDePaso ? <Pestanas
              grupos={[{ pestanas: [
                { id: "semana", etiqueta: "Por semana", descripcion: "Una columna por semana, de lunes a domingo.", href: p.hrefDePaso.semana },
                { id: "dia", etiqueta: "Por día", descripcion: "Una columna por día del periodo, hasta hoy.", href: p.hrefDePaso.dia },
              ] }]}
              activa={paso}
              etiqueta="Columnas"
            /> : null}
            {/* Un canal sin gasto (Orgánico, Referidos, Sin UTM) no tiene cuentas de Meta: el interruptor no haría nada (recorrido 7-dic). */}
            {p.hrefDeCuenta && !esCanalSinGasto(p.corte) ? <Pestanas
              grupos={[{ pestanas: [
                { id: "total", etiqueta: "Total", descripcion: "Todas las cuentas de Meta del programa juntas.", href: p.hrefDeCuenta.total },
                { id: "cuenta", etiqueta: "Por cuenta", descripcion: "Inversión y agendas según Meta, abiertas por cuenta de Meta.", href: p.hrefDeCuenta.cuenta },
              ] }]}
              activa={p.porCuenta ? "cuenta" : "total"}
              etiqueta="Cuentas"
            /> : null}
            <Button variant="outline" size="sm" nativeButton={false} render={<Enlace precarga="nunca" href={hrefCsv} />}>Descargar CSV</Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        <p className="text-xs text-muted-foreground">{textos.leyenda}</p>
        <p className="text-xs text-muted-foreground">Agendadas y su costo cuentan solo las agendas de {nombreVisibleDelCorte(p.corte)} creadas en cada {paso === "dia" ? "día" : "semana"}. El cumplimiento de arriba cuenta todos los orígenes de la cohorte, por eso puede dar más.</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-max text-sm">
            <caption className="sr-only">{textos.caption.replace("Paid Media", nombreVisibleDelCorte(p.corte))}</caption>
            <thead>
              <tr className="border-b text-left">
                <th scope="col" className="sticky left-0 z-10 bg-card px-2 py-2 font-medium">Métrica</th>
                <th scope="col" className="bg-marca-suave px-2 py-2 text-right font-medium">Total</th>
                {vista.columnas.map((columna) => <th scope="col" key={columna.desde} className="px-2 py-2 text-right font-medium">{etiquetaDeSemana(columna)}{columna.hasta >= p.hoy ? <span className="font-normal text-muted-foreground"> · en curso</span> : null}</th>)}
              </tr>
            </thead>
            <tbody>
              {bloques.flatMap((bloque) => {
                const filas = filasPorBloque(filasVisibles, bloque);
                if (filas.length === 0) return [];
                const titulo: ReactNode = <tr key={`${bloque}-titulo`} className="border-b bg-muted/50"><th scope="rowgroup" colSpan={vista.columnas.length + 2} className="px-2 py-2 text-left text-xs font-medium">{NOMBRE_DE_BLOQUE[bloque]}</th></tr>;
                return [titulo, ...filas.flatMap((fila) => [
                  <tr key={fila.clave} className={fila.subfilas?.length ? "" : "border-b last:border-0"}>
                    <th scope="row" className="sticky left-0 z-10 bg-card px-2 py-3 text-left font-normal"><span className="block max-w-32 whitespace-normal break-words sm:max-w-none">{fila.nombre}</span></th>
                    <td className="bg-marca-suave px-2 py-2 text-right font-semibold"><Celda cifra={cifra(fila, 0)} celda={fila.celdas.total} /></td>
                    {fila.celdas.porColumna.map((celda, i) => (
                      <td key={vista.columnas[i].desde} className="px-2 py-2 text-right">
                        <Celda cifra={cifra(fila, i + 1)} celda={celda} />
                      </td>
                    ))}
                  </tr>,
                  ...(fila.subfilas ?? []).map((sub, j, todas) => (
                    <tr key={`${fila.clave}-${sub.cuentaId ?? "sin-cuenta"}`} className={j === todas.length - 1 ? "border-b" : ""}>
                      <th scope="row" className="sticky left-0 z-10 bg-card py-1.5 pl-6 pr-2 text-left text-xs font-normal text-muted-foreground"><span className="block max-w-32 whitespace-normal break-words sm:max-w-none">{sub.nombre}</span></th>
                      <td className="bg-marca-suave px-2 py-1.5 text-right"><Cifra cifra={cifra(fila, 0, sub)} tamano="celda" /></td>
                      {sub.celdas.porColumna.map((_, i) => (
                        <td key={vista.columnas[i].desde} className="px-2 py-1.5 text-right">
                          <Cifra cifra={cifra(fila, i + 1, sub)} tamano="celda" />
                        </td>
                      ))}
                    </tr>
                  )),
                ])];
              })}
            </tbody>
          </table>
        </div>
        {p.hrefDeFilasVacias && filasSinDatos > 0 ? (
          <p className="text-xs">
            <Enlace precarga="nunca" className="underline underline-offset-2" href={mostrarVacias ? p.hrefDeFilasVacias.esconder : p.hrefDeFilasVacias.mostrar}>
              {mostrarVacias ? "Esconder filas sin datos" : `Mostrar ${filasSinDatos} ${filasSinDatos === 1 ? "fila sin datos" : "filas sin datos"}`}
            </Enlace>
          </p>
        ) : null}

        <details className="text-sm">
          <summary className="cursor-pointer rounded-lg px-2 py-1 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">Cómo se calcula</summary>
          <p className="mt-2 text-muted-foreground">% de show, Ventas sobre llamadas y Ventas sobre citas son las fórmulas del Excel (filas 12 a 14), con las citas, llamadas y ventas de leads de pauta. Las tasas por persona viven en Comercial › Rendimiento del equipo.</p>
        </details>

      </CardContent>
    </Card>
    <MovimientoDiario programId={p.programId} programa={p.programa} cohorte={p.cohorte} rango={p.rango} periodo={p.periodo}
      origen={p.origen} hoy={p.hoy} cohorteId={p.cohorteId} corte={p.corte} dias={vista.dias} />
    </>
  );
}
