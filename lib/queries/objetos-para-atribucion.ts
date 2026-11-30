import type { Db } from "@/lib/db/tipos";
import { objetosDePautaDelPrograma } from "@/lib/pauta/objetos-del-programa";

export async function objetosParaAtribucionDePauta(db: Db, programId: string) {
  return (await objetosDePautaDelPrograma(db, programId)).map(
    ({ idMeta, nombre, nivel, padreIdMeta, cuentaId }) => ({ idMeta, nombre, nivel, padreIdMeta, cuentaId }),
  );
}
