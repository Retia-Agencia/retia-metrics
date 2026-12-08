"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { EtapaDeal } from "@/lib/deals/etapas";
import type { AlertasDelDeal, FichaDeDeal, OpcionesDeFicha } from "@/lib/queries/ficha-deal";
import { BotonDeEtapa } from "../boton-de-etapa";
import { gruposDeTransicion, gruposSinDueno, sinRespuestasDeAbono, type ClaveDestino } from "../pregunta-de-etapa";
import { DESCRIPCION_DE_CORREGIR, DESCRIPCION_DE_DESTINO, type DestinoConDescripcion } from "../descripcion-de-destino";
import { useResponder, type DealQueResponde } from "../responder-pregunta";
import { DialogoAnotar } from "../dialogo-anotar";
import type { MapaTransiciones } from "../transiciones";
import type { TonoEtapa } from "../etapa-tono";
import { DialogoDeshacer } from "./dialogo-deshacer";

/** El destino de un botón siempre tiene descripción (nunca es una etapa de pago cruda). */
function tieneDescripcion(destino: ClaveDestino): destino is DestinoConDescripcion {
  return destino in DESCRIPCION_DE_DESTINO;
}

export function FichaTransicion({
  ficha,
  opciones,
  mapa,
  ordenDeEtapas,
  nombreDeEtapa,
  tonoDeEtapa,
  rutaDeLaFicha,
  puedeTrabajar,
  puedeRegistrarAbono,
  sinDueno = false,
  alertas,
}: {
  ficha: FichaDeDeal;
  opciones: OpcionesDeFicha;
  mapa: MapaTransiciones;
  ordenDeEtapas: readonly EtapaDeal[];
  nombreDeEtapa: Record<EtapaDeal, string>;
  tonoDeEtapa: Record<EtapaDeal, TonoEtapa>;
  rutaDeLaFicha: string;
  puedeTrabajar: boolean;
  /**
   * Quien mira puede registrar abonos de ESTE deal (`puedeRegistrarAbono`). Sin ello no se ofrece
   * «Ganado · registrar pago»: el servidor lo rechazaría después de llenar el formulario (A-21).
   */
  puedeRegistrarAbono: boolean;
  /**
   * El deal no tiene dueño y la sesión trabaja leads (ticket 229, A-138): la Transición
   * ofrece solo los tres gestos que reclaman el deal solos en el servidor —Registrar
   * contacto, "Lo estoy trabajando" y Anotar— con un aviso de que queda a su nombre. No
   * se cruza con `puedeTrabajar`: cuando este es true (dueño o administra), manda la vista
   * completa de siempre.
   */
  sinDueno?: boolean;
  alertas: AlertasDelDeal | null;
}) {
  const router = useRouter();
  const [corrigiendo, setCorrigiendo] = useState(false);
  const { abrirDestino, dialogo } = useResponder(mapa, opciones, nombreDeEtapa, () => router.refresh());
  const deal: DealQueResponde = {
    dealId: ficha.dealId,
    etapa: ficha.etapa,
    pendiente: ficha.pendiente,
    nombreLead: ficha.lead.nombre ?? ficha.lead.email,
    rutaDeLaFicha,
    fechaLimiteSugerida: ficha.fechaLimiteSugerida,
    linkAgenda: ficha.linkAgenda,
    tieneCitaVigente: ficha.tieneCitaVigente,
    saldo: ficha.saldo.saldo,
    moneda: ficha.saldo.moneda,
    llamada: ficha.llamadas
      .filter((llamada) => llamada.anuladoEn == null && llamada.resultado === "agendada")
      .map((llamada) => ({
        id: llamada.id,
        fecha: llamada.fechaAgenda,
        closerNombre: llamada.closerNombre,
        notas: llamada.notas,
        puedeMarcarAtendida: llamada.puedeMarcarAtendida,
        mensajeNoPuedeMarcarAtendida: llamada.mensajeNoPuedeMarcarAtendida,
      }))[0] ?? null,
  };
  // Con dueño (o administrando) se ofrece todo; sin dueño, solo los tres gestos que reclaman
  // el deal solos (ticket 229). `gruposSinDueno` recorta "Mover a" a esas respuestas.
  const gruposCompletos = gruposDeTransicion(
    ficha.etapa,
    ficha.pendiente,
    ficha.tieneCitaVigente,
    ordenDeEtapas,
  );
  const { moverA: moverAOfrecible } = puedeTrabajar ? gruposCompletos : gruposSinDueno(gruposCompletos);
  const moverA = puedeRegistrarAbono
    ? moverAOfrecible
    : moverAOfrecible
      .map((grupo) => ({ ...grupo, respuestas: sinRespuestasDeAbono(grupo.respuestas) }))
      .filter((grupo) => grupo.respuestas.length > 0);
  const etiquetasDestino = moverA.map((grupo) => grupo.destino === "ganado" ? "Ganado · registrar pago" : nombreDeEtapa[grupo.destino]);
  if (ficha.anulado) return null;
  // Ni dueño/administrador, ni un closer que pueda tomarlo: la tarjeta no se muestra.
  if (!puedeTrabajar && !sinDueno) return null;

  return (
    <Card className="border-l-4 border-tono-exito">
      <CardHeader><CardTitle>Transición</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        {alertas?.propiedades.length ? (
          <p className="text-sm text-tono-peligro">
            {alertas.propiedades.map((falta) => falta.mensaje).join(" ")}
          </p>
        ) : null}
        {alertas?.aviso ? <p className="text-sm text-muted-foreground">{alertas.aviso}</p> : null}
        {!puedeTrabajar && sinDueno ? (
          <p className="rounded-lg bg-tono-info-suave p-3 text-sm text-tono-info">
            Este deal no tiene dueño. Si lo trabajas, queda a tu nombre.
          </p>
        ) : null}
        {puedeTrabajar || sinDueno ? (
          <div className="grid gap-6 md:grid-cols-2">
            {/* Sin nada que mover ni corregir, la sección no se muestra vacía. */}
            {moverA.length > 0 || (puedeTrabajar && ficha.destinosDeCorreccion.length > 0) ? (
            <section className="space-y-3">
              <div>
                <h3 className="text-sm font-medium">Mover a</h3>
                <p className="text-xs text-muted-foreground">Cambia la etapa del deal.</p>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {moverA.map((grupo, i) => {
                  const etapaVisual = grupo.destino === "ganado" ? "ganado_completo" : grupo.destino;
                  const descripcion = tieneDescripcion(grupo.destino) ? DESCRIPCION_DE_DESTINO[grupo.destino] : null;
                  const bloqueadaPorHora = grupo.respuestas.some((respuesta) => respuesta.id === "termino")
                    && deal.llamada?.puedeMarcarAtendida === false;
                  return (
                    <div key={grupo.destino} className="space-y-1">
                      <BotonDeEtapa
                        tono={tonoDeEtapa[etapaVisual]}
                        disabled={bloqueadaPorHora}
                        onClick={() => abrirDestino(deal, grupo.destino, grupo.respuestas)}
                      >
                        {etiquetasDestino[i]}
                      </BotonDeEtapa>
                      {bloqueadaPorHora ? (
                        <p className="text-xs text-muted-foreground">{deal.llamada?.mensajeNoPuedeMarcarAtendida}</p>
                      ) : descripcion ? <p className="text-xs text-muted-foreground">{descripcion}</p> : null}
                    </div>
                  );
                })}
                {/* Corregir pide dueño (es administrar o del propio dueño): nunca sin dueño. */}
                {puedeTrabajar && ficha.destinosDeCorreccion.length > 0 ? (
                  <div className="space-y-1">
                    <Button type="button" className="w-full" variant="destructive" onClick={() => setCorrigiendo(true)}>
                      Corregir etapa
                    </Button>
                    <p className="text-xs text-muted-foreground">{DESCRIPCION_DE_CORREGIR}</p>
                  </div>
                ) : null}
              </div>
            </section>
            ) : null}
            <section className="space-y-3">
              <div>
                <h3 className="text-sm font-medium">Anotar</h3>
                <p className="text-xs text-muted-foreground">Deja un comentario o el próximo paso sin cambiar la etapa.</p>
              </div>
              <DialogoAnotar
                dealId={ficha.dealId}
                etapa={ficha.etapa}
                pendienteActual={ficha.pendiente}
                nombreLead={deal.nombreLead}
                opciones={opciones}
                tieneCitaViva={ficha.tieneCitaVigente}
                onGuardado={() => router.refresh()}
              />
            </section>
          </div>
        ) : null}
        {ficha.pendiente === "proxima_cohorte" && ficha.cohorteDestino ? (
          <p className="text-xs text-muted-foreground">
            Pasa a {ficha.cohorteDestino.codigo} en su misma etapa cuando esa cohorte se active.
          </p>
        ) : null}
      </CardContent>
      {dialogo}
      {corrigiendo ? (
        <DialogoDeshacer
          abierto
          onAbrir={setCorrigiendo}
          dealId={ficha.dealId}
          evento={{ tipo: "etapa", id: null, a: ficha.destinosDeCorreccion[0].etapa }}
          cambios={[{ etiqueta: "Etapa", ahora: nombreDeEtapa[ficha.etapa], quedaria: ficha.destinosDeCorreccion[0].nombre }]}
          destinos={ficha.destinosDeCorreccion}
          titulo="Corregir etapa"
        />
      ) : null}
    </Card>
  );
}
