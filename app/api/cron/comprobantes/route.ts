import { almacenDeArchivos } from "@/lib/archivos";
import { crearEspejoDrive } from "@/lib/archivos/espejo-drive";
import { respaldarComprobantes } from "@/lib/archivos/respaldo";
import { rutaDeCron } from "@/lib/auth/cron";
import { db } from "@/lib/db";

export const runtime = "nodejs";
export const maxDuration = 300;

export const GET = rutaDeCron(async () => {
  const raizId = process.env.DRIVE_COMPROBANTES_ID || null;
  const espejo = raizId ? crearEspejoDrive(raizId) : null;
  return respaldarComprobantes(db, almacenDeArchivos(), espejo, raizId, new Date());
});
