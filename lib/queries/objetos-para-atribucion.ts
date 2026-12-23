import type { Db } from "@/lib/db/tipos";
import { objetosDePautaDelPrograma, type ObjetoDePautaCacheado } from "@/lib/pauta/objetos-del-programa";

/** Lo que la atribución lee de un objeto de Meta; aparte para quien ya leyó los objetos de varios programas (438). */
export function objetoParaAtribucion({ idMeta, nombre, nivel, padreIdMeta, cuentaId, proposito }: ObjetoDePautaCacheado) {
  return { idMeta, nombre, nivel, padreIdMeta, cuentaId, proposito };
}

export async function objetosParaAtribucionDePauta(db: Db, programId: string) {
  return (await objetosDePautaDelPrograma(db, programId)).map((objeto) => objetoParaAtribucion(objeto));
}
