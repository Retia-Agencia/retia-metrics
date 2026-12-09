"use client";

import { useState } from "react";
import { toast } from "sonner";
import { anotarAccion } from "@/app/(app)/p/[programa]/deals/[id]/acciones";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { pendientesParaAnotar, type EtapaDeal, type PendienteDeal } from "@/lib/deals/etapas";
import { hoyEnBogota } from "@/lib/format";
import type { OpcionesDeFicha } from "@/lib/queries/ficha-deal";
import { Campo, DialogoForm, claseInput, claseTextarea } from "./ficha/campos";
import { avisarCambioDeNotificaciones } from "@/lib/mi-espacio/aviso-notificaciones";

type Eleccion = "ninguno" | PendienteDeal;

export function DialogoAnotar({
  dealId,
  etapa,
  nombreLead,
  opciones,
  tieneCitaViva,
  onGuardado,
}: {
  dealId: string;
  etapa: EtapaDeal;
  nombreLead: string;
  opciones: OpcionesDeFicha;
  tieneCitaViva: boolean;
  onGuardado: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [comentario, setComentario] = useState("");
  const [eleccion, setEleccion] = useState<Eleccion>("ninguno");
  const [proximoContacto, setProximoContacto] = useState("");
  const [motivoId, setMotivoId] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const ofrecidos = pendientesParaAnotar(etapa);
  const motivosReagenda = opciones.motivos.filter((m) => m.tipo === "reagenda");
  const motivoElegido = motivosReagenda.find((m) => m.id === motivoId);

  const invalido = ((eleccion === "ninguno" || eleccion === "seguimiento") && comentario.trim() === "")
    || (eleccion === "seguimiento" && !proximoContacto)
    || (eleccion === "reagenda" && (
      !motivoId
      || (motivoElegido?.pideTexto === true && comentario.trim() === "")
    ));

  async function guardar() {
    setGuardando(true);
    const resultado = await anotarAccion({
      dealId,
      comentario,
      ...(eleccion === "seguimiento" ? { proximoContacto } : {}),
      ...(eleccion === "reagenda" && motivoId
        ? { reagenda: { motivoId } }
        : {}),
    });
    setGuardando(false);
    if (!resultado.ok) {
      toast.error(resultado.error, { duration: 6000 });
      return;
    }
    toast.success(resultado.resumen[0], {
      description: resultado.resumen.slice(1).join(" ") || undefined,
      duration: Infinity,
      closeButton: true,
    });
    setAbierto(false);
    avisarCambioDeNotificaciones();
    onGuardado();
  }

  return (
    <>
      <Button type="button" className="w-full" variant="secondary" onClick={() => setAbierto(true)}>
        Anotar
      </Button>
      {abierto ? (
        <DialogoForm
          titulo="Anotar"
          descripcion={nombreLead}
          pendiente={guardando}
          deshabilitarConfirmar={invalido}
          onCerrar={() => setAbierto(false)}
          confirmar={{ texto: "Guardar anotación", enCurso: "Guardando…", onClick: guardar }}
        >
          <Campo etiqueta={motivoElegido?.pideTexto ? "Comentario (obligatorio)" : "Comentario"}>
            <textarea
              className={claseTextarea}
              value={comentario}
              maxLength={4000}
              required={motivoElegido?.pideTexto === true}
              onChange={(e) => setComentario(e.currentTarget.value)}
            />
          </Campo>

          {/* Sin pendientes que ofrecer en esta etapa, «Ninguno» sería la única opción: no se muestra (ADR 0153). */}
          {ofrecidos.length > 0 ? <fieldset className="space-y-2">
            <legend className="text-xs font-medium text-muted-foreground">Próximo paso</legend>
            <Opcion valor="ninguno" eleccion={eleccion} onElegir={setEleccion}>Ninguno</Opcion>
            {ofrecidos.includes("seguimiento") ? (
              <Opcion valor="seguimiento" eleccion={eleccion} onElegir={setEleccion}>Próximo contacto</Opcion>
            ) : null}
            {ofrecidos.includes("reagenda") && !tieneCitaViva ? (
              <Opcion valor="reagenda" eleccion={eleccion} onElegir={setEleccion}>La llamada no se hizo / se reagenda</Opcion>
            ) : null}
            {ofrecidos.includes("reagenda") && tieneCitaViva ? (
              <p className="text-sm text-muted-foreground">Esta cita se resuelve desde Resultado, en la llamada.</p>
            ) : null}
          </fieldset> : null}

          {eleccion === "seguimiento" ? (
            <Campo etiqueta="Fecha del próximo contacto" ayuda="El comentario es la razón del seguimiento.">
              <input type="date" className={claseInput} min={hoyEnBogota()} value={proximoContacto} onChange={(e) => setProximoContacto(e.currentTarget.value)} />
            </Campo>
          ) : null}

          {eleccion === "reagenda" ? (
            <>
              <Campo etiqueta="Motivo">
                <Select value={motivoId} items={motivosReagenda.map((m) => ({ value: m.id, label: m.nombre }))} onValueChange={setMotivoId}>
                  <SelectTrigger className="w-full"><SelectValue placeholder="Elige un motivo" /></SelectTrigger>
                  <SelectContent>
                    {motivosReagenda.map((m) => <SelectItem key={m.id} value={m.id}>{m.nombre}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Campo>
            </>
          ) : null}
        </DialogoForm>
      ) : null}
    </>
  );
}

function Opcion({
  valor,
  eleccion,
  onElegir,
  children,
}: {
  valor: Eleccion;
  eleccion: Eleccion;
  onElegir: (valor: Eleccion) => void;
  children: string;
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="radio" name="pendiente-anotacion" checked={eleccion === valor} onChange={() => onElegir(valor)} />
      <span>{children}</span>
    </label>
  );
}
