"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cop, fecha, fechaHoraEnBogota, monto, num, pct, usd } from "@/lib/format";
import type { PagosDeStudent } from "@/lib/queries/pagos-de-students";
import {
  copDeAbono, convertirUsdACop, resumenMonetarioDeLinea, tasaDeVenta,
  totalesMonetariosDeStudents, type CifraConvertida, type VistaMonedaStudents,
} from "@/lib/students/moneda";

export function PagosDeStudentCelda({ nombre, pagos, slug, lineaId, vista }: {
  nombre: string; pagos: PagosDeStudent; slug: string; lineaId?: string; vista: VistaMonedaStudents;
}) {
  const abonosDeLaLinea = lineaId ? pagos.abonos.filter((a) => a.lineaId === lineaId) : pagos.abonos;
  const vigentes = abonosDeLaLinea.filter((a) => a.anuladoEn == null).length;
  const etiqueta = vigentes === 0 ? "Sin abonos" : `${vigentes} ${vigentes === 1 ? "abono" : "abonos"}`;
  const totales = totalesMonetariosDeStudents(pagos.lineas, pagos.abonos, vista);
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>{etiqueta}</DialogTrigger>
      <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Pagos de {nombre}</DialogTitle>
          <DialogDescription>Detalle completo del estudiante, atribuido por SKU.</DialogDescription>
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
                <dl className="grid gap-3 bg-muted/40 p-3 text-sm sm:grid-cols-5">
                  <Resumen etiqueta="Lista" valor={formatearCifra(resumen.lista, vista)} />
                  <Resumen etiqueta="Vendido" valor={formatearCifra(resumen.vendido, vista)} />
                  <Resumen etiqueta="Descuento" valor={descuento ? `${formatearCifra(descuento, vista)} (${pct(linea.descuento!.porcentaje)})` : "Sin definir"} />
                  <Resumen etiqueta="Pagado" valor={formatearCifra(resumen.pagado, vista, vista.trm === "pago")} />
                  <Resumen etiqueta="Saldo" valor={linea.sinSaldoPorque === "moneda_distinta" ? "Moneda distinta" : formatearCifra(resumen.saldo, vista)} />
                </dl>
                <div className="space-y-2">
                  <h4 className="text-sm font-medium">Abonos</h4>
                  {abonos.length === 0 ? <p className="text-sm text-muted-foreground">Aún no hay abonos.</p> : (
                    <ul className="divide-y rounded-lg border">
                      {abonos.map((abono) => {
                        const anulado = abono.anuladoEn != null;
                        const enCop = copDeAbono(abono, vista);
                        return <li key={abono.id} className={`space-y-2 p-3 text-sm ${anulado ? "text-muted-foreground" : ""}`}>
                          <div className={`flex flex-wrap items-center gap-2 ${anulado ? "line-through" : ""}`}>
                            <span className="cifra font-medium">{vista.moneda === "cop" ? formatearAbonoCop(abono, enCop, vista) : monto(Number(abono.monto), abono.moneda)}</span>
                            <span className="cifra text-xs text-muted-foreground">{fecha(abono.fecha)}</span>
                            {anulado ? <Badge variant="peligro">Anulado</Badge> : null}
                          </div>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                            {abono.plataformaNombre ? <span>Plataforma: {abono.plataformaNombre}</span> : null}
                            {abono.enlacePagoNombre ? <span>Enlace de pago: {abono.enlacePagoNombre}</span> : null}
                            {abono.registradoPorNombre ? <span>Registrado por: {abono.registradoPorNombre}</span> : null}
                          </div>
                          {abono.nota ? <p className="text-xs">Nota: {abono.nota}</p> : null}
                          {abono.comprobanteArchivoId ? <Comprobante href={`/p/${slug}/archivos/${abono.comprobanteArchivoId}`} linea={linea} />
                            : abono.comprobanteUrl ? <Comprobante href={abono.comprobanteUrl} linea={linea} />
                              : <Badge variant="alerta">Sin comprobante</Badge>}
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
            <Resumen etiqueta="Valor vendido" valor={formatearTotal(totales.vendido, vista, vista.trm === "pago")} />
            <Resumen etiqueta="Pagado" valor={formatearTotal(totales.pagado, vista, vista.trm === "pago")} />
            <Resumen etiqueta="Saldo" valor={formatearTotal(totales.saldo, vista)} />
          </dl>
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

function Comprobante({ href, linea }: { href: string; linea: PagosDeStudent["lineas"][number] }) {
  return <a className="text-xs text-marca-texto underline-offset-2 hover:underline" href={href} target="_blank" rel="noreferrer">Ver comprobante · {linea.skuNombre} {linea.cicloCodigo}</a>;
}

function formatearCifra(cifra: CifraConvertida, vista: VistaMonedaStudents, tasasDistintas = false): string {
  if (vista.moneda === "usd") return cifra.valor == null ? "USD sin definir" : usd(cifra.valor);
  if (cifra.valor == null) return "COP sin TRM";
  if (tasasDistintas) return `${cop(cifra.valor)} · TRM de cada pago`;
  return cifra.tasa == null ? cop(cifra.valor) : `${cop(cifra.valor)} a TRM ${num(cifra.tasa, 2)}`;
}
function formatearTotal(valor: number | null, vista: VistaMonedaStudents, tasasDistintas = false) {
  return formatearCifra({ valor, tasa: vista.moneda === "cop" ? vista.trmHoy : null }, vista, tasasDistintas);
}
function formatearAbonoCop(abono: PagosDeStudent["abonos"][number], cifra: CifraConvertida, vista: VistaMonedaStudents) {
  if (abono.moneda === "COP") return `${cop(Number(abono.monto))} · monto nativo`;
  if (cifra.valor == null || cifra.tasa == null) return "COP sin TRM";
  return `${cop(cifra.valor)} a TRM ${num(cifra.tasa, 2)} ${vista.trm === "pago" ? `del ${fecha(abono.fecha)}` : "de hoy"}`;
}
function Resumen({ etiqueta, valor, cifra = true }: { etiqueta: string; valor: string; cifra?: boolean }) {
  return <div><dt className="text-xs text-muted-foreground">{etiqueta}</dt><dd className={cifra ? "cifra font-medium" : "font-medium"}>{valor}</dd></div>;
}
