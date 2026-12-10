"use client";

import { useState } from "react";
import { useFiltrosUrl } from "@/components/filtros/use-filtros-url";
import { claseDeInputDeFecha, FECHA_COMPLETA } from "@/components/selector-periodo";
import { CLAVES_DE_PERIODO, CLAVES_VIEJAS } from "@/lib/claves-de-fecha-lista";
import { atajosDePeriodo, type PeriodoResuelto } from "@/lib/periodo";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const CUALQUIERA = "cualquiera";
const ELEGIR = "elegir";
/** Las listas no tienen ventana de cohorte ni rangos «Últimos N»: solo los atajos de un día o un periodo del calendario. */
const ATAJOS_DE_LISTA = Object.entries(atajosDePeriodo).filter(([valor]) => !valor.startsWith("ultimos_") && valor !== "desde_el_inicio");

interface FiltroFechaListaProps {
  /** Los campos que la lista sabe filtrar, con su etiqueta. El primero es el de por defecto; con uno solo, su etiqueta rotula el control. */
  campos: readonly { valor: string; etiqueta: string }[];
  /** El filtro vigente, resuelto en el servidor con `filtroDeFechaDeLaUrl`; `null` si no hay. */
  filtro: { campo: string; periodo: PeriodoResuelto } | null;
}

/**
 * El filtro de fecha de una lista: UN control que elige el periodo de una vez («Cualquier fecha», un atajo o «Elegir
 * fechas…», que abre ahí mismo los campos del / al). Con varios campos de fecha aparece al lado «Según:» para elegir
 * cuál, solo cuando hay un periodo. Vive en la URL como el resto de los filtros; el cliente nunca calcula el día, lo
 * resuelve el servidor en Bogotá. Sin `fecha` en la URL el servidor usa el primer campo (`filtroDeFechaDeLaUrl`).
 */
export function FiltroFechaLista({ campos, filtro }: FiltroFechaListaProps) {
  const { poner } = useFiltrosUrl();
  const [eligiendoFechas, setEligiendoFechas] = useState(false);
  const campo = filtro?.campo ?? campos[0].valor;
  const preset = filtro?.periodo.preset;
  const conFechas = eligiendoFechas || preset === "custom";
  const valor = conFechas ? ELEGIR : (preset ?? CUALQUIERA);
  const campoEnUrl = (elegido: string) => (elegido === campos[0].valor ? null : elegido);
  const limpiar = Object.fromEntries([...CLAVES_VIEJAS, ...CLAVES_DE_PERIODO].map((clave) => [clave, null]));

  const opciones = [
    { value: CUALQUIERA, label: "Cualquier fecha" },
    ...ATAJOS_DE_LISTA.map(([value, label]) => ({ value, label })),
    { value: ELEGIR, label: "Elegir fechas…" },
  ];
  // Un enlace con un atajo que la lista no ofrece (Últimos 7 días) lo conserva a la vista en vez de mostrar el valor crudo.
  if (preset && preset !== "custom" && !opciones.some((opcion) => opcion.value === preset)) {
    opciones.push({ value: preset, label: atajosDePeriodo[preset] });
  }

  function elegirPeriodo(elegido: string | null) {
    if (!elegido) return;
    setEligiendoFechas(elegido === ELEGIR);
    if (elegido === ELEGIR) return;
    if (elegido === CUALQUIERA) poner({ ...limpiar, fecha: null });
    else poner({ ...limpiar, periodo: elegido, fecha: campoEnUrl(campo) });
  }

  return (
    <div className="grid gap-1 text-xs text-muted-foreground">
      {campos.length > 1 ? "Fecha" : campos[0].etiqueta}
      <div className="flex flex-wrap items-center gap-2">
        <Select value={valor} items={opciones} onValueChange={elegirPeriodo}>
          <SelectTrigger aria-label="Periodo de la fecha" className="min-w-0 flex-1">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {opciones.map((opcion) => (
              <SelectItem key={opcion.value} value={opcion.value}>{opcion.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        {campos.length > 1 && filtro ? (
          <div className="flex items-center gap-1">
            <span>Según:</span>
            <Select
              value={campo}
              items={campos.map((c) => ({ value: c.valor, label: c.etiqueta }))}
              onValueChange={(elegido: string | null) => { if (elegido) poner({ fecha: campoEnUrl(elegido) }); }}
            >
              <SelectTrigger aria-label="Fecha según" size="sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                {campos.map((c) => <SelectItem key={c.valor} value={c.valor}>{c.etiqueta}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        ) : null}
      </div>

      {conFechas ? (
        <form
          key={preset === "custom" ? `${filtro?.periodo.a.desde}-${filtro?.periodo.a.hasta}` : "sin-fechas"}
          className="grid grid-cols-2 gap-2"
          onInput={(e) => (e.currentTarget.elements.namedItem("a_hasta") as HTMLInputElement).setCustomValidity("")}
          onChange={(e) => {
            const datos = new FormData(e.currentTarget);
            const desde = String(datos.get("a_desde"));
            const hasta = String(datos.get("a_hasta"));
            if (!FECHA_COMPLETA.test(desde) || !FECHA_COMPLETA.test(hasta)) return;
            if (desde > hasta) {
              const fin = e.currentTarget.elements.namedItem("a_hasta") as HTMLInputElement;
              fin.setCustomValidity("El fin debe ser igual o posterior al inicio.");
              fin.reportValidity();
              return;
            }
            poner({ ...limpiar, periodo: "custom", a_desde: desde, a_hasta: hasta, fecha: campoEnUrl(campo) });
          }}
        >
          {(["desde", "hasta"] as const).map((extremo) => (
            <label key={extremo}>
              {extremo === "desde" ? "Del" : "Al"}
              <input
                className={cn(claseDeInputDeFecha, "px-2 text-xs")}
                type="date"
                name={`a_${extremo}`}
                aria-label={extremo}
                required
                defaultValue={preset === "custom" ? filtro?.periodo.a[extremo] : undefined}
              />
            </label>
          ))}
        </form>
      ) : null}
    </div>
  );
}
