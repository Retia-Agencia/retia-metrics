"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  agregarAlProgramaAccion,
  marcarSetterPorDefectoAccion,
  quitarDelProgramaAccion,
} from "@/app/(app)/p/[programa]/programa/acciones-programa";
import { asignarCalendlyDeMembresiaAccion, gestionarCalendlyExtraAccion } from "@/app/(app)/ajustes/usuarios/acciones";
import { ComisionDelCloser } from "@/app/(app)/p/[programa]/programa/comision-del-closer";
import { FilaMembresia, SetterPorDefecto } from "@/components/calendly-membresias";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { CuentasDelPrograma } from "@/lib/calendly/cuentas";
import type { MembresiaConCalendly } from "@/lib/catalogo/usuarios";
import type { ReglaDeComision } from "@/lib/comision/regla";

type UsuarioElegible = { id: string; nombre: string | null; email: string };

export function EquipoDelPrograma({
  programa,
  membresias,
  elegibles,
  puedeAgregar,
  cuentas,
  reglasDeComision,
  mesActual,
}: {
  programa: { id: string; nombre: string };
  membresias: MembresiaConCalendly[];
  elegibles: UsuarioElegible[];
  puedeAgregar: boolean;
  cuentas: Record<string, CuentasDelPrograma>;
  reglasDeComision: (ReglaDeComision & { persona: string })[];
  /** El mes de hoy en Bogotá, 'YYYY-MM'. */
  mesActual: string;
}) {
  const router = useRouter();
  const [pendiente, startTransition] = useTransition();
  const [userId, setUserId] = useState<string | null>(null);
  const [aQuitar, setAQuitar] = useState<MembresiaConCalendly | null>(null);
  const listaCuentas = cuentas[programa.id];
  // Quien salió del equipo sigue cobrando lo que recauden sus deals y su fijo, hasta que se le fije otra regla.
  const enElEquipo = new Set(membresias.map((membresia) => membresia.userId));
  const fueraDelEquipo = [...new Map(reglasDeComision.filter((regla) => !enElEquipo.has(regla.userId)).map((regla) => [regla.userId, regla.persona]))];
  const comisionDe = (userId: string, nombre: string) => (
    <ComisionDelCloser
      programa={programa}
      persona={{ userId, nombre }}
      reglas={reglasDeComision.filter((regla) => regla.userId === userId)}
      mesActual={mesActual}
    />
  );

  function agregar() {
    if (!userId) return;
    startTransition(async () => {
      const resultado = await agregarAlProgramaAccion({ userId, programId: programa.id });
      if (!resultado.ok) {
        toast.error("No se pudo agregar", { description: resultado.error });
        return;
      }
      toast.success("Persona agregada al equipo");
      setUserId(null);
      router.refresh();
    });
  }

  function quitar() {
    if (!aQuitar) return;
    startTransition(async () => {
      const resultado = await quitarDelProgramaAccion({ userId: aQuitar.userId, programId: programa.id });
      if (!resultado.ok) {
        toast.error("No se pudo quitar", { description: resultado.error });
        return;
      }
      toast.success("Persona retirada del equipo");
      setAQuitar(null);
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <SetterPorDefecto
        programId={programa.id}
        membresias={membresias}
        accion={marcarSetterPorDefectoAccion}
      />
      {membresias.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nadie tiene membresía activa en este programa.</p>
      ) : (
        <>
          {listaCuentas && !listaCuentas.ok ? (
            <p className="text-xs text-destructive">No se pudieron leer las cuentas de Calendly: {listaCuentas.error}</p>
          ) : null}
          <ul className="divide-y divide-border text-sm">
            {membresias.map((membresia) => (
              <FilaMembresia
                key={membresia.id}
                membresia={membresia}
                cuentas={listaCuentas?.ok ? listaCuentas.cuentas : null}
                accion={asignarCalendlyDeMembresiaAccion}
                accionExtra={gestionarCalendlyExtraAccion}
                extra={
                  <>
                    {comisionDe(membresia.userId, membresia.usuario)}
                    <Button size="sm" variant="ghost" disabled={pendiente} onClick={() => setAQuitar(membresia)}>
                      Quitar
                    </Button>
                  </>
                }
              />
            ))}
          </ul>
        </>
      )}

      {fueraDelEquipo.length > 0 ? (
        <div className="space-y-1 text-sm">
          <p className="text-muted-foreground">Ya no están en el equipo, pero tienen comisión</p>
          <ul>
            {fueraDelEquipo.map(([userId, nombre]) => (
              <li key={userId} className="flex flex-wrap items-center justify-between gap-2">{nombre}{comisionDe(userId, nombre)}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {puedeAgregar && elegibles.length > 0 ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Select
            value={userId}
            items={elegibles.map((usuario) => ({
              value: usuario.id,
              label: usuario.nombre ?? usuario.email,
            }))}
            onValueChange={(valor) => setUserId(valor)}
          >
            <SelectTrigger className="w-full" aria-label="Persona para agregar">
              <SelectValue placeholder="Selecciona una persona" />
            </SelectTrigger>
            <SelectContent>
              {elegibles.map((usuario) => (
                <SelectItem key={usuario.id} value={usuario.id}>
                  {usuario.nombre ?? usuario.email}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button size="sm" disabled={pendiente || !userId} onClick={agregar}>
            Agregar
          </Button>
        </div>
      ) : null}

      <Dialog open={aQuitar != null} onOpenChange={(abierto) => !abierto && setAQuitar(null)}>
        <DialogContent>
          <DialogTitle>Quitar del programa</DialogTitle>
          <DialogDescription>
            {aQuitar ? `${aQuitar.usuario} dejará de pertenecer al equipo de ${programa.nombre}.` : ""}
          </DialogDescription>
          <DialogFooter>
            <Button variant="ghost" disabled={pendiente} onClick={() => setAQuitar(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" disabled={pendiente} onClick={quitar}>
              Quitar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
