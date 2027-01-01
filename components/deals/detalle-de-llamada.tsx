"use client";

import { Enlace } from "@/components/enlace";
import { useEffect, useState } from "react";
import { detalleDeLlamadaAccion } from "@/app/(app)/p/[programa]/calls/acciones";
import { Badge } from "@/components/ui/badge";
import { estaAgendada } from "@/lib/deals/resultados-de-llamada";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  agendaDeOrigen,
  cambioLegible,
  esCitaManual,
  etiquetaDelEnlace,
  etiquetaDeOrigen,
  ETIQUETA_DE_RESULTADO,
  ETIQUETA_DE_CONFIRMACION,
  TONO_DE_RESULTADO,
} from "@/lib/deals/estado-de-llamada";
import { fechaHoraEnBogota } from "@/lib/format";
import { enlaceConVuelta } from "@/lib/navegacion/volver";
import type { ExplicacionDeSuelta } from "@/lib/calendly/suelta";
import type { DetalleDeLlamada as Detalle } from "@/lib/queries/detalle-llamada";
import type { OpcionesDeFicha } from "@/lib/queries/ficha-deal";
import { AccionesDeLlamada } from "@/components/deals/ficha/acciones-de-llamada";
import { hrefSeguro } from "@/lib/enlaces/guardados";

export function DetalleDeLlamada({
  programaSlug,
  callId,
  onCerrar,
  esActiva = false,
  conIrAlDeal = false,
  puedeRegistrar = false,
  puedeReagendar = true,
  motivosReagenda = [],
  origen,
  explicacionDeSuelta,
}: {
  programaSlug: string;
  callId: string;
  onCerrar: () => void;
  esActiva?: boolean;
  conIrAlDeal?: boolean;
  /** Si se puede registrar sobre esta llamada: muestra el Grain y el botón "Resultado" (ticket 176). */
  puedeRegistrar?: boolean;
  /** Reagendar crea otra llamada y por eso solo se ofrece sobre deals abiertos. */
  puedeReagendar?: boolean;
  motivosReagenda?: OpcionesDeFicha["motivos"];
  /** El origen de la pantalla, para que "Ir al deal" vuelva aqui (ticket 174). */
  origen?: string;
  /** Si viene de la lista de sueltas: por qué no tiene deal y qué hacer (se muestra arriba). */
  explicacionDeSuelta?: ExplicacionDeSuelta;
}) {
  const [detalle, setDetalle] = useState<Detalle | null>(null);
  const [abreDeal, setAbreDeal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Un contador que sube con cada resultado exitoso (ticket 229, A-141): entra en las
  // dependencias del efecto para que éste vuelva a pedir el detalle. `router.refresh()` no
  // vuelve a correr el efecto, así que sin esto el diálogo seguía mostrando "Agendada" tras
  // marcar Show hasta cerrarlo y reabrirlo. No hay setState síncrono dentro del efecto.
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    let vigente = true;
    void detalleDeLlamadaAccion({ programaSlug, callId }).then((resultado) => {
      if (!vigente) return;
      if (resultado.ok) {
        setDetalle(resultado.detalle);
        setAbreDeal(resultado.abreDeal);
      } else setError(resultado.error);
    });
    return () => { vigente = false; };
  }, [callId, programaSlug, recarga]);

  // Solo una cita abierta (no anulada) acepta un resultado o un Grain nuevo.
  const puedeActuar = puedeRegistrar && detalle != null && detalle.anuladoEn == null && detalle.dealId != null;

  return (
    <Dialog open onOpenChange={(abierto) => { if (!abierto) onCerrar(); }}>
      <DialogContent className="max-h-[85vh] min-w-0 overflow-x-hidden overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Detalle de la llamada</DialogTitle>
          <DialogDescription>La cita, sus responsables y los cambios registrados.</DialogDescription>
        </DialogHeader>

        {!detalle && !error ? <p className="text-sm text-muted-foreground">Cargando detalle…</p> : null}
        {error ? <p className="text-sm text-tono-peligro">{error}</p> : null}
        {detalle ? (
          <Contenido
            detalle={detalle}
            esActiva={esActiva}
            explicacionDeSuelta={explicacionDeSuelta}
          />
        ) : null}

        {puedeActuar ? (
          <div className="border-t pt-4">
            <AccionesDeLlamada
              callId={callId}
              dealId={detalle!.dealId}
              etapa={detalle!.etapaDelDeal}
              origen={detalle!.origen}
              linkGrain={detalle!.linkGrain}
              resultado={detalle!.resultado}
              confirmacion={detalle!.confirmacion}
              motivosReagenda={motivosReagenda}
              puedeMarcarAtendida={detalle!.puedeMarcarAtendida}
              mensajeNoPuedeMarcarAtendida={detalle!.mensajeNoPuedeMarcarAtendida}
              puedeReagendar={puedeReagendar}
              onCambio={() => setRecarga((n) => n + 1)}
            />
          </div>
        ) : null}

        <DialogFooter>
          {detalle?.dealId && abreDeal && conIrAlDeal ? (
            <Button nativeButton={false} render={<Enlace precarga="nunca" href={enlaceConVuelta(`/p/${programaSlug}/deals/${detalle.dealId}`, origen ?? "")} />}>
              Ir al deal
            </Button>
          ) : null}
          <Button variant="outline" onClick={onCerrar}>Cerrar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Contenido({ detalle, esActiva, explicacionDeSuelta }: {
  detalle: Detalle;
  esActiva: boolean;
  explicacionDeSuelta?: ExplicacionDeSuelta;
}) {
  const correoLead = detalle.lead?.email ?? detalle.emailLead;
  const historialLegible = detalle.historial.flatMap((cambio) => {
    const legible = cambioLegible(cambio, detalle.nombresDelHistorial);
    return legible ? [{ ...cambio, legible }] : [];
  });
  const cambioConfirmacion = detalle.historial.findLast((cambio) =>
    (cambio.campo === "confirmacion") && cambio.valorNuevo === detalle.confirmacion
  );
  const detalleConfirmacion = detalle.confirmacion && detalle.confirmacion !== "no_confirmada" && cambioConfirmacion
    ? `${ETIQUETA_DE_CONFIRMACION[detalle.confirmacion]} · ${fechaHoraEnBogota(cambioConfirmacion.detectadoEn)} · ${cambioConfirmacion.userNombre ?? cambioConfirmacion.userEmail ?? "Sistema"}`
    : null;
  return (
    <div className="min-w-0 space-y-4 text-sm">
      {!detalle.dealId && explicacionDeSuelta ? (
        <div className="space-y-1.5 rounded-lg bg-muted p-3">
          <p className="font-medium">
            {explicacionDeSuelta.veredicto === "real"
              ? "Es una cita real y no tiene deal"
              : explicacionDeSuelta.veredicto === "prueba"
                ? "Parece una cita de prueba"
                : "La cita se canceló"}
          </p>
          <p><span className="font-medium">Por qué:</span> {explicacionDeSuelta.causa}</p>
          <p><span className="font-medium">Qué hacer:</span> {explicacionDeSuelta.queHacer}</p>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Badge variant={TONO_DE_RESULTADO[detalle.resultado]}>
          {ETIQUETA_DE_RESULTADO[detalle.resultado]}{estaAgendada(detalle.resultado) && detalle.confirmacion !== "no_confirmada" && detalle.confirmacion ? ` · ${ETIQUETA_DE_CONFIRMACION[detalle.confirmacion]}` : ""}
        </Badge>
        {!estaAgendada(detalle.resultado) && detalle.confirmacion !== "no_confirmada" && detalle.confirmacion ? <Badge variant="neutro">{ETIQUETA_DE_CONFIRMACION[detalle.confirmacion]}</Badge> : null}
        {esActiva ? <Badge variant="default">Cita activa</Badge> : null}
        {esCitaManual(detalle.origen) ? (
          <Badge variant="alerta" title="El lead no recibe invitación: avísale tú.">Cita manual</Badge>
        ) : null}
        {detalle.anuladoEn ? <Badge variant="peligro">Anulada</Badge> : null}
      </div>
      {detalleConfirmacion ? <p className="cifra text-xs text-muted-foreground">{detalleConfirmacion}</p> : null}

      <dl className="grid min-w-0 gap-3">
        <Dato etiqueta="Lead">
          {detalle.lead?.nombre ?? correoLead ?? detalle.invitado?.nombre ?? "Sin lead"}
          {correoLead ? <span className="block break-all text-xs text-muted-foreground">{correoLead}</span> : null}
          {detalle.invitado?.telefono ? <span className="cifra block text-xs text-muted-foreground">{detalle.invitado.telefono}</span> : null}
        </Dato>
        <Dato etiqueta="Cita"><Fecha valor={detalle.fechaAgenda} vacio="Sin fecha de cita" /></Dato>
        <Dato etiqueta="Ocurrió"><Fecha valor={detalle.fechaLlamada} vacio="Todavía no registrada" /></Dato>
        {detalle.fechaSeguimiento ? <Dato etiqueta="Seguimiento"><Fecha valor={detalle.fechaSeguimiento} /></Dato> : null}
        <Dato etiqueta="Closer">
          {detalle.closer?.nombre ?? "Sin closer"}
          {detalle.closer?.email ? <span className="block break-all text-xs text-muted-foreground">{detalle.closer.email}</span> : null}
        </Dato>
        <Dato etiqueta="Setter">{detalle.setter?.nombre ?? "Sin setter"}</Dato>
        <Dato etiqueta="Origen">{etiquetaDeOrigen(detalle.origen)}</Dato>
        {detalle.calendlyHostEmail ? <Dato etiqueta={`Host de ${agendaDeOrigen(detalle.origen)}`}><span className="break-all">{detalle.calendlyHostEmail}</span></Dato> : null}
        {detalle.motivo ? <Dato etiqueta="Motivo">{detalle.motivo.nombre}</Dato> : null}
        <Dato etiqueta="Creada"><Fecha valor={detalle.createdAt} /></Dato>
      </dl>

      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {detalle.linkCalendly ? (
          <a className="text-marca-texto underline-offset-2 hover:underline" href={hrefSeguro(detalle.linkCalendly)} target="_blank" rel="noreferrer">
            {etiquetaDelEnlace(detalle.linkCalendly)}
          </a>
        ) : null}
        {detalle.linkGrain ? (
          <a className="text-marca-texto underline-offset-2 hover:underline" href={hrefSeguro(detalle.linkGrain)} target="_blank" rel="noreferrer">Grain</a>
        ) : null}
      </div>

      {detalle.notas ? <Seccion titulo="Notas"><p className="whitespace-pre-wrap break-words text-muted-foreground">{detalle.notas}</p></Seccion> : null}

      {detalle.anuladoEn ? (
        <Seccion titulo="Anulación">
          <p className="text-muted-foreground">
            <span className="cifra">{fechaHoraEnBogota(detalle.anuladoEn)}</span>
            {detalle.anuladoPorNombre ? ` · ${detalle.anuladoPorNombre}` : ""}
          </p>
          <p className="break-words">{detalle.motivoAnulacion}</p>
        </Seccion>
      ) : null}

      {!detalle.dealId && !explicacionDeSuelta ? (
        <p className="rounded-lg bg-muted p-3 text-muted-foreground">
          Llamada suelta: se asigna desde la lista de sueltas.
        </p>
      ) : null}

      <Seccion titulo="Historial">
        {historialLegible.length === 0 ? (
          <p className="text-muted-foreground">Sin cambios registrados</p>
        ) : (
          <ul className="divide-y">
            {historialLegible.map((cambio, indice) => (
              <li key={`${cambio.detectadoEn.toString()}-${cambio.campo}-${indice}`} className="min-w-0 py-2 first:pt-0 last:pb-0">
                <p className="break-words">
                  <span className="font-medium">{cambio.legible.etiqueta}:</span>{" "}
                  {cambio.legible.anterior ?? "—"} → {cambio.legible.nuevo ?? "—"}
                </p>
                <p className="cifra text-xs text-muted-foreground">
                  {fechaHoraEnBogota(cambio.detectadoEn)} · {cambio.userNombre ?? cambio.userEmail ?? "Sistema"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Seccion>
    </div>
  );
}

function Fecha({ valor, vacio = "—" }: { valor: Date | string | null; vacio?: string }) {
  return <span className="cifra">{valor ? fechaHoraEnBogota(valor) : vacio}</span>;
}

function Dato({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return <div className="min-w-0"><dt className="text-xs text-muted-foreground">{etiqueta}</dt><dd className="min-w-0 break-words">{children}</dd></div>;
}

function Seccion({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return <section className="min-w-0 space-y-2"><h3 className="font-medium">{titulo}</h3>{children}</section>;
}
