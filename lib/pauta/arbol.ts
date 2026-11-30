import type { ArbolDePauta } from "@/lib/atribucion/emparejar";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { objetosDePautaDeProgramas } from "@/lib/pauta/objetos-del-programa";

function arbolDesdeFilas(filas: {
  idMeta: string;
  nivel: "campana" | "conjunto" | "anuncio";
  padreIdMeta: string | null;
  nombre: string;
}[]): ArbolDePauta {
  const conjuntos = new Map(
    filas.filter((fila) => fila.nivel === "conjunto" && fila.padreIdMeta)
      .map((fila) => [fila.idMeta, fila.padreIdMeta!]),
  );
  return {
    campanas: filas.filter((fila) => fila.nivel === "campana")
      .map((fila) => ({ id: fila.idMeta, nombre: fila.nombre })),
    anuncios: filas.filter((fila) => fila.nivel === "anuncio" && fila.padreIdMeta)
      .flatMap((fila) => {
        const campanaId = conjuntos.get(fila.padreIdMeta!);
        return campanaId
          ? [{ id: fila.idMeta, conjuntoId: fila.padreIdMeta!, campanaId }]
          : [];
      }),
    conjuntos: [...conjuntos].map(([id, campanaId]) => ({ id, campanaId })),
  };
}

/** Árboles de Meta armados desde objetos ya leídos (quien también necesita los objetos no lee dos veces). */
export function arbolesDesdeObjetos(
  objetosPorPrograma: ReadonlyMap<string, Parameters<typeof arbolDesdeFilas>[0]>,
): Map<string, ArbolDePauta> {
  return new Map([...objetosPorPrograma].map(([programId, filas]) => [programId, arbolDesdeFilas(filas)]));
}

/** Proyección mínima de los árboles de Meta. */
export async function arbolesDePauta(db: Db, programIds: string[]): Promise<Map<string, ArbolDePauta>> {
  if (programIds.length === 0) return new Map();
  return arbolesDesdeObjetos(await objetosDePautaDeProgramas(db, programIds));
}

/** Proyección mínima del árbol de Meta que consume el emparejador de atribución. */
export async function arbolDePauta(db: Db, programId: string): Promise<ArbolDePauta> {
  return unaVezPorSolicitud(db, claveDe("arbolDePauta", programId), async () =>
    (await arbolesDePauta(db, [programId])).get(programId)!);
}
