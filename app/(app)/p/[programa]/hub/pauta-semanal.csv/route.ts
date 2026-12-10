import { resolverCorteDePauta } from "@/lib/pauta/corte-de-pauta";
import { opcionesDeCorteDePauta } from "@/lib/pauta/opciones-de-corte";
import { z } from "zod";
import { programaVisiblePorSlug } from "@/lib/auth/alcance";
import { requireSession, respuestaDeError } from "@/lib/auth/guards";
import { veTableroDelPrograma } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { db } from "@/lib/db";
import { ErrorDeApp } from "@/lib/errors";
import { hoyEnBogota } from "@/lib/format";
import { csvDePautaSemanal } from "@/lib/pauta/csv-tabla-semanal";
import { cargarPautaSemanalDelCorte } from "@/lib/pauta/pauta-semanal-del-corte";
import { pasoDeTablaDePauta } from "@/lib/queries/hechos/pauta-semanal";
import { cohortesDeLaUrl } from "@/lib/queries/cohorte-del-hub";

export const runtime = "nodejs";

const fechaBogota = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export async function GET(request: Request, { params }: { params: Promise<{ programa: string }> }) {
  try {
    const session = await requireSession();
    const rol = await rolDeVista(session);
    if (!veTableroDelPrograma(rol)) throw new ErrorDeApp("No autorizado.", 403);
    const { programa: slug } = await params;
    const programa = await programaVisiblePorSlug(session.user.id, rol, slug, db);
    if (!programa) throw new ErrorDeApp("No encontrado.", 404);
    const url = new URL(request.url);
    const rango = z.object({ desde: fechaBogota, hasta: fechaBogota }).refine((r) => r.desde <= r.hasta).parse({
      desde: url.searchParams.get("a_desde"),
      hasta: url.searchParams.get("a_hasta"),
    });
    const cohorteId = cohortesDeLaUrl(url.searchParams.get("cohorte"));
    const paso = pasoDeTablaDePauta(url.searchParams.get("tabla") ?? undefined);
    const niveles = url.searchParams.getAll("corte");
    const ids = url.searchParams.getAll("corte_id");
    const corte = niveles.length === 1 && ids.length === 1
      ? resolverCorteDePauta(await opcionesDeCorteDePauta(db, programa.id), niveles[0], ids[0]) : null;
    const vista = await cargarPautaSemanalDelCorte(db, {
      programId: programa.id,
      rango,
      hoy: hoyEnBogota(),
      cohorteId,
      paso,
      corte,
      porCuenta: url.searchParams.get("por_cuenta") === "1",
    });
    return new Response(csvDePautaSemanal(vista), { headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="pauta-${paso === "dia" ? "diaria" : "semanal"}-${programa.slug}-${rango.desde}-${rango.hasta}.csv"`,
      "cache-control": "no-store",
    } });
  } catch (error) {
    return respuestaDeError(error);
  }
}
export const maxDuration = 30;
