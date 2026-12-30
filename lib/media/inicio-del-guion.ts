import { sql } from "drizzle-orm";
import { guiones, piezas } from "@/lib/db/schema";

const LETRAS = 160;

/** Cómo empieza un guion, para la miniatura de un video sin imagen: el texto completo no viaja en una lista. */
export const inicioDeTexto = sql<string>`left(${guiones.texto}, ${sql.raw(String(LETRAS))})`;

const respuesta = sql`(select ${inicioDeTexto} from ${guiones} where ${guiones.id} = ${piezas.guionId})`;
/** Lo mismo desde una consulta sobre `piezas`. Va anidada por lo mismo que `redesDeLaPieza`. */
export const inicioDelGuion = sql<string | null>`${respuesta}`;
