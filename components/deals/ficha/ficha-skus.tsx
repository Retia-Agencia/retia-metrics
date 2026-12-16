"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { asignarSkuAccion, anularLineaAccion, cambiarSkuDeLineaAccion, editarValorLineaAccion, quitarLineaAccion } from "@/app/(app)/p/[programa]/deals/[id]/acciones";
import { Enlace } from "@/components/enlace";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { saldoLegible, usd } from "@/lib/format";
import type { LineaDeDealVisible } from "@/lib/queries/lineas-de-deal";
import { Campo, claseTextarea, DialogoForm, preguntaDeSkuRepetido } from "./campos";
import { useAccion } from "./uso-accion";

type SkuActivo = { id: string; nombre: string; codigo: string; ciclo: string; precioListaUsd: string };

export function FichaSkus({ dealId, lineas, skus, puedeTrabajar, rutaCatalogoSkus }: {
  dealId: string;
  lineas: LineaDeDealVisible[];
  skus: SkuActivo[];
  puedeTrabajar: boolean;
  rutaCatalogoSkus: string | null;
}) {
  const router = useRouter();
  const [skuId, setSkuId] = useState(skus[0]?.id ?? "");
  const [lineaCambiando, setLineaCambiando] = useState<LineaDeDealVisible | null>(null);
  const [pendiente, setPendiente] = useState(false);
  async function ejecutar(accion: () => Promise<{ ok: boolean; error?: string }>, exito: string) {
    setPendiente(true);
    const resultado = await accion();
    setPendiente(false);
    if (!resultado.ok) return toast.error(resultado.error ?? "No se pudo guardar.");
    toast.success(exito);
    router.refresh();
  }
  return <Card id="skus" className="scroll-mt-24">
    <CardHeader><CardTitle>SKUs</CardTitle></CardHeader>
    <CardContent className="space-y-4">
      {lineas.length === 0 ? <p className="text-sm text-muted-foreground">Sin SKU.</p> : (
        <ul className="divide-y rounded-md border">{lineas.map((linea) => <li key={linea.id} className={linea.estado === "anulada" ? "@container space-y-2 px-3 py-3 text-sm opacity-50" : "@container space-y-2 px-3 py-3 text-sm"}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{linea.skuNombre}</span>
            <Badge variant="outline">{linea.cohorte}</Badge>
            <Badge variant={linea.estado === "vendida" ? "secondary" : "outline"}>{linea.estado}</Badge>
          </div>
          <p className="break-all font-mono text-xs text-muted-foreground">{linea.skuCodigo}</p>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 @lg:grid-cols-4">
            {([
              ["Lista", usd(linea.precioListaUsd)],
              ["Vendido", usd(linea.valorVendidoUsd)],
              ["Recaudado", usd(linea.recaudadoUsd)],
              linea.sobrepagoUsd > 0
                ? ["Sobrepago", saldoLegible(-linea.sobrepagoUsd, "USD").valor]
                : ["Por cobrar", linea.porCobrarUsd == null ? "—" : usd(linea.porCobrarUsd)],
            ] as const).map(([etiqueta, valor]) => <div key={etiqueta}>
              <dt className="text-xs text-muted-foreground">{etiqueta}</dt>
              <dd className="cifra whitespace-nowrap">{valor}</dd>
            </div>)}
          </dl>
          {puedeTrabajar && linea.estado !== "anulada" ? <div className="flex flex-wrap gap-1">
            <Button size="xs" variant="outline" disabled={pendiente} onClick={() => setLineaCambiando(linea)}>Cambiar SKU</Button>
            <Button size="xs" variant="ghost" disabled={pendiente} onClick={() => {
              const valor = window.prompt("Valor vendido USD", String(linea.valorVendidoUsd));
              if (valor == null || !Number.isFinite(Number(valor))) return;
              const nuevo = Number(valor);
              // Bajar el valor por debajo de lo recaudado deja un sobrepago: se confirma, como al registrar un abono.
              const sobrepago = nuevo < linea.recaudadoUsd && nuevo < linea.valorVendidoUsd;
              if (sobrepago && !window.confirm(`El nuevo valor (${usd(nuevo)}) queda por debajo de lo recaudado (${usd(linea.recaudadoUsd)}): deja un sobrepago de ${usd(linea.recaudadoUsd - nuevo)}. ¿Confirmas el sobrepago?`)) return;
              void ejecutar(() => editarValorLineaAccion({ dealId, lineaId: linea.id, valorVendidoUsd: nuevo, confirmarSobrepago: sobrepago }), "Valor actualizado");
            }}>Editar valor</Button>
            <Button size="xs" variant="ghost" disabled={pendiente} onClick={() => {
              // ADR 0137 §10 (6-dic): anular la línea anula sus abonos; si solo cambia el SKU o la cohorte, va «Cambiar SKU».
              if (linea.abonosVigentes > 0 && !window.confirm(
                `Anular esta línea anula también ${linea.abonosVigentes === 1 ? "su abono" : `sus ${linea.abonosVigentes} abonos`}. Si la persona sí pagó y solo cambia de SKU o de cohorte, usa «Cambiar SKU». ¿Anular?`,
              )) return;
              void ejecutar(
                () => linea.abonosVigentes > 0 ? anularLineaAccion({ dealId, lineaId: linea.id }) : quitarLineaAccion({ dealId, lineaId: linea.id }),
                linea.abonosVigentes > 0 ? "Línea y abonos anulados" : "Línea quitada",
              );
            }}>{linea.abonosVigentes > 0 ? "Anular" : "Quitar"}</Button>
          </div> : null}
        </li>)}</ul>
      )}
      {puedeTrabajar ? <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <select className="h-8 min-w-0 max-w-full flex-1 rounded-md border bg-background px-2 text-sm" value={skuId} onChange={(e) => setSkuId(e.target.value)}>
            {skus.map((sku) => <option key={sku.id} value={sku.id}>{sku.nombre} · {sku.ciclo} · {usd(Number(sku.precioListaUsd))}</option>)}
          </select>
          <Button size="sm" disabled={pendiente || !skuId} onClick={() => {
            const sku = skus.find((fila) => fila.id === skuId);
            const yaTiene = lineas.filter((linea) => linea.estado !== "anulada" && linea.skuId === skuId).length;
            const repetido = yaTiene > 0 && sku !== undefined;
            if (repetido && !window.confirm(preguntaDeSkuRepetido(sku, yaTiene))) return;
            void ejecutar(() => asignarSkuAccion({ dealId, skuId, confirmarRepetido: repetido }), "SKU asignado");
          }}>Asignar SKU</Button>
        </div>
      </div> : null}
      {lineaCambiando ? <DialogoCambiarSku
        dealId={dealId}
        linea={lineaCambiando}
        lineas={lineas}
        skus={skus.filter((sku) => sku.id !== lineaCambiando.skuId)}
        rutaCatalogoSkus={rutaCatalogoSkus}
        onCerrar={() => setLineaCambiando(null)}
      /> : null}
    </CardContent>
  </Card>;
}

function DialogoCambiarSku({ dealId, linea, lineas, skus, rutaCatalogoSkus, onCerrar }: {
  dealId: string;
  linea: LineaDeDealVisible;
  lineas: LineaDeDealVisible[];
  skus: SkuActivo[];
  rutaCatalogoSkus: string | null;
  onCerrar: () => void;
}) {
  const { pendiente, correr } = useAccion();
  const [skuId, setSkuId] = useState<string | null>(null);
  const [abonos, setAbonos] = useState<"pasar" | "descartar" | null>(linea.abonosVigentes > 0 ? null : "pasar");
  const [motivo, setMotivo] = useState("");
  return <DialogoForm
    titulo="Cambiar SKU"
    descripcion={`Reemplaza ${linea.skuNombre} · ${linea.cohorte} y deja el cambio en el historial.`}
    pendiente={pendiente}
    onCerrar={onCerrar}
    deshabilitarConfirmar={!skuId || !abonos || motivo.trim() === ""}
    faltan={[
      ...(skuId ? [] : ["SKU nuevo"]),
      ...(abonos ? [] : ["qué pasa con los abonos"]),
      ...(motivo.trim() ? [] : ["motivo"]),
    ]}
    confirmar={{
      texto: "Cambiar",
      enCurso: "Guardando…",
      onClick: () => {
        const sku = skus.find((fila) => fila.id === skuId);
        // Una línea sin clasificar se funde con la que el deal ya tiene: no es repetir el SKU.
        const yaTiene = linea.sinClasificar ? 0 : lineas.filter((fila) => fila.estado !== "anulada" && fila.skuId === skuId).length;
        const repetido = yaTiene > 0 && sku !== undefined;
        if (repetido && !window.confirm(preguntaDeSkuRepetido(sku, yaTiene))) return;
        correr(
          () => cambiarSkuDeLineaAccion({ dealId, lineaId: linea.id, skuId: skuId!, motivo, abonos: abonos!, confirmarRepetido: repetido }),
          { exito: "SKU cambiado.", alExito: onCerrar },
        );
      },
    }}
  >
    <Campo etiqueta="SKU nuevo">
      <Select value={skuId} items={skus.map((sku) => ({ value: sku.id, label: `${sku.nombre} · ${sku.ciclo} · ${usd(Number(sku.precioListaUsd))}` }))} onValueChange={(v: string | null) => setSkuId(v)}>
        <SelectTrigger className="w-full"><SelectValue placeholder="Elige el SKU nuevo" /></SelectTrigger>
        <SelectContent>{skus.map((sku) => <SelectItem key={sku.id} value={sku.id}>{sku.nombre} · {sku.ciclo} · {usd(Number(sku.precioListaUsd))}</SelectItem>)}</SelectContent>
      </Select>
    </Campo>
    <p className="text-xs text-muted-foreground">
      ¿No está el SKU que necesitas? {rutaCatalogoSkus
        ? <Enlace precarga="nunca" href={rutaCatalogoSkus} className="text-marca-texto underline-offset-2 hover:underline">Gerencia lo crea en el catálogo de SKUs.</Enlace>
        : "Gerencia lo crea en el catálogo de SKUs."}
    </p>
    {linea.abonosVigentes > 0 ? <Campo etiqueta="¿Qué pasa con los abonos?">
      <Select value={abonos} items={[
        { value: "pasar", label: "Pasarlos al SKU nuevo" },
        { value: "descartar", label: "Descartarlos con el SKU anterior" },
      ]} onValueChange={(v) => setAbonos(v as "pasar" | "descartar" | null)}>
        <SelectTrigger className="w-full"><SelectValue placeholder="Elige qué hacer" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="pasar">Pasarlos al SKU nuevo</SelectItem>
          <SelectItem value="descartar">Descartarlos con el SKU anterior</SelectItem>
        </SelectContent>
      </Select>
      {abonos === "descartar" ? <p className="mt-1 text-xs text-muted-foreground">Se anulan y dejan de contar en Recaudado.</p> : null}
    </Campo> : null}
    <Campo etiqueta="Motivo" ayuda="Obligatorio.">
      <textarea className={claseTextarea} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
    </Campo>
  </DialogoForm>;
}
