"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import {
  crearSkuAccion,
  desactivarSkuAccion,
  editarSkuAccion,
  reactivarSkuAccion,
  type ResultadoAccion,
} from "@/app/(app)/p/[programa]/programa/acciones-programa";
import { codigoDeSku } from "@/lib/catalogo/codigo-de-sku";
import { DatoOVacio } from "@/components/dato-o-vacio";
import { fecha, pct, usd } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

interface SkuVista {
  sku: {
    id: string;
    nombre: string;
    codigo: string;
    precioListaUsd: string;
    comisionPorcentaje: string | null;
    cuentaComoCupo: boolean;
    predeterminado: boolean;
    activo: boolean;
    fechaInicioVentas: string | null;
    fechaCierreVentas: string | null;
    fechaInicioClases: string | null;
    metaCupos: number | null;
  };
  codigoCohorte: string;
}

interface BorradorSku {
  nombre: string;
  cohorteN: string;
  precioListaUsd: string;
  comisionPorcentaje: string;
  cuentaComoCupo: boolean;
  predeterminado: boolean;
  fechaInicioVentas: string;
  fechaCierreVentas: string;
  fechaInicioClases: string;
  metaCupos: string;
}

const NUEVO: BorradorSku = {
  nombre: "",
  cohorteN: "",
  precioListaUsd: "",
  comisionPorcentaje: "",
  cuentaComoCupo: false,
  predeterminado: false,
  fechaInicioVentas: "",
  fechaCierreVentas: "",
  fechaInicioClases: "",
  metaCupos: "",
};

/** Un error del servidor y el campo junto al que va; sin campo (o uno que el formulario no tiene), va al pie. */
interface ErrorDelFormulario {
  mensaje: string;
  campo?: string;
}

/** Los errores de la ventana van juntos debajo de las dos fechas: el cruce de periodos depende de ambas. */
const CAMPOS_DE_LA_VENTANA = new Set(["fechaInicioVentas", "fechaCierreVentas", "ventana"]);
const CAMPOS_CON_LUGAR = new Set(["nombre", "cohorteN", "precioListaUsd", "comisionPorcentaje", "cuentaComoCupo", "fechaInicioClases", "metaCupos"]);

function aErrorDelFormulario(resultado: { error: string; campo?: string }): ErrorDelFormulario {
  return { mensaje: resultado.error, campo: resultado.campo };
}

/** «4 ene 2027 al 26 feb 2027», o «—» si el SKU no tiene ventana (sin cupo se vende mientras esté activo). */
function textoDeVentana(inicio: string | null, cierre: string | null): string {
  return inicio && cierre ? `${fecha(inicio)} al ${fecha(cierre)}` : "—";
}

const claseInput =
  "h-8 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function numeroDeCohorte(codigo: string): number {
  return Number(/^C(\d+)$/.exec(codigo)?.[1] ?? 0);
}

/**
 * La ventana, el inicio de clases y la meta son del SKU (ADR 0151 punto 1): se mandan siempre y la edición conserva
 * los que ya tenía. Sin cupo no hay meta (el campo ni se ve), así que no se manda aunque quede escrita en el borrador.
 */
function aEntrada(programId: string, borrador: BorradorSku) {
  return {
    programId,
    nombre: borrador.nombre,
    cohorteN: borrador.cohorteN,
    precioListaUsd: borrador.precioListaUsd,
    comisionPorcentaje: borrador.comisionPorcentaje,
    cuentaComoCupo: borrador.cuentaComoCupo,
    predeterminado: borrador.predeterminado,
    fechaInicioVentas: borrador.fechaInicioVentas,
    fechaCierreVentas: borrador.fechaCierreVentas,
    fechaInicioClases: borrador.fechaInicioClases,
    metaCupos: borrador.cuentaComoCupo ? borrador.metaCupos : null,
  };
}

export function SkusDelPrograma({
  slug,
  programId,
  skus,
  nombres,
  codigosDeCohorte,
}: {
  slug: string;
  programId: string;
  skus: SkuVista[];
  nombres: string[];
  codigosDeCohorte: string[];
}) {
  const router = useRouter();
  const [pendiente, startTransition] = useTransition();
  const [creando, setCreando] = useState(false);
  const [editando, setEditando] = useState<SkuVista | null>(null);
  const [borradorNuevo, setBorradorNuevo] = useState<BorradorSku>(NUEVO);
  const [errorNuevo, setErrorNuevo] = useState<ErrorDelFormulario | null>(null);

  const cohortesExistentes = new Set(codigosDeCohorte.map(numeroDeCohorte));
  const n = Number(borradorNuevo.cohorteN);
  const cohorteNueva = Number.isInteger(n) && n > 0 && !cohortesExistentes.has(n);
  const codigo = borradorNuevo.nombre.trim() && n > 0
    ? codigoDeSku(slug, borradorNuevo.nombre, n)
    : null;

  function abrirNuevo(abierto: boolean) {
    setCreando(abierto);
    setErrorNuevo(null);
    if (abierto) setBorradorNuevo(NUEVO);
  }

  function guardarNuevo() {
    setErrorNuevo(null);
    startTransition(async () => {
      const resultado = await crearSkuAccion(slug, aEntrada(programId, borradorNuevo));
      if (!resultado.ok) {
        setErrorNuevo(aErrorDelFormulario(resultado));
        return;
      }
      toast.success(
        "heredado" in resultado
          ? `SKU creado. Heredó de ${resultado.heredado.desde}: ${resultado.heredado.metricas.join(", ")}. Corrígelos en Objetivos.`
          : "SKU creado",
      );
      setCreando(false);
      router.refresh();
    });
  }

  function cambiarEstado(accion: () => Promise<ResultadoAccion>, mensaje: string) {
    startTransition(async () => {
      const resultado = await accion();
      if (!resultado.ok) {
        toast.error("No se pudo guardar", { description: resultado.error });
        return;
      }
      toast.success(mensaje);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Dialog open={creando} onOpenChange={abrirNuevo}>
          <DialogTrigger render={<Button size="sm" />}>
            <Plus className="size-4" />
            Nuevo SKU
          </DialogTrigger>
          <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-2xl overflow-y-auto">
            <DialogTitle>Nuevo SKU</DialogTitle>
            <DialogDescription>Crea el SKU y, si hace falta, también su cohorte.</DialogDescription>
            <FormularioSku
              borrador={borradorNuevo}
              setBorrador={setBorradorNuevo}
              nombres={nombres}
              cohorteBloqueada={false}
              cohorteNueva={cohorteNueva}
              codigo={codigo}
              error={errorNuevo}
              pendiente={pendiente}
              onCancelar={() => setCreando(false)}
              onGuardar={guardarNuevo}
            />
          </DialogContent>
        </Dialog>
      </div>

      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-left text-sm">
          <thead className="border-b text-xs text-muted-foreground">
            <tr>
              {["Nombre", "Cohorte", "Código", "Precio USD", "% comisión", "Ventana de ventas", "Inicio de clases", "Meta de cupos"].map((titulo) => (
                <th key={titulo} className="px-3 py-2 font-medium">{titulo}</th>
              ))}
              <th className="px-3 py-2 text-right font-medium">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {skus.length === 0 ? (
              <tr><td colSpan={9} className="px-3 py-4 text-muted-foreground">Este programa todavía no tiene SKUs.</td></tr>
            ) : skus.map((fila) => (
              <tr key={fila.sku.id} className={!fila.sku.activo ? "opacity-50" : undefined}>
                <td className="px-3 py-3">
                  <span className="font-medium">{fila.sku.nombre}</span>
                  {fila.sku.predeterminado ? <Badge variant="secondary" className="ml-2">Predeterminado</Badge> : null}
                  {!fila.sku.activo ? <Badge variant="outline" className="ml-2">Inactivo</Badge> : null}
                </td>
                <td className="px-3 py-3">{fila.codigoCohorte}</td>
                <td className="px-3 py-3 font-mono text-xs">{fila.sku.codigo}</td>
                <td className="cifra px-3 py-3 whitespace-nowrap">{usd(Number(fila.sku.precioListaUsd))}</td>
                <td className="cifra px-3 py-3"><DatoOVacio valor={fila.sku.comisionPorcentaje === null ? null : Number(fila.sku.comisionPorcentaje)}>{(v) => pct(v / 100, Number.isInteger(v) ? 0 : 1)}</DatoOVacio></td>
                <td className="cifra px-3 py-3 whitespace-nowrap">{textoDeVentana(fila.sku.fechaInicioVentas, fila.sku.fechaCierreVentas)}</td>
                <td className="cifra px-3 py-3 whitespace-nowrap">{fila.sku.fechaInicioClases ? fecha(fila.sku.fechaInicioClases) : "—"}</td>
                <td className="cifra px-3 py-3 whitespace-nowrap">
                  {fila.sku.cuentaComoCupo
                    ? fila.sku.metaCupos === null ? "—" : `${fila.sku.metaCupos} cupos`
                    : <span className="text-muted-foreground">No cuenta como cupo</span>}
                </td>
                <td className="px-3 py-3">
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" disabled={pendiente} onClick={() => setEditando(fila)}>Editar</Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={pendiente}
                      onClick={() => cambiarEstado(
                        () => fila.sku.activo ? desactivarSkuAccion(slug, fila.sku.id) : reactivarSkuAccion(slug, fila.sku.id),
                        fila.sku.activo ? "SKU desactivado" : "SKU reactivado",
                      )}
                    >
                      {fila.sku.activo ? "Desactivar" : "Reactivar"}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editando ? (
        <Dialog open onOpenChange={(abierto) => { if (!abierto) setEditando(null); }}>
          <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-2xl overflow-y-auto">
            <DialogTitle>Editar SKU</DialogTitle>
            <DialogDescription>La cohorte no cambia al editar un SKU.</DialogDescription>
            <EditarSku fila={editando} slug={slug} programId={programId} pendiente={pendiente} startTransition={startTransition} alCerrar={() => setEditando(null)} />
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

function EditarSku({ fila, slug, programId, pendiente, startTransition, alCerrar }: {
  fila: SkuVista;
  slug: string;
  programId: string;
  pendiente: boolean;
  startTransition: (callback: () => Promise<void>) => void;
  alCerrar: () => void;
}) {
  const router = useRouter();
  const [error, setError] = useState<ErrorDelFormulario | null>(null);
  const [borrador, setBorrador] = useState<BorradorSku>({
    ...NUEVO,
    nombre: fila.sku.nombre,
    cohorteN: String(numeroDeCohorte(fila.codigoCohorte)),
    precioListaUsd: fila.sku.precioListaUsd,
    comisionPorcentaje: fila.sku.comisionPorcentaje ?? "",
    cuentaComoCupo: fila.sku.cuentaComoCupo,
    predeterminado: fila.sku.predeterminado,
    fechaInicioVentas: fila.sku.fechaInicioVentas ?? "",
    fechaCierreVentas: fila.sku.fechaCierreVentas ?? "",
    fechaInicioClases: fila.sku.fechaInicioClases ?? "",
    metaCupos: fila.sku.metaCupos === null ? "" : String(fila.sku.metaCupos),
  });

  return <FormularioSku
    borrador={borrador}
    setBorrador={setBorrador}
    nombres={[]}
    cohorteBloqueada
    cohorteNueva={false}
    codigo={codigoDeSku(slug, borrador.nombre, Number(borrador.cohorteN))}
    error={error}
    pendiente={pendiente}
    onCancelar={alCerrar}
    onGuardar={() => {
      setError(null);
      startTransition(async () => {
        const resultado = await editarSkuAccion(slug, fila.sku.id, aEntrada(programId, borrador));
        if (!resultado.ok) {
          setError(aErrorDelFormulario(resultado));
          return;
        }
        toast.success("SKU actualizado");
        alCerrar();
        router.refresh();
      });
    }}
  />;
}

function FormularioSku({ borrador, setBorrador, nombres, cohorteBloqueada, cohorteNueva, codigo, error, pendiente, onCancelar, onGuardar }: {
  borrador: BorradorSku;
  setBorrador: (valor: BorradorSku) => void;
  nombres: string[];
  cohorteBloqueada: boolean;
  cohorteNueva: boolean;
  codigo: string | null;
  error: ErrorDelFormulario | null;
  pendiente: boolean;
  onCancelar: () => void;
  onGuardar: () => void;
}) {
  const campo = (clave: keyof BorradorSku, valor: string | boolean) => setBorrador({ ...borrador, [clave]: valor });
  const conCupo = borrador.cuentaComoCupo;
  const errorDeVentana = error?.campo !== undefined && CAMPOS_DE_LA_VENTANA.has(error.campo) ? error.mensaje : null;
  const errorAlPie = error && !errorDeVentana && !(error.campo && CAMPOS_CON_LUGAR.has(error.campo)) ? error.mensaje : null;
  /** El mensaje del servidor bajo su campo. */
  const errorDe = (clave: string) => error?.campo === clave
    ? <span id={`error-${clave}`} role="alert" className="block text-xs text-destructive">{error.mensaje}</span>
    : null;
  /** Marca el control y lo une a su mensaje para quien usa lector de pantalla. */
  const invalido = (clave: string) => {
    const grupo = CAMPOS_DE_LA_VENTANA.has(clave) ? "ventana" : clave;
    const marcado = grupo === "ventana" ? errorDeVentana !== null : error?.campo === clave;
    return marcado ? { "aria-invalid": true, "aria-describedby": `error-${grupo}` } : {};
  };
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); onGuardar(); }}>
      <label className="space-y-1 text-sm"><span className="text-muted-foreground">Nombre</span><input list={nombres.length ? "nombres-sku" : undefined} value={borrador.nombre} onChange={(e) => campo("nombre", e.target.value)} required maxLength={80} className={claseInput} {...invalido("nombre")} />{errorDe("nombre")}</label>
      {nombres.length ? <datalist id="nombres-sku">{nombres.map((nombre) => <option key={nombre} value={nombre} />)}</datalist> : null}
      <label className="space-y-1 text-sm"><span className="text-muted-foreground">Cohorte N</span><input type="number" min={1} value={borrador.cohorteN} onChange={(e) => campo("cohorteN", e.target.value)} readOnly={cohorteBloqueada} required className={claseInput} {...invalido("cohorteN")} />{errorDe("cohorteN")}</label>
      <label className="space-y-1 text-sm"><span className="text-muted-foreground">Precio de lista USD</span><input inputMode="decimal" value={borrador.precioListaUsd} onChange={(e) => campo("precioListaUsd", e.target.value)} required className={claseInput} {...invalido("precioListaUsd")} />{errorDe("precioListaUsd")}</label>
      <label className="space-y-1 text-sm"><span className="text-muted-foreground">% de comisión</span><input inputMode="decimal" value={borrador.comisionPorcentaje} onChange={(e) => campo("comisionPorcentaje", e.target.value)} required className={claseInput} {...invalido("comisionPorcentaje")} />{errorDe("comisionPorcentaje")}</label>
      <div className="space-y-1 text-sm sm:col-span-2">
        <label className="flex items-center gap-2"><input type="checkbox" checked={conCupo} onChange={(e) => campo("cuentaComoCupo", e.target.checked)} {...invalido("cuentaComoCupo")} /> Cuenta como cupo</label>
        {errorDe("cuentaComoCupo")}
      </div>
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={borrador.predeterminado} onChange={(e) => campo("predeterminado", e.target.checked)} /> Predeterminado</label>
      {codigo ? <p className="text-sm text-muted-foreground sm:col-span-2">Código: <span className="font-mono">{codigo}</span></p> : null}
      {cohorteNueva ? <p className="text-sm font-medium sm:col-span-2">La cohorte C{borrador.cohorteN} es nueva: nace con este SKU.</p> : null}
      <label className="space-y-1 text-sm"><span className="text-muted-foreground">Inicio de ventas{conCupo ? "" : " (opcional)"}</span><input type="date" value={borrador.fechaInicioVentas} onChange={(e) => campo("fechaInicioVentas", e.target.value)} required={conCupo} className={claseInput} {...invalido("fechaInicioVentas")} /></label>
      <label className="space-y-1 text-sm"><span className="text-muted-foreground">Cierre de ventas{conCupo ? "" : " (opcional)"}</span><input type="date" value={borrador.fechaCierreVentas} onChange={(e) => campo("fechaCierreVentas", e.target.value)} required={conCupo} className={claseInput} {...invalido("fechaCierreVentas")} /></label>
      {errorDeVentana ? (
        <p id="error-ventana" role="alert" className="text-xs text-destructive sm:col-span-2">{errorDeVentana}</p>
      ) : !conCupo ? (
        <p className="text-xs text-muted-foreground sm:col-span-2">Sin ventana, este SKU se vende mientras esté activo.</p>
      ) : null}
      <label className="space-y-1 text-sm"><span className="text-muted-foreground">Inicio de clases</span><input type="date" value={borrador.fechaInicioClases} onChange={(e) => campo("fechaInicioClases", e.target.value)} className={claseInput} {...invalido("fechaInicioClases")} />{errorDe("fechaInicioClases")}</label>
      {conCupo ? (
        <label className="space-y-1 text-sm"><span className="text-muted-foreground">Meta de cupos</span><input type="number" min={0} step={1} inputMode="numeric" value={borrador.metaCupos} onChange={(e) => campo("metaCupos", e.target.value)} required className={claseInput} {...invalido("metaCupos")} />{errorDe("metaCupos")}</label>
      ) : null}
      {errorAlPie ? <p role="alert" className="text-sm text-destructive sm:col-span-2">{errorAlPie}</p> : null}
      <DialogFooter className="sm:col-span-2">
        <Button type="button" size="sm" variant="ghost" onClick={onCancelar}>Cancelar</Button>
        <Button type="submit" size="sm" disabled={pendiente}>{pendiente ? "Guardando…" : "Guardar"}</Button>
      </DialogFooter>
    </form>
  );
}
