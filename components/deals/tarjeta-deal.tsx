"use client";

import { Enlace } from "@/components/enlace";
import { GripVertical, MoreVertical } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { InsigniaDeCalidad } from "@/components/leads/insignia-de-calidad";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { saldoEnUnaFrase } from "@/lib/format";
import { enlaceConVuelta } from "@/lib/navegacion/volver";
import type { PendienteDeal } from "@/lib/deals/etapas";
import { esCitaManual, etiquetaDelEnlace } from "@/lib/deals/estado-de-llamada";
import { esDeFluxi } from "@/lib/fluxi/cita";
import { TONO_DE_PENDIENTE } from "./etapa-tono";
import type { TarjetaDeal } from "@/lib/queries/kanban";
import { PREGUNTA_DE_ETAPA, respuestasDe, sinRespuestasDeAbono, type Respuesta } from "./pregunta-de-etapa";
import { hrefSeguro } from "@/lib/enlaces/guardados";

/**
 * Una tarjeta de deal en el Kanban (ticket 069). Muestra el lead, el dueño, el
 * saldo (USD con dos decimales y su moneda, `lib/format.ts`), los días en
 * la etapa y los avisos como `<Badge variant>` (nada de colores a mano, §9).
 *
 * Arrastrable con HTML5 nativo (sin dependencia nueva). Además, para celular y teclado,
 * un menú con la pregunta de su etapa y sus respuestas (ADR 0072), las mismas de la ficha.
 */

export interface TarjetaDealProps {
  tarjeta: TarjetaDeal;
  /** Los nombres de los pendientes, del servidor: `lib/deals/etapas.ts` no entra al bundle. */
  nombreDePendiente: Record<PendienteDeal, string>;
  programaSlug: string;
  /** El origen de la lista, para que la ficha vuelva aqui (ticket 174). */
  origen: string;
  arrastrando: boolean;
  /**
   * Si esta sesion puede mover ESTE deal (dueño o administrador). Es proyeccion, no
   * reja: la reja es `moverEtapa`, que rechaza igual una peticion forjada. Sirve para
   * no ofrecer un arrastre que el servidor va a rechazar.
   */
  puedeMover: boolean;
  /** Si quien mira puede registrar un abono de ESTE deal; sin ello el menú no ofrece el pago. */
  puedeRegistrarAbono: boolean;
  onArrastrarInicio: () => void;
  onArrastrarFin: () => void;
  onElegirRespuesta: (r: Respuesta) => void;
  onCorregir?: () => void;
}

export function TarjetaDealCard({
  tarjeta,
  nombreDePendiente,
  programaSlug,
  origen,
  arrastrando,
  puedeMover,
  puedeRegistrarAbono,
  onArrastrarInicio,
  onArrastrarFin,
  onElegirRespuesta,
  onCorregir,
}: TarjetaDealProps) {
  const todasLasRespuestas = respuestasDe(tarjeta.etapa, tarjeta.pendiente, tarjeta.tieneCitaVigente);
  const avisos = tarjeta.avisos;
  const llamada = tarjeta.llamada;
  const respuestas = (puedeRegistrarAbono ? todasLasRespuestas : sinRespuestasDeAbono(todasLasRespuestas))
    // Una cita de Fluxi se mueve allá.
    .filter((r) => !(esDeFluxi(llamada?.origen) && r.accion.tipo === "llamada" && r.accion.uso === "reprogramar"));
  const saldoTexto = saldoEnUnaFrase(tarjeta.saldo, "USD");

  return (
    <div
      draggable={puedeMover}
      title={puedeMover ? undefined : "Solo su dueño o un administrador lo mueven."}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", tarjeta.dealId);
        onArrastrarInicio();
      }}
      onDragEnd={onArrastrarFin}
      data-deal-id={tarjeta.dealId}
      className={cn(
        "group relative cursor-pointer rounded-lg bg-card p-3 shadow-tarjeta transition-[background-color,transform,opacity] duration-150 hover:bg-muted/40 motion-reduce:transition-none",
        tarjeta.esNuevo && "ring-2 ring-primary",
        arrastrando ? "scale-95 opacity-60" : "opacity-100",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-1.5">
          {puedeMover ? (
            <GripVertical className="mt-0.5 size-4 shrink-0 cursor-grab text-muted-foreground" aria-hidden />
          ) : null}
          <div className="min-w-0">
            <Enlace precarga="al-pasar"
              href={enlaceConVuelta(`/p/${programaSlug}/deals/${tarjeta.dealId}`, origen)}
              draggable={false}
              className="block truncate text-sm font-medium outline-none after:absolute after:inset-0 after:content-[''] hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            >
              {tarjeta.nombreLead ?? tarjeta.emailLead}
            </Enlace>
            <p className="truncate text-xs text-muted-foreground">
              {tarjeta.ownerNombre ?? "Sin dueño"}
            </p>
          </div>
        </div>

        {puedeMover && (respuestas.length > 0 || onCorregir) ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label="Siguiente paso"
              className="relative z-10 grid size-7 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors duration-150 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
            >
              <MoreVertical className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="relative z-10">
              <DropdownMenuGroup>
                <DropdownMenuLabel>{PREGUNTA_DE_ETAPA[tarjeta.etapa].pregunta ?? "Siguiente paso"}</DropdownMenuLabel>
                {respuestas.map((r) => (
                  <DropdownMenuItem
                    key={r.id}
                    disabled={r.id === "termino" && tarjeta.llamada?.puedeMarcarAtendida === false}
                    onClick={() => onElegirRespuesta(r)}
                  >
                    {r.etiqueta}
                  </DropdownMenuItem>
                ))}
                {onCorregir ? (
                  <DropdownMenuItem onClick={onCorregir}>Corregir etapa</DropdownMenuItem>
                ) : null}
                {respuestas.some((r) => r.id === "termino") && tarjeta.llamada?.mensajeNoPuedeMarcarAtendida ? (
                  <p className="max-w-64 px-1.5 py-1 text-xs text-muted-foreground">
                    {tarjeta.llamada.mensajeNoPuedeMarcarAtendida}
                  </p>
                ) : null}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {tarjeta.esNuevo ? <Badge>Nuevo</Badge> : null}
        {tarjeta.pendiente ? (
          <Badge variant={TONO_DE_PENDIENTE[tarjeta.pendiente]}>{nombreDePendiente[tarjeta.pendiente]}</Badge>
        ) : null}
        {tarjeta.envios >= 2 ? <Badge variant="info">{tarjeta.envios} envíos</Badge> : null}
        {tarjeta.leadQuality ? <InsigniaDeCalidad calidad={tarjeta.leadQuality} /> : null}
        {tarjeta.leadValue ? <Badge variant="neutro">Valor: {tarjeta.leadValue}</Badge> : null}
        {saldoTexto ? (
          <span className="cifra text-xs text-muted-foreground">
            {saldoTexto}
          </span>
        ) : null}
        <span className="cifra text-xs text-muted-foreground">
          {tarjeta.diasEnEtapa} {tarjeta.diasEnEtapa === 1 ? "día" : "días"}
        </span>
      </div>

      {llamada?.linkCalendly || (llamada && esCitaManual(llamada.origen)) ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          {llamada.linkCalendly ? (
            <a
              className="relative z-10 text-marca-texto underline-offset-2 hover:underline"
              href={hrefSeguro(llamada.linkCalendly)}
              target="_blank"
              rel="noreferrer"
            >
              {etiquetaDelEnlace(llamada.linkCalendly)}
            </a>
          ) : null}
          {esCitaManual(llamada.origen) ? (
            <Badge className="relative z-10" variant="alerta" title="El lead no recibe invitación: avísale tú.">Cita manual</Badge>
          ) : null}
        </div>
      ) : null}

      {tieneAvisos(avisos) ? (
        <div className="mt-2 flex flex-wrap gap-1">
          {avisos.faltanALaEtapa > 0 ? <Badge variant="peligro">Le falta {avisos.faltanALaEtapa}</Badge> : null}
          {avisos.compromisoVencido ? <Badge variant="peligro">Compromiso vencido</Badge> : null}
          {avisos.carteraVencida ? <Badge variant="peligro">Cartera vencida</Badge> : null}
          {avisos.abonoSinComprobante ? <Badge variant="peligro">Abono sin comprobante</Badge> : null}
          {avisos.seguimientoVencido ? <Badge variant="alerta">Seguimiento vencido</Badge> : null}
          {avisos.linkSinCita ? <Badge variant="peligro">Link enviado sin cita</Badge> : null}
          {avisos.leadUnidoPorTelefono ? <Badge variant="info">Unido por teléfono</Badge> : null}
        </div>
      ) : null}
    </div>
  );
}

function tieneAvisos(a: TarjetaDeal["avisos"]): boolean {
  return a.faltanALaEtapa > 0 || a.compromisoVencido || a.carteraVencida || a.abonoSinComprobante || a.seguimientoVencido || a.linkSinCita || a.leadUnidoPorTelefono;
}
