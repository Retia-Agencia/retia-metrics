"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { SubirArchivo } from "@/components/archivos/subir-archivo";
import { Enlace } from "@/components/enlace";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { hoyEnBogota, saldoLegible, usd } from "@/lib/format";
import { asignarSkuAccion, crearPlataformaParaAbonoAccion, editarValorLineaAccion, opcionesDeSkuDelDealAccion, pedirSubidaParaAbonoAccion } from "@/app/(app)/p/[programa]/deals/[id]/acciones";
import { EleccionDeReemplazo } from "./eleccion-de-reemplazo";
import { Campo, claseInput, preguntaDeSkuRepetido } from "./ficha/campos";

export interface DatosFormularioAbono {
  lineaId: string | null;
  fecha: string;
  monto: string;
  moneda: "USD";
  plataformaId: string | null;
  comprobanteUrl: string;
  archivoId: string | null;
  confirmarSobrepago: boolean;
  subidaFallo: boolean;
  /** El aviso del servidor de que ESTE comprobante ya está en otro deal; con él, registrar otra vez es confirmarlo. */
  avisoDeRepetido: string | null;
}

export const AYUDA_ENLACE_COMPROBANTE = "Los links copiados de WhatsApp o Kapso vencen: descarga la imagen y súbela.";

/** Sin comprobante no se registra el pago, salvo que el almacén haya fallado: entonces queda con alerta. */
export function faltaComprobante(datos: DatosFormularioAbono): boolean {
  return !datos.comprobanteUrl.trim() && !datos.archivoId && !datos.subidaFallo;
}

/** El aviso vale solo para el comprobante que se envió: si lo cambiaron mientras respondía el servidor, no confirma el nuevo. */
export function conAvisoDeRepetido(actual: DatosFormularioAbono, enviado: DatosFormularioAbono, avisoDeRepetido: string): DatosFormularioAbono {
  const esElMismo = actual.comprobanteUrl === enviado.comprobanteUrl && actual.archivoId === enviado.archivoId;
  return esElMismo ? { ...actual, avisoDeRepetido } : actual;
}

export function datosInicialesDeAbono(moneda: string = "USD"): DatosFormularioAbono {
  return { lineaId: null, fecha: hoyEnBogota(), monto: "", moneda: moneda as "USD", plataformaId: null, comprobanteUrl: "", archivoId: null, confirmarSobrepago: false, subidaFallo: false, avisoDeRepetido: null };
}

type Plataforma = { id: string; nombre: string };
type OpcionesDeSku = Extract<Awaited<ReturnType<typeof opcionesDeSkuDelDealAccion>>, { ok: true }>;

export function FormularioAbono({ dealId, moneda, plataformas, datos: datosDelPadre, onChange, ticketDeshabilitado = false, motivoTicketDeshabilitado = "El deal ya está cerrado." }: {
  dealId: string;
  moneda: string;
  plataformas: Plataforma[];
  datos: DatosFormularioAbono;
  onChange: (datos: DatosFormularioAbono) => void;
  ticketDeshabilitado?: boolean;
  motivoTicketDeshabilitado?: string;
}) {
  const router = useRouter();
  const [opcionesSku, setOpcionesSku] = useState<OpcionesDeSku | null>(null);
  const [errorSku, setErrorSku] = useState<string | null>(null);
  const [cargandoSku, setCargandoSku] = useState(true);
  const [skuNuevo, setSkuNuevo] = useState("");
  const [agregando, setAgregando] = useState(false);
  const [reemplazaLineaId, setReemplazaLineaId] = useState<string | null>(null);
  const [skuRecienAgregado, setSkuRecienAgregado] = useState<string | null>(null);
  const [asignando, iniciarAsignacion] = useTransition();
  // Sube para volver a pedir los SKUs (tras asignar uno); el efecto solo escribe estado tras la respuesta.
  const [versionSku, setVersionSku] = useState(0);
  useEffect(() => {
    let vigente = true;
    opcionesDeSkuDelDealAccion({ dealId }).then((resultado) => {
      if (!vigente) return;
      if (!resultado.ok) {
        setOpcionesSku(null);
        setErrorSku(resultado.error);
      } else {
        setErrorSku(null);
        setOpcionesSku(resultado);
        const skuIdsVigentes = new Set(resultado.lineas.filter((linea) => linea.estado !== "anulada").map((linea) => linea.skuId));
        const sinUsar = resultado.skusActivos.find((sku) => !skuIdsVigentes.has(sku.id));
        // Tras agregar, el SKU recién puesto ya está en el deal: el siguiente por defecto es uno que aún no tiene.
        setSkuNuevo((actual) => {
          const sirve = resultado.skusActivos.some((sku) => sku.id === actual) && (!skuIdsVigentes.has(actual) || !sinUsar);
          return sirve ? actual : (sinUsar ?? resultado.skusActivos[0])?.id ?? "";
        });
      }
      setCargandoSku(false);
    }, () => {
      if (!vigente) return;
      setOpcionesSku(null);
      setErrorSku("No se pudieron cargar los SKUs.");
      setCargandoSku(false);
    });
    return () => { vigente = false; };
  }, [dealId, versionSku]);
  const lineas = opcionesSku?.lineas ?? [];
  const skusActivos = opcionesSku?.skusActivos ?? [];
  const vigentes = lineas.filter((linea) => linea.estado !== "anulada");
  const propuestas = vigentes
    .filter((linea) => linea.estado === "propuesta")
    .map((linea) => ({ id: linea.id, etiqueta: `${linea.skuNombre} · ${linea.cohorte}` }));
  const repetidasDelSkuNuevo = vigentes.filter((linea) => linea.skuId === skuNuevo).length;
  // Con una sola línea vigente se preselecciona sin mutar lo que llega del padre.
  const datos = datosDelPadre.lineaId == null && vigentes.length === 1 ? { ...datosDelPadre, lineaId: vigentes[0].id } : datosDelPadre;
  // El padre decide con su propio estado: la preselección también se le informa.
  const lineaPreseleccionada = datosDelPadre.lineaId == null && vigentes.length === 1 ? vigentes[0].id : null;
  useEffect(() => {
    if (lineaPreseleccionada) onChange({ ...datosDelPadre, lineaId: lineaPreseleccionada });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lineaPreseleccionada]);
  const lineaDelSkuAgregado = vigentes.slice().reverse().find((linea) => linea.skuId === skuRecienAgregado) ?? null;
  useEffect(() => {
    if (lineaDelSkuAgregado?.id && lineaDelSkuAgregado.id !== datos.lineaId) onChange({ ...datos, lineaId: lineaDelSkuAgregado.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lineaDelSkuAgregado?.id]);
  // Una subida tarda: al terminar parte de los datos de ese momento, no de los que había al elegir el archivo.
  const datosActuales = useRef(datos);
  useEffect(() => { datosActuales.current = datos; });
  const cambiar = (cambio: Partial<DatosFormularioAbono>) => onChange({ ...datosActuales.current, ...cambio });
  const cambiarComprobante = (cambio: Partial<DatosFormularioAbono>) => cambiar({ ...cambio, avisoDeRepetido: null });
  const lineaElegida = vigentes.find((linea) => linea.id === datos.lineaId);
  const monto = Number(datos.monto);
  const pagoSuperaSaldo = lineaElegida?.porCobrarUsd != null && Number.isFinite(monto) && monto > lineaElegida.porCobrarUsd;
  useEffect(() => {
    if (datosDelPadre.confirmarSobrepago !== pagoSuperaSaldo) onChange({ ...datos, confirmarSobrepago: pagoSuperaSaldo });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pagoSuperaSaldo]);
  return <>
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">¿Qué SKU está pagando?</legend>
      {cargandoSku ? <p className="text-sm text-muted-foreground">Cargando SKUs…</p> : null}
      {!cargandoSku && errorSku ? <p className="text-sm text-tono-peligro">{errorSku}</p> : null}
      {!cargandoSku && !errorSku && vigentes.length > 0 ? <div className="flex gap-2">
        <select
          className={`${claseInput} flex-1`}
          value={datos.lineaId ?? ""}
          disabled={ticketDeshabilitado}
          required
          onChange={(e) => cambiar({ lineaId: e.target.value })}
        >
          <option value="">Elige un SKU</option>
          {vigentes.map((linea) => <option key={linea.id} value={linea.id}>{linea.skuNombre} · {linea.cohorte} · {linea.porCobrarUsd == null ? "por cobrar —" : (linea.sobrepagoUsd > 0 ? `sobrepago ${usd(linea.sobrepagoUsd)}` : `por cobrar ${usd(linea.porCobrarUsd)}`)}</option>)}
        </select>
        {skusActivos.length > 0 && !ticketDeshabilitado ? <Button type="button" variant="outline" size="icon" aria-label="Agregar otro SKU" title="Agregar otro SKU" onClick={() => {
          setReemplazaLineaId(propuestas[0]?.id ?? null);
          setAgregando(true);
        }}><Plus /></Button> : null}
      </div> : null}
      {!cargandoSku && !errorSku && vigentes.length === 0 && skusActivos.length > 0 ? <p className="text-sm">Este deal no tiene SKU. Agrega el que está pagando.</p> : null}
      {!cargandoSku && !errorSku && vigentes.length === 0 && skusActivos.length === 0 ? <p className="text-sm text-tono-alerta">Este programa no tiene SKUs activos.</p> : null}
      {ticketDeshabilitado ? <p className="text-xs text-tono-alerta">{motivoTicketDeshabilitado}</p> : null}
      {!cargandoSku && !errorSku && skusActivos.length > 0 && (agregando || vigentes.length === 0) ? <div className="space-y-3">
        {propuestas.length > 0 && repetidasDelSkuNuevo === 0 ? <EleccionDeReemplazo propuestas={propuestas} value={reemplazaLineaId} onChange={setReemplazaLineaId} /> : null}
        <div className="flex gap-2">
          <select className={claseInput} value={skuNuevo} onChange={(e) => setSkuNuevo(e.target.value)}>{skusActivos.map((sku) => <option key={sku.id} value={sku.id}>{sku.nombre} · {sku.codigo}</option>)}</select>
          <Button type="button" size="sm" disabled={!skuNuevo || asignando} onClick={() => {
            const repetido = repetidasDelSkuNuevo > 0;
            const sku = skusActivos.find((fila) => fila.id === skuNuevo);
            if (repetido && sku && !window.confirm(preguntaDeSkuRepetido(sku, repetidasDelSkuNuevo))) return;
            iniciarAsignacion(async () => {
              const resultado = await asignarSkuAccion({
                dealId, skuId: skuNuevo, confirmarRepetido: repetido,
                ...(repetido ? {} : { reemplazaLineaId: reemplazaLineaId ?? undefined }),
              });
              if (!resultado.ok) { toast.error(resultado.error); return; }
              toast.success("SKU agregado");
              router.refresh();
              setAgregando(false);
              setReemplazaLineaId(null);
              setSkuRecienAgregado(skuNuevo);
              setVersionSku((v) => v + 1);
            });
          }}>Agregar</Button>
          {vigentes.length > 0 ? <Button type="button" variant="ghost" size="sm" onClick={() => {
            setAgregando(false);
            setReemplazaLineaId(null);
          }}>Cancelar</Button> : null}
        </div>
      </div> : null}
      {!cargandoSku && !errorSku && opcionesSku && (agregando || vigentes.length === 0) ? (opcionesSku.rutaCatalogoSkus
        ? <Enlace precarga="nunca" href={opcionesSku.rutaCatalogoSkus} className="inline-block text-xs text-marca-texto underline-offset-2 hover:underline">¿Falta el SKU? Créalo en el catálogo</Enlace>
        : <p className="text-xs text-muted-foreground">¿Falta el SKU? Pídele a gerencia que lo cree.</p>) : null}
    </fieldset>
    <div className="grid grid-cols-2 gap-3">
      <Campo etiqueta="Fecha del pago">
        <input type="date" className={claseInput} value={datos.fecha} onChange={(e) => cambiar({ fecha: e.target.value })} />
      </Campo>
      <Campo etiqueta={`Monto (${datos.moneda || moneda})`}>
        <input
          className={`${claseInput} cifra`}
          inputMode="decimal"
          value={datos.monto}
          onChange={(e) => cambiar({ monto: e.target.value })}
          placeholder="750.00"
        />
      </Campo>
    </div>
    {pagoSuperaSaldo && lineaElegida && lineaElegida.porCobrarUsd != null ? <AjusteValorVendido
      key={`${lineaElegida.id}:${datos.monto}`}
      dealId={dealId}
      lineaId={lineaElegida.id}
      monto={monto}
      porCobrarUsd={lineaElegida.porCobrarUsd - lineaElegida.sobrepagoUsd}
      valorVendidoUsd={lineaElegida.valorVendidoUsd}
      alActualizar={() => setVersionSku((v) => v + 1)}
    /> : null}
    <Campo etiqueta="Plataforma de pago">
      <ControlPlataforma
        dealId={dealId}
        plataformas={plataformas}
        value={datos.plataformaId}
        onValueChange={(plataformaId) => cambiar({ plataformaId })}
      />
    </Campo>
    <Campo etiqueta="Comprobante (link o archivo)" ayuda={`${datos.subidaFallo ? "" : "Obligatorio. "}Sube el archivo o pega un link. ${AYUDA_ENLACE_COMPROBANTE}`}>
      <div className="space-y-3">
        <input type="url" className={claseInput} value={datos.comprobanteUrl} onChange={(e) => cambiarComprobante({ comprobanteUrl: e.target.value })} placeholder="https://…" />
        {datos.archivoId ? <div className="flex items-center gap-2">
          <span className="text-sm">Archivo listo</span>
          <Button type="button" size="xs" variant="ghost" onClick={() => cambiarComprobante({ archivoId: null })}>Quitar</Button>
        </div> : <SubirArchivo
          pedirSubida={(meta) => pedirSubidaParaAbonoAccion({ dealId, ...meta })}
          alSubir={(archivoId) => cambiarComprobante({ archivoId, subidaFallo: false })}
          alFallarSubida={() => cambiar({ subidaFallo: true })}
        />}
      </div>
    </Campo>
    {datos.subidaFallo && !datos.archivoId && !datos.comprobanteUrl.trim()
      ? <p role="status" className="text-sm text-tono-alerta">No se pudo subir. Puedes registrar el pago sin comprobante y agregarlo después: queda con alerta.</p>
      : null}
    {datos.avisoDeRepetido ? <p role="alert" className="text-sm text-tono-alerta">{datos.avisoDeRepetido}</p> : null}
  </>;
}

function AjusteValorVendido({ dealId, lineaId, monto, porCobrarUsd, valorVendidoUsd, alActualizar }: {
  dealId: string;
  lineaId: string;
  monto: number;
  porCobrarUsd: number;
  valorVendidoUsd: number;
  alActualizar: () => void;
}) {
  const router = useRouter();
  const sugerido = Math.round((valorVendidoUsd + monto - porCobrarUsd + Number.EPSILON) * 100) / 100;
  const [nuevoValor, setNuevoValor] = useState(String(sugerido));
  const [actualizando, iniciarActualizacion] = useTransition();
  const valor = Number(nuevoValor);

  return <div className="space-y-2 text-sm text-tono-alerta">
    {porCobrarUsd < 0
      ? <p>Este SKU ya tiene un sobrepago de {saldoLegible(porCobrarUsd, "USD").valor}: este pago lo aumenta en {usd(monto)}. Si el precio acordado es otro, cambia el valor vendido.</p>
      : <p>El pago supera lo que falta por cobrar de este SKU ({usd(porCobrarUsd)}): se registrará con un sobrepago de {usd(monto - porCobrarUsd)}. Si el precio acordado es otro, cambia el valor vendido.</p>}
    <div className="flex items-center gap-2">
      <input
        type="number"
        className={`${claseInput} cifra`}
        min="0"
        step="0.01"
        aria-label="Nuevo valor vendido"
        value={nuevoValor}
        onChange={(evento) => setNuevoValor(evento.target.value)}
      />
      <Button type="button" size="sm" disabled={actualizando || !Number.isFinite(valor) || valor < 0} onClick={() => iniciarActualizacion(async () => {
        const resultado = await editarValorLineaAccion({ dealId, lineaId, valorVendidoUsd: valor });
        if (!resultado.ok) { toast.error(resultado.error); return; }
        toast.success("Valor vendido actualizado");
        router.refresh();
        alActualizar();
      })}>Cambiar valor vendido</Button>
    </div>
  </div>;
}

export function ControlPlataforma({ dealId, plataformas: plataformasIniciales, value, onValueChange }: {
  dealId: string;
  plataformas: Plataforma[];
  value: string | null;
  onValueChange: (value: string) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState("");
  const [plataformas, setPlataformas] = useState(plataformasIniciales);
  const [error, setError] = useState<string | null>(null);
  const [creando, iniciarCreacion] = useTransition();
  const buscado = texto.trim();
  const clave = buscado.toLocaleLowerCase("es");
  const filtradas = plataformas.filter((p) => p.nombre.toLocaleLowerCase("es").includes(clave));
  const coincidenciaExacta = plataformas.some((p) => p.nombre.trim().toLocaleLowerCase("es") === clave);
  const seleccionada = plataformas.find((p) => p.id === value);

  function elegir(id: string) {
    onValueChange(id);
    setError(null);
    setTexto("");
    setAbierto(false);
  }

  function crear() {
    if (buscado.length < 2 || coincidenciaExacta) return;
    setError(null);
    iniciarCreacion(async () => {
      const resultado = await crearPlataformaParaAbonoAccion({ dealId, nombre: buscado });
      if (!resultado.ok) return setError(resultado.error);
      setPlataformas((actuales) => actuales.some((p) => p.id === resultado.plataforma.id)
        ? actuales
        : [...actuales, resultado.plataforma].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")));
      elegir(resultado.plataforma.id);
    });
  }

  return (
    <Popover open={abierto} onOpenChange={setAbierto}>
      <PopoverTrigger render={<Button type="button" variant="outline" className="w-full justify-between font-normal" aria-required="true" />}>
        <span className={seleccionada ? "truncate" : "truncate text-muted-foreground"}>{seleccionada?.nombre ?? "Elige una plataforma"}</span>
        <span aria-hidden>⌄</span>
      </PopoverTrigger>
      <PopoverContent className="w-(--anchor-width) p-2" aria-label="Elegir plataforma de pago">
        <div className="space-y-2">
          <Input autoFocus value={texto} onChange={(e) => { setTexto(e.target.value); setError(null); }} placeholder="Buscar o crear plataforma" aria-label="Nombre de la plataforma" />
          <div className="max-h-48 space-y-1 overflow-y-auto">
            {filtradas.map((p) => <Button key={p.id} type="button" size="sm" variant={value === p.id ? "secondary" : "ghost"} className="w-full justify-start" onClick={() => elegir(p.id)}>{p.nombre}</Button>)}
            {buscado.length >= 2 && !coincidenciaExacta ? <Button type="button" size="sm" variant="ghost" className="w-full justify-start" disabled={creando} onClick={crear}>{creando ? "Creando…" : `Crear «${buscado}»`}</Button> : null}
          </div>
          {error ? <p className="text-xs text-tono-peligro">{error}</p> : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}
