"use client";

import { useState, type ComponentProps } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const TODAS = "__todas__";
const CLASE_DE_OPCION = "whitespace-normal break-words";

interface SelectorDeVariasProps {
  /** Lo elegido hoy; vacío = todas. */
  valores: readonly string[];
  opciones: readonly { value: string; label: string }[];
  /** El texto de «todas» (sin filtrar). */
  todas: string;
  "aria-label": string;
  size?: "sm" | "default";
  /** Clases del disparador (ancho máximo, `w-full`). */
  className?: string;
  /** Props del menú, para que cada barra conserve su ancho y alineación. */
  menu?: Pick<ComponentProps<typeof SelectContent>, "className" | "align" | "alignItemWithTrigger">;
  /** Se llama UNA vez al cerrar el menú, y solo si lo elegido cambió: cada aplicación navega y recalcula la pantalla. */
  onElegir: (valores: string[]) => void;
}

const clave = (valores: readonly string[]) => [...valores].sort().join(",");

/**
 * Un select con varias opciones a la vez (un filtro de la URL con valores separados por coma). Mientras el menú está
 * abierto cada clic cambia un borrador local; al cerrarlo se aplica el borrador una sola vez. «Todas» vacía el borrador
 * y elegir una opción lo quita.
 */
export function SelectorDeVarias({ valores, opciones, todas, size, className, menu, onElegir, ...resto }: SelectorDeVariasProps) {
  const [abierto, setAbierto] = useState(false);
  const [borrador, setBorrador] = useState<string[]>([...valores]);
  const vigentes = abierto ? borrador : [...valores];
  const texto = vigentes.length === 0
    ? todas
    : vigentes.map((valor) => opciones.find((opcion) => opcion.value === valor)?.label ?? valor).join(", ");
  const marcados = borrador.length === 0 ? [TODAS] : borrador;

  function alAbrirOCerrar(sigueAbierto: boolean) {
    if (sigueAbierto) setBorrador([...valores]);
    else if (clave(borrador) !== clave(valores)) onElegir(borrador);
    setAbierto(sigueAbierto);
  }

  return (
    <Select
      multiple
      value={marcados}
      open={abierto}
      onOpenChange={alAbrirOCerrar}
      onValueChange={(siguientes: string[]) => {
        const agregado = siguientes.find((valor) => !marcados.includes(valor));
        setBorrador(agregado === TODAS ? [] : siguientes.filter((valor) => valor !== TODAS));
      }}
    >
      {/* El disparador trunca el texto y lleva el completo en `title`, como los selects vecinos. */}
      <SelectTrigger size={size} aria-label={resto["aria-label"]} className={className} title={texto}>
        <SelectValue>{() => texto}</SelectValue>
      </SelectTrigger>
      <SelectContent {...menu}>
        <SelectItem value={TODAS}>{todas}</SelectItem>
        {opciones.map((opcion) => (
          <SelectItem key={opcion.value} value={opcion.value}>
            <span className={CLASE_DE_OPCION}>{opcion.label}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
