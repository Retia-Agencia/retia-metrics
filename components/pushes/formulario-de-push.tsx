"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { guardarPushAccion } from "@/app/(app)/p/[programa]/programa/acciones-pushes";
import { borradorDe, envioDe, mensajeDe, type Borrador } from "@/components/pushes/borrador";
import { PasoEnvio } from "@/components/pushes/paso-envio";
import { PasoMensaje } from "@/components/pushes/paso-mensaje";
import { useAccion } from "@/components/pushes/usar-accion";
import { VistaPrevia } from "@/components/pushes/vista-previa";
import { ErrorDeAccion } from "@/components/media/dialogo-de-media";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { aQuienSale, cuandoSale } from "@/lib/pushes/vocabulario";
import type { PushVisible } from "@/lib/queries/pushes-del-programa";

export type FormularioAbierto = { modo: "nuevo" | "editar" | "duplicar"; push: PushVisible | null };

const TITULO = { nuevo: "Nuevo push", editar: "Editar push", duplicar: "Duplicar push" };
const PASOS = ["Cuándo y a quién", "Mensaje", "Vista previa"];
const CAMPOS_DEL_MENSAJE = ["cuerpo", "archivoId", "botones"];

/** Fuera del componente: así corre al cambiar de paso y no en cada tecla. */
const enfocar = (elemento: HTMLElement | null) => elemento?.focus();

function inicial({ modo, push }: FormularioAbierto): Borrador {
  const borrador = borradorDe(push);
  return modo === "duplicar" ? { ...borrador, nombre: `${borrador.nombre.slice(0, 72)} (copia)` } : borrador;
}

export function FormularioDePush({ abierto, programId, slug, onCerrar }: {
  abierto: FormularioAbierto; programId: string; slug: string; onCerrar: () => void;
}) {
  const { modo, push } = abierto;
  const [borrador, setBorrador] = useState(() => inicial(abierto));
  // Uno nuevo estrena id al abrir: repetir el guardado cae en el mismo push.
  const [id] = useState(() => modo === "editar" ? push!.id : crypto.randomUUID());
  const [paso, setPaso] = useState(0);
  const [subiendo, setSubiendo] = useState(false);
  const { pendiente, error, setError, correr } = useAccion();
  const ocupado = pendiente || subiendo;

  const mensaje = mensajeDe(borrador);
  const vacio = !mensaje.cuerpo && !mensaje.archivo && mensaje.botones.length === 0;
  const sinMensaje = vacio && (modo !== "editar" || !push?.mensaje);
  const original = push?.mensaje ? mensajeDe(borradorDe(push)) : null;
  const vaARevision = !sinMensaje
    && (modo !== "editar" || push?.mensajeDeOtraCuenta || JSON.stringify(mensaje) !== JSON.stringify(original));

  function irA(otro: number) {
    setError(null);
    setPaso(otro);
  }

  function guardar() {
    const { archivo, ...resto } = mensaje;
    correr(
      () => guardarPushAccion({
        id, nuevo: modo !== "editar",
        push: { programId, nombre: borrador.nombre, ...envioDe(borrador) },
        mensaje: sinMensaje ? null : { ...resto, archivoId: archivo?.id ?? null },
      }),
      (resultado) => {
        if (resultado.aviso) toast.warning(`Quedó guardado, pero el mensaje no llegó a Meta. ${resultado.aviso}`, { duration: 10000 });
        else toast.success(resultado.enviado ? "Guardado. El mensaje está en revisión." : "Guardado");
        onCerrar();
      },
      ({ campo }) => {
        if (campo) setPaso(CAMPOS_DEL_MENSAJE.includes(campo) ? 1 : 0);
      },
    );
  }

  function continuar(evento: FormEvent) {
    evento.preventDefault();
    if (ocupado) return;
    if (paso === 1 && modo === "duplicar" && original && mensaje.cuerpo === original.cuerpo) {
      setError("Cambia el texto: Meta no acepta dos mensajes iguales.");
      return;
    }
    if (paso === 1 && borrador.tipoDeBotones === "respuestas" && mensaje.botones.length === 0) {
      setError("Marca Confirmar, Reagendar o los dos. Si no quieres botones, elige «Sin botones».");
      return;
    }
    if (paso === 2) guardar();
    else irA(paso + 1);
  }

  return (
    <Dialog open onOpenChange={(sigue) => !sigue && !ocupado && onCerrar()} disablePointerDismissal>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-2xl overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>{TITULO[modo]}</DialogTitle>
          <DialogDescription key={paso} ref={enfocar} tabIndex={-1} className="outline-none">
            Paso {paso + 1} de {PASOS.length}: {PASOS[paso]}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={continuar} className="min-w-0 space-y-4">
          {paso === 0 ? <PasoEnvio borrador={borrador} cambiar={(cambios) => setBorrador((antes) => ({ ...antes, ...cambios }))} /> : null}
          {paso === 1 ? (
            <>
              {modo === "duplicar" && original ? <p className="text-sm">Cambia el texto antes de seguir: Meta no acepta dos mensajes iguales.</p> : null}
              {!original ? <p className="text-sm text-muted-foreground">Puedes dejarlo vacío y escribirlo después. Sin mensaje, el push no se puede prender.</p> : null}
              <PasoMensaje
                borrador={borrador} cambiar={(cambios) => setBorrador((antes) => ({ ...antes, ...cambios }))}
                programId={programId} slug={slug} subiendo={subiendo} alSubir={setSubiendo}
              />
            </>
          ) : null}
          {paso === 2 ? (
            <>
              <p className="text-sm">
                <span className="font-medium">{cuandoSale(envioDe(borrador))}.</span> {aQuienSale(envioDe(borrador))}.
              </p>
              {sinMensaje ? <p className="text-sm">Todavía no tiene mensaje.</p> : <VistaPrevia slug={slug} mensaje={mensaje} />}
              <p className="text-sm text-muted-foreground">
                {vaARevision
                  ? `Al guardar, el mensaje va a revisión de Meta.${modo === "editar" && push?.estado.enUso ? " Mientras tanto sigue el que está en uso." : ""}`
                  : sinMensaje ? "Para prenderlo, primero escribe el mensaje." : "El mensaje no cambió, así que no vuelve a revisión."}
              </p>
            </>
          ) : null}
          <ErrorDeAccion error={error} />
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={ocupado} onClick={() => paso === 0 ? onCerrar() : irA(paso - 1)}>
              {paso === 0 ? "Cancelar" : "Atrás"}
            </Button>
            <Button type="submit" disabled={ocupado}>
              {pendiente ? "Guardando…" : subiendo ? "Subiendo archivo…" : paso < 2 ? "Siguiente" : vaARevision ? "Guardar y enviar a revisión" : "Guardar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
