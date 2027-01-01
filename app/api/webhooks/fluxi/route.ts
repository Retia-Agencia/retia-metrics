import { db } from "@/lib/db";
import { aplicarAvisoDeFluxi } from "@/lib/fluxi/citas";
import { leerAvisoDeFluxi, verificarFirmaFluxi } from "@/lib/fluxi/aviso";
import { recibirAviso } from "@/lib/ingesta/recepcion";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Los avisos de Fluxi, de toda la cuenta. Se guardan sin programa (591) y los de una cita se aplican (592). */
export async function POST(req: Request) {
  return recibirAviso(req, {
    db,
    origen: "fluxi",
    secreto: process.env.FLUXI_WEBHOOK_SECRET || null,
    verificar: verificarFirmaFluxi,
    leer: leerAvisoDeFluxi,
    aplicar: aplicarAvisoDeFluxi,
  });
}
