"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cop, fecha, fechaHoraEnBogota, hoyEnBogota, monto, num, pct, usd } from "@/lib/format";
import type { PagosDeStudent } from "@/lib/queries/pagos-de-students";
import {
  copDeAbono, convertirUsdACop, resumenMonetarioDeLinea, tasaDeVenta,
  totalesMonetariosDeStudents, type CifraConvertida, type CifraDeAbonoEnCop, type VistaMonedaStudents,
} from "@/lib/students/moneda";
import { hrefDeComprobante } from "@/lib/abonos/enlace-comprobante";

export function PagosDeStudentCelda({ nombre, pagos, slug, lineaId, vista }: {
  nombre: string; pagos: PagosDeStudent; slug: string; lineaId?: string; vista: VistaMonedaStudents;
}) {
  const abonosDeLaLinea = lineaId ? pagos.abonos.filter((a) => a.lineaId === lineaId) : pagos.abonos;
  const vigentes = abonosDeLaLinea.filter((a) => a.anuladoEn == null).length;
  const etiqueta = vigentes === 0 ? "Sin abonos" : `${vigentes} ${vigentes === 1 ? "abono" : "abonos"}`;
  const totales = totalesMonetariosDeStudents(pagos.lineas, pagos.abonos, vista);
  const hayPesosDelComprobante = pagos.abonos.some((a) => a.anuladoEn == null && a.montoCop != null);
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>{etiqueta}</DialogTrigger>
      <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Pagos de {nombre}</DialogTitle>
          <DialogDescription>Detalle completo del estudiante, atribuido por SKU.</DialogDescription>
          {vista.moneda === "cop" && vista.trm === "hoy" && vista.trmHoy != null ? (
            <p className="text-xs text-muted-foreground">
              Cifras en COP a TRM {num(vista.trmHoy, 2)} vigente hoy, {fecha(hoyEnBogota())}{hayPesosDelComprobante ? ". Los pagos con los pesos del comprobante van sin convertir" : ""}
            </p>
          ) : null}
        </DialogHeader>
        <div className="space-y-4">
          {pagos.lineas.map((linea) => {
            const abonos = pagos.abonos.filter((a) => a.lineaId === linea.lineaId);
            const resumen = resumenMonetarioDeLinea(linea, abonos, vista);
            const tasaVenta = tasaDeVenta(linea, vista);
            const descuento = linea.descuento == null ? null : vista.moneda === "cop"
              ? convertirUsdACop(linea.descuento.usd, tasaVenta)
              : { valor: linea.descuento.usd, tasa: null };
            return (
              <section key={linea.lineaId} className={`space-y-3 rounded-xl border p-4 ${linea.lineaId === lineaId ? "ring-2 ring-marca/40" : ""}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div><h3 className="font-medium">{linea.skuNombre} · {linea.cicloCodigo}</h3><p className="text-xs text-muted-foreground">{linea.skuCodigo}</p></div>
                  <Badge variant={linea.estado === "vendida" ? "exito" : "outline"}>{linea.estado === "vendida" ? "Vendida" : "Propuesto · sin abonos"}</Badge>
                </div>
                <dl className="grid gap-3 bg-muted/40 p-3 text-sm sm:grid-cols-3">
                  <Resumen etiqueta="Lista" valor={formatearCifra(resumen.lista, vista)} />
                  <Resumen etiqueta="Vendido" valor={formatearCifra(resumen.vendido, vista)} />
                  <Resumen etiqueta="Descuento" valor={descuento ? formatearCifra(descuento, vista) : "Sin definir"} detalle={descuento ? pct(linea.descuento!.porcentaje) : undefined} />
                  <Resumen etiqueta="Pagado" valor={prefijoDePagado(abonos, resumen.pagado.valor, vista) + formatearCifra(resumen.pagado, vista)} />
                  <Resumen etiqueta="Saldo" valor={linea.sinSaldoPorque === "moneda_distinta" ? "Moneda distinta" : formatearCifra(resumen.saldo, vista)} />
                </dl>
                {vista.moneda === "cop" && vista.trm === "pago" ? (
                  <p className="text-xs text-muted-foreground">
                    Lista, vendido y descuento {linea.diaDeVenta
                      ? tasaVenta == null
                        ? `a TRM sin definir del ${fecha(linea.diaDeVenta)} (día de la venta)`
                        : `a TRM ${num(tasaVenta, 2)} del ${fecha(linea.diaDeVenta)} (día de la venta)`
                      : "a TRM de hoy"} · Pagado a la TRM de cada pago (o los pesos del comprobante, sin convertir) · Saldo a TRM de hoy
                  </p>
                ) : null}
                <div className="space-y-2">
                  <h4 className="text-sm font-medium">Abonos</h4>
                  {abonos.length === 0 ? <p className="text-sm text-muted-foreground">Aún no hay abonos.</p> : (
                    <ul className="divide-y rounded-lg border">
                      {abonos.map((abono) => {
                        const anulado = abono.anuladoEn != null;
                        const enCop = copDeAbono(abono, vista);
                        return <li key={abono.id} className={`space-y-2 p-3 text-sm ${anulado ? "text-muted-foreground" : ""}`}>
                          <div className={`flex flex-wrap gap-2 ${vista.moneda === "cop" ? "items-start" : "items-center"} ${anulado ? "line-through" : ""}`}>
                            <div>
                              <span className="cifra whitespace-nowrap font-medium">{vista.moneda === "cop" ? formatearAbonoCop(enCop) : monto(Number(abono.monto), abono.moneda)}</span>
                              {vista.moneda === "cop" && abono.moneda === "USD" ? (
                                <p className="cifra whitespace-nowrap text-xs text-muted-foreground">
                                  {usd(Number(abono.monto))}{enCop.real ? " · según el comprobante" : vista.trm === "pago" && enCop.tasa != null ? ` · TRM ${num(enCop.tasa, 2)} del ${fecha(abono.fecha)}` : ""}
                                </p>
                              ) : null}
                              {vista.moneda === "usd" && abono.montoCop != null ? (
                                <p className="cifra whitespace-nowrap text-xs text-muted-foreground">{cop(Number(abono.montoCop))} según el comprobante</p>
                              ) : null}
                            </div>
                            {vista.moneda === "cop" && vista.trm === "pago" && abono.moneda === "USD" && !enCop.real && enCop.tasa != null
                              ? null
                              : <span className="cifra text-xs text-muted-foreground">{fecha(abono.fecha)}</span>}
                            {anulado ? <Badge variant="peligro">Anulado</Badge> : null}
                          </div>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                            {abono.plataformaNombre ? <span>Plataforma: {abono.plataformaNombre}</span> : null}
                            {abono.enlacePagoNombre ? <span>Enlace de pago: {abono.enlacePagoNombre}</span> : null}
                            {abono.registradoPorNombre ? <span>Registrado por: {abono.registradoPorNombre}</span> : null}
                          </div>
                          {abono.nota ? <p className="text-xs">Nota: {abono.nota}</p> : null}
                          {abono.comprobanteArchivoId ? <Comprobante href={`/p/${slug}/archivos/${abono.comprobanteArchivoId}`} linea={linea} />
                            : hrefDeComprobante(abono.comprobanteUrl) ? <Comprobante href={hrefDeComprobante(abono.comprobanteUrl)} linea={linea} />
                              : <Badge variant="alerta">{abono.comprobanteUrl ? "Comprobante vencido" : "Sin comprobante"}</Badge>}
                          {anulado ? <p className="text-xs">Anulado el {fechaHoraEnBogota(abono.anuladoEn!)}{abono.anuladoPorNombre ? ` por ${abono.anuladoPorNombre}` : ""}{abono.motivoAnulacion ? `. Motivo: ${abono.motivoAnulacion}` : ""}</p> : null}
                        </li>;
                      })}
                    </ul>
                  )}
                </div>
              </section>
            );
          })}
        </div>
        <section className="rounded-xl bg-muted/50 p-4">
          <h3 className="mb-3 font-medium">Total del estudiante</h3>
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <Resumen etiqueta="Valor vendido" valor={formatearTotal(totales.vendido, vista)} />
            <Resumen etiqueta="Pagado" valor={prefijoDePagado(pagos.abonos, totales.pagado, vista) + formatearTotal(totales.pagado, vista)} />
            <Resumen etiqueta="Saldo" valor={formatearTotal(totales.saldo, vista)} />
          </dl>
          {vista.moneda === "cop" && vista.trm === "pago" ? (
            <p className="mt-3 text-xs text-muted-foreground">
              Vendido y pagado a la TRM de cada venta y pago{hayPesosDelComprobante ? " (los pesos del comprobante, sin convertir)" : ""} · Saldo a TRM de hoy
            </p>
          ) : null}
        </section>
        <section className="rounded-xl border p-4">
          <h3 className="mb-3 font-medium">Del deal</h3>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <Resumen etiqueta="Acuerdo de pago" valor={pagos.acuerdoPago ?? "Sin definir"} cifra={false} />
            <Resumen etiqueta="Fecha límite" valor={pagos.fechaLimitePago ? fecha(pagos.fechaLimitePago) : "Sin definir"} />
          </dl>
        </section>
      </DialogContent>
    </Dialog>
  );
}

function Comprobante({ href, linea }: { href: string | undefined; linea: PagosDeStudent["lineas"][number] }) {
  return <a className="text-xs text-marca-texto underline-offset-2 hover:underline" href={href} target="_blank" rel="noreferrer">Ver comprobante · {linea.skuNombre} {linea.cicloCodigo}</a>;
}

/** "aprox. " si algún abono vigente de la suma salió de una TRM y no de su comprobante. */
function prefijoDePagado(abonos: PagosDeStudent["abonos"], valor: number | null, vista: VistaMonedaStudents): string {
  return vista.moneda === "cop" && valor != null && abonos.some((a) => a.anuladoEn == null && !copDeAbono(a, vista).real) ? "aprox. " : "";
}
function formatearCifra(cifra: CifraConvertida, vista: VistaMonedaStudents): string {
  if (vista.moneda === "usd") return cifra.valor == null ? "USD sin definir" : usd(cifra.valor);
  return cifra.valor == null ? "COP sin TRM" : cop(cifra.valor);
}
function formatearTotal(valor: number | null, vista: VistaMonedaStudents) {
  return formatearCifra({ valor, tasa: vista.moneda === "cop" ? vista.trmHoy : null }, vista);
}
function formatearAbonoCop(cifra: CifraDeAbonoEnCop) {
  if (cifra.valor == null) return "COP sin TRM";
  return cifra.real ? cop(cifra.valor) : `aprox. ${cop(cifra.valor)}`;
}
function Resumen({ etiqueta, valor, detalle, cifra = true }: { etiqueta: string; valor: string; detalle?: string; cifra?: boolean }) {
  return <div className="min-w-0"><dt className="text-xs text-muted-foreground">{etiqueta}</dt><dd className={cifra ? "cifra whitespace-nowrap font-medium" : "font-medium"}>{valor}</dd>{detalle ? <dd className="cifra text-xs text-muted-foreground">{detalle}</dd> : null}</div>;
}
