import { sql } from "drizzle-orm";
import { guiones, piezas } from "@/lib/db/schema";

const LETRAS = 160;

const respuesta = sql`(select left(${guiones.texto}, ${sql.raw(String(LETRAS))}) from ${guiones} where ${guiones.id} = ${piezas.guionId})`;
/** Cómo empieza el guion de una pieza, para la miniatura de un video sin imagen: el texto completo no viaja en una lista. Va anidada por lo mismo que `redesDeLaPieza`. */
export const inicioDelGuion = sql<string | null>`${respuesta}`;
