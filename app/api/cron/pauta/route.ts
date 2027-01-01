import { rutaDeCron } from "@/lib/auth/cron";
import { tokensMeta } from "@/lib/integraciones";
import { db } from "@/lib/db";
import { hoyEnBogota } from "@/lib/format";
import { sincronizarPauta } from "@/lib/pauta/sincronizar";
import { leerTrm } from "@/lib/trm/registrar";

export const runtime = "nodejs";
export const maxDuration = 300;

export const GET = rutaDeCron(async () => {
  const hoy = hoyEnBogota();
  let trm: Awaited<ReturnType<typeof leerTrm>> | { error: string };
  try {
    trm = await leerTrm(db, { hoy });
  } catch (error) {
    console.error("cron pauta: la TRM no se pudo leer", error);
    trm = { error: "No se pudo actualizar la TRM." };
  }
  const tokens = await tokensMeta(db);
  const resumen = await sincronizarPauta(db, {
    tokens,
    hoy,
    disparadaPor: "cron",
  });
  return { ...resumen, trm };
});
