"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { ID_DE_SECCION } from "./accion-pedida";
import { DetalleDeLlamada } from "@/components/deals/detalle-de-llamada";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { fechaHoraEnBogota, hoyEnBogota } from "@/lib/format";
import {
  citaActiva,
  esCitaManual,
  etiquetaDelEnlace,
  ETIQUETA_DE_RESULTADO,
  ETIQUETA_DE_CONFIRMACION,
  TONO_DE_RESULTADO,
} from "@/lib/deals/estado-de-llamada";
import { esDeFluxi } from "@/lib/fluxi/cita";
import type { FichaDeLlamada, OpcionesDeFicha } from "@/lib/queries/ficha-deal";
import { agendarLlamadaAccion, completarAgendadaAccion } from "@/app/(app)/p/[programa]/deals/[id]/acciones";
import { Campo, claseInput, DialogoForm, Vacio } from "./campos";
import { CampoGrain } from "./campo-grain";
import { AccionesDeLlamada } from "./acciones-de-llamada";
import { useAccion } from "./uso-accion";
import { horaElegidaCompleta, SelectorDeHora, type HoraElegida } from "@/components/calendly/selector-de-hora";
import type { EtapaDeal } from "@/lib/deals/etapas";
import type { PendienteDeal } from "@/lib/deals/etapas";
import { TIPOS_DE_CITA } from "@/lib/deals/tipo-de-cita";
import { hrefSeguro } from "@/lib/enlaces/guardados";

/**
 * Las llamadas del deal (ticket 074, ADR 0037, ADR 0015; segunda pasada, ticket 176):
 * todas las del deal, con las anuladas tachadas. En la cita activa (y en su detalle) el
 * **Link de Grain** es un campo siempre visible que guarda al pegar o al salir del campo, y
 * hay **un solo botón "Resultado"** (Show, No show, Cancelada, Reagendada), todo en el
 * componente compartido `AccionesDeLlamada`. "Poner fecha de la cita" dejó de ser un botón:
 * es un campo de fecha (`completarAgendadaAccion`) cuando el sistema creó la cita sin fecha.
 *
 * Las fechas se escriben en Bogota: el servidor arma el instante con `-05:00` explicito.
 */

export function FichaLlamadas({
  llamadas,
  dealId,
  etapa,
  pendiente,
  opciones,
  puedeRegistrar,
  puedeCompletar,
}: {
  llamadas: FichaDeLlamada[];
  dealId: string;
  etapa: EtapaDeal;
  pendiente: PendienteDeal | null;
  opciones: OpcionesDeFicha;
  /** Trabaja leads Y es el dueño (o administra) Y el deal esta abierto. Proyeccion: la reja es el servidor. */
  puedeRegistrar: boolean;
  /** Puede completar resultados y Grain de llamadas existentes, en cualquier etapa. */
  puedeCompletar: boolean;
}) {
  const { programa: programaSlug } = useParams<{ programa: string }>();
  const [detalleId, setDetalleId] = useState<string | null>(null);
  const [agendando, setAgendando] = useState(false);
  // La pregunta de la etapa de Agendado abre "Resultado" sobre la cita activa (ADR 0072):
  // "Se movió" y "No asistió o canceló" se eligen ahí. "Agendar" agrega una cita nueva. Se
  // remonta el bloque de acciones con una llave para abrir el diálogo sin un efecto.
  const activaId = citaActiva(llamadas);
  const activa = llamadas.find((llamada) => llamada.id === activaId) ?? null;
  const sinActiva = llamadas.filter((llamada) => llamada.id !== activaId);
  // Tras marcar Show la cita deja de ser activa y cae al colapsable: la última con Show y
  // sin Grain se queda a la vista con su campo, porque es justo cuando se tiene el link (180).
  const pendienteDeGrain =
    puedeCompletar
      ? sinActiva
          .filter((llamada) => llamada.sinGrain && llamada.anuladoEn == null)
          .sort((a, b) => instanteDe(b) - instanteDe(a))[0] ?? null
      : null;
  const anteriores = sinActiva.filter((llamada) => llamada.id !== pendienteDeGrain?.id);

  const filaDe = (c: FichaDeLlamada, esActiva: boolean) => {
    const anulada = c.anuladoEn != null;
    const sinCompletar = c.resultado === "agendada" && !c.closerNombre && !esDeFluxi(c.origen);
    const puedeRegistrarEnEsta = puedeRegistrar && !anulada;
    const puedeCompletarEnEsta = puedeCompletar && !anulada;
    return (
      <li key={c.id} className={anulada ? "space-y-1 px-4 py-3 text-sm opacity-60" : "space-y-1 px-4 py-3 text-sm"}>
        <button type="button" className="-mx-2 flex w-[calc(100%+1rem)] cursor-pointer flex-wrap items-center gap-2 rounded-lg px-2 py-2 text-left outline-none transition-colors duration-150 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring" onClick={() => setDetalleId(c.id)}>
          {esActiva
            ? <Badge variant="default">{c.confirmacion ? `Cita activa · ${ETIQUETA_DE_CONFIRMACION[c.confirmacion]}` : "Cita activa"}</Badge>
            : <Badge variant={TONO_DE_RESULTADO[c.resultado]}>{ETIQUETA_DE_RESULTADO[c.resultado]}</Badge>}
          {!esActiva && c.confirmacion ? <Badge variant="neutro">{ETIQUETA_DE_CONFIRMACION[c.confirmacion]}</Badge> : null}
          {esCitaManual(c.origen) ? (
            <Badge variant="alerta" title="El lead no recibe invitación: avísale tú.">Cita manual</Badge>
          ) : null}
          {c.tipo ? <Badge variant={c.tipo === "sin_definir" ? "alerta" : "neutro"}>{TIPOS_DE_CITA[c.tipo].nombre}</Badge> : null}
          {c.sinGrain ? <Badge variant="peligro">Sin Grain</Badge> : null}
          <span className={anulada ? "cifra line-through" : "cifra"}>
            {c.fechaAgenda ? `Cita ${fechaHoraEnBogota(c.fechaAgenda)}` : "Sin fecha de cita"}
          </span>
          {c.fechaLlamada ? <span className="cifra text-xs text-muted-foreground">Ocurrió {fechaHoraEnBogota(c.fechaLlamada)}</span> : null}
          <span className="ml-auto text-xs text-muted-foreground">{c.closerNombre ?? "Sin closer"}</span>
        </button>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {c.linkCalendly ? <a className="text-marca-texto underline-offset-2 hover:underline" href={hrefSeguro(c.linkCalendly)} target="_blank" rel="noreferrer">{etiquetaDelEnlace(c.linkCalendly)}</a> : null}
          {c.linkGrain ? <a className="text-marca-texto underline-offset-2 hover:underline" href={hrefSeguro(c.linkGrain)} target="_blank" rel="noreferrer">Grain</a> : null}
        </div>
        {c.notas ? <p className="whitespace-pre-wrap text-muted-foreground">{c.notas}</p> : null}
        {anulada ? <p className="text-xs text-muted-foreground"><Badge variant="neutro">Anulada</Badge> {c.anuladoPorNombre ?? ""} · {c.motivoAnulacion}</p> : null}
        {puedeCompletarEnEsta && esActiva ? (
          <div className="space-y-2 pt-1">
            {sinCompletar && puedeRegistrarEnEsta ? <CompletarFecha llamada={c} /> : null}
            <AccionesDeLlamada
              callId={c.id}
              dealId={dealId}
              etapa={etapa}
              origen={c.origen}
              linkGrain={c.linkGrain}
              resultado={c.resultado}
              confirmacion={c.confirmacion}
              motivosReagenda={opciones.motivos}
              puedeMarcarAtendida={c.puedeMarcarAtendida}
              mensajeNoPuedeMarcarAtendida={c.mensajeNoPuedeMarcarAtendida}
              puedeReagendar={puedeRegistrar}
            />
          </div>
        ) : null}
        {puedeCompletarEnEsta && !esActiva && c.resultado === "show" && !c.linkGrain ? (
          <div className="pt-1">
            <CampoGrain
              callId={c.id}
              valor={c.linkGrain}
              yaEsShow
              deshabilitado={!c.puedeMarcarAtendida}
              mensajeDeshabilitado={c.mensajeNoPuedeMarcarAtendida}
            />
          </div>
        ) : null}
      </li>
    );
  };

  return (
    <Card id={ID_DE_SECCION.llamadas} className="scroll-mt-24">
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <CardTitle>Llamadas</CardTitle>
          {!activa && puedeRegistrar && (["potencial", "registrado", "en_gestion", "contactado", "calificado"].includes(etapa) || pendiente === "reagenda" || pendiente === "seguimiento") ? (
            <Button size="xs" variant="secondary" onClick={() => setAgendando(true)}>Agendar</Button>
          ) : null}
        </div>
      </CardHeader>

      {llamadas.length === 0 ? (
        <Vacio>Este deal aún no tiene llamadas.</Vacio>
      ) : (
        <>
          {activa ? <ul className="divide-y">{filaDe(activa, true)}</ul> : null}
          {pendienteDeGrain ? <ul className="divide-y border-t">{filaDe(pendienteDeGrain, false)}</ul> : null}
          {!activa && sinActiva.length > 0 ? (
            <p className="px-4 pt-3 text-sm text-muted-foreground">Sin cita activa.</p>
          ) : null}
          {anteriores.length > 0 ? (
            <details className="border-t">
              <summary className="cursor-pointer px-4 py-3 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
                Llamadas anteriores ({anteriores.length})
              </summary>
              <ul className="divide-y opacity-60">
                {anteriores.map((c) => filaDe(c, false))}
              </ul>
            </details>
          ) : null}
        </>
      )}

      {detalleId ? (
        <DetalleDeLlamada
          programaSlug={programaSlug}
          callId={detalleId}
          esActiva={detalleId === activaId}
          conIrAlDeal={false}
          puedeRegistrar={puedeCompletar}
          puedeReagendar={puedeRegistrar}
          motivosReagenda={opciones.motivos}
          onCerrar={() => setDetalleId(null)}
        />
      ) : null}
      {agendando ? <DialogoAgendar dealId={dealId} onCerrar={() => setAgendando(false)} /> : null}
    </Card>
  );
}

function DialogoAgendar({ dealId, onCerrar }: { dealId: string; onCerrar: () => void }) {
  const { pendiente, correr } = useAccion();
  const [fecha, setFecha] = useState<HoraElegida | null>(null);
  return (
    <DialogoForm
      titulo="Agendar cita"
      descripcion="Elige una hora de Calendly o pon una hora manual con su link de reunión."
      pendiente={pendiente}
      deshabilitarConfirmar={!horaElegidaCompleta(fecha)}
      onCerrar={onCerrar}
      confirmar={{
        texto: "Agendar",
        enCurso: "Agendando…",
        onClick: () => {
          if (!horaElegidaCompleta(fecha)) return;
          correr(() => agendarLlamadaAccion({ dealId, horaElegida: fecha }), { exito: fecha.tipo === "manual" ? "Cita agendada fuera de Calendly." : "Cita agendada en Calendly.", alExito: onCerrar });
        },
      }}
    >
      <SelectorDeHora dealId={dealId} valor={fecha} onChange={setFecha} />
    </DialogoForm>
  );
}

function instanteDe(c: FichaDeLlamada): number {
  return new Date(c.fechaLlamada ?? c.fechaAgenda ?? 0).getTime();
}

/** El campo de fecha de la cita que el sistema creó sin ella (`completarAgendadaAccion`). */
function CompletarFecha({ llamada }: { llamada: FichaDeLlamada }) {
  const { pendiente, correr } = useAccion();
  const [dia, setDia] = useState(hoyEnBogota());
  const [hora, setHora] = useState("");
  const [link, setLink] = useState(llamada.linkCalendly ?? "");
  return (
    <div className="space-y-2 rounded-lg bg-muted/50 p-3">
      <p className="text-xs text-muted-foreground">La cita llegó sin fecha; al ponerla, queda a tu nombre.</p>
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Día de la cita" ayuda="Hora de Bogotá.">
          <input type="date" className={claseInput} value={dia} onChange={(e) => setDia(e.target.value)} />
        </Campo>
        <Campo etiqueta="Hora">
          <input type="time" className={claseInput} value={hora} onChange={(e) => setHora(e.target.value)} />
        </Campo>
      </div>
      <Campo etiqueta="Link de la reunión (opcional)" ayuda="Calendly, Meet, Zoom o el que acordaron">
        <input type="url" className={claseInput} value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://calendly.com/…" />
      </Campo>
      <Button
        size="xs"
        variant="secondary"
        disabled={pendiente || !dia || !hora}
        onClick={() =>
          correr(() => completarAgendadaAccion({ callId: llamada.id, dia, hora, linkCalendly: link }), {
            exito: "Llamada completada.",
          })
        }
      >
        {pendiente ? "Guardando…" : "Poner fecha de la cita"}
      </Button>
    </div>
  );
}
