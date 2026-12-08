import { AREAS, NOMBRE_DE_AREA, type Area } from "@/lib/atribucion/canal";
import { PLATAFORMA_DE_PAUTA } from "@/lib/vocabulario-metricas";
import type { CortePauta } from "@/lib/queries/atribucion-de-pauta";

export const NIVELES_DE_CORTE = [
  { id: "canal", etiqueta: "Canal", resumen: "Canal" },
  { id: "cuenta_meta", etiqueta: "Cuenta de Meta", resumen: "Cuenta" },
  { id: "campana", etiqueta: "Campaña", resumen: "Campaña" },
  { id: "conjunto", etiqueta: "Conjunto", resumen: "Conjunto" },
  { id: "anuncio", etiqueta: "Anuncio", resumen: "Anuncio" },
] as const;

/**
 * «Ver solo › Canal» (420 fase 3) = la plataforma de origen del registro, que es el ÁREA que decide `resolverCanal` y el
 * emparejador (`lib/atribucion/canal.ts`: Paid, Orgánico, Referidos, Sin UTM). Paid es Meta: es la única plataforma de pauta.
 * El id del corte es el área misma; no hay otra clasificación ni comparación de textos.
 */
export function opcionesDeCorteDeCanal(): OpcionDeCorte[] {
  return AREAS.map((area) => ({ id: area, nivel: "canal" as const, idMeta: area,
    nombre: area === "paid" ? PLATAFORMA_DE_PAUTA : NOMBRE_DE_AREA[area] }));
}

/** El corte es una plataforma de origen (área), no un objeto del árbol de Meta. */
export const esCorteDeCanal = (corte: CortePauta | null | undefined): corte is CortePauta & { nivel: "canal"; id: Area } =>
  corte?.nivel === "canal";

/** Solo Meta tiene gasto: Orgánico, Referidos y Sin UTM no tienen inversión ni agendas de Meta (no es un 0, es no disponible). */
export const esCanalSinGasto = (corte: CortePauta | null | undefined): boolean => esCorteDeCanal(corte) && corte.id !== "paid";

/** El universo que dice la pantalla: Paid, salvo que «Ver solo › Canal» sea otra plataforma (su nombre). */
export const universoDelCorte = (corte: { nivel?: string; id?: string; nombre?: string } | null | undefined): string =>
  corte?.nivel === "canal" && corte.id !== "paid" && corte.nombre ? corte.nombre : "Paid";

/**
 * El nombre que la pantalla muestra del universo: con «Ver solo › Canal › Meta» dice «Meta» (el canal es la plataforma,
 * decisión del 18-nov y del 7-dic); sin corte o con un corte que no es de canal sigue «Paid». El ÁREA (filtro «Área» de
 * las explicaciones de cifra) sigue llamándose Paid: ese texto usa `universoDelCorte`.
 */
export const nombreVisibleDelCorte = (corte: { nivel?: string; id?: string; nombre?: string } | null | undefined): string =>
  corte?.nivel === "canal" && corte.id === "paid" ? PLATAFORMA_DE_PAUTA : universoDelCorte(corte);

/** El costo por agenda de hoy se guarda por campaña: conjunto, anuncio y los canales sin gasto no lo tienen. */
export const corteSinDetalleDeHoy = (corte: CortePauta | null | undefined): boolean =>
  corte?.nivel === "conjunto" || corte?.nivel === "anuncio" || esCanalSinGasto(corte);

/**
 * Las lecturas de gasto por objeto de Meta (ROAS, fotos, costo por agenda) no conocen canales: Canal › Meta es TODO el gasto
 * y todos los registros de Paid, o sea la lectura sin corte. Otro canal sale tal cual (el ROAS lo deja vacío y el costo ya
 * se corta antes con `esCanalSinGasto`).
 */
export const corteSinElCanalMeta = (corte: CortePauta | null | undefined): CortePauta | null =>
  !corte || (esCorteDeCanal(corte) && !esCanalSinGasto(corte)) ? null : corte;

export interface OpcionDeCorte {
  id: string;
  nivel: CortePauta["nivel"];
  nombre: string;
  idMeta: string;
}
export interface CorteResuelto extends CortePauta {
  uuid: string;
  nombre: string;
  etiqueta: string;
}

/** Las opciones ya pertenecen exclusivamente al programa de la ruta. No acepta un UUID de otro nivel. */
export function resolverCorteDePauta(
  opciones: readonly OpcionDeCorte[], nivel: string | string[] | undefined, id: string | string[] | undefined,
): CorteResuelto | null {
  if (typeof nivel !== "string" || typeof id !== "string") return null;
  const opcion = opciones.find((o) => o.id === id && o.nivel === nivel);
  const tipo = NIVELES_DE_CORTE.find((n) => n.id === nivel);
  return opcion && tipo ? { nivel: opcion.nivel, id: opcion.idMeta, uuid: opcion.id,
    nombre: opcion.nombre, etiqueta: `${tipo.resumen} · ${opcion.nombre}` } : null;
}

export const ROTULO_DIAGNOSTICO_SIN_CORTE = "Todo el programa en el periodo: este diagnóstico no sigue «Ver solo».";
export const ROTULO_COSTO_NO_DISPONIBLE = "No disponible para este corte: el detalle de hoy se guarda por campaña";
export const ROTULO_COSTO_HISTORICO_NO_DISPONIBLE = "No disponible para este corte: el detalle se guarda por campaña";
export const ROTULO_GASTO_SOLO_META = "No disponible para este corte: el gasto solo existe para Meta";
