"use client";

import { useState } from "react";
import { SubirArchivo } from "@/components/archivos/subir-archivo";
import { Button } from "@/components/ui/button";
import { avisoDeTasaImplicita, digitosDePesos, PATRON_DE_PESOS } from "@/lib/abonos/cobro-en-cop";
import { cop, fecha as fechaLegible, usd } from "@/lib/format";
import { devolucionCierraElDeal } from "@/lib/deals/etapas";
import type { LineaDeDealVisible } from "@/lib/queries/lineas-de-deal";
import type { FichaDeDeal, OpcionesDeFicha } from "@/lib/queries/ficha-deal";
import { anularDevolucionAccion, pedirSubidaParaAbonoAccion, registrarDevolucionAccion } from "@/app/(app)/p/[programa]/deals/[id]/acciones";
import { AYUDA_ENLACE_COMPROBANTE } from "../formulario-abono";
import { Campo, claseInput, claseTextarea, DialogoForm } from "./campos";
import { useAccion } from "./uso-accion";

/**
 * Registrar una devolución desde la ficha (ticket 242): plata que entró y después se le devolvió al cliente.
 *
 * - Distinto de anular un abono: anular dice «esto fue un error de tecleo» y el pago sale de toda cifra; devolver dice
 *   «la plata entró y salió», el pago se conserva y la devolución resta en su propia fecha.
 * - El tope es lo abonado NETO de la línea (`recaudadoUsd`, que ya descuenta devoluciones). El servidor lo exige igual.
 * - Si la devolución cierra el deal (`devolucionCierraElDeal`, la misma pregunta que hace el servidor) se pide el motivo
 *   de pérdida, porque el deal pasa a Cierre perdido.
 */

const centavos = (valor: number) => Math.round(valor * 100);

/** Las líneas de las que se puede devolver algo: vigentes y con plata abonada neta. */
export function lineasConAbonado(lineas: readonly LineaDeDealVisible[]): LineaDeDealVisible[] {
  return lineas.filter((linea) => linea.estado !== "anulada" && centavos(linea.recaudadoUsd) > 0);
}

export function DialogoRegistrarDevolucion({
  ficha,
  opciones,
  lineas,
  hoy,
  onCerrar,
}: {
  ficha: FichaDeDeal;
  opciones: OpcionesDeFicha;
  lineas: readonly LineaDeDealVisible[];
  hoy: string;
  onCerrar: () => void;
}) {
  const { pendiente, correr } = useAccion();
  const elegibles = lineasConAbonado(lineas);
  const [lineaId, setLineaId] = useState<string | null>(elegibles.length === 1 ? elegibles[0].id : null);
  const [fecha, setFecha] = useState(hoy);
  const [monto, setMonto] = useState("");
  const [pesos, setPesos] = useState("");
  const [motivo, setMotivo] = useState("");
  const [enlace, setEnlace] = useState("");
  const [archivoId, setArchivoId] = useState<string | null>(null);
  const [motivoPerdidaId, setMotivoPerdidaId] = useState("");

  const linea = elegibles.find((fila) => fila.id === lineaId) ?? null;
  const tope = linea?.recaudadoUsd ?? null;
  const valor = Number(monto);
  const montoValido = Number.isFinite(valor) && valor > 0;
  const superaTope = tope != null && montoValido && centavos(valor) > centavos(tope);
  const total = montoValido && !superaTope && devolucionCierraElDeal(ficha.etapa, ficha.saldo.abonado, valor);
  const motivosDePerdida = opciones.motivos.filter((m) => m.tipo === "perdida");
  const digitosPesos = digitosDePesos(pesos);
  const avisoPesos = digitosPesos ? avisoDeTasaImplicita(Number(digitosPesos), valor) : null;

  const faltan = [
    !linea && "qué SKU se devuelve",
    !fecha && "fecha de la devolución",
    !montoValido && "monto en USD con punto decimal (por ejemplo 750.00)",
    superaTope && tope != null && `monto (no puede pasar de ${usd(tope)})`,
    digitosPesos && !PATRON_DE_PESOS.test(digitosPesos) && "pesos del comprobante",
    avisoPesos && "revisar los ceros de los pesos",
    !motivo.trim() && "motivo",
    !enlace.trim() && !archivoId && "comprobante",
    total && !motivoPerdidaId && "motivo de pérdida",
  ].filter((falta): falta is string => Boolean(falta));

  return (
    <DialogoForm
      titulo="Registrar devolución"
      descripcion="Usa esto cuando la plata ya entró y se le devolvió al cliente. El pago original se conserva y la caja del mes en que entró no cambia; la devolución resta el día en que salió. Si el abono fue un error de tecleo, anula el abono en vez de devolverlo."
      pendiente={pendiente}
      onCerrar={onCerrar}
      deshabilitarConfirmar={faltan.length > 0}
      faltan={faltan}
      confirmar={{
        texto: "Registrar devolución",
        enCurso: "Registrando…",
        onClick: () => {
          if (!linea) return;
          correr(
            () => registrarDevolucionAccion({
              dealId: ficha.dealId,
              lineaId: linea.id,
              fecha,
              monto: monto.trim(),
              moneda: "USD",
              montoCop: digitosPesos,
              motivo: motivo.trim(),
              comprobanteUrl: enlace.trim(),
              archivoId: archivoId ?? undefined,
              motivoPerdidaId: total ? motivoPerdidaId : undefined,
            }),
            {
              exito: (r) => (r.movioElDeal ? "Devolución registrada. El deal pasó a Cierre perdido." : "Devolución registrada."),
              alExito: onCerrar,
            },
          );
        },
      }}
    >
      {elegibles.length > 1 ? (
        <Campo etiqueta="¿De qué SKU se devuelve?">
          <select className={claseInput} value={lineaId ?? ""} onChange={(e) => setLineaId(e.target.value || null)}>
            <option value="">Elige un SKU</option>
            {elegibles.map((fila) => (
              <option key={fila.id} value={fila.id}>{fila.skuNombre} · {fila.cohorte} · abonado {usd(fila.recaudadoUsd)}</option>
            ))}
          </select>
        </Campo>
      ) : linea ? (
        <p className="text-sm">{linea.skuNombre} · {linea.cohorte}</p>
      ) : null}
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Fecha de la devolución">
          <input type="date" className={claseInput} value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value)} />
        </Campo>
        <Campo etiqueta="Monto devuelto (USD)" ayuda={tope != null ? `Puedes devolver hasta ${usd(tope)}.` : "Elige el SKU para ver el tope."}>
          <input className={`${claseInput} cifra`} inputMode="decimal" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="750.00" />
        </Campo>
      </div>
      <Campo etiqueta="Pesos del comprobante (COP, opcional)" ayuda={digitosPesos ? cop(Number(digitosPesos)) : "Solo si se devolvió en pesos; los USD de arriba son los que cuentan."}>
        <input className={`${claseInput} cifra`} inputMode="numeric" value={pesos} onChange={(e) => setPesos(e.target.value)} placeholder="1.700.000" />
      </Campo>
      {avisoPesos ? <p role="alert" className="text-sm text-tono-alerta">{avisoPesos}</p> : null}
      <Campo etiqueta="Motivo de la devolución">
        <textarea className={claseTextarea} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </Campo>
      <Campo etiqueta="Comprobante de la devolución (link o archivo)" ayuda={`Obligatorio. Sube el archivo o pega un link. ${AYUDA_ENLACE_COMPROBANTE}`}>
        <div className="space-y-3">
          <input type="url" className={claseInput} value={enlace} onChange={(e) => setEnlace(e.target.value)} placeholder="https://…" />
          {archivoId ? (
            <div className="flex items-center gap-2">
              <span className="text-sm">Archivo listo</span>
              <Button type="button" size="xs" variant="ghost" onClick={() => setArchivoId(null)}>Quitar</Button>
            </div>
          ) : (
            <SubirArchivo
              pedirSubida={(meta) => pedirSubidaParaAbonoAccion({ dealId: ficha.dealId, ...meta })}
              alSubir={(id) => setArchivoId(id)}
            />
          )}
        </div>
      </Campo>
      {total ? (
        <div className="space-y-2 rounded-lg bg-muted/50 p-3">
          <p className="text-sm text-tono-alerta" role="status">Devolver todo lo pagado cierra el deal como perdido.</p>
          <Campo etiqueta="Motivo de pérdida">
            <select className={claseInput} value={motivoPerdidaId} onChange={(e) => setMotivoPerdidaId(e.target.value)}>
              <option value="">Elige un motivo</option>
              {motivosDePerdida.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
            </select>
          </Campo>
        </div>
      ) : null}
      {linea && montoValido && !superaTope ? (
        <p className="rounded-lg border p-3 text-sm" role="status">
          Vas a devolver <span className="cifra font-medium">{usd(valor)}</span> de {linea.skuNombre} el {fechaLegible(fecha)}. Lo abonado
          pasa de <span className="cifra">{usd(linea.recaudadoUsd)}</span> a <span className="cifra">{usd(Math.round((linea.recaudadoUsd - valor) * 100) / 100)}</span> en este SKU
          {total ? " y el deal queda en Cierre perdido" : ""}. El pago original no se borra.
        </p>
      ) : null}
    </DialogoForm>
  );
}

/** Anular una devolución mal tecleada: el mismo gesto y permiso que registrarla; no se borra, queda tachada. */
export function DialogoAnularDevolucion({
  devolucion,
  onCerrar,
}: {
  devolucion: { id: string; monto: string; moneda: string; fecha: string };
  onCerrar: () => void;
}) {
  const { pendiente, correr } = useAccion();
  const [motivo, setMotivo] = useState("");
  return (
    <DialogoForm
      titulo="Anular devolución"
      descripcion={`${usd(Number(devolucion.monto))} del ${fechaLegible(devolucion.fecha)}. Úsalo solo si la devolución se tecleó mal: esa plata vuelve a contar como abonada. No se borra: queda tachada con tu nombre. Si el deal se cerró como perdido por esta devolución, sigue en Cierre perdido y lo mueves tú.`}
      pendiente={pendiente}
      peligro
      onCerrar={onCerrar}
      confirmar={{
        texto: "Anular devolución",
        enCurso: "Anulando…",
        onClick: () => correr(() => anularDevolucionAccion({ devolucionId: devolucion.id, motivo }), {
          exito: (r) => (r.dealSigueEnCierrePerdido ? "Devolución anulada. El deal sigue en Cierre perdido; si vuelve, muévelo a mano." : "Devolución anulada."),
          alExito: onCerrar,
        }),
      }}
    >
      <Campo etiqueta="Motivo (opcional)">
        <textarea className={claseTextarea} value={motivo} maxLength={500} onChange={(e) => setMotivo(e.target.value)} />
      </Campo>
    </DialogoForm>
  );
}
