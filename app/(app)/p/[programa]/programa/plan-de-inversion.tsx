"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { TramoDelPrograma } from "@/lib/catalogo/plan-inversion";
import { fechaCorta, monto } from "@/lib/format";
import { desactivarTramoDePlanAccion, guardarTramoDePlanAccion, type ResultadoAccionPlan } from "./acciones-plan-inversion";

/** Una cuenta de Meta del programa, con su moneda: la del plan, que no se elige. */
export interface CuentaParaPlan {
  id: string;
  nombre: string;
  moneda: string;
  activo: boolean;
}

const claseInput =
  "h-9 rounded-lg border border-border bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

interface Formulario {
  id: string | null;
  cuentaId: string | null;
  desde: string;
  hasta: string;
  montoDiario: string;
}

const VACIO: Formulario = { id: null, cuentaId: null, desde: "", hasta: "", montoDiario: "" };

/**
 * «Plan de inversión diario» de Programa › Ventas (417): cuánto planea gastar cada cuenta de Meta por día, por tramos
 * de fechas. Es la «Inversión sugerida» del Excel de Paid Media; la tabla de Pauta la compara con lo gastado. La moneda
 * es la de la cuenta y no se edita. Quien no maneja pauta lo ve en lectura; la reja de verdad es la acción del servidor.
 */
export function PlanDeInversion({
  programId,
  cuentas,
  tramos,
  editable,
}: {
  programId: string;
  cuentas: CuentaParaPlan[];
  tramos: TramoDelPrograma[];
  editable: boolean;
}) {
  const router = useRouter();
  const [pendiente, startTransition] = useTransition();
  const [formulario, setFormulario] = useState<Formulario>(VACIO);
  const elegibles = cuentas.filter((cuenta) => cuenta.activo || cuenta.id === formulario.cuentaId);
  const cuenta = cuentas.find((c) => c.id === formulario.cuentaId) ?? null;

  function correr(accion: () => Promise<ResultadoAccionPlan>, exito: string) {
    startTransition(async () => {
      const resultado = await accion();
      if (!resultado.ok) {
        toast.error("No se pudo guardar", { description: resultado.error });
        return;
      }
      toast.success(exito);
      setFormulario(VACIO);
      router.refresh();
    });
  }

  function guardar(evento: React.FormEvent) {
    evento.preventDefault();
    if (!formulario.cuentaId) return;
    const { id, cuentaId, desde, hasta, montoDiario } = formulario;
    correr(
      () => guardarTramoDePlanAccion(programId, { ...(id ? { id } : {}), cuentaId, desde, hasta, montoDiario }),
      id ? "Tramo actualizado" : "Tramo guardado",
    );
  }

  return (
    <div className="space-y-4">
      {tramos.length === 0 ? (
        <p className="text-sm text-muted-foreground">Todavía no hay plan cargado: la tabla de Pauta muestra «—» en Inversión planeada.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b text-xs text-muted-foreground">
              <tr>
                <th className="px-2 py-2 font-medium">Cuenta</th>
                <th className="px-2 py-2 font-medium">Desde</th>
                <th className="px-2 py-2 font-medium">Hasta</th>
                <th className="px-2 py-2 text-right font-medium">Por día</th>
                {editable ? <th className="px-2 py-2"><span className="sr-only">Acciones</span></th> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {tramos.map((tramo) => (
                <tr key={tramo.id}>
                  <td className="px-2 py-3 font-medium">{tramo.cuenta}</td>
                  <td className="px-2 py-3">{fechaCorta(tramo.desde)}</td>
                  <td className="px-2 py-3">{fechaCorta(tramo.hasta)}</td>
                  <td className="cifra px-2 py-3 text-right">{monto(tramo.montoDiario, tramo.moneda)}</td>
                  {editable ? (
                    <td className="space-x-2 px-2 py-3 text-right">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={pendiente}
                        onClick={() => setFormulario({
                          id: tramo.id,
                          cuentaId: tramo.cuentaId,
                          desde: tramo.desde,
                          hasta: tramo.hasta,
                          montoDiario: String(tramo.montoDiario),
                        })}
                      >
                        Editar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={pendiente}
                        onClick={() => correr(() => desactivarTramoDePlanAccion(programId, tramo.id), "Tramo desactivado")}
                      >
                        Desactivar
                      </Button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editable && cuentas.length === 0 ? (
        <p className="text-sm text-muted-foreground">Este programa no tiene cuentas de Meta: el plan se carga por cuenta.</p>
      ) : editable ? (
        <form onSubmit={guardar} className="flex flex-wrap items-end gap-3">
          <div className="space-y-1 text-xs text-muted-foreground">
            <span className="block" id="plan-cuenta">Cuenta de Meta</span>
            <Select
              value={formulario.cuentaId}
              items={elegibles.map((c) => ({ value: c.id, label: c.nombre }))}
              onValueChange={(valor: string | null) => setFormulario((f) => ({ ...f, cuentaId: valor }))}
              disabled={formulario.id !== null}
            >
              <SelectTrigger className="w-56" aria-labelledby="plan-cuenta">
                <SelectValue placeholder="Elige la cuenta" />
              </SelectTrigger>
              <SelectContent>
                {elegibles.map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.nombre} · {c.moneda}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <label className="space-y-1 text-xs text-muted-foreground" htmlFor="plan-desde">
            <span className="block">Desde</span>
            <input id="plan-desde" type="date" required className={claseInput} value={formulario.desde}
              onChange={(e) => setFormulario((f) => ({ ...f, desde: e.target.value }))} />
          </label>
          <label className="space-y-1 text-xs text-muted-foreground" htmlFor="plan-hasta">
            <span className="block">Hasta</span>
            <input id="plan-hasta" type="date" required className={claseInput} value={formulario.hasta} min={formulario.desde || undefined}
              onChange={(e) => setFormulario((f) => ({ ...f, hasta: e.target.value }))} />
          </label>
          <label className="space-y-1 text-xs text-muted-foreground" htmlFor="plan-monto">
            <span className="block">Monto diario{cuenta ? ` (${cuenta.moneda})` : ""}</span>
            <input id="plan-monto" inputMode="decimal" required className={`${claseInput} w-36`} value={formulario.montoDiario}
              onChange={(e) => setFormulario((f) => ({ ...f, montoDiario: e.target.value }))} placeholder="0" />
          </label>
          <Button type="submit" disabled={pendiente || !formulario.cuentaId}>
            {formulario.id ? "Guardar cambios" : "Agregar tramo"}
          </Button>
          {formulario.id ? (
            <Button type="button" variant="ghost" disabled={pendiente} onClick={() => setFormulario(VACIO)}>Cancelar</Button>
          ) : null}
        </form>
      ) : null}
      <p className="text-xs text-muted-foreground">
        Cuánto planea gastar cada cuenta por día, en la moneda de la cuenta. La tabla de Pauta lo suma por día, lo pasa a
        pesos con la TRM del día y muestra la diferencia contra lo gastado. Dos tramos de la misma cuenta no pueden
        compartir días; un día con gasto sin plan sale «—», no cero.
      </p>
    </div>
  );
}
