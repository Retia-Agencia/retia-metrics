import { and, asc, eq, gte, lt } from "drizzle-orm";
import type { ZodError } from "zod";
import { mcpLlamadas } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";

const TOPE_POR_MINUTO = 300;

export interface EntradaDeLlamada {
  tokenId: string;
  userId: string;
  userIdVista: string | null;
  herramienta: string;
  programId: string | null;
  resultado: "ok" | "error" | "denegado" | "tope";
  codigoError: string | null;
  duracionMs: number;
  bytesRespuesta?: number;
  consultas?: number;
  cliente: string | null;
}

export async function registrarLlamada(db: Db, entrada: EntradaDeLlamada): Promise<void> {
  await db.insert(mcpLlamadas).values(entrada);
}

export async function segundosDeEspera(
  db: Db,
  tokenId: string,
  ahora: Date,
): Promise<number | null> {
  // La lectura y la insercion no forman una reserva atomica: se acepta un margen pequeno bajo rafaga.
  const desde = new Date(ahora.getTime() - 60_000);
  const filas = await db
    .select({ creadoEn: mcpLlamadas.creadoEn })
    .from(mcpLlamadas)
    .where(and(eq(mcpLlamadas.tokenId, tokenId), gte(mcpLlamadas.creadoEn, desde)))
    .orderBy(asc(mcpLlamadas.creadoEn))
    .limit(TOPE_POR_MINUTO);
  if (filas.length < TOPE_POR_MINUTO) return null;
  return Math.max(1, Math.ceil((filas[0].creadoEn.getTime() + 60_000 - ahora.getTime()) / 1000));
}

export async function purgarLlamadasAntiguas(db: Db, dias = 90, ahora = new Date()): Promise<number> {
  const limite = new Date(ahora.getTime() - dias * 24 * 60 * 60_000);
  const borradas = await db.delete(mcpLlamadas).where(lt(mcpLlamadas.creadoEn, limite)).returning();
  return borradas.length;
}

/**
 * El código con que queda un rechazo de entrada en la bitácora (ticket 400): `ENTRADA_INVALIDA:` y los
 * campos que fallaron (ruta del esquema, nunca el valor que mandó el cliente: puede traer nombres o correos).
 * Una clave que el esquema no conoce se anota como `clave_desconocida`, sin copiar su nombre.
 */
export function codigoDeEntradaInvalida(error: ZodError): string {
  const campos = new Set<string>();
  for (const issue of error.issues) {
    campos.add(issue.code === "unrecognized_keys" ? "clave_desconocida" : issue.path.join(".") || "entrada");
  }
  return `ENTRADA_INVALIDA:${[...campos].sort().join(",")}`.slice(0, 200);
}

/**
 * El código con que queda una salida que no cumple su esquema: `INTERNO:salida_invalida:` y la ruta de los
 * campos que fallaron, con los índices de lista como `[]` para que 50 filas malas sean una sola causa. Nunca el valor.
 */
export function codigoDeSalidaInvalida(error: ZodError): string {
  const rutas = new Set<string>();
  for (const issue of error.issues) {
    const ruta = issue.path.reduce<string>((acumulada, parte) => (typeof parte === "number" ? `${acumulada}[]` : acumulada ? `${acumulada}.${String(parte)}` : String(parte)), "");
    rutas.add(ruta || "salida");
  }
  return `INTERNO:salida_invalida:${[...rutas].sort().join(",")}`.slice(0, 200);
}

/** La salida de una herramienta rompió su propio esquema: es una falla interna, y su causa viaja hasta la bitácora. */
export class SalidaInvalidaMcp extends Error {
  constructor(herramienta: string, readonly codigo: string) {
    super(`La salida de ${herramienta} no cumple su contrato.`);
  }
}

/**
 * El código con que queda una falla de la app en la bitácora: `APP_<estado>:<causa>`. La causa es la clave que el código
 * puso en el error (nunca un texto de la persona); se normaliza por si una clave trae mayúsculas, y una falla sin causa
 * queda como `sin_causa` para poder contarlas y completarlas.
 */
export function codigoDeFallaDeApp(estado: number, causa: string | undefined): string {
  const limpia = (causa ?? "").toLowerCase().replace(/[^a-z0-9_.]/g, "_").slice(0, 60);
  return `APP_${estado}:${limpia || "sin_causa"}`;
}
