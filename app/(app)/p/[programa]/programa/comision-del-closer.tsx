"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { fijarReglaDeComisionAccion } from "@/app/(app)/p/[programa]/programa/acciones-comision";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  MONEDAS_DEL_FIJO, NOMBRE_DE_MODALIDAD, modalidadDe, reglaDelMes, reglaEnPalabras,
  type ModalidadDeComision, type MonedaDelFijo, type ReglaDeComision,
} from "@/lib/comision/regla";
import { esquemaDeMes } from "@/lib/periodo";
import { nombreDeMes } from "@/lib/series-pasos";

const claseSelect = "h-8 w-full rounded-lg border border-border bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
const mesConAnio = (mes: string) => `${nombreDeMes(mes)} ${mes.slice(0, 4)}`;

/** Lo que gana una persona del equipo, su historial y el formulario para fijarle otra regla. Solo la ve quien configura el programa. */
export function ComisionDelCloser({ programa, persona, reglas, mesActual }: {
  programa: { id: string; nombre: string };
  persona: { userId: string; nombre: string };
  /** Las de esta persona en este programa, de la más vieja a la más nueva. */
  reglas: ReglaDeComision[];
  mesActual: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const rige = reglaDelMes(reglas, mesActual);

  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setAbierto(true)} aria-label={`Comisión de ${persona.nombre}`}>
        {rige ? reglaEnPalabras(rige) : "Sin regla de comisión"}
      </Button>
      <Dialog open={abierto} onOpenChange={setAbierto}>
        <DialogContent>
          <DialogTitle>Comisión de {persona.nombre}</DialogTitle>
          <DialogDescription>
            En {programa.nombre}. El porcentaje va sobre lo que recaudan sus deals, en el mes en que entra la plata. El fijo es de cada mes completo.
          </DialogDescription>
          <FormularioDeComision programa={programa} persona={persona} rige={rige} mesActual={mesActual} alGuardar={() => setAbierto(false)} />
          {reglas.length > 0 ? (
            <div className="space-y-1 border-t border-border pt-3 text-sm">
              <p className="font-medium">Historial</p>
              <ul className="space-y-1 text-muted-foreground">
                {[...reglas].reverse().map((regla) => (
                  <li key={regla.id}>Desde {mesConAnio(regla.vigenteDesde.slice(0, 7)).toLowerCase()}: {reglaEnPalabras(regla)}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function FormularioDeComision({ programa, persona, rige, mesActual, alGuardar }: {
  programa: { id: string };
  persona: { userId: string };
  rige: ReglaDeComision | null;
  mesActual: string;
  alGuardar: () => void;
}) {
  const router = useRouter();
  const [pendiente, startTransition] = useTransition();
  const [modalidad, setModalidad] = useState<ModalidadDeComision>(rige ? modalidadDe(rige) : "variable");
  const [porcentaje, setPorcentaje] = useState(rige?.porcentaje?.toString() ?? "");
  const [fijo, setFijo] = useState(rige?.fijoMensual?.toString() ?? "");
  const [moneda, setMoneda] = useState<MonedaDelFijo>(rige?.fijoMoneda ?? "USD");
  const [desdeMes, setDesdeMes] = useState(mesActual);
  const [confirmado, setConfirmado] = useState(false);

  const conPorcentaje = modalidad !== "fijo";
  const conFijo = modalidad !== "variable";
  const nueva = {
    porcentaje: conPorcentaje ? Number(porcentaje) : null,
    fijoMensual: conFijo ? Number(fijo) : null,
    fijoMoneda: conFijo ? moneda : null,
  };
  const mesValido = esquemaDeMes.safeParse(desdeMes).success;
  const completa = mesValido && (!conPorcentaje || porcentaje !== "") && (!conFijo || fijo !== "");
  const tocaCerrados = mesValido && desdeMes < mesActual;

  function guardar(evento: React.FormEvent) {
    evento.preventDefault();
    startTransition(async () => {
      const resultado = await fijarReglaDeComisionAccion({
        programId: programa.id, userId: persona.userId, desdeMes, ...nueva, confirmaMesesCerrados: confirmado,
      });
      if (!resultado.ok) {
        toast.error("No se guardó la comisión", { description: resultado.error });
        return;
      }
      toast.success("Comisión guardada");
      alGuardar();
      router.refresh();
    });
  }

  return (
    <form onSubmit={guardar} className="grid gap-3 text-sm sm:grid-cols-2">
      <label className="space-y-1">
        <span className="text-muted-foreground">Modalidad</span>
        <select value={modalidad} onChange={(e) => setModalidad(e.target.value as ModalidadDeComision)} className={claseSelect}>
          {Object.entries(NOMBRE_DE_MODALIDAD).map(([clave, nombre]) => <option key={clave} value={clave}>{nombre}</option>)}
        </select>
      </label>
      <label className="space-y-1">
        <span className="text-muted-foreground">Desde el mes</span>
        <Input
          type="month" required placeholder="AAAA-MM" value={desdeMes}
          onChange={(e) => { setDesdeMes(e.target.value); setConfirmado(false); }}
        />
      </label>
      {conPorcentaje ? (
        <label className="space-y-1">
          <span className="text-muted-foreground">Porcentaje de lo recaudado</span>
          <Input type="number" min={0} max={100} step="0.01" required value={porcentaje} onChange={(e) => setPorcentaje(e.target.value)} />
        </label>
      ) : null}
      {conFijo ? (
        <div className="flex items-end gap-2">
          <label className="flex-1 space-y-1">
            <span className="text-muted-foreground">Fijo mensual</span>
            <Input type="number" min={0.01} step="0.01" required value={fijo} onChange={(e) => setFijo(e.target.value)} />
          </label>
          <select value={moneda} onChange={(e) => setMoneda(e.target.value as MonedaDelFijo)} aria-label="Moneda del fijo" className={`${claseSelect} max-w-20`}>
            {MONEDAS_DEL_FIJO.map((una) => <option key={una} value={una}>{una}</option>)}
          </select>
        </div>
      ) : null}
      {completa ? (
        <p className="text-muted-foreground sm:col-span-2">
          Desde {mesConAnio(desdeMes).toLowerCase()}: {reglaEnPalabras(nueva)}.
          {conFijo && moneda === "COP" ? " El fijo en pesos se paga aparte: no se convierte ni se suma al total en USD." : ""}
        </p>
      ) : null}
      {tocaCerrados ? (
        <label className="flex items-start gap-2 text-destructive sm:col-span-2">
          <input type="checkbox" className="mt-1" checked={confirmado} onChange={(e) => setConfirmado(e.target.checked)} />
          <span>Cambia la comisión de meses que ya cerraron y pueden estar liquidados. Confirmo que quiero cambiarla.</span>
        </label>
      ) : null}
      <DialogFooter className="sm:col-span-2">
        <Button type="submit" size="sm" disabled={pendiente || !completa || (tocaCerrados && !confirmado)}>Guardar</Button>
      </DialogFooter>
    </form>
  );
}
