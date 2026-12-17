"use client";

import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState, useTransition } from "react";
import type { EntradaDetalleDePunto } from "@/app/(app)/p/[programa]/hub/acciones-graficas";
import { ResumenDeCifra } from "@/components/cifra-con-lista";
import type { ModeloDeGrafica, ResumenDePunto } from "@/components/graficas/contrato";
import { GraficaDinamica } from "@/components/graficas/grafica-dinamica";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { DetalleDeCifra } from "@/lib/queries/vista-metrica";

/**
 * Quién trae el resumen de un punto. Lo pasa la página (en `app/`) como prop: ningún componente
 * importa la server action, así el árbol de componentes no arrastra la autenticación (ni a los tests).
 */
export type CargarResumenDePunto = (entrada: EntradaDetalleDePunto) => Promise<DetalleDeCifra>;

/** El diálogo que abre los registros de un punto: `abrir` lo muestra y carga su resumen por la acción. */
export function useResumenDePunto(punto: { slug: string; origen: string; cargar: CargarResumenDePunto } | undefined) {
  const [abierto, setAbierto] = useState(false);
  const [detalle, setDetalle] = useState<DetalleDeCifra | null>(null);
  const [error, setError] = useState(false);
  const [seleccion, setSeleccion] = useState<{ titulo: string; descripcionCantidad?: string } | null>(null);
  const [, iniciar] = useTransition();
  const abrir = useCallback((titulo: string, resumen: ResumenDePunto) => {
    if (!punto) return;
    const { slug, origen, cargar } = punto;
    setSeleccion({ titulo, descripcionCantidad: resumen.metrica === "caja" ? "abonos del periodo elegido." : undefined });
    setDetalle(null);
    setError(false);
    setAbierto(true);
    iniciar(async () => {
      try {
        setDetalle(await cargar({ slug, origen, ...resumen }));
      } catch {
        setError(true);
      }
    });
  }, [punto]);

  const titulo = seleccion?.titulo ?? "";
  const dialogo = (
    <Dialog open={abierto} onOpenChange={setAbierto}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        {detalle ? <ResumenDeCifra titulo={titulo} detalle={detalle} descripcionCantidad={seleccion?.descripcionCantidad} /> : <>
          <DialogTitle>{titulo}</DialogTitle>
          <p className="text-sm text-muted-foreground">{error ? "No se pudo cargar el resumen." : "Cargando…"}</p>
        </>}
      </DialogContent>
    </Dialog>
  );
  return { abrir, dialogo };
}

export function GraficaConResumen({ modelo, titulo, slug, origen, titulos, cargar }: {
  modelo: ModeloDeGrafica;
  titulo: string;
  slug: string;
  origen: string;
  titulos: string[];
  cargar: CargarResumenDePunto;
}) {
  const punto = useMemo(() => ({ slug, origen, cargar }), [cargar, origen, slug]);
  const { abrir, dialogo } = useResumenDePunto(punto);
  const router = useRouter();
  // Una serie cuya lista la acción no sabe resumir (un grupo de la escalera) trae solo enlaces: el clic abre la lista.
  const onPunto = useCallback((serieIndex: number, puntoIndex: number) => {
    const serie = modelo.series[serieIndex];
    const resumen = serie?.resumenes?.[puntoIndex];
    const enlace = serie?.enlaces?.[puntoIndex];
    if (resumen) abrir(titulos[puntoIndex] ?? titulo, resumen);
    else if (enlace) router.push(enlace);
  }, [abrir, modelo, router, titulo, titulos]);

  return <>
    <GraficaDinamica modelo={modelo} titulo={titulo} onPunto={onPunto} />
    {dialogo}
  </>;
}
