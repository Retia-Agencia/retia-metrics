"use client";

import { useEffect, useState } from "react";
import type { EntradaEvidenciaDeCelda } from "@/app/(app)/p/[programa]/hub/acciones-tabla-semanal";
import { Seccion, SeccionDeEvidencia } from "@/components/como-se-calcula";
import type { EvidenciaDeCifra } from "@/lib/metricas/cifra";

/**
 * Quién trae la evidencia de una celda. Lo pasa la página (en `app/`) como prop: ningún componente importa la server
 * action, así el árbol de componentes no arrastra la autenticación (ni a los tests).
 */
export type CargarEvidenciaDeCelda = (entrada: EntradaEvidenciaDeCelda) => Promise<EvidenciaDeCifra | null>;

type Estado = { fase: "cargando" } | { fase: "error" } | { fase: "lista"; evidencia: EvidenciaDeCifra | null };

/**
 * «La evidencia» de una celda de la tabla de Pauta (524). Va dentro del panel lateral de la `Cifra`, que no monta su
 * contenido mientras está cerrado (`DialogPortal` sin `keepMounted`, `components/ui/sheet.tsx`): este componente nace
 * al abrir la celda y pide la lectura una sola vez, no cuando se pinta la tabla.
 */
/** Lo que comparten todas las celdas de una tabla: va como UNA referencia, así el payload RSC no lo repite por celda. */
export type ContextoDeEvidencia = Omit<EntradaEvidenciaDeCelda, "clave" | "desde" | "hasta">;

export function EvidenciaAlAbrir({ contexto, clave, desde, hasta, cargar }: {
  contexto: ContextoDeEvidencia;
  clave: EntradaEvidenciaDeCelda["clave"];
  desde: string;
  hasta: string;
  cargar: CargarEvidenciaDeCelda;
}) {
  const [estado, setEstado] = useState<Estado>({ fase: "cargando" });
  useEffect(() => {
    let cancelado = false;
    cargar({ ...contexto, clave, desde, hasta }).then(
      (evidencia) => { if (!cancelado) setEstado({ fase: "lista", evidencia }); },
      () => { if (!cancelado) setEstado({ fase: "error" }); },
    );
    return () => { cancelado = true; };
  }, [cargar, contexto, clave, desde, hasta]);

  if (estado.fase === "lista") return estado.evidencia ? <SeccionDeEvidencia evidencia={estado.evidencia} /> : null;
  return (
    <Seccion titulo="La evidencia">
      <p className="text-sm text-muted-foreground">{estado.fase === "error" ? "No se pudo cargar la evidencia." : "Cargando…"}</p>
    </Seccion>
  );
}
