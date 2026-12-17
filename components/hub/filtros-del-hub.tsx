"use client";

import { useId, type ReactNode } from "react";
import { SelectorDeVarias } from "@/components/filtros/selector-de-varias";
import { useFiltrosUrl } from "@/components/filtros/use-filtros-url";
import { SelectorPeriodo } from "@/components/selector-periodo";
import { Select, SelectContent, SelectGroup, SelectLabel, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { NIVELES_DE_CORTE, type CorteResuelto, type OpcionDeCorte } from "@/lib/pauta/corte-de-pauta";
import type { AtajoDePeriodo, PeriodoResuelto } from "@/lib/periodo";
import type { OpcionDeCloser } from "@/lib/queries/dashboard";
import type { FiltrosDeSku, OpcionesDeFiltrosDeSku } from "@/lib/queries/filtros-de-sku";

/** Barra del segundo nivel de la cabecera del Hub: todos los filtros siempre a la vista, sin abrir nada (ADR 0155). */
export interface FiltrosDelHubProps {
  periodo: PeriodoResuelto;
  anteriorDisponible: boolean;
  atajos: readonly AtajoDePeriodo[];
  /** El closer elegido: su `users.id`, o null si se mira todo el programa. */
  claveCloser: string | null;
  closers: readonly OpcionDeCloser[];
  /** Sin equipo comercial (paid trafficker, ticket 102) no hay filtro de closer. */
  filtraCloser?: boolean;
  /** Las cohortes del filtro: sus ids, o vacío para todas. Ausente = la pestaña no filtra por cohorte (Pauta y Origen). */
  cohorte?: { valor: readonly string[]; opciones: readonly { id: string; codigo: string; activa: boolean }[] };
  sku?: { valor: FiltrosDeSku; opciones: OpcionesDeFiltrosDeSku };
  corte?: { opciones: readonly OpcionDeCorte[]; elegido: CorteResuelto | null };
  /** Solo Gráficas: un canal a la vez, por el `id` de `?canal=`. `aviso` dice por qué el de la URL no filtró. */
  canal?: { valor: string | null; opciones: readonly { id: string; nombre: string }[]; aviso?: string };
  vistas?: ReactNode;
  mostrarCohortes?: boolean;
  /** De quién es el inicio de «Desde el inicio» cuando ninguna cohorte filtra; ausente, el rótulo de siempre. */
  nombreDelInicio?: string;
  /** `/hub` no compara (514): sus totales y su tabla no muestran el cambio, solo lo haría el detalle de abajo. */
  conComparacion?: boolean;
}

const TODOS = "todos";
const claseEtiqueta = "text-muted-foreground";
/** Ningún menú corta su texto (511): crece hasta la opción más larga y parte la línea solo si no cabe en pantalla. */
const PROPS_DEL_MENU = { alignItemWithTrigger: false, align: "start", className: "w-auto min-w-(--anchor-width) max-w-[min(36rem,calc(100vw-2rem))]" } as const;
const CLASE_DE_OPCION = "whitespace-normal break-words";

function ControlConEtiqueta({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  const id = useId();
  return (
    <div className="flex items-center gap-1 text-sm" role="group" aria-labelledby={id}>
      <span id={id} className={`${claseEtiqueta} text-xs`}>{etiqueta}:</span>
      {children}
    </div>
  );
}

export function FiltrosDelHub({
  periodo,
  anteriorDisponible,
  atajos,
  claveCloser,
  closers,
  filtraCloser = true,
  cohorte,
  sku,
  corte,
  canal,
  vistas,
  mostrarCohortes = true,
  nombreDelInicio,
  conComparacion = true,
}: FiltrosDelHubProps) {
  const { poner, pendiente } = useFiltrosUrl();
  const etiquetaDeNombreDeSku = sku?.opciones.nombres.find((opcion) => opcion.slug === sku.valor.nombreDeSku)?.nombre ?? "Todos";
  const etiquetaDeCloser = closers.find((closer) => closer.id === claveCloser)?.label ?? "Todos los closers";
  const etiquetaDeCorte = corte?.elegido?.etiqueta ?? "Todo el programa";
  const etiquetaDeCanal = canal?.opciones.find((opcion) => opcion.id === canal.valor)?.nombre ?? "Todos";

  return (
    <div className="space-y-2 transition-opacity data-[pendiente=true]:opacity-60" data-pendiente={pendiente}>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtros del Hub">
        <SelectorPeriodo periodo={periodo} anteriorDisponible={anteriorDisponible} partes="periodo" variante="chip" atajos={atajos} mostrarCohortes={mostrarCohortes} nombreDelInicio={nombreDelInicio} />

        {filtraCloser ? (
          <Select
            value={claveCloser ?? TODOS}
            items={[{ value: TODOS, label: "Todos los closers" }, ...closers.map((closer) => ({ value: closer.id, label: closer.label }))]}
            onValueChange={(elegido: string | null) => poner({ closer: !elegido || elegido === TODOS ? null : elegido, pagina: null })}
          >
            <SelectTrigger size="sm" aria-label="Closer" className="max-w-56" title={etiquetaDeCloser}><SelectValue /></SelectTrigger>
            <SelectContent {...PROPS_DEL_MENU}>
              <SelectItem className={CLASE_DE_OPCION} value={TODOS}>Todos los closers</SelectItem>
              {closers.map((closer) => <SelectItem className={CLASE_DE_OPCION} key={closer.id} value={closer.id}>{closer.label}</SelectItem>)}
            </SelectContent>
          </Select>
        ) : null}

        {vistas}

        {cohorte ? (
          <ControlConEtiqueta etiqueta="Cohorte">
            <SelectorDeVarias
              valores={cohorte.valor}
              opciones={cohorte.opciones.map((opcion) => ({ value: opcion.id, label: opcion.activa ? `${opcion.codigo} (activa)` : opcion.codigo }))}
              todas="Todas"
              aria-label="Cohorte"
              size="sm"
              className="max-w-56"
              menu={PROPS_DEL_MENU}
              onElegir={(ids) => poner({ cohorte: ids.join(",") || null, pagina: null })}
            />
          </ControlConEtiqueta>
        ) : null}

        {sku ? <>
          <ControlConEtiqueta etiqueta="SKU">
            <Select value={sku.valor.nombreDeSku ?? TODOS}
              items={[{ value: TODOS, label: "Todos" }, ...sku.opciones.nombres.map((opcion) => ({ value: opcion.slug, label: opcion.nombre }))]}
              onValueChange={(valor: string | null) => poner({ sku_nombre: !valor || valor === TODOS ? null : valor, pagina: null })}>
              <SelectTrigger size="sm" aria-label="SKU" className="max-w-56" title={etiquetaDeNombreDeSku}><SelectValue /></SelectTrigger>
              <SelectContent {...PROPS_DEL_MENU}>
                <SelectItem className={CLASE_DE_OPCION} value={TODOS}>Todos</SelectItem>
                {sku.opciones.nombres.map((opcion) => <SelectItem className={CLASE_DE_OPCION} key={opcion.slug} value={opcion.slug}>{opcion.nombre}</SelectItem>)}
              </SelectContent>
            </Select>
          </ControlConEtiqueta>
        </> : null}

        {corte ? <ControlConEtiqueta etiqueta="Ver solo">
          <Select value={corte.elegido ? `${corte.elegido.nivel}:${corte.elegido.uuid}` : TODOS}
            items={[{ value: TODOS, label: "Todo el programa" }, ...corte.opciones.map((opcion) => ({ value: `${opcion.nivel}:${opcion.id}`, label: opcion.nombre }))]}
            onValueChange={(valor: string | null) => {
              const opcion = corte.opciones.find((posible) => `${posible.nivel}:${posible.id}` === valor);
              poner({ corte: opcion?.nivel ?? null, corte_id: opcion?.id ?? null, pagina: null });
            }}>
            <SelectTrigger size="sm" aria-label="Ver solo" className="max-w-64" title={etiquetaDeCorte}><SelectValue /></SelectTrigger>
            <SelectContent {...PROPS_DEL_MENU}>
              <SelectItem className={CLASE_DE_OPCION} value={TODOS}>Todo el programa</SelectItem>
              {NIVELES_DE_CORTE.map((nivel) => <SelectGroup key={nivel.id}>
                <SelectLabel>{nivel.etiqueta}</SelectLabel>
                {corte.opciones.filter((opcion) => opcion.nivel === nivel.id).map((opcion) =>
                  <SelectItem className={CLASE_DE_OPCION} key={opcion.id} value={`${opcion.nivel}:${opcion.id}`}>{opcion.nombre}</SelectItem>)}
              </SelectGroup>)}
            </SelectContent>
          </Select>
        </ControlConEtiqueta> : null}

        {canal ? <ControlConEtiqueta etiqueta="Canal">
          <Select value={canal.valor ?? TODOS}
            items={[{ value: TODOS, label: "Todos" }, ...canal.opciones.map((opcion) => ({ value: opcion.id, label: opcion.nombre }))]}
            onValueChange={(valor: string | null) => poner({ canal: !valor || valor === TODOS ? null : valor, pagina: null })}>
            <SelectTrigger size="sm" aria-label="Canal" className="max-w-56" title={etiquetaDeCanal}><SelectValue /></SelectTrigger>
            <SelectContent {...PROPS_DEL_MENU}>
              <SelectItem className={CLASE_DE_OPCION} value={TODOS}>Todos</SelectItem>
              {canal.opciones.map((opcion) => <SelectItem className={CLASE_DE_OPCION} key={opcion.id} value={opcion.id}>{opcion.nombre}</SelectItem>)}
            </SelectContent>
          </Select>
        </ControlConEtiqueta> : null}

        {conComparacion ? <div className="flex items-center">
          <SelectorPeriodo periodo={periodo} anteriorDisponible={anteriorDisponible} partes="comparacion" variante="chip" mostrarCohortes={mostrarCohortes} />
        </div> : null}
      </div>

      {periodo.aviso ? <p role="status" className="text-xs text-muted-foreground">{periodo.aviso}</p> : null}
      {canal?.aviso ? <p role="status" className="text-xs text-muted-foreground">{canal.aviso}</p> : null}
    </div>
  );
}
