import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { enlacesPago, programs, skus } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp, ErrorDeCampo } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import { esquemaUrlHttps } from "@/lib/enlaces/guardados";
import { codigoOff, enlacesQueRecibenCompras } from "@/lib/pagos/traducir";
import { asociarPrograma, type OpcionesDeEscrituraDePagos } from "./plataformas";
import { moldeDeCatalogo, type FilaCatalogo } from "./molde";
import { exigirVigente, reemplazarVersionado, type FilaVersionada } from "./versionar";
import { exigirAccesoAlPrograma, type ActorConAcceso } from "./acceso-programa";
import { MONEDAS } from "@/lib/monedas";

/**
 * Enlaces de pago como links (ADR 0017, ADR 0012), sobre el molde de catalogo.
 *
 * Un enlace de pago es un link ya generado (PayPal y demas) con el MONTO y la
 * MONEDA que cobra. La moneda vive al lado del monto y nunca se convierte en
 * silencio (restriccion dura de AGENTS.md): los links se generan a mano segun la
 * TRM del momento, asi que el monto es el que cobra ese link y nada mas.
 *
 * Igual que un recurso tiene `vigente` + `reemplazaA` y la misma operacion
 * `reemplazar(id, nuevaUrl)`: crear la fila nueva vigente y bajar la anterior sin
 * borrarla.
 *
 * El monto se recibe como texto (la columna es `numeric`, que Drizzle mapea a
 * string): un monto POSITIVO con hasta dos decimales, igual que en
 * `lib/abonos/esquema.ts`. Nunca pasa por un float.
 */

/**
 * Monedas admitidas. Instancia NO: el codigo no crece con monedas, son un tipo fijo.
 * Viven en `lib/monedas.ts` (una sola definicion, importable desde el cliente) y se
 * reexportan aca para no romper a quien ya las importaba de este modulo.
 */

/** id: uuid o error de validacion (400). */
const esquemaId = z.string().uuid("El identificador no es válido.");

/** El unico esquema zod de un enlace de pago. */
export const esquemaEnlacePago = z.object({
  programId: z.string().uuid("Programa inválido."),
  plataformaId: z.string().uuid("Plataforma inválida."),
  nombre: z.string().trim().min(1, "El nombre es obligatorio.").max(80, "El nombre puede tener máximo 80 caracteres."),
  monto: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "El monto va sin separador de miles y con punto para los decimales (por ejemplo 1200 o 1200.50).")
    .refine((v) => Number(v) > 0, "El monto debe ser mayor que cero.")
    // La columna es numeric(12,2): diez enteros y dos decimales.
    .refine((v) => !(Number(v) >= 1e10), "El monto es demasiado grande: máximo 10 dígitos antes del punto."),
  moneda: z.enum(MONEDAS).default("USD"),
  url: esquemaUrlHttps(),
  /**
   * El SKU que vende el enlace (ADR 0151 punto 7). Ausente no lo toca al editar; nulo lo quita. Debe ser del mismo
   * programa: lo revisa `exigirSkuDelPrograma` con un mensaje claro, y lo garantiza la FK compuesta de la base.
   */
  skuId: z.string().uuid("SKU inválido.").nullable().optional(),
});

/** Entrada de un enlace de pago (lo que el llamador escribe). */
export type EntradaEnlacePago = z.input<typeof esquemaEnlacePago>;

/** Un enlace de pago tal como lo ve el llamador. */
export interface EnlacePagoVista extends FilaCatalogo {
  programId: string;
  plataformaId: string;
  nombre: string;
  monto: string;
  moneda: string;
  url: string;
  vigente: boolean;
  reemplazaA: string | null;
  skuId: string | null;
}

/** Columnas de `enlaces_pago` que el molde administra al crear/editar. */
type CamposEnlacePago = {
  programId: string;
  plataformaId: string;
  nombre: string;
  monto: string;
  moneda: string;
  url: string;
  skuId?: string | null;
};

/** Valida el id como uuid; un id invalido sale como ErrorDeApp 400, nunca como 500. */
function idValido(id: string): string {
  const parsed = esquemaId.safeParse(id);
  if (!parsed.success) {
    throw new ErrorDeApp(parsed.error.issues[0]?.message ?? "Identificador inválido.", 400);
  }
  return parsed.data;
}

/** Molde sobre `enlaces_pago`. Recibe la base por inyeccion. */
function moldeEnlaces(db: Db) {
  return moldeDeCatalogo<CamposEnlacePago>(
    {
      tabla: enlacesPago,
      nombreTabla: "enlaces_pago",
      esquema: esquemaEnlacePago as unknown as z.ZodType<CamposEnlacePago>,
      etiqueta: (fila) => `${fila.nombre} · ${fila.monto} ${fila.moneda}`,
      nombreEntidad: "un enlace de pago",
    },
    db,
  );
}

/** Quien realiza la operacion: su id (para `change_log`) y su rol de vista (ADR 0028). */
export type Actor = ActorConAcceso;

/** Mensaje 403 propio de los enlaces de pago. */
const NEGADO_ENLACE = "No puedes gestionar enlaces de pago de un programa donde no vendes.";

/** Enlaza la regla de acceso compartida con el mensaje propio de los enlaces de pago. */
function exigirAcceso(db: Db, actor: Actor, programId: string): Promise<void> {
  return exigirAccesoAlPrograma(db, actor, programId, NEGADO_ENLACE);
}

/**
 * Un enlace solo vende un SKU de su propio programa (ADR 0125): el 400 llega antes que la FK de la base. Y solo se le
 * asigna un SKU activo: el enlace decide a qué SKU va cada compra (ADR 0151 punto 7), y un SKU inactivo ya no se vende.
 * El que el enlace YA tiene (`skuActual`) se puede conservar aunque se haya desactivado después, y quitarlo siempre vale.
 */
async function exigirSkuDelPrograma(
  db: Db,
  skuId: string | null | undefined,
  programId: string,
  skuActual: string | null = null,
): Promise<void> {
  if (!skuId) return;
  const [sku] = await db.select({ activo: skus.activo }).from(skus)
    .where(and(eq(skus.id, skuId), eq(skus.programId, programId)));
  if (!sku) throw new ErrorDeCampo("El SKU elegido no existe en el programa del enlace.", 400, "skuId");
  if (!sku.activo && skuId !== skuActual) {
    throw new ErrorDeCampo("El SKU elegido está inactivo: actívalo o elige otro.", 400, "skuId");
  }
}

/** Lee un enlace de pago por id (sin filtrar por activo), para conocer su programa. */
async function leerEnlace(db: Db, id: string): Promise<EnlacePagoVista | undefined> {
  const [fila] = await db.select().from(enlacesPago).where(eq(enlacesPago.id, id)).limit(1);
  return fila as EnlacePagoVista | undefined;
}

/**
 * Escribe un enlace con el programa tomado: los cambios a los enlaces de un programa van uno detrás del otro, así que lo
 * que cada uno revisa (que siga vigente, que su oferta no choque) sigue siendo cierto cuando escribe.
 */
function conLosEnlacesTomados<T>(db: Db, programId: string, escribir: (tx: Db) => Promise<T>): Promise<T> {
  return db.transaction(async (txBase) => {
    const tx = txBase as Db;
    await tx.select({ id: programs.id }).from(programs).where(eq(programs.id, programId)).for("no key update");
    return escribir(tx);
  });
}

/** Cambia un enlace que existe: acceso a su programa, enlaces tomados y la fila releída, que debe seguir vigente. */
async function cambiarEnlace(
  db: Db,
  actor: Actor,
  id: string,
  escribir: (tx: Db, actual: EnlacePagoVista) => Promise<unknown>,
): Promise<EnlacePagoVista> {
  const objetivoId = idValido(id);
  const visto = await leerEnlace(db, objetivoId);
  if (!visto) throw new ErrorDeApp("No existe un enlace de pago con ese id.", 404);
  await exigirAcceso(db, actor, visto.programId);
  return conLosEnlacesTomados(db, visto.programId, async (tx) => {
    const actual = (await leerEnlace(tx, objetivoId))!;
    exigirVigente(actual);
    return (await escribir(tx, actual)) as EnlacePagoVista;
  });
}

/**
 * Una compra de Hotmart se reconoce solo por la oferta (`off=`) de su enlace: dos enlaces vivos con la misma oferta y
 * distinto SKU la mandarían a cualquiera de los dos. Se revisa el enlace ya escrito, dentro de su transacción, así que el
 * que se reemplaza ya no cuenta; sin SKU cuenta como distinto.
 */
async function exigirOfertaSinAmbiguedad(tx: Db, escrito: EnlacePagoVista): Promise<void> {
  const oferta = codigoOff(escrito.url);
  if (!oferta) return;
  const vivos = await enlacesQueRecibenCompras(tx, escrito.programId);
  if (!vivos.some((enlace) => enlace.id === escrito.id)) return;
  const otro = vivos.find((enlace) => enlace.id !== escrito.id && codigoOff(enlace.url) === oferta && enlace.skuId !== escrito.skuId);
  if (!otro) return;
  throw new ErrorDeApp(
    `El enlace «${otro.nombre}» (${otro.url}) usa la misma oferta de Hotmart (off=${oferta}) ${otro.skuId ? "con otro SKU" : "y está sin SKU"}: ` +
      `el CRM no sabría a cuál llevar cada compra. Los dos deben vender el mismo SKU. Para cambiarlo, retira «${otro.nombre}», ` +
      "guarda este y, si lo sigues necesitando, créalo de nuevo con el mismo SKU.",
    409,
  );
}

/**
 * Crea un enlace de pago vigente. El actor debe poder gestionar el programa destino
 * (administrador siempre; closer solo en sus programas activos). Un enlace de pago
 * SIEMPRE es de un programa (no hay global), asi que no aplica la asimetria del
 * recurso global.
 */
export async function crearEnlacePago(
  db: Db,
  actor: Actor,
  input: EntradaEnlacePago,
  opciones: OpcionesDeEscrituraDePagos = {},
): Promise<EnlacePagoVista> {
  return normalizando(async () => {
    const datos = esquemaEnlacePago.parse(input);
    await exigirAcceso(db, actor, datos.programId);
    await exigirSkuDelPrograma(db, datos.skuId, datos.programId);
    return conLosEnlacesTomados(db, datos.programId, async (tx) => {
      const fila = (await moldeEnlaces(tx).crear(actor.id, datos as unknown as CamposEnlacePago, opciones.origen)) as EnlacePagoVista;
      await exigirOfertaSinAmbiguedad(tx, fila);
      // El vinculo plataforma-programa es dato propio, no derivado de esta tabla
      // (ADR 0034), asi que crear un enlace lo escribe si falta: si no, la plataforma
      // que el closer acaba de usar para cobrar NO le saldria en el selector del abono
      // de ese mismo programa. `asociarPrograma` es idempotente y ya verifico el acceso.
      await asociarPrograma(tx, actor, datos.plataformaId, datos.programId, opciones);
      return fila;
    });
  });
}

/**
 * Reemplaza la URL de un enlace de pago conservando el historial (ADR 0017). Misma
 * logica que un recurso; vive en `versionar.ts`. Requiere acceso al programa.
 */
export async function reemplazarEnlacePago(
  db: Db,
  actor: Actor,
  id: string,
  nuevaUrl: string,
  opciones: OpcionesDeEscrituraDePagos = {},
): Promise<EnlacePagoVista> {
  return normalizando(async () => {
    const url = esquemaUrlHttps().parse(nuevaUrl);
    return cambiarEnlace(db, actor, id, async (tx, actual) => {
      const fila = (await reemplazarVersionado({
        db: tx,
        tabla: enlacesPago,
        nombreTabla: "enlaces_pago",
        nombreEntidad: "un enlace de pago",
        etiqueta: (f: FilaVersionada) => `${String(f.nombre)} · ${f.monto} ${f.moneda}`,
        userId: actor.id,
        id: actual.id,
        nuevaUrl: url,
        origen: opciones.origen,
      })) as unknown as EnlacePagoVista;
      await exigirOfertaSinAmbiguedad(tx, fila);
      return fila;
    });
  });
}

/** Desactiva un enlace de pago vigente (no lo borra). Requiere acceso al programa. */
export async function desactivarEnlacePago(
  db: Db,
  actor: Actor,
  id: string,
  opciones: OpcionesDeEscrituraDePagos = {},
): Promise<EnlacePagoVista> {
  return normalizando(() =>
    cambiarEnlace(db, actor, id, (tx, actual) => moldeEnlaces(tx).desactivar(actor.id, actual.id, opciones.origen)));
}

/**
 * Elige (o quita, con nulo) el SKU que vende un enlace (ADR 0151 punto 7). Es la única edición del enlace que ofrece la
 * pantalla además de reemplazar la URL: cambia solo `sku_id`, nunca el monto ni la URL (esos se versionan con
 * `reemplazarEnlacePago`, ADR 0017), así que una petición forjada no puede mover el cobro por aquí. Pasa por el molde
 * (`change_log` del campo) y exige acceso al programa y que el SKU sea de ese programa.
 */
export async function asignarSkuDeEnlacePago(
  db: Db,
  actor: Actor,
  id: string,
  skuId: string | null,
  opciones: OpcionesDeEscrituraDePagos = {},
): Promise<EnlacePagoVista> {
  return normalizando(() =>
    cambiarEnlace(db, actor, id, async (tx, actual) => {
      const datos = esquemaEnlacePago.parse({
        programId: actual.programId,
        plataformaId: actual.plataformaId,
        nombre: actual.nombre,
        monto: actual.monto,
        moneda: actual.moneda,
        url: actual.url,
        skuId,
      });
      await exigirSkuDelPrograma(tx, datos.skuId, actual.programId, actual.skuId);
      const fila = (await moldeEnlaces(tx).editar(actor.id, actual.id, datos as unknown as CamposEnlacePago, opciones.origen)) as EnlacePagoVista;
      await exigirOfertaSinAmbiguedad(tx, fila);
      return fila;
    }));
}
