"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { guardarIntegracionAccion } from "@/app/(app)/p/[programa]/programa/acciones-integraciones";
import type { IntegracionVisible } from "@/components/integraciones/integraciones-del-programa";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { LARGO_MAXIMO_SECRETO } from "@/lib/integraciones/limites";

/** `children` es el estado en vivo del número. */
export function NumeroDeWhatsapp({ programId, integracion, children }: {
  programId: string;
  integracion: IntegracionVisible;
  children: ReactNode;
}) {
  const router = useRouter();
  const { configurada, config } = integracion;
  const numeroActual = typeof config.phoneNumberId === "string" ? config.phoneNumberId : "";
  const [abierto, setAbierto] = useState(false);
  const [phoneNumberId, setPhoneNumberId] = useState(numeroActual);
  const [llave, setLlave] = useState("");
  const [pendiente, startTransition] = useTransition();

  function cambiarDialogo(siguiente: boolean) {
    setPhoneNumberId(numeroActual);
    setLlave("");
    setAbierto(siguiente);
  }

  function conectar() {
    startTransition(async () => {
      const resultado = await guardarIntegracionAccion(programId, "kapso", llave, phoneNumberId);
      if (!resultado.ok) {
        toast.error("No se pudo conectar el número", { description: resultado.error });
        return;
      }
      setAbierto(false);
      setLlave("");
      toast.success("Número conectado");
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div className="space-y-1">
          <CardTitle className="text-base">Número</CardTitle>
          <p className="text-sm text-muted-foreground">
            El WhatsApp oficial desde el que este programa les escribe a sus leads. Se conecta por Kapso.
          </p>
        </div>
        {!configurada ? <Badge variant="neutro">Sin conectar</Badge> : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {children}
        <Button type="button" size="sm" variant={configurada ? "outline" : "default"} onClick={() => cambiarDialogo(true)}>
          {configurada ? "Cambiar conexión" : "Conectar número"}
        </Button>
      </CardContent>

      <Dialog open={abierto} onOpenChange={cambiarDialogo}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{configurada ? "Cambiar conexión" : "Conectar número"}</DialogTitle>
            <DialogDescription>Antes de guardar se comprueba que el número exista en ese Kapso.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); conectar(); }}>
            <label className="block space-y-1">
              <span className="text-sm font-medium">ID del número</span>
              <Input
                inputMode="numeric" pattern="[0-9]+" required maxLength={40} autoComplete="off" value={phoneNumberId}
                onChange={(e) => setPhoneNumberId(e.target.value.replace(/\D/g, ""))}
              />
              <span className="block text-xs text-muted-foreground">
                Es el identificador que Meta le da al número («Phone number ID»), no el teléfono.
              </span>
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium">Llave de la API</span>
              <Input
                type="password" required maxLength={LARGO_MAXIMO_SECRETO} autoComplete="new-password" value={llave}
                onChange={(e) => setLlave(e.target.value)}
              />
              <span className="block text-xs text-muted-foreground">
                Kapso › Integration › API keys. Queda guardada en el servidor y no se vuelve a mostrar.
              </span>
            </label>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => cambiarDialogo(false)}>Cancelar</Button>
              <Button type="submit" disabled={pendiente || !phoneNumberId || !llave.trim()}>
                {pendiente ? "Comprobando…" : "Conectar"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
