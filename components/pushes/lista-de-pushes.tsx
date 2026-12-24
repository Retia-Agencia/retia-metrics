"use client";

import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { borrarPushAccion, prenderPushAccion } from "@/app/(app)/p/[programa]/programa/acciones-pushes";
import { DialogoForm, Vacio } from "@/components/deals/ficha/campos";
import { ErrorDeAccion } from "@/components/media/dialogo-de-media";
import { ActualizarEstados, ReintentarEnvio } from "@/components/pushes/acciones-de-estado";
import { FormularioDePush, type FormularioAbierto } from "@/components/pushes/formulario-de-push";
import { useAccion } from "@/components/pushes/usar-accion";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { aQuienSale, cuandoSale } from "@/lib/pushes/vocabulario";
import type { PushVisible } from "@/lib/queries/pushes-del-programa";

function BorrarPush({ push, onCerrar }: { push: PushVisible; onCerrar: () => void }) {
  const { pendiente, error, setError, correr } = useAccion();
  return (
    <DialogoForm
      titulo={`Borrar «${push.nombre}»`} descripcion="No se puede deshacer." peligro pendiente={pendiente} onCerrar={onCerrar}
      confirmar={{
        texto: "Borrar", enCurso: "Borrando…",
        onClick: () => correr(() => borrarPushAccion(push.id), (resultado) => {
          if (!resultado.borrado) {
            setError("Ya tiene mensajes y no se puede borrar. Apágalo.");
            return;
          }
          toast.success("Push borrado");
          onCerrar();
        }),
      }}
    >
      <ErrorDeAccion error={error} />
    </DialogoForm>
  );
}

function Interruptor({ push: { id, nombre, activo } }: { push: PushVisible }) {
  const { pendiente, error, correr } = useAccion();
  return (
    <>
      <label className="inline-flex items-center gap-2 text-sm">
        <Switch
          checked={activo} disabled={pendiente} aria-label={`Prender «${nombre}»`}
          onCheckedChange={(prendido) => correr(() => prenderPushAccion(id, prendido))}
        />
        {activo ? "Prendido" : "Apagado"}
      </label>
      <ErrorDeAccion error={error} />
    </>
  );
}

function Fila({ push, estado, abrir }: { push: PushVisible; estado: ReactNode; abrir: (formulario: FormularioAbierto) => void }) {
  const [borrando, setBorrando] = useState(false);
  return (
    <li className="grid gap-3 py-4 first:pt-0 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_15rem] md:gap-6">
      <div className="min-w-0 space-y-0.5 text-sm">
        <p className="font-medium break-words">{push.nombre}</p>
        <p>{cuandoSale(push.envio)}</p>
        <p className="text-muted-foreground">{aQuienSale(push.envio)}</p>
      </div>
      <div className="min-w-0 space-y-2">
        {estado}
        {push.estado.porEnviarId ? <ReintentarEnvio key={push.estado.porEnviarId} versionId={push.estado.porEnviarId} /> : null}
      </div>
      <div className="space-y-2 md:text-right">
        {/* La llave quita el error de prender cuando el mensaje cambia de estado: ya no dice la verdad. */}
        <Interruptor key={JSON.stringify(push.estado)} push={push} />
        <div className="flex flex-wrap gap-1 md:justify-end">
          <Button type="button" size="sm" variant="outline" aria-label={`Editar «${push.nombre}»`} onClick={() => abrir({ modo: "editar", push })}>Editar</Button>
          <Button type="button" size="sm" variant="ghost" aria-label={`Duplicar «${push.nombre}»`} onClick={() => abrir({ modo: "duplicar", push })}>Duplicar</Button>
          {push.mensaje ? null : (
            <Button type="button" size="sm" variant="ghost" aria-label={`Borrar «${push.nombre}»`} onClick={() => setBorrando(true)}>Borrar</Button>
          )}
        </div>
        {borrando ? <BorrarPush push={push} onCerrar={() => setBorrando(false)} /> : null}
      </div>
    </li>
  );
}

/** `estados` y `falla` llegan aparte porque esperan a Meta: así la lista se ve de una vez y un formulario abierto no se pierde. */
export function ListaDePushes({ programId, slug, pushes, estados, falla }: {
  programId: string; slug: string; pushes: PushVisible[]; estados: Record<string, ReactNode>; falla: ReactNode;
}) {
  const [formulario, setFormulario] = useState<FormularioAbierto | null>(null);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-prose text-sm text-muted-foreground">
          Prender un push lo deja listo, pero todavía no se envía nada: el envío llega en la próxima entrega.
        </p>
        <div className="flex flex-wrap items-start gap-2">
          {pushes.some(({ mensaje }) => mensaje) ? <ActualizarEstados programId={programId} /> : null}
          <Button type="button" size="sm" onClick={() => setFormulario({ modo: "nuevo", push: null })}>Nuevo push</Button>
        </div>
      </div>
      {falla}
      {pushes.length === 0 ? (
        <Vacio>Todavía no hay pushes. Crea el primero: por ejemplo, un recordatorio un día antes de la cita.</Vacio>
      ) : (
        <ul className="divide-y">
          {pushes.map((push) => <Fila key={push.id} push={push} estado={estados[push.id]} abrir={setFormulario} />)}
        </ul>
      )}
      {formulario ? <FormularioDePush abierto={formulario} programId={programId} slug={slug} onCerrar={() => setFormulario(null)} /> : null}
    </div>
  );
}
