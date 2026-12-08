import { cache } from "react";
import { esEscrituraOFueraDeRequest } from "@/lib/auth/solicitud";
import { db as dbDeLaApp } from "@/lib/db";
import type { Db } from "@/lib/db/tipos";

type MemoriaDeSolicitud = Map<string, Promise<unknown>>;

interface DependenciasPorSolicitud {
  obtenerMemoria: () => MemoriaDeSolicitud;
  esLaBaseDeLaApp: (db: Db) => boolean;
  esEscritura: () => Promise<boolean>;
}

function valorEstable(valor: unknown): string {
  if (valor instanceof Date) return `"${valor.toISOString()}"`;
  if (Array.isArray(valor)) return `[${valor.map(valorEstable).sort().join(",")}]`;
  if (valor !== null && typeof valor === "object") {
    const entradas = Object.entries(valor as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([clave, contenido]) => `${JSON.stringify(clave)}:${valorEstable(contenido)}`);
    return `{${entradas.join(",")}}`;
  }
  if (valor === undefined) return "undefined";
  return JSON.stringify(valor) ?? String(valor);
}

/** Arma una clave estable; objetos ordenan campos y arreglos de ids ordenan sus valores. */
export function claveDe(...partes: unknown[]): string {
  return partes.map((parte) => typeof parte === "string" ? parte : valorEstable(parte)).join(":");
}

/** Fabrica comprobable del alcance de lecturas de un render. */
export function crearUnaVezPorSolicitud(dependencias: DependenciasPorSolicitud) {
  /** La memoria del render si esta lectura puede recordarse; `null` si va directo a la base. Una regla para las dos primitivas. */
  async function memoriaDe(db: Db): Promise<MemoriaDeSolicitud | null> {
    if (!dependencias.esLaBaseDeLaApp(db)) return null;
    try {
      if (await dependencias.esEscritura()) return null;
    } catch {
      return null;
    }
    try {
      return dependencias.obtenerMemoria();
    } catch {
      return null;
    }
  }

  async function unaVezPorSolicitud<T>(db: Db, clave: string, leer: () => Promise<T>): Promise<T> {
    const memoria = await memoriaDe(db);
    if (!memoria) return leer();

    const anterior = memoria.get(clave) as Promise<T> | undefined;
    if (anterior) return anterior;

    const promesa: Promise<T> = leer().catch((error: unknown) => {
      if (memoria.get(clave) === promesa) memoria.delete(clave);
      throw error;
    });
    memoria.set(clave, promesa);
    return promesa;
  }

  /**
   * Lee un CONJUNTO en una sola llamada a `leer` (438) y recuerda cada elemento con SU clave, la misma que usaría
   * `unaVezPorSolicitud` para leerlo solo. Así la memoria queda igual que si cada uno se hubiera leído aparte: quien
   * pida después un elemento suelto no vuelve a la base, y un conjunto que repite elementos solo lee los que faltan.
   * `leer` recibe los faltantes sin claves repetidas y devuelve un resultado por faltante, en su orden.
   */
  async function unaVezPorElemento<E, T>(
    db: Db,
    elementos: readonly E[],
    clave: (elemento: E) => string,
    leer: (faltantes: E[]) => Promise<T[]>,
  ): Promise<T[]> {
    // Un conjunto vacío no lee: una consulta sin elementos quedaría sin filtro.
    if (elementos.length === 0) return [];
    const memoria = await memoriaDe(db);
    if (!memoria) return leer([...elementos]);

    const claves = elementos.map(clave);
    const promesas = new Map<string, Promise<T>>();
    const faltantes: E[] = [];
    const clavesFaltantes: string[] = [];
    for (const [i, k] of claves.entries()) {
      if (promesas.has(k) || clavesFaltantes.includes(k)) continue;
      const anterior = memoria.get(k) as Promise<T> | undefined;
      if (anterior) {
        promesas.set(k, anterior);
        continue;
      }
      faltantes.push(elementos[i]);
      clavesFaltantes.push(k);
    }
    if (faltantes.length > 0) {
      const lote = leer(faltantes);
      for (const [j, k] of clavesFaltantes.entries()) {
        // Una promesa por elemento, con el mismo retiro ante rechazo que `unaVezPorSolicitud`.
        const promesa: Promise<T> = lote.then((resultados) => resultados[j]).catch((error: unknown) => {
          if (memoria.get(k) === promesa) memoria.delete(k);
          throw error;
        });
        memoria.set(k, promesa);
        promesas.set(k, promesa);
      }
    }
    return Promise.all(claves.map((k) => promesas.get(k)!));
  }

  function olvidarDeLaSolicitud(prefijo: string): void {
    let memoria: MemoriaDeSolicitud;
    try {
      memoria = dependencias.obtenerMemoria();
    } catch {
      return;
    }
    for (const clave of memoria.keys()) {
      if (clave.startsWith(prefijo)) memoria.delete(clave);
    }
  }

  return { unaVezPorSolicitud, unaVezPorElemento, olvidarDeLaSolicitud };
}

const obtenerMemoria = cache(() => new Map<string, Promise<unknown>>());
const porSolicitud = crearUnaVezPorSolicitud({
  obtenerMemoria,
  esLaBaseDeLaApp: (db) => db === dbDeLaApp,
  esEscritura: esEscrituraOFueraDeRequest,
});

export const unaVezPorSolicitud = porSolicitud.unaVezPorSolicitud;
export const unaVezPorElemento = porSolicitud.unaVezPorElemento;
export const olvidarDeLaSolicitud = porSolicitud.olvidarDeLaSolicitud;
