import { programaVisiblePorSlug } from "@/lib/auth/alcance";
import { requireRole, respuestaDeError } from "@/lib/auth/guards";
import { esRolValido, ROLES_QUE_VEN_STUDENTS } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { db } from "@/lib/db";
import { NOMBRE_DE_ETAPA } from "@/lib/deals/etapas";
import { ErrorDeApp } from "@/lib/errors";
import { fechaDeInstanteEnBogota, hoyEnBogota } from "@/lib/format";
import { csvDeStudents } from "@/lib/students/csv-students";
import { cargarDatosDeStudents } from "@/lib/students/cargar-datos";
import { lineasDeStudents } from "@/lib/students/lineas-de-students";

export const runtime = "nodejs";

/**
 * Descarga de Students (ticket 518): las MISMAS filas que la tabla con la query actual. Lee con
 * `cargarDatosDeStudents` y arma las líneas con `lineasDeStudents`, igual que la página; no
 * tiene consulta propia. Siempre en USD: el selector de moneda de la pantalla no aplica.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ programa: string }> },
) {
  try {
    const session = await requireRole(...ROLES_QUE_VEN_STUDENTS);
    const { programa: slug } = await params;
    const rol = await rolDeVista(session);
    const programa = esRolValido(rol) ? await programaVisiblePorSlug(session.user.id, rol, slug, db) : null;
    if (!programa) throw new ErrorDeApp("No encontrado.", 404);

    // Como el `searchParams` de la página: un parámetro repetido se lee por su primer valor.
    const busqueda: Record<string, string> = {};
    for (const [clave, valor] of new URL(request.url).searchParams) busqueda[clave] ??= valor;

    const { filtro, filas, pagos } = await cargarDatosDeStudents(db, { programId: programa.id, busqueda });
    const csv = csvDeStudents(
      lineasDeStudents(filas, pagos, filtro).map(({ student, linea }) => ({
        nombre: student.nombre,
        correo: student.email,
        telefono: student.telefono,
        cedula: student.cedula,
        sku: linea.skuNombre,
        skuCodigo: linea.skuCodigo,
        cohorte: linea.cicloCodigo,
        etapa: NOMBRE_DE_ETAPA[student.etapa],
        dueno: student.ownerNombre,
        valorVendidoUsd: linea.valorVendidoUsd,
        // Con algún abono en otra moneda `abonadoUsd` es 0 por falta de cálculo, no porque no
        // hayan pagado: vacío, con el mismo criterio que el saldo (#moneda-visible).
        pagadoUsd: linea.sinSaldoPorque === "moneda_distinta" ? null : linea.abonadoUsd,
        saldoUsd: linea.saldoUsd,
        primerAbono: linea.diaDeVenta,
        onboarding: student.onboardedAt ? fechaDeInstanteEnBogota(student.onboardedAt) : null,
      })),
    );

    return new Response(csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="students-${programa.slug}-${hoyEnBogota()}.csv"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return respuestaDeError(error);
  }
}
export const maxDuration = 30;
